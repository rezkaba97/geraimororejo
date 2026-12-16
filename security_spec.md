# Security Specification — KDKMP Kalurahan Mororejo

## 1. Data Invariants
1. **Product Integrity**: Every product document at `/products/{productId}` must strictly contain only the declared schema keys (`id`, `name`, `category`, `unit`, `price`, `stock`, `soldCount`, `isPriority`, `displayOrder`, `imageUrl`, `imageFrame`, `createdAt`, `updatedAt`), with non-negative integer `price`, `stock`, `soldCount`, bounded `displayOrder` (`0..1000000`), boolean `isPriority`, bounded string lengths, and server-validated timestamps (`request.time`).
2. **Checkout Stock Decrement Only**: Public shoppers (unauthenticated) may read the public catalog (`/products` and `/settings/store`) and may ONLY update `/products/{productId}` to strictly decrement `stock` (`incoming.stock < existing.stock && incoming.stock >= 0`) and increment `soldCount`, while leaving `name`, `price`, `category`, `unit`, `isPriority`, `displayOrder`, `imageUrl`, `imageFrame`, and `createdAt` unchanged. For `Barang Subsidi`, unauthenticated checkout decrement is strictly limited to `1` unit per transaction (`incoming.stock == existing.stock - 1`).
3. **Admin-Only Catalog, Store Configuration & Sales Ledger**: Creating or deleting products, modifying product prices/details/priority/displayOrder/images, increasing stock, updating `/settings/store` (`deliveryEnabled`, `categories`, `defaultCatalogCategory`, `defaultCatalogSort`, `subsidyCategoryName`, `customCategories`), reading/listing/deleting `/sales/{saleId}`, and reading/writing `/admins/{adminEmail}` are strictly restricted to verified admins (`request.auth.token.email_verified == true` and bootstrapped admin `geraimororejo@gmail.com` or document in `/admins/{email}`).
4. **Atomic WhatsApp Sale Recording with PII Isolation**: Customer names and delivery addresses recorded during WhatsApp checkout (`/sales/{saleId}`) can only be created atomically alongside a real product stock decrement (`getAfter` on `/products/{productId}`), and `/sales` documents can never be read, listed, or modified by non-admins.

## 2. Adversarial "Dirty Dozen" Payloads (Must All Be Rejected)
1. **Shadow Field Injection on Product Create**: Admin creates product with extra `"isDiscounted": true` key -> rejected by `keys().hasOnly(...)`.
2. **Price Tampering by Shopper**: Unauthenticated shopper sends `update` changing `price` from `15000` to `1` alongside `stock` decrement -> rejected by `affectedKeys().hasOnly(['stock', 'updatedAt'])`.
3. **Stock Inflation by Shopper**: Unauthenticated shopper sends `update` increasing `stock` from `5` to `50` -> rejected by `incoming().stock < existing().stock`.
4. **Negative Stock Underflow**: Unauthenticated shopper sends `update` setting `stock: -1` -> rejected by `incoming().stock >= 0`.
5. **Subsidy Bulk Bypass**: Unauthenticated shopper decrements `Barang Subsidi` item by `2` (`stock` `5 -> 3`) -> rejected by `(existing().category != 'Barang Subsidi' || incoming().stock == existing().stock - 1)`.
6. **Spoofed Unverified Admin Email**: Authenticated user with `email: 'geraimororejo@gmail.com'` and `email_verified: false` attempts product write -> rejected by `request.auth.token.email_verified == true`.
7. **Privilege Escalation to `/admins`**: Non-admin signed-in user attempts `create` at `/admins/attacker@example.com` -> rejected by `isAdmin()`.
8. **PII / Admin List Scraping**: Unauthenticated user attempts `list` or `get` on `/admins` -> rejected by `isAdmin()`.
9. **Resource Poisoning via Oversized ID**: Attempt to create `/products/<1500-char-id>` -> rejected by `isValidId(productId)`.
10. **Client Timestamp Forgery**: Attempt to write `createdAt` or `updatedAt` with past/future timestamp instead of `request.time` -> rejected by `== request.time`.
11. **Immortal `createdAt` Mutation**: Admin updates product while changing `createdAt` -> rejected by `incoming().createdAt == existing().createdAt`.
12. **Arbitrary Settings Path Write**: Attempt to write `/settings/otherDoc` -> rejected by `settingId == 'store'`.
