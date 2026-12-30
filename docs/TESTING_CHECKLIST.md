# Four Stars ERP — Verification & Testing Checklist

## Storefront & Localization
- [ ] Bilingual toggle switches smoothly between English (`EN`) and Bengali (`বাংলা`).
- [ ] Currency displays in Bangladeshi Taka (`৳`) with tabular alignment.
- [ ] Dates display in `DD-MM-YYYY` (`Asia/Dhaka` timezone).
- [ ] Checkout rejects invalid Bangladesh phone numbers (accepts `01[3-9]XXXXXXXX`).
- [ ] Order tracking requires matching Order Number and phone number.
- [ ] Mobile bottom navigation and responsive layout work on phone, tablet, and desktop.
- [ ] PWA manifest, icons, and install button are present.

## Inventory & Orders
- [ ] Placing an order reserves stock without prematurely reducing ledger inventory.
- [ ] Duplicate checkout submission with same `idempotencyKey` does not create duplicate orders.
- [ ] Confirming an order atomically deducts stock and posts Revenue + COGS journal entries.
- [ ] Cancelling a confirmed order restocks inventory and posts balanced reversal entries.
- [ ] Partial returns accurately update `returnedQty`, optional restock, and contra-revenue entries.

## Double-Entry Accounting & Security
- [ ] Unpaid COD orders remain in Accounts Receivable (`1100`), never counted as Cash (`1010`).
- [ ] Recording a customer payment rejects overpayment and duplicate `transactionRef`.
- [ ] Trial Balance always satisfies `SUM(Debit) = SUM(Credit)`.
- [ ] Balance Sheet always satisfies `Assets = Liabilities + Equity`.
- [ ] Posted journal entries cannot be deleted—only reversed.
- [ ] First-run Super Admin claim form locks once initialized.
- [ ] CSV exports sanitize formula characters and include UTF-8 BOM for Bengali.
