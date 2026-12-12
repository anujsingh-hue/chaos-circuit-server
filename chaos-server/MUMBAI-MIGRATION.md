# Mumbai hosting experiment — 2026-12-13 IST

Experimental only. Do not deploy this branch as the production game server.

- Existing engine reused unchanged, 52 engine combinations passed in a deployed diagnostic.
- Mumbai (bom1) health check returned HTTP 200; two independent real WebSocket clients reached Mumbai, but different function instances. The end-to-end match test stopped at this failure. No completed multiplayer or reconnect verification.
- Deployment: dpl_ATiWc4oRaChC2TSUSbnHptDW2cEF (chaos-circuit-mumbai).
- Adapter adds per-instance identity, resume tokens, a 15-second disconnect grace, 230-second connection rotation notice, 120/180-second match configuration and Vercel-compatible HTTP server export. Same-instance only. Reconnect behavior was not verified by the failed end-to-end test. Existing client does not implement the new resume protocol.
- Vercel Functions do not guarantee room affinity; a room authority must be shared through a suitably provisioned broker and durable checkpointing before this architecture is production-ready. Supabase Free realtime limits (100 events/second, 2 million per month) make high-rate simulation relay unsuitable at scale.
- Recommended path: deploy the unchanged production chaos-server/server.cjs to a persistent Node.js host in Mumbai, with the existing engine and package. Use branch chaos-circuit, working directory chaos-server, npm install and npm start, then verify /health and two external WebSocket clients before changing frontend URL. No new hosting account or paid resources were authorized/created.
- Live Vercel frontend and Render backend remain unchanged.

To reconstruct the experiment: create an isolated Vercel project in bom1, include engine.cjs and mumbai.experimental.cjs under lib/, export require("../lib/mumbai.experimental.cjs").server from api/ws.js, configure Fluid Compute and maxDuration 300 seconds. Do not enable for real users until cross-instance and full match lifecycle tests pass.
