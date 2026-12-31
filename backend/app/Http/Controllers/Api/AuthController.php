<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\SocialAccount;
use App\Models\User;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Str;

class AuthController extends Controller
{
    public function register(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'name' => ['required', 'string', 'max:255'],
            'email' => ['required', 'string', 'email', 'max:255', 'unique:users,email'],
            'password' => ['required', 'string', 'min:6', 'confirmed'],
            'phone' => ['nullable', 'string', 'max:30'],
            'address' => ['nullable', 'string', 'max:500'],
        ]);

        $user = User::create([
            'name' => $validated['name'],
            'email' => $validated['email'],
            'password' => $validated['password'],
            'phone' => $validated['phone'] ?? null,
            'address' => $validated['address'] ?? null,
            'role' => 'user',
            'is_locked' => false,
        ]);

        $token = $user->createToken('auth_token')->plainTextToken;

        return response()->json([
            'message' => 'Đăng ký thành công.',
            'user' => $user,
            'token' => $token,
        ], 201);
    }

    public function login(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'email' => ['required', 'string', 'email'],
            'password' => ['required', 'string'],
        ]);

        $user = User::where('email', $validated['email'])->first();

        if (! $user || ! $user->password || ! Hash::check($validated['password'], $user->password)) {
            return response()->json([
                'message' => 'Email hoặc mật khẩu không chính xác.',
            ], 401);
        }

        if ($user->is_locked) {
            return response()->json([
                'message' => 'Tài khoản của bạn đã bị khóa.',
            ], 403);
        }

        $token = $user->createToken('auth_token')->plainTextToken;

        return response()->json([
            'message' => 'Đăng nhập thành công.',
            'user' => $user,
            'token' => $token,
        ]);
    }

    public function logout(Request $request): JsonResponse
    {
        $request->user()->currentAccessToken()?->delete();

        return response()->json([
            'message' => 'Đăng xuất thành công.',
        ]);
    }

    public function me(Request $request): JsonResponse
    {
        if ($request->user()->is_locked) {
            return response()->json([
                'code' => 'account_locked',
                'message' => 'Tài khoản của bạn đã bị khóa.',
            ], 403);
        }

        return response()->json([
            'user' => $request->user(),
        ]);
    }

    public function forgotPassword(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'email' => ['required', 'string', 'email'],
        ]);

        $user = User::where('email', $validated['email'])->first();

        if (! $user) {
            return response()->json([
                'message' => 'Nếu email tồn tại trong hệ thống, liên kết đặt lại mật khẩu đã được gửi.',
            ]);
        }

        $plainToken = Str::random(64);
        $tokenHash = hash('sha256', $plainToken);

        Cache::put("pwd_reset:{$tokenHash}", $user->email, now()->addMinutes(30));

        $frontendUrl = rtrim(config('services.frontend_url'), '/');
        $resetUrl = "{$frontendUrl}/reset-password?token={$plainToken}&email=" . urlencode($user->email);

        $htmlBody = "
            <div style=\"font-family: Arial, sans-serif; max-width: 520px; margin: 0 auto; padding: 24px; border: 1px solid #e5e7eb; border-radius: 8px;\">
                <h2 style=\"color: #111827;\">Đặt lại mật khẩu - Shop Xe Đạp</h2>
                <p style=\"color: #374151; line-height: 1.6;\">Xin chào <strong>{$user->name}</strong>,</p>
                <p style=\"color: #374151; line-height: 1.6;\">Bạn vừa yêu cầu đặt lại mật khẩu. Nhấn vào nút bên dưới để tiếp tục (liên kết có hiệu lực trong 30 phút):</p>
                <p style=\"margin: 24px 0;\">
                    <a href=\"{$resetUrl}\" style=\"background-color: #1239E6; color: #ffffff; padding: 12px 24px; text-decoration: none; border-radius: 6px; font-weight: bold; display: inline-block;\">
                        Đặt lại mật khẩu
                    </a>
                </p>
                <p style=\"color: #6b7280; font-size: 13px; word-break: break-all;\">Hoặc copy đường dẫn sau vào trình duyệt:<br>{$resetUrl}</p>
            </div>
        ";

        Mail::html($htmlBody, function ($message) use ($user) {
            $message->to($user->email)->subject('Đặt lại mật khẩu - Shop Xe Đạp');
        });

        return response()->json([
            'message' => 'Liên kết đặt lại mật khẩu đã được gửi qua email. Vui lòng kiểm tra hộp thư của bạn.',
        ]);
    }

    public function verifyResetToken(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'token' => ['required', 'string'],
            'email' => ['required', 'string', 'email'],
        ]);

        $tokenHash = hash('sha256', $validated['token']);
        $cachedEmail = Cache::get("pwd_reset:{$tokenHash}");

        if (! $cachedEmail || $cachedEmail !== $validated['email']) {
            return response()->json([
                'valid' => false,
                'message' => 'Liên kết đặt lại mật khẩu không hợp lệ hoặc đã hết hạn.',
            ], 422);
        }

        return response()->json(['valid' => true]);
    }

    public function resetPassword(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'token' => ['required', 'string'],
            'email' => ['required', 'string', 'email'],
            'password' => ['required', 'string', 'min:6', 'confirmed'],
        ]);

        $tokenHash = hash('sha256', $validated['token']);
        $cachedEmail = Cache::get("pwd_reset:{$tokenHash}");

        if (! $cachedEmail || $cachedEmail !== $validated['email']) {
            return response()->json([
                'message' => 'Liên kết đặt lại mật khẩu không hợp lệ hoặc đã hết hạn.',
            ], 422);
        }

        $user = User::where('email', $validated['email'])->first();

        if (! $user) {
            return response()->json([
                'message' => 'Không tìm thấy người dùng.',
            ], 404);
        }

        $user->update(['password' => $validated['password']]);
        Cache::forget("pwd_reset:{$tokenHash}");

        return response()->json([
            'message' => 'Đặt lại mật khẩu thành công. Bạn có thể đăng nhập bằng mật khẩu mới.',
        ]);
    }

    public function socialRedirect(string $provider): JsonResponse
    {
        if (! in_array($provider, ['google', 'facebook'], true)) {
            return response()->json(['message' => 'Nhà cung cấp không được hỗ trợ.'], 400);
        }

        $config = config("services.{$provider}");
        if (empty($config['client_id']) || empty($config['client_secret'])) {
            return response()->json([
                'message' => "Chưa cấu hình {$provider} OAuth (client_id / client_secret).",
            ], 500);
        }

        $state = Str::random(40);
        Cache::put("oauth_state:{$state}", $provider, now()->addMinutes(10));

        if ($provider === 'google') {
            $query = http_build_query([
                'client_id' => $config['client_id'],
                'redirect_uri' => $config['redirect'],
                'response_type' => 'code',
                'scope' => 'openid email profile',
                'state' => $state,
                'access_type' => 'online',
                'prompt' => 'select_account',
            ]);
            $url = "https://accounts.google.com/o/oauth2/v2/auth?{$query}";
        } else {
            $query = http_build_query([
                'client_id' => $config['client_id'],
                'redirect_uri' => $config['redirect'],
                'response_type' => 'code',
                'scope' => 'email,public_profile',
                'state' => $state,
            ]);
            $url = "https://www.facebook.com/v19.0/dialog/oauth?{$query}";
        }

        return response()->json(['url' => $url]);
    }

    public function socialCallback(Request $request, string $provider): RedirectResponse
    {
        $frontendUrl = rtrim(config('services.frontend_url'), '/');

        if (! in_array($provider, ['google', 'facebook'], true)) {
            return redirect("{$frontendUrl}/login?error=unsupported_provider");
        }

        $state = (string) $request->query('state', '');
        $cachedProvider = Cache::pull("oauth_state:{$state}");

        if (! $state || $cachedProvider !== $provider) {
            return redirect("{$frontendUrl}/login?error=invalid_oauth_state");
        }

        $code = (string) $request->query('code', '');
        if (! $code) {
            return redirect("{$frontendUrl}/login?error=missing_oauth_code");
        }

        $config = config("services.{$provider}");

        try {
            if ($provider === 'google') {
                $tokenResponse = Http::asForm()->post('https://oauth2.googleapis.com/token', [
                    'client_id' => $config['client_id'],
                    'client_secret' => $config['client_secret'],
                    'redirect_uri' => $config['redirect'],
                    'grant_type' => 'authorization_code',
                    'code' => $code,
                ]);

                if (! $tokenResponse->successful()) {
                    return redirect("{$frontendUrl}/login?error=oauth_token_failed");
                }

                $accessToken = $tokenResponse->json('access_token');
                $profileResponse = Http::withToken($accessToken)
                    ->get('https://www.googleapis.com/oauth2/v2/userinfo');

                if (! $profileResponse->successful()) {
                    return redirect("{$frontendUrl}/login?error=oauth_profile_failed");
                }

                $profile = $profileResponse->json();
                $providerId = (string) ($profile['id'] ?? '');
                $email = $profile['email'] ?? null;
                $name = $profile['name'] ?? 'Google User';
            } else {
                $tokenResponse = Http::get('https://graph.facebook.com/v19.0/oauth/access_token', [
                    'client_id' => $config['client_id'],
                    'client_secret' => $config['client_secret'],
                    'redirect_uri' => $config['redirect'],
                    'code' => $code,
                ]);

                if (! $tokenResponse->successful()) {
                    return redirect("{$frontendUrl}/login?error=oauth_token_failed");
                }

                $accessToken = $tokenResponse->json('access_token');
                $profileResponse = Http::get('https://graph.facebook.com/me', [
                    'fields' => 'id,name,email',
                    'access_token' => $accessToken,
                ]);

                if (! $profileResponse->successful()) {
                    return redirect("{$frontendUrl}/login?error=oauth_profile_failed");
                }

                $profile = $profileResponse->json();
                $providerId = (string) ($profile['id'] ?? '');
                $email = $profile['email'] ?? null;
                $name = $profile['name'] ?? 'Facebook User';
            }

            if (! $providerId) {
                return redirect("{$frontendUrl}/login?error=oauth_missing_id");
            }

            $socialAccount = SocialAccount::where('provider', $provider)
                ->where('provider_id', $providerId)
                ->first();

            if ($socialAccount) {
                $user = $socialAccount->user;
            } else {
                if (! $email) {
                    $email = "{$provider}_{$providerId}@social.local";
                }

                $user = User::firstOrCreate(
                    ['email' => $email],
                    [
                        'name' => $name,
                        'role' => 'user',
                        'is_locked' => false,
                        'email_verified_at' => now(),
                    ]
                );

                SocialAccount::create([
                    'user_id' => $user->id,
                    'provider' => $provider,
                    'provider_id' => $providerId,
                ]);
            }

            if ($user->is_locked) {
                return redirect("{$frontendUrl}/login?error=account_locked");
            }

            $token = $user->createToken('auth_token')->plainTextToken;

            return redirect("{$frontendUrl}/auth/social-callback?token=" . urlencode($token));
        } catch (\Throwable $e) {
            return redirect("{$frontendUrl}/login?error=oauth_exception");
        }
    }
}

