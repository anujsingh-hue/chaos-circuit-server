# Security R1 — release gates

The original Vercel deployment source must be preserved; apply frontend-client.patch from its root. The backend is on the isolated authoritative-security-r1 branch. This candidate deliberately is not deployed.

## Validation
- npm --prefix chaos-server test (46 tests)
- frontend node --test tests/*.test.mjs (15 tests)
- frontend npm run build
- Optional database test: in a temporary checkout, install @electric-sql/pglite@0.6.4 without saving it to the production dependency manifest, then run node security-release/economy-migration.test.mjs. This test denies public roles, rejects unaffordable transactions, verifies repeated reward IDs cannot mint twice, and repeated purchases do not charge twice.

## Production gates
1. Restore authorized Supabase database access. Inspect current public schema, apply the reviewed chaos-server/security-economy.sql migration and verify access via real Data API. Do not import local browser currency or ownership into secure accounts.
2. Configure CC_SUPABASE_URL and CC_SUPABASE_SERVICE_KEY as server-only Render environment variables. Use a protected server credential, never frontend code or Git. Missing credentials disable protected progression; never grant client-derived rewards.
3. Verify live test accounts, account recovery choice, purchases, rematches, reconnect, duplicate reward processing, profile separation and the frontend preview. Then release server and matching frontend; keep rollback available.
4. Limitations: guest token is bearer identity (no account recovery yet), no durable retry queue for a failed end-of-match database write, no strong anti-multibox/collusion or IP-based flood detection. Player-hosted matches cannot provide trusted progression; competitive UI requires dedicated mode. Legacy clients retain compatibility but do not receive protected rewards. Cloaked opponent positions are masked; spectators and public objective data can still reveal information. No promise of complete anti-cheat.
