import {CHUNK,WINDOW,BUFFER_LIMIT,validOffer,formatBytes as fmt} from './protocol.js';
const $=id=>document.getElementById(id);
let pc,dc,room,session=0,active=null,pending=null,connected=false,receiveQueue=Promise.resolve();
const errors={expired:'Místnost vypršela nebo byla ukončena.',occupied:'Místnost je již obsazená.',denied:'Přístup odepřen.','invalid code':'Neplatný kód místnosti.'};
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
function notice(message=''){ $('notice').textContent=message;$('notice').hidden=!message; }
function status(value,online=false){$('status').innerHTML='<i></i>';$('status').append(document.createTextNode(' '+value));$('status').classList.toggle('online',online);}
function updateDrop(){const enabled=connected&&!active&&!pending;$('drop').classList.toggle('disabled',!enabled);$('drop').setAttribute('aria-disabled',String(!enabled));$('file-hint').textContent=enabled?'Soubor se nenačítá celý do paměti.':connected?'Přenos právě probíhá.':'Nejdřív se připoj k místnosti.';}
function busy(value){$('create').disabled=value;$('join').disabled=value;}
async function api(action,extra={}){const res=await fetch('/api/room',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action,...extra})});const data=await res.json();if(!res.ok)throw Error(errors[data.error]||data.error||'Signalizace nedostupná.');return data;}
const credentials=()=>({code:room?.code,token:room?.token});
function showRoom(code,hint){$('setup').hidden=true;$('room').hidden=false;$('room-code').textContent=code.match(/.{4}/g).join('-');$('room-hint').textContent=hint;}
function send(m){if(dc?.readyState!=='open')throw Error('Spojení bylo přerušeno.');dc.send(JSON.stringify(m));}
function makePeer(id){
 pc=new RTCPeerConnection({iceServers:[{urls:'stun:stun.l.google.com:19302'}]});
 pc.ondatachannel=e=>{if(id===session)bindChannel(e.channel,id);};
 pc.onconnectionstatechange=()=>{
  if(id!==session)return;
  if(pc.connectionState==='failed'||pc.connectionState==='closed')disconnect('Přímé spojení selhalo. Zkus jiné připojení nebo síť.',true);
  else if(pc.connectionState==='disconnected'){status('Nestabilní');}
  else if(pc.connectionState==='connected'&&connected){status('Připojeno',true);}
 };
 return pc;
}
async function gather(peer){
 if(peer.iceGatheringState==='complete')return;
 await new Promise(resolve=>{let timer;const done=()=>{clearTimeout(timer);peer.removeEventListener('icegatheringstatechange',check);resolve();};const check=()=>{if(peer.iceGatheringState==='complete')done();};peer.addEventListener('icegatheringstatechange',check);timer=setTimeout(done,15000);check();});
}
function bindChannel(channel,id){
 dc=channel;dc.binaryType='arraybuffer';
 dc.onopen=()=>{if(id!==session)return;connected=true;status('Připojeno',true);$('room-hint').textContent='Druhý počítač je připojen. Můžete posílat soubory oběma směry.';notice();updateDrop();};
 dc.onclose=()=>{if(id===session)disconnect('Druhé zařízení se odpojilo.',true);};
 dc.onerror=()=>{if(id===session)disconnect('Datový kanál selhal.',true);};
 dc.onmessage=e=>{
  if(id!==session)return;
  receiveQueue=receiveQueue.then(()=>id===session?receive(e.data):undefined).catch(err=>{
   if(id!==session)return;
   if(active)fail(active,err.message,true);else notice(err.message);
  });
 };
}
async function create(){
 if(pc)return;
 const id=++session;notice();busy(true);status('Připravuji');
 try{
  const peer=makePeer(id);bindChannel(peer.createDataChannel('directdrop',{ordered:true}),id);
  await peer.setLocalDescription(await peer.createOffer());await gather(peer);
  if(id!==session)return;
  const result=await api('create',{sdp:peer.localDescription.sdp});
  if(id!==session){api('close',{code:result.code,token:result.token}).catch(()=>{});return;}
  room=result;showRoom(result.code,'Sdílej tento kód s druhým počítačem.');status('Čekám');
  while(id===session&&!connected){
   const data=await api('read',credentials());
   if(id!==session)return;
   if(data.answer){await peer.setRemoteDescription({type:'answer',sdp:data.answer});$('room-hint').textContent='Navazuji přímé spojení…';connectionDeadline(id);break;}
   await sleep(2000);
  }
 }catch(e){if(id===session)disconnect(e.message,true);}
}
function connectionDeadline(id){setTimeout(()=>{if(id===session&&!connected)disconnect('Přímé spojení se nepodařilo. Tato verze nemá TURN relay.',true);},35000);}
async function join(){
 if(pc)return;
 const code=$('code').value.toUpperCase().replace(/[- ]/g,'');
 if(!/^[A-HJ-NP-Z2-9]{12}$/.test(code)){notice('Zadej platný dvanáctimístný kód.');return;}
 const id=++session;busy(true);notice();status('Připojuji');
 try{
  const result=await api('join',{code});if(id!==session){api('close',{code:result.code,token:result.token}).catch(()=>{});return;}room=result;showRoom(result.code,'Navazuji přímé spojení…');
  const peer=makePeer(id);await peer.setRemoteDescription({type:'offer',sdp:result.offer});await peer.setLocalDescription(await peer.createAnswer());await gather(peer);
  if(id!==session)return;
  await api('answer',{...credentials(),sdp:peer.localDescription.sdp});connectionDeadline(id);
 }catch(e){if(id===session)disconnect(e.message,true);}
}
function disconnect(message='',closeRoom=true){
 const old=room;++session;connected=false;room=null;receiveQueue=Promise.resolve();
 if(active)fail(active,'Spojení ukončeno.',false);
 pending=null;$('incoming').hidden=true;
 const channel=dc,peer=pc;dc=null;pc=null;channel?.close();peer?.close();
 if(closeRoom&&old)api('close',{code:old.code,token:old.token}).catch(()=>{});
 $('room').hidden=true;$('setup').hidden=false;busy(false);status('Odpojeno');updateDrop();notice(message);
}
function startProgress(t,label){$('progress').hidden=false;$('filename').textContent=t.name;$('cancel').hidden=false;t.started=performance.now();progress(t,0,label);updateDrop();}
function progress(t,bytes,label){const percent=t.size?Math.min(100,bytes/t.size*100):(label.includes('Dokončeno')?100:0);$('percent').textContent=percent.toFixed(percent===100?0:1)+' %';$('fill').style.width=percent+'%';$('bytes').textContent=fmt(bytes)+' / '+fmt(t.size);const rate=bytes/Math.max(.5,(performance.now()-t.started)/1000);$('speed').textContent=bytes?fmt(rate)+'/s':'—';$('eta').textContent=rate&&bytes<t.size?Math.ceil((t.size-bytes)/rate)+' s zbývá':'—';$('transfer-status').textContent=label;}
function record(t,label){const item=document.createElement('div');item.className='history-item';const name=document.createElement('strong');name.textContent=(t.role==='send'?'↑ ':'↓ ')+t.name;const info=document.createElement('span');info.textContent=fmt(t.size)+' · '+label;item.append(name,info);$('history').querySelector('.empty')?.remove();$('history').prepend(item);}
function finish(t){if(active!==t)return;progress(t,t.size,'Dokončeno ✓');$('cancel').hidden=true;record(t,'Dokončeno');active=null;updateDrop();}
function fail(t,label,notify){
 if(active!==t)return;
 t.cancelled=true;active=null;
 if(notify){try{send({type:'cancel',id:t.id});}catch{}}
 if(t.writer){const writer=t.writer;t.writer=null;writer.abort().catch(()=>{});}
 $('transfer-status').textContent=label;$('cancel').hidden=true;record(t,'Nedokončeno');updateDrop();
}
function chooseFile(file){
 if(!file||!connected||active||pending)return;
 const t={role:'send',id:crypto.randomUUID(),name:file.name,size:file.size,file,acked:0,sent:0,phase:'offered'};
 if(!validOffer(t)){notice('Neplatný soubor.');return;}
 active=t;startProgress(t,'Čekám na potvrzení příjemce…');
 try{send({type:'offer',id:t.id,name:t.name,size:t.size});}catch(e){fail(t,e.message,false);}
}
async function pump(t){
 try{
  while(t.sent<t.size){
   if(active!==t||t.cancelled)return;
   if(dc?.readyState!=='open')throw Error('Spojení přerušeno.');
   const end=Math.min(t.sent+CHUNK,t.size);
   if(end-t.acked>WINDOW||dc.bufferedAmount>BUFFER_LIMIT){await sleep(12);continue;}
   const bytes=await t.file.slice(t.sent,end).arrayBuffer();
   if(active!==t||t.cancelled)return;
   dc.send(bytes);t.sent=end;
  }
  while(active===t&&t.acked<t.size){if(dc?.readyState!=='open')throw Error('Spojení přerušeno.');await sleep(25);}
  if(active!==t)return;t.phase='ending';send({type:'end',id:t.id});progress(t,t.acked,'Ověřuji uložení u příjemce…');
 }catch(e){fail(t,e.message,true);}
}
async function accept(){
 if(!pending||active)return;
 const offer=pending;
 if(typeof window.showSaveFilePicker!=='function'){notice('Pro přímé ukládání na disk použij Chrome nebo Edge (HTTPS nebo localhost).');return;}
 $('accept').disabled=true;$('reject').disabled=true;
 let writer;
 try{
  const handle=await window.showSaveFilePicker({suggestedName:offer.name.replace(/[\\/:*?"<>|]/g,'_')});
  if(pending!==offer||!connected)return;
  writer=await handle.createWritable();
  if(pending!==offer||!connected){await writer.abort();return;}
  pending=null;$('incoming').hidden=true;notice();
  const t={...offer,role:'receive',received:0,lastAck:0,writer};active=t;startProgress(t,'Přijímám soubor…');send({type:'accept',id:t.id});
 }catch(e){
  if(writer&&active?.writer!==writer)await writer.abort().catch(()=>{});
  if(active?.id===offer.id)fail(active,e.message,true);
  else if(e.name!=='AbortError')notice('Uložení selhalo: '+e.message);
 }finally{$('accept').disabled=false;$('reject').disabled=false;}
}
async function receive(data){
 if(typeof data!=='string'){
  const t=active;if(!t||t.role!=='receive'||!(data instanceof ArrayBuffer))return;
  if(!data.byteLength||data.byteLength>CHUNK||t.received+data.byteLength>t.size)throw Error('Neplatná velikost dat.');
  await t.writer.write(data);
  if(active!==t)return;
  t.received+=data.byteLength;
  if(t.received-t.lastAck>=1024*1024||t.received===t.size){t.lastAck=t.received;send({type:'ack',id:t.id,bytes:t.received});progress(t,t.received,'Přijímám soubor…');}
  return;
 }
 let m;try{m=JSON.parse(data);}catch{return;}
 if(!m||typeof m!=='object')return;
 if(m.type==='offer'){
  if(!validOffer(m))return;
  if(active||pending){send({type:'reject',id:m.id,reason:'Zařízení je zaneprázdněné.'});return;}
  pending=m;$('incoming-name').textContent=m.name;$('incoming-size').textContent=fmt(m.size);$('incoming').hidden=false;updateDrop();return;
 }
 if(m.type==='cancel'&&pending?.id===m.id){pending=null;$('incoming').hidden=true;updateDrop();return;}
 const t=active;if(!t||t.id!==m.id)return;
 if(m.type==='cancel'||m.type==='reject'){fail(t,m.type==='reject'?'Příjemce odmítl soubor.':'Přenos zrušen druhým zařízením.',false);return;}
 if(t.role==='send'){
  if(m.type==='accept'&&t.phase==='offered'){t.phase='sending';t.started=performance.now();progress(t,0,'Odesílám soubor…');void pump(t);}
  if(m.type==='ack'&&t.phase==='sending'&&Number.isSafeInteger(m.bytes)&&m.bytes>=t.acked&&m.bytes<=t.sent){t.acked=m.bytes;progress(t,t.acked,'Odesílám soubor…');}
  if(m.type==='done'&&t.phase==='ending'&&m.bytes===t.size)finish(t);
 }else if(m.type==='end'){
  if(t.received!==t.size){fail(t,'Velikost souboru nesouhlasí.',true);return;}
  const writer=t.writer;await writer.close();t.writer=null;
  if(active!==t)return;send({type:'done',id:t.id,bytes:t.received});finish(t);
 }
}
$('create').onclick=create;$('join').onclick=join;$('code').onkeydown=e=>{if(e.key==='Enter')join();};
$('copy').onclick=async()=>{try{await navigator.clipboard.writeText(room.code);$('copy').textContent='Zkopírováno';setTimeout(()=>$('copy').textContent='Kopírovat',1500);}catch{notice('Kód zkopíruj ručně.');}};
$('leave').onclick=()=>disconnect();$('drop').onclick=()=>{if(connected&&!active&&!pending)$('file').click();};
$('drop').onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();$('drop').click();}};
$('drop').ondragover=e=>{e.preventDefault();if(connected&&!active&&!pending)$('drop').classList.add('drag');};
$('drop').ondragleave=()=>$('drop').classList.remove('drag');
$('drop').ondrop=e=>{e.preventDefault();$('drop').classList.remove('drag');chooseFile(e.dataTransfer.files[0]);};
$('file').onchange=e=>{chooseFile(e.target.files[0]);e.target.value='';};
$('accept').onclick=accept;$('reject').onclick=()=>{if(pending){try{send({type:'reject',id:pending.id});}catch{}pending=null;$('incoming').hidden=true;updateDrop();}};
$('cancel').onclick=()=>{if(active)fail(active,'Přenos zrušen.',true);};
$('clear').onclick=()=>{$('history').innerHTML='<p class="empty">Zatím žádné přenosy.</p>';};
window.addEventListener('beforeunload',event=>{if(active){event.preventDefault();event.returnValue='';}});
updateDrop();
