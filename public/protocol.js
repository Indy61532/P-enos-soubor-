export const CHUNK=16*1024;
export const WINDOW=4*1024*1024;
export const BUFFER_LIMIT=512*1024;
export function validOffer(m){
 return typeof m.id==='string' && /^[a-f0-9-]{36}$/.test(m.id) && typeof m.name==='string' && m.name.length>0 && m.name.length<=255 && Number.isSafeInteger(m.size) && m.size>=0;
}
export function formatBytes(n){
 if(!Number.isFinite(n))return '—';
 if(n===0)return '0 B';
 const units=['B','KB','MB','GB','TB','PB'];const i=Math.min(Math.floor(Math.log(Math.abs(n))/Math.log(1000)),5);
 return (n/1000**i).toLocaleString('cs-CZ',{maximumFractionDigits:i===0?0:1})+' '+units[i];
}
