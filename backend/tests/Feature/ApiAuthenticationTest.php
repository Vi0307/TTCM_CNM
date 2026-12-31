<?php

// Kiểm tra phiên đăng nhập và quyền Admin, kể cả khi chạy ở local. Chỉ dùng SQLite trong RAM.

namespace Tests\Feature;

use App\Models\User;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Route;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\TestCase;

class ApiAuthenticationTest extends TestCase
{
    protected function setUp(): void
    {
        parent::setUp();

        config([
            'database.default' => 'sqlite',
            'database.connections.sqlite.url' => null,
            'database.connections.sqlite.database' => ':memory:',
        ]);
        DB::purge('sqlite');
        $this->assertSame('sqlite', DB::connection()->getDriverName());
        $this->assertSame(':memory:', DB::connection()->getDatabaseName());
        foreach (['users_and_auth_tables', 'personal_access_tokens_table', 'chatbot_tables'] as $table) {
            $path = glob(database_path("migrations/*_create_{$table}.php"))[0];
            (require $path)->up();
        }
    }

    private function account(string $role): User
    {
        return User::forceCreate([
            'name' => "TEST-{$role}",
            'email' => "TEST-{$role}@example.invalid",
            'role' => $role,
        ]);
    }

    public static function protectedRequests(): array
    {
        return [
            ['/api/auth/me', []],
            ['/api/admin/orders', ['Accept' => 'text/html']],
            ['/api/admin/chatbot/documents', ['Authorization' => 'Bearer TEST-invalid']],
        ];
    }

    #[DataProvider('protectedRequests')]
    public function test_guest_gets_json_even_without_json_headers(string $url, array $headers): void
    {
        $this->get($url, $headers)->assertUnauthorized()
            ->assertHeader('Content-Type', 'application/json')->assertJsonStructure(['message']);
    }

    public function test_me_accepts_an_active_user(): void
    {
        $user = $this->account('user');
        $this->withToken($user->createToken('TEST-session')->plainTextToken)
            ->getJson('/api/auth/me')->assertOk()->assertJsonPath('user.id', $user->id);
    }

    public function test_me_rejects_a_user_locked_after_login(): void
    {
        $user = $this->account('user');
        $token = $user->createToken('TEST-session')->plainTextToken;
        $user->forceFill(['is_locked' => true])->save();

        $this->withToken($token)->getJson('/api/auth/me')->assertForbidden()
            ->assertJsonPath('code', 'account_locked')->assertJsonMissingPath('user');
    }

    public function test_locked_admin_gets_the_same_error_on_admin_requests(): void
    {
        $admin = $this->account('admin');
        $token = $admin->createToken('TEST-session')->plainTextToken;
        $admin->forceFill(['is_locked' => true])->save();

        $this->withToken($token)->getJson('/api/admin/chatbot/documents')
            ->assertForbidden()->assertJsonPath('code', 'account_locked');
    }

    public function test_regular_user_is_forbidden_but_not_reported_as_locked(): void
    {
        $this->actingAs($this->account('user'), 'sanctum')
            ->getJson('/api/admin/chatbot/documents')->assertForbidden()
            ->assertJsonMissing(['code' => 'account_locked']);
    }

    public function test_admin_can_read_chatbot_documents_with_a_token(): void
    {
        $token = $this->account('admin')->createToken('TEST-session')->plainTextToken;
        $this->withToken($token)->getJson('/api/admin/chatbot/documents')->assertOk()->assertExactJson([]);
    }

    public function test_local_http_routes_cannot_skip_admin_authentication(): void
    {
        // Nạp lại route như khi nhận HTTP ở local, vì PHPUnit mặc định chạy trong CLI.
        $this->app['env'] = 'local';
        (new \ReflectionProperty($this->app, 'isRunningInConsole'))->setValue($this->app, false);
        $previous = $_SERVER['ADMIN_AUTH_BYPASS'] ?? null;
        try {
            $_SERVER['ADMIN_AUTH_BYPASS'] = 'true';
            Route::prefix('api/TEST-admin')->group(base_path('routes/admin.php'));
            Route::prefix('api/TEST-admin/chatbot')->group(base_path('routes/chatbot.php'));
            $routes = collect(Route::getRoutes()->getRoutes())
                ->filter(fn ($route) => str_starts_with($route->uri(), 'api/TEST-admin/'));
            $this->assertNotEmpty($routes);
            foreach ($routes as $route) {
                $this->assertContains('auth:sanctum', $route->middleware(), $route->uri());
                $this->assertContains('admin', $route->middleware(), $route->uri());
            }
        } finally {
            if ($previous === null) {
                unset($_SERVER['ADMIN_AUTH_BYPASS']);
            } else {
                $_SERVER['ADMIN_AUTH_BYPASS'] = $previous;
            }
        }
    }
}
