import {PGlite} from '@electric-sql/pglite';
import fs from 'node:fs';
import assert from 'node:assert/strict';
const db = new PGlite();
await db.exec("create role anon;create role authenticated;create role service_role bypassrls;");
await db.exec(fs.readFileSync(new URL('../chaos-server/security-economy.sql',import.meta.url),'utf8'));
for(const role of ['anon','authenticated']) {
 await db.exec('set role '+role);
 await assert.rejects(db.query("select public.cc_profile_open($1,true)",['a'.repeat(64)]));
 await assert.rejects(db.query("select * from public.cc_secure_profiles"));
 await db.exec('reset role');
}
await db.exec('set role service_role');
const token='a'.repeat(64);
const p=await db.query("select public.cc_profile_open($1,true) profile",[token]);
assert.equal(p.rows[0].profile.coins,0);
await assert.rejects(db.query("select public.cc_profile_purchase($1,1)",[token]));
for(let i=0;i<3;i++) {
 const match='00000000-0000-4000-8000-00000000000'+i;
 const q="select public.cc_profile_award($1,$2,220,300,true,1,2,1) profile";
 await db.query(q,[token,match]);await db.query(q,[token,match]);
}
const q=await db.query("select public.cc_profile_purchase($1,1) profile",[token]);assert.equal(q.rows[0].profile.coins,60);assert.equal(q.rows[0].profile.matches,3);assert.deepEqual(q.rows[0].profile.owned,[0,1]);
const repeat=await db.query("select public.cc_profile_purchase($1,1) profile",[token]);assert.equal(repeat.rows[0].profile.coins,60);
await db.close();console.log('PASS schema, public role denial, insufficient funds, unique reward, purchase and repeat purchase');
