import {room} from '../lib/rooms.mjs';
export default async function handler(req,res){
 res.setHeader('Cache-Control','no-store');
 if(req.method!=='POST')return res.status(405).json({error:'method'});
 try{
  const body=typeof req.body==='string'?JSON.parse(req.body):req.body;
  if(JSON.stringify(body||{}).length>70000)return res.status(413).json({error:'too large'});
  const [status,data]=await room(body);return res.status(status).json(data);
 }catch(e){console.error(e.message);return res.status(503).json({error:'Signalizace nedostupná. Zkontrolujte konfiguraci Redis.'});}
}
