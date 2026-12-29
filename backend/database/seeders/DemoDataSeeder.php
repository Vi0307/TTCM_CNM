<?php

namespace Database\Seeders;

use Illuminate\Database\Seeder;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;

class DemoDataSeeder extends Seeder
{
    /**
     * Seed dữ liệu mẫu cho 10 bảng nghiệp vụ còn lại:
     * users, social_accounts, banners, carts, cart_items,
     * orders, order_items, payments, stripe_events, reviews.
     *
     * Không đụng 5 bảng catalog, không đụng documents/document_chunks,
     * và không đụng 3 bảng queue nội bộ của Laravel.
     * Idempotent: chạy lại nhiều lần không nhân bản dữ liệu.
     */
    public function run(): void
    {
        $now = now();

        // 1. USERS (5 tài khoản: 1 admin, 3 khách hoạt động, 1 khách bị khóa)
        $usersSeed = [
            [
                'name' => 'Quản trị viên Bicycle Shop',
                'email' => 'admin@bicycleshop.local',
                'password' => 'password123',
                'phone' => '0901000001',
                'address' => '48 Cao Thắng, Hải Châu, Đà Nẵng',
                'role' => 'admin',
                'is_locked' => false,
                'email_verified_at' => $now,
            ],
            [
                'name' => 'Khách VeloTech',
                'email' => 'guest@velotech.local',
                'password' => 'velotech-guest',
                'phone' => '0901000002',
                'address' => '12 Nguyễn Văn Linh, Hải Châu, Đà Nẵng',
                'role' => 'user',
                'is_locked' => false,
                'email_verified_at' => $now,
            ],
            [
                'name' => 'Nguyễn Văn An',
                'email' => 'nguyen.an@example.com',
                'password' => 'password123',
                'phone' => '0912345678',
                'address' => '125 Lê Duẩn, Thanh Khê, Đà Nẵng',
                'role' => 'user',
                'is_locked' => false,
                'email_verified_at' => $now,
            ],
            [
                'name' => 'Trần Minh Quân',
                'email' => 'tran.minh@example.com',
                'password' => 'password123',
                'phone' => '0987654321',
                'address' => '88 Trần Phú, Hải Châu, Đà Nẵng',
                'role' => 'user',
                'is_locked' => false,
                'email_verified_at' => $now,
            ],
            [
                'name' => 'Lê Anh Khoa',
                'email' => 'le.khoa@example.com',
                'password' => 'password123',
                'phone' => '0933445566',
                'address' => '210 Điện Biên Phủ, Thanh Khê, Đà Nẵng',
                'role' => 'user',
                'is_locked' => true,
                'email_verified_at' => $now,
            ],
        ];

        $userIds = [];
        foreach ($usersSeed as $u) {
            $existing = DB::table('users')->where('email', $u['email'])->first();
            $payload = [
                'name' => $u['name'],
                'phone' => $u['phone'],
                'address' => $u['address'],
                'role' => $u['role'],
                'is_locked' => $u['is_locked'],
                'email_verified_at' => $u['email_verified_at'],
                'updated_at' => $now,
            ];

            if ($existing) {
                DB::table('users')->where('id', $existing->id)->update($payload);
                $userIds[$u['email']] = (int) $existing->id;
            } else {
                $userIds[$u['email']] = (int) DB::table('users')->insertGetId($payload + [
                    'email' => $u['email'],
                    'password' => Hash::make($u['password']),
                    'created_at' => $now,
                ]);
            }
        }

        // 2. SOCIAL ACCOUNTS (2 bản ghi: google, facebook)
        $socialSeed = [
            ['email' => 'nguyen.an@example.com', 'provider' => 'google', 'provider_id' => 'demo_google_1001'],
            ['email' => 'tran.minh@example.com', 'provider' => 'facebook', 'provider_id' => 'demo_fb_2002'],
        ];

        foreach ($socialSeed as $s) {
            $existing = DB::table('social_accounts')
                ->where('provider', $s['provider'])
                ->where('provider_id', $s['provider_id'])
                ->first();

            if ($existing) {
                DB::table('social_accounts')->where('id', $existing->id)->update([
                    'user_id' => $userIds[$s['email']],
                    'updated_at' => $now,
                ]);
            } else {
                DB::table('social_accounts')->insert([
                    'user_id' => $userIds[$s['email']],
                    'provider' => $s['provider'],
                    'provider_id' => $s['provider_id'],
                    'created_at' => $now,
                    'updated_at' => $now,
                ]);
            }
        }

        // Helper lấy sản phẩm + biến thể đầu tiên còn hàng + ảnh đầu tiên theo slug
        $resolveProduct = function (string $slug): array {
            $product = DB::table('products')->where('slug', $slug)->first();
            if (! $product) {
                throw new \RuntimeException("Không tìm thấy sản phẩm slug={$slug}. Hãy chạy CatalogSeeder trước.");
            }

            $variant = DB::table('product_variants')
                ->where('product_id', $product->id)
                ->where('is_active', true)
                ->orderByDesc('stock')
                ->orderBy('id')
                ->first();

            if (! $variant) {
                throw new \RuntimeException("Sản phẩm {$slug} chưa có biến thể nào.");
            }

            $image = DB::table('product_images')
                ->where('product_id', $product->id)
                ->orderBy('sort_order')
                ->orderBy('id')
                ->value('url');

            $price = (float) $product->price;
            $salePrice = $product->sale_price !== null ? (float) $product->sale_price : null;
            $unitPrice = ($salePrice !== null && $salePrice > 0 && $salePrice < $price) ? $salePrice : $price;

            return [
                'product_id' => (int) $product->id,
                'name' => $product->name,
                'slug' => $product->slug,
                'unit_price' => $unitPrice,
                'variant_id' => (int) $variant->id,
                'size' => $variant->size ?? '',
                'color' => $variant->color ?? '',
                'image' => $image,
            ];
        };

        $catalog = [
            'warrior_500' => $resolveProduct('xe-dap-dia-hinh-merida-warrior-500'),
            'ck_pro' => $resolveProduct('xe-dap-chevaux-ck-pro'),
            'toko' => $resolveProduct('xe-dap-dua-chevaux-toko'),
            'calli_5900' => $resolveProduct('xe-dap-dia-hinh-calli-5900'),
            'ultra_gr' => $resolveProduct('xe-dap-dua-calli-ultra-gr'),
            'dahon_k3' => $resolveProduct('xe-dap-gap-dahon-k3-2027-8-8-kg'),
            'mt200' => $resolveProduct('bo-phanh-dau-shimano-mt200'),
            '105_r7120' => $resolveProduct('bo-truyen-dong-shimano-105-r7120'),
            'canwin' => $resolveProduct('ghi-dong-carbon-canwin-zephyr'),
        ];

        // 3. BANNERS (3 banner dùng URL ảnh sản phẩm thật có sẵn)
        $bannersSeed = [
            [
                'image' => $catalog['toko']['image'],
                'link' => '/products/' . $catalog['toko']['slug'],
                'sort_order' => 1,
                'is_active' => true,
            ],
            [
                'image' => $catalog['warrior_500']['image'],
                'link' => '/products/' . $catalog['warrior_500']['slug'],
                'sort_order' => 2,
                'is_active' => true,
            ],
            [
                'image' => $catalog['dahon_k3']['image'],
                'link' => '/products/' . $catalog['dahon_k3']['slug'],
                'sort_order' => 3,
                'is_active' => true,
            ],
        ];

        foreach ($bannersSeed as $b) {
            $existing = DB::table('banners')->where('link', $b['link'])->first();
            if ($existing) {
                DB::table('banners')->where('id', $existing->id)->update($b + ['updated_at' => $now]);
            } else {
                DB::table('banners')->insert($b + ['created_at' => $now, 'updated_at' => $now]);
            }
        }

        // 4. CARTS (2 giỏ hàng) + CART_ITEMS (4 sản phẩm)
        $cartsSeed = [
            [
                'email' => 'guest@velotech.local',
                'items' => [
                    ['key' => 'warrior_500', 'quantity' => 1],
                    ['key' => 'mt200', 'quantity' => 1],
                ],
            ],
            [
                'email' => 'nguyen.an@example.com',
                'items' => [
                    ['key' => 'ultra_gr', 'quantity' => 1],
                    ['key' => 'canwin', 'quantity' => 1],
                ],
            ],
        ];

        foreach ($cartsSeed as $c) {
            $uid = $userIds[$c['email']];
            $existingCart = DB::table('carts')->where('user_id', $uid)->first();
            $cartId = $existingCart
                ? (int) $existingCart->id
                : (int) DB::table('carts')->insertGetId([
                    'user_id' => $uid,
                    'created_at' => $now,
                    'updated_at' => $now,
                ]);

            foreach ($c['items'] as $item) {
                $variantId = $catalog[$item['key']]['variant_id'];
                $existingItem = DB::table('cart_items')
                    ->where('cart_id', $cartId)
                    ->where('product_variant_id', $variantId)
                    ->first();

                if ($existingItem) {
                    DB::table('cart_items')->where('id', $existingItem->id)->update([
                        'quantity' => $item['quantity'],
                        'updated_at' => $now,
                    ]);
                } else {
                    DB::table('cart_items')->insert([
                        'cart_id' => $cartId,
                        'product_variant_id' => $variantId,
                        'quantity' => $item['quantity'],
                        'created_at' => $now,
                        'updated_at' => $now,
                    ]);
                }
            }
        }

        // 5. ORDERS (5 đơn phủ đủ 5 trạng thái) + ORDER_ITEMS (7 dòng) + PAYMENTS (6 dòng phủ đủ 5 trạng thái)
        $ordersSeed = [
            [
                'note' => '[DEMO-ORD-01] Giao giờ hành chính',
                'email' => 'nguyen.an@example.com',
                'receiver_name' => 'Nguyễn Văn An',
                'phone' => '0912345678',
                'address' => '125 Lê Duẩn, Thanh Khê, Đà Nẵng',
                'payment_method' => 'stripe',
                'status' => 'completed',
                'days_ago' => 12,
                'items' => [
                    ['key' => 'ck_pro', 'quantity' => 1, 'review' => [5, 'Xe chạy rất mượt, phanh dầu MT200 ăn, đóng gói cẩn thận khi giao về Đà Nẵng.']],
                    ['key' => 'mt200', 'quantity' => 1, 'review' => [5, 'Phanh dầu Shimano chính hãng, bóp nhẹ tay và rất an toàn khi đi mưa.']],
                ],
                'payments' => [
                    ['stripe_session_id' => 'cs_test_demo_001', 'payment_intent_id' => 'pi_test_demo_001', 'status' => 'paid', 'paid' => true],
                ],
            ],
            [
                'note' => '[DEMO-ORD-02] Gọi trước khi giao 15 phút',
                'email' => 'tran.minh@example.com',
                'receiver_name' => 'Trần Minh Quân',
                'phone' => '0987654321',
                'address' => '88 Trần Phú, Hải Châu, Đà Nẵng',
                'payment_method' => 'cod',
                'status' => 'completed',
                'days_ago' => 8,
                'items' => [
                    ['key' => 'warrior_500', 'quantity' => 1, 'review' => [5, 'Khung nhôm dây âm đẹp, sang số Shimano êm. Rất đáng tiền trong tầm giá.']],
                    ['key' => 'dahon_k3', 'quantity' => 1, 'review' => [4, 'Xe siêu nhẹ dễ gấp mang lên văn phòng, bánh nhỏ nhưng đạp trong phố rất nhanh.']],
                ],
                'payments' => [
                    ['stripe_session_id' => null, 'payment_intent_id' => null, 'status' => 'paid', 'paid' => true],
                ],
            ],
            [
                'note' => '[DEMO-ORD-03] Đã kiểm tra màu bạc trước khi gửi',
                'email' => 'nguyen.an@example.com',
                'receiver_name' => 'Nguyễn Văn An',
                'phone' => '0912345678',
                'address' => '125 Lê Duẩn, Thanh Khê, Đà Nẵng',
                'payment_method' => 'stripe',
                'status' => 'shipping',
                'days_ago' => 3,
                'items' => [
                    ['key' => 'toko', 'quantity' => 1, 'review' => null],
                ],
                'payments' => [
                    ['stripe_session_id' => 'cs_test_demo_003_fail', 'payment_intent_id' => 'pi_test_demo_003_fail', 'status' => 'failed', 'paid' => false],
                    ['stripe_session_id' => 'cs_test_demo_003_ok', 'payment_intent_id' => 'pi_test_demo_003_ok', 'status' => 'paid', 'paid' => true],
                ],
            ],
            [
                'note' => '[DEMO-ORD-04] Thanh toán khi nhận hàng',
                'email' => 'tran.minh@example.com',
                'receiver_name' => 'Trần Minh Quân',
                'phone' => '0987654321',
                'address' => '88 Trần Phú, Hải Châu, Đà Nẵng',
                'payment_method' => 'cod',
                'status' => 'confirmed',
                'days_ago' => 1,
                'items' => [
                    ['key' => 'calli_5900', 'quantity' => 1, 'review' => null],
                ],
                'payments' => [
                    ['stripe_session_id' => null, 'payment_intent_id' => null, 'status' => 'pending', 'paid' => false],
                ],
            ],
            [
                'note' => '[DEMO-ORD-05] Khách yêu cầu hủy do đổi cấu hình',
                'email' => 'le.khoa@example.com',
                'receiver_name' => 'Lê Anh Khoa',
                'phone' => '0933445566',
                'address' => '210 Điện Biên Phủ, Thanh Khê, Đà Nẵng',
                'payment_method' => 'stripe',
                'status' => 'cancelled',
                'days_ago' => 5,
                'items' => [
                    ['key' => '105_r7120', 'quantity' => 1, 'review' => null],
                ],
                'payments' => [
                    ['stripe_session_id' => 'cs_test_demo_005_cancel', 'payment_intent_id' => 'pi_test_demo_005_cancel', 'status' => 'refunded', 'paid' => false],
                ],
            ],
            [
                'note' => '[DEMO-ORD-06] Chờ xác nhận từ cửa hàng',
                'email' => 'guest@velotech.local',
                'receiver_name' => 'Khách VeloTech',
                'phone' => '0901000002',
                'address' => '12 Nguyễn Văn Linh, Hải Châu, Đà Nẵng',
                'payment_method' => 'stripe',
                'status' => 'pending',
                'days_ago' => 0,
                'items' => [
                    ['key' => 'ultra_gr', 'quantity' => 1, 'review' => null],
                ],
                'payments' => [
                    ['stripe_session_id' => 'cs_test_demo_006_cancel', 'payment_intent_id' => null, 'status' => 'cancelled', 'paid' => false],
                ],
            ],
        ];

        foreach ($ordersSeed as $o) {
            $total = 0;
            foreach ($o['items'] as $it) {
                $total += $catalog[$it['key']]['unit_price'] * $it['quantity'];
            }

            $createdAt = $now->copy()->subDays($o['days_ago']);
            $existingOrder = DB::table('orders')->where('note', $o['note'])->first();

            $orderPayload = [
                'user_id' => $userIds[$o['email']],
                'receiver_name' => $o['receiver_name'],
                'phone' => $o['phone'],
                'address' => $o['address'],
                'payment_method' => $o['payment_method'],
                'status' => $o['status'],
                'total' => $total,
                'updated_at' => $now,
            ];

            if ($existingOrder) {
                DB::table('orders')->where('id', $existingOrder->id)->update($orderPayload);
                $orderId = (int) $existingOrder->id;
            } else {
                $orderId = (int) DB::table('orders')->insertGetId($orderPayload + [
                    'note' => $o['note'],
                    'created_at' => $createdAt,
                ]);
            }

            foreach ($o['items'] as $it) {
                $p = $catalog[$it['key']];
                $existingOrderItem = DB::table('order_items')
                    ->where('order_id', $orderId)
                    ->where('product_variant_id', $p['variant_id'])
                    ->first();

                $itemPayload = [
                    'product_name' => $p['name'],
                    'size' => $p['size'],
                    'color' => $p['color'],
                    'price' => $p['unit_price'],
                    'quantity' => $it['quantity'],
                    'updated_at' => $now,
                ];

                if ($existingOrderItem) {
                    DB::table('order_items')->where('id', $existingOrderItem->id)->update($itemPayload);
                    $orderItemId = (int) $existingOrderItem->id;
                } else {
                    $orderItemId = (int) DB::table('order_items')->insertGetId($itemPayload + [
                        'order_id' => $orderId,
                        'product_variant_id' => $p['variant_id'],
                        'created_at' => $createdAt,
                    ]);
                }

                // 6. REVIEWS (4 đánh giá gắn đúng order_item_id của đơn completed)
                if ($it['review'] !== null) {
                    [$rating, $comment] = $it['review'];
                    $existingReview = DB::table('reviews')->where('order_item_id', $orderItemId)->first();
                    $reviewPayload = [
                        'user_id' => $userIds[$o['email']],
                        'product_id' => $p['product_id'],
                        'rating' => $rating,
                        'comment' => $comment,
                        'is_hidden' => false,
                        'updated_at' => $now,
                    ];

                    if ($existingReview) {
                        DB::table('reviews')->where('id', $existingReview->id)->update($reviewPayload);
                    } else {
                        DB::table('reviews')->insert($reviewPayload + [
                            'order_item_id' => $orderItemId,
                            'created_at' => $createdAt->copy()->addDays(2),
                        ]);
                    }
                }
            }

            foreach ($o['payments'] as $pay) {
                $existingPayment = $pay['stripe_session_id'] !== null
                    ? DB::table('payments')->where('stripe_session_id', $pay['stripe_session_id'])->first()
                    : DB::table('payments')->where('order_id', $orderId)->whereNull('stripe_session_id')->first();

                $paymentPayload = [
                    'order_id' => $orderId,
                    'payment_intent_id' => $pay['payment_intent_id'],
                    'amount' => $total,
                    'status' => $pay['status'],
                    'paid_at' => $pay['paid'] ? $createdAt->copy()->addHours(1) : null,
                    'updated_at' => $now,
                ];

                if ($existingPayment) {
                    DB::table('payments')->where('id', $existingPayment->id)->update($paymentPayload);
                } else {
                    DB::table('payments')->insert($paymentPayload + [
                        'stripe_session_id' => $pay['stripe_session_id'],
                        'created_at' => $createdAt,
                    ]);
                }
            }
        }

        // 7. STRIPE EVENTS (3 webhook mẫu)
        $eventsSeed = [
            ['event_id' => 'evt_demo_checkout_completed_01', 'type' => 'checkout.session.completed'],
            ['event_id' => 'evt_demo_payment_failed_01', 'type' => 'payment_intent.payment_failed'],
            ['event_id' => 'evt_demo_charge_refunded_01', 'type' => 'charge.refunded'],
        ];

        foreach ($eventsSeed as $e) {
            $existing = DB::table('stripe_events')->where('event_id', $e['event_id'])->first();
            if ($existing) {
                DB::table('stripe_events')->where('id', $existing->id)->update([
                    'type' => $e['type'],
                    'updated_at' => $now,
                ]);
            } else {
                DB::table('stripe_events')->insert([
                    'event_id' => $e['event_id'],
                    'type' => $e['type'],
                    'created_at' => $now,
                    'updated_at' => $now,
                ]);
            }
        }
    }
}
