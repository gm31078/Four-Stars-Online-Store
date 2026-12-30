# Four Stars Online Store & ERP — REST API Documentation

All endpoints are served under `/api/*`. Protected endpoints require an `Authorization: Bearer <token>` header returned by `/api/auth/login`, `/api/auth/register`, or `/api/auth/setup-admin`.

## Authentication & Setup
- `GET /api/auth/setup-status` — Returns whether a Super Admin has been claimed and if `ADMIN_SETUP_PASSWORD` is configured.
- `POST /api/auth/setup-admin` — One-time first-run Super Admin bootstrap route. Locks permanently once claimed.
- `POST /api/auth/register` — Public customer registration (`Customer` role only).
- `POST /api/auth/login` — Rate-limited credential login returning a signed Bearer token.
- `GET /api/auth/me` — Returns current user, linked customer profile, and wishlist.
- `PATCH /api/auth/profile` — Updates customer name, BD phone, and shipping address.

## Storefront (Public)
- `GET /api/storefront/catalog?q=&category=&sort=&maxPrice=` — Returns active non-archived products (purchase costs stripped), categories, and safe public store settings.
- `GET /api/products/:id/reviews` — Lists product reviews.
- `POST /api/products/:id/reviews` — Submits a customer review and recalculates product rating.
- `GET /api/orders/track?orderNumber=&phone=` — Privacy-checked order tracking requiring matching order number and BD phone.
- `POST /api/orders` — Atomic order placement with `idempotencyKey` duplicate protection and stock reservation. Unpaid COD orders are never counted as collected cash.
- `POST /api/wishlist/toggle` *(auth)* — Adds/removes a product from the user's wishlist.
- `GET /api/my/orders` *(auth)* — Lists authenticated customer's order history.

## Admin ERP (RBAC Protected)
- `GET /api/admin/dashboard?range=today|7d|30d|365d|all` — KPI metrics, 14-day sales/collections/expenses series, low-stock alerts, recent orders, and audit logs.
- `GET /api/admin/products` / `POST /api/admin/products` / `PATCH /api/admin/products/:id` — Product catalog management & opening stock valuation.
- `GET /api/admin/orders` / `PATCH /api/admin/orders/:id/status` — Status workflow enforcing stock reservation → deduction + automatic balanced Revenue/COGS journal postings, or reversal upon cancellation.
- `POST /api/admin/orders/:id/payments` — Collects customer payment (duplicate `transactionRef` rejected), settles Receivable (`1100`) or Customer Advance (`2200`).
- `POST /api/admin/orders/:id/returns` — Partial/full return with optional restocking and balanced contra-revenue / COGS reversal entry.
- `GET /api/admin/inventory` / `POST /api/admin/inventory/adjust` / `POST /api/admin/purchases` / `POST /api/admin/suppliers`
- `GET /api/admin/accounting` — Returns Chart of Accounts, Journal Entries, Expenses, Trial Balance, Profit & Loss, Balance Sheet, and Cashbook.
- `POST /api/admin/accounting/journals` — Posts balanced manual journal entry (rejects unbalanced lines).
- `POST /api/admin/accounting/journals/:id/reverse` — Immutably reverses a posted entry.
- `POST /api/admin/accounting/expenses` / `POST /api/admin/accounting/transfer`
- `GET /api/admin/users` / `POST /api/admin/users` — RBAC user management, login history, and audit logs.
- `GET /api/admin/settings` / `PATCH /api/admin/settings`
- `GET /api/admin/backup` *(Super Admin only)* — Downloads sanitized JSON backup excluding password hashes.
