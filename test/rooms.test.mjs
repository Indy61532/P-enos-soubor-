import {test} from 'node:test';
import assert from 'node:assert/strict';
import {room} from '../lib/rooms.mjs';
import {validOffer,formatBytes,CHUNK,WINDOW} from '../public/protocol.js';
test('room lifecycle, one guest and token access',async()=>{
 const [created,h]=await room({action:'create',sdp:'v=0\r\noffer'});assert.equal(created,200);
 assert.equal(h.code.length,12);assert.equal(h.token.length,64);
 const [joined,g]=await room({action:'join',code:h.code});assert.equal(joined,200);assert.equal(g.offer,'v=0\r\noffer');
 assert.equal((await room({action:'join',code:h.code}))[0],409);
 assert.equal((await room({action:'answer',code:h.code,token:h.token,sdp:'v=0\r\nanswer'}))[0],409);
 assert.equal((await room({action:'answer',code:h.code,token:g.token,sdp:'v=0\r\nanswer'}))[0],200);
 assert.equal((await room({action:'read',code:h.code,token:h.token}))[1].answer,'v=0\r\nanswer');
 assert.equal((await room({action:'read',code:h.code,token:'a'.repeat(64)}))[0],409);
 assert.equal((await room({action:'close',code:h.code,token:g.token}))[0],200);
 assert.equal((await room({action:'read',code:h.code,token:h.token}))[0],404);
});
test('invalid input denied',async()=>{
 assert.equal((await room({action:'create',sdp:'bad'}))[0],400);
 assert.equal((await room({action:'join',code:'x'}))[0],400);
 assert.equal((await room({action:'read',code:'AAAAAAAAAAAA',token:'bad'}))[0],400);
});
test('100GB and 1TB metadata supported without 32-bit limits',()=>{
 const id='12345678-1234-1234-1234-123456789abc';
 for(const size of [0,100e9,1e12])assert.equal(validOffer({id,name:'file.bin',size}),true);
 for(const size of [-1,NaN,Infinity,Number.MAX_SAFE_INTEGER+1])assert.equal(validOffer({id,name:'file.bin',size}),false);
 assert.equal(formatBytes(100e9),'100 GB');assert.equal(formatBytes(1e12),'1 TB');assert.equal(WINDOW%CHUNK,0);
});
