# Backup & Recovery Procedures

## Automated / Manual Backups
1. Sign in to **Four Stars ERP** as **Super Admin**.
2. Open **Users & Roles** and click **Backup JSON** (`GET /api/admin/backup`).
3. Store exported snapshots encrypted in offsite object storage with daily retention.
4. When using managed PostgreSQL / Supabase, enable daily Point-in-Time Recovery (PITR) and verify monthly test restores:
   ```bash
   pg_dump "$DATABASE_URL" --format=custom --file="four_stars_$(date +%F).dump"
   pg_restore --clean --if-exists --dbname="$TARGET_DB_URL" "four_stars_YYYY-MM-DD.dump"
   ```

## Recovery Verification Checklist
- Verify `Trial Balance` displays **Balanced (Debits = Credits)**.
- Verify `Balance Sheet` equation **Assets = Liabilities + Equity**.
- Spot-check stock movement balances against physical warehouse counts.
