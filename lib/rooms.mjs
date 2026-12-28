import { randomBytes } from 'node:crypto';
const ttl = 1800;
const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const code = () => [...randomBytes(12)].map(b => alphabet[b % alphabet.length]).join('');
const secret = () => randomBytes(32).toString('hex');
const memory = new Map();
const lua = `
local key=KEYS[1]
local p=cjson.decode(ARGV[1])
local raw=redis.call('GET',key)
local r=raw and cjson.decode(raw) or nil
local function out(x) return cjson.encode(x) end
if p.action=='create' then
 if r then return out({error='collision'}) end
 r={host=p.token,offer=p.sdp}
elseif not r then return out({error='expired'})
elseif p.action=='join' then
 if r.guest then return out({error='occupied'}) end
 r.guest=p.token
elseif p.action=='answer' then
 if r.guest~=p.token then return out({error='denied'}) end
 if r.answer then return out({error='answered'}) end
 r.answer=p.sdp
elseif p.action=='read' then
 if r.host==p.token then return out({answer=r.answer or false}) end
 if r.guest==p.token then return out({offer=r.offer}) end
 return out({error='denied'})
elseif p.action=='close' then
 if r.host~=p.token and r.guest~=p.token then return out({error='denied'}) end
 redis.call('DEL',key)
 return out({ok=true})
else return out({error='invalid'}) end
redis.call('SET',key,cjson.encode(r),'EX',1800)
if p.action=='join' then return out({offer=r.offer}) end
return out({ok=true})
`;
async function execute(key,p){
 const url=process.env.UPSTASH_REDIS_REST_URL, token=process.env.UPSTASH_REDIS_REST_TOKEN;
 if(url && token){
  const res=await fetch(url,{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify(['EVAL',lua,1,'directdrop:'+key,JSON.stringify(p)])});
  if(!res.ok) throw Error('Redis unavailable');
  const data=await res.json(); if(data.error) throw Error(data.error);
  return JSON.parse(data.result);
 }
 if(process.env.VERCEL || process.env.NODE_ENV==='production') throw Error('Redis is not configured');
 const now=Date.now();
 for(const [k,v] of memory) if(v.expires<now) memory.delete(k);
 let r=memory.get(key);
 if(p.action==='create'){
  if(r) return {error:'collision'};
  if(memory.size>=1000) return {error:'busy'};
  r={host:p.token,offer:p.sdp};
 }else if(!r) return {error:'expired'};
 else if(p.action==='join'){if(r.guest)return {error:'occupied'};r.guest=p.token;}
 else if(p.action==='answer'){if(r.guest!==p.token)return {error:'denied'};if(r.answer)return {error:'answered'};r.answer=p.sdp;}
 else if(p.action==='read'){if(r.host===p.token)return {answer:r.answer||false};if(r.guest===p.token)return {offer:r.offer};return {error:'denied'};}
 else if(p.action==='close'){if(r.host!==p.token&&r.guest!==p.token)return {error:'denied'};memory.delete(key);return {ok:true};}
 else return {error:'invalid'};
 r.expires=now+ttl*1000;memory.set(key,r);
 return p.action==='join'?{offer:r.offer}:{ok:true};
}
export async function room(body){
 if(!body || typeof body!=='object')return [400,{error:'invalid'}];
 const {action,sdp}=body;
 if(!['create','join','answer','read','close'].includes(action))return [400,{error:'invalid'}];
 if(['create','answer'].includes(action) && (typeof sdp!=='string'||!sdp.startsWith('v=0')||sdp.length>60000))return [400,{error:'invalid SDP'}];
 const key=action==='create'?code():String(body.code||'').toUpperCase().replace(/[- ]/g,'');
 if(!/^[A-HJ-NP-Z2-9]{12}$/.test(key))return [400,{error:'invalid code'}];
 const token=['create','join'].includes(action)?secret():body.token;
 if(typeof token!=='string'||!/^[a-f0-9]{64}$/.test(token))return [400,{error:'invalid token'}];
 const result=await execute(key,{action,token,sdp});
 return result.error?[result.error==='expired'?404:409,result]:[200,{...result,...(['create','join'].includes(action)?{code:key,token}:{})}];
}
