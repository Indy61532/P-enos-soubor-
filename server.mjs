import http from 'node:http';
import {readFile} from 'node:fs/promises';
import {room} from './lib/rooms.mjs';
const types={'/':['index.html','text/html; charset=utf-8'],'/index.html':['index.html','text/html; charset=utf-8'],'/style.css':['style.css','text/css'],'/app.js':['app.js','text/javascript'],'/protocol.js':['protocol.js','text/javascript']};
http.createServer(async(req,res)=>{
 const path=new URL(req.url,'http://localhost').pathname;
 try{
  if(path==='/api/room'&&req.method==='POST'){
   let body=''; for await(const chunk of req){body+=chunk;if(body.length>70000){res.writeHead(413);return res.end();}}
   const [status,data]=await room(JSON.parse(body));res.writeHead(status,{'Content-Type':'application/json','Cache-Control':'no-store'});return res.end(JSON.stringify(data));
  }
  if(req.method!=='GET'||!types[path]){res.writeHead(404);return res.end();}
  const [file,type]=types[path];res.writeHead(200,{'Content-Type':type});res.end(await readFile(new URL('./public/'+file,import.meta.url)));
 }catch(e){res.writeHead(500,{'Content-Type':'application/json'});res.end(JSON.stringify({error:e.message}));}
}).listen(Number(process.env.PORT||3000),'127.0.0.1',()=>console.log('DirectDrop: http://localhost:'+(process.env.PORT||3000)));
