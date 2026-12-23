"use strict";
const {createHash, randomBytes, timingSafeEqual} = require("node:crypto");
const ROOM = /^[A-Z2-9]{6}$/;
const UUID = /^[0-9a-f-]{36}$/i;
const isRecord = v => !!v && typeof v === "object" && !Array.isArray(v);
const finiteAxis = v => typeof v === "number" && Number.isFinite(v) && v >= -1 && v <= 1;
const roomCode = v => typeof v === "string" && ROOM.test(v.trim().toUpperCase()) ? v.trim().toUpperCase() : "";
const validToken = v => typeof v === "string" && UUID.test(v);
const sameToken = (a,b) => validToken(a) && validToken(b) && timingSafeEqual(Buffer.from(a),Buffer.from(b));
const nextSeq = (v,prev=0) => Number.isSafeInteger(v) && v > prev && v - prev <= 4096;
const epochOK = (p,r,m) => !p.secure || (typeof m.match === "string" && m.match === r.matchId);
const input = (m,competitive) => {
  if (!isRecord(m) || !finiteAxis(m.t) || !finiteAxis(m.s)) return null;
  for (const k of ["b","f","d","trap","assist"])
    if (m[k] !== undefined && typeof m[k] !== "boolean") return null;
  return {t:m.t,s:m.s,b:m.b===true,f:m.f===true,d:m.d===true,trap:m.trap===true,assist:!competitive && m.assist===true};
};
const style = v => Number.isInteger(v) && v>=0 && v<4 ? v : 0;
const name = v => typeof v==="string" ? v.replace(/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/g,"").trim().slice(0,16)||"Driver" : "Driver";
const action = v => ["dash","pulse","clock","special"].includes(v);
const digest = v => createHash("sha256").update(v).digest("hex");
const newProfileToken = () => randomBytes(32).toString("hex");
const profileToken = v => typeof v==="string" && /^[0-9a-f]{64}$/.test(v);
module.exports = {isRecord,roomCode,validToken,sameToken,nextSeq,epochOK,input,style,name,action,digest,newProfileToken,profileToken};
