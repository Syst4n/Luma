import test from 'node:test';import assert from 'node:assert/strict';
import {BulbManager} from '../src/bulbs.mjs';
const devices=[{id:'bed',name:'Bed',ip:'10.1.0.20'},{id:'desk',name:'Desk',ip:'10.1.0.21'}];
// A pair of simulated bulbs that report their real power state; `drop` makes a bulb miss writes, `fail` breaks the socket.
function bulbs({drop={},fail={}}={}){
 const on={'10.1.0.20':true,'10.1.0.21':true},log=[];
 const send=async(ip,bytes,options={})=>{
  log.push({ip,hex:bytes.toString('hex'),fresh:!!options.fresh,reply:!!options.reply});
  if(options.reply)return {latencyMs:1,state:{power:on[ip],deviceType:53,stateVersion:10,mode:'white',brightness:60,temperature:2700,hue:0,saturation:100,rgb:[0,0,0],warm:153,cool:0}};
  if(fail[ip]>0){fail[ip]--;throw Error('Write timed out');}
  if(drop[ip]>0){drop[ip]--;return {latencyMs:1};}
  if(bytes[0]===0x71)on[ip]=bytes[1]===0x23;
  return {latencyMs:1};
 };
 return {on,log,send};
}
const settle=manager=>new Promise(resolve=>{const check=()=>[...manager.devices.values()].every(d=>!d.verifying&&!d.busy&&!d.queued)?resolve():setTimeout(check,5);setTimeout(check,5);});

test('a bulb that misses "all off" is read back and turned off on a retry',async()=>{
 const fake=bulbs({drop:{'10.1.0.21':1}});
 const manager=new BulbManager({devices,send:fake.send,confirmDelays:[1,1,1]});
 await manager.control('all',{power:false});await settle(manager);
 assert.deepEqual(fake.on,{'10.1.0.20':false,'10.1.0.21':false});
 const desk=manager.snapshot().find(d=>d.id==='desk');assert.equal(desk.verification,'confirmed');assert.equal(desk.power,false);
 assert(fake.log.some(e=>e.ip==='10.1.0.21'&&e.hex==='71240fa4'&&e.fresh),'resend uses a fresh connection');
 assert.equal(fake.log.filter(e=>e.ip==='10.1.0.20'&&!e.reply).length,1,'a bulb that obeyed gets one command');
});

test('a write on a dead socket is retried at once on a fresh one',async()=>{
 const fake=bulbs({fail:{'10.1.0.20':1}});
 const manager=new BulbManager({devices,send:fake.send,confirmDelays:[1,1,1]});
 const results=await manager.control('all',{power:false});
 assert.equal(results.length,2);assert.equal(fake.on['10.1.0.20'],false);
 assert(fake.log.some(e=>e.ip==='10.1.0.20'&&!e.reply&&e.fresh));
 await settle(manager);
});

test('a bulb that never obeys is reported after bounded retries',async()=>{
 const fake=bulbs({drop:{'10.1.0.21':99}});
 const manager=new BulbManager({devices,send:fake.send,confirmDelays:[1,1,1]});
 await manager.control('desk',{power:false});await settle(manager);
 const desk=manager.snapshot().find(d=>d.id==='desk');
 assert.equal(desk.verification,'not-applied');assert.match(desk.error,/did not confirm/);
 assert.equal(fake.log.filter(e=>e.ip==='10.1.0.21'&&!e.reply).length,3,'first send plus two resends');
});

test('a newer command takes over from an older check',async()=>{
 const fake=bulbs({drop:{'10.1.0.20':1}});
 const manager=new BulbManager({devices,send:fake.send,confirmDelays:[30,1,1]});
 await manager.control('bed',{power:false});
 await manager.control('bed',{power:true});await settle(manager);
 assert.equal(fake.on['10.1.0.20'],true);
 assert.equal(fake.log.filter(e=>e.ip==='10.1.0.20'&&e.hex==='71240fa4').length,1,'the old "off" is not resent over the new "on"');
});
