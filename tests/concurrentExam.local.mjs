// Independent React student clients, mocked Firestore. Never contacts live services.
import {fork} from 'node:child_process';
import assert from 'node:assert/strict';
const count=Number(process.argv[2]||12);
assert(Number.isInteger(count)&&count>0&&count<=32);
const ready=new Set(),done=new Set(),clients=[];
let started,failed=false;
const timeout=setTimeout(()=>{console.error('Barrier timed out');stop()},90000);
function stop(){failed=true;for(const c of clients)if(c.exitCode===null)c.kill()}
const jobs=Array.from({length:count},(_,i)=>new Promise(resolve=>{
  const id='test-student-'+i;
  const c=fork('tests/studioApp.local.mjs',[],{silent:true,env:{...process.env,TEST_STUDENT:id,GOMAXPROCS:'2'}});
  clients.push(c);
  c.stdout.resume();
  c.stderr.on('data',s=>process.stderr.write(s));
  c.on('message',m=>{
    if(m.ready===id)ready.add(id);
    if(!started&&ready.size===count){
      started=Date.now();
      for(const client of clients)client.send('online');
    }
    if(m.done===id)done.add(id);
  });
  c.on('exit',code=>{if(code!==0&&!failed)stop();resolve()});
}));
await Promise.all(jobs);
clearTimeout(timeout);
console.log({count,ready:ready.size,done:done.size,ms:Date.now()-started});
assert(!failed&&done.size===count);
