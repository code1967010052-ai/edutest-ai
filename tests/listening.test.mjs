// node --experimental-test-module-mocks --test tests/listening.test.mjs
import {test, mock} from 'node:test';
import assert from 'node:assert/strict';
import {reserveUpload} from '../api/_lib/listeningRate.js';
import {MAX_BYTES, CHUNK_SIZE} from '../api/_lib/drive.js';

function memoryDb() {
  const records = new Map();
  return {
    doc: key => key,
    runTransaction: work => work({
      get: key => ({data: () => records.get(key)}),
      set: (key, data) => records.set(key,data),
    }),
  };
}

test('short bursts are limited, normal uploads continue the same day', async t => {
  t.mock.timers.enable({apis:['Date'], now: 100000});
  const user = {db:memoryDb(), uid:'teacher',unlimited:true};
  for (let i=0;i<10;i++) await reserveUpload(user);
  await assert.rejects(reserveUpload(user), {status:429,retryAfter:5});
  await reserveUpload({...user, uid:'other'});
  for (let i=0;i<50;i++) {
    t.mock.timers.tick(5000);
    await reserveUpload(user);
  }
});

test('system burst control refills independently', async t => {
  t.mock.timers.enable({apis:['Date'], now: 100000});
  const db = memoryDb();
  for (let i=0;i<120;i++) await reserveUpload({db,uid:String(i)});
  await assert.rejects(reserveUpload({db,uid:'next'}), {status:429});
  t.mock.timers.tick(500);
  await reserveUpload({db,uid:'next'});
});

test('15 starts per self-registered teacher, failed initiation refunded, reset at Vietnam midnight', async t => {
  t.mock.timers.enable({apis:['Date'],now:Date.parse('2026-01-01T16:58:00Z')});
  const user = {db:memoryDb(),uid:'self'};
  const refund = await reserveUpload(user);
  await refund();
  for (let i=0;i<15;i++) {
    t.mock.timers.tick(5000);
    await reserveUpload(user);
  }
  await assert.rejects(reserveUpload(user), {status:429});
  await reserveUpload({...user,uid:'other'});
  t.mock.timers.tick(45000);
  await reserveUpload(user);
});

async function call(handler, request) {
  const res = {
    headers:{}, setHeader(k,v){this.headers[k]=v;return this;},
    status(n){this.code=n;return this;}, json(body){this.body=body;},
    end(body){this.body=body;},
  };
  await handler(request,res);
  return res;
}

test('real handlers reject missing credentials before Drive',async () => {
  for (const [path,method] of [['start','POST'],['chunk','PUT'],['me','POST']]) {
    const {default:handler}=await import('../api/listening/'+path+'.js');
    assert.equal((await call(handler,{method, headers:{},body:{role:'teacher'}})).code,401);
  }
});

test('simulated teacher and Drive: upload, ownership, playback and limits',async t => {
  const db=memoryDb();
  const identity={uid:'test',sid:'session',db};
  const auth=mock.module('../api/_lib/teacherSession.js',{exports:{verifiedTeacher:async()=>identity}});
  t.after(()=>auth.restore());
  const {default:start}=await import('../api/listening/start.js?fixture');
  const {default:chunk}=await import('../api/listening/chunk.js?fixture');
  const {default:audio}=await import('../api/listening/audio.js');
  for(const k of ['GOOGLE_CLIENT_ID','GOOGLE_CLIENT_SECRET','GOOGLE_REFRESH_TOKEN','GOOGLE_DRIVE_FOLDER_ID']) process.env[k]='fixture';
  const sample=process.env.EDUTEST_TEST_MP3;
  const bytes=sample ? (await import('node:fs')).readFileSync(sample) : Buffer.alloc(CHUNK_SIZE+32,7);
  const id='fixture_audio';
  let received=Buffer.alloc(0);
  const location='https://www.googleapis.com/fixture';
  t.mock.method(globalThis,'fetch',async(url,opts)=>{
    if(url.includes('oauth2.googleapis.com')) return Response.json({access_token:'fake'});
    if(url.includes('/files/fixture?')) return Response.json({id:'fixture'});
    if(url.includes('uploadType=resumable')){
      assert.deepEqual(JSON.parse(opts.body).parents,['fixture']);
      return new Response(null,{headers:{location}});
    }
    if(url===location) {
      received=Buffer.concat([received,opts.body]);
      return received.length<bytes.length ? new Response(null,{status:308}) : Response.json({id,name:'demo.mp3'});
    }
    if(url.endsWith('?alt=media')) {
      const [,a,b]=opts.headers.Range.match(/bytes=(\d+)-(\d+)/);
      return new Response(received.subarray(+a,+b+1),{status:206});
    }
    if(url.includes('/files/'+id+'?')) return Response.json({size:bytes.length,mimeType:'audio/mpeg',appProperties:{edutest:'listening-v34'}});
    throw Error('unexpected upstream request');
  });
  const begin=(size,name='demo.mp3',mimeType='audio/mpeg')=>call(start,{method:'POST',body:{name,size,mimeType}});
  assert.equal((await begin(MAX_BYTES+1)).code,400);
  assert.equal((await begin(1,'test.txt')).code,400);
  assert.equal((await begin(1,'test.mp3','text/plain')).code,400);
  assert.equal((await begin(MAX_BYTES)).code,200);
  for(let i=0;i<4;i++){
    received=Buffer.alloc(0);
    const result=await begin(bytes.length);
    assert.equal(result.code,200);
    const send=offset=>call(chunk,{method:'PUT',headers:{'x-edutest-upload-session':result.body.session,'x-edutest-offset':offset},
      async *[Symbol.asyncIterator](){yield bytes.subarray(offset,offset+CHUNK_SIZE);}});
    identity.uid='other';
    assert.equal((await send(0)).code,403);
    identity.uid='test';
    const offsets=Array.from({length:Math.ceil(bytes.length/CHUNK_SIZE)},(_,i)=>i*CHUNK_SIZE);
    for(const offset of offsets) {
      const part=await send(offset);
      if(offset+CHUNK_SIZE<bytes.length) assert.equal(part.body.nextOffset,offset+CHUNK_SIZE);
      else assert.equal(part.body.mediaUrl,'/api/listening/audio?id='+id);
    }
    const play=offset=>call(audio,{method:'GET',query:{id},headers:{range:'bytes='+offset+'-'}});
    const parts=await Promise.all(offsets.map(play));
    assert(parts.every(p=>p.code===206));
    const output=Buffer.concat(parts.map(p=>p.body));
    assert(output.equals(bytes));
    // Simultaneous readers of one recording. Mock Drive, verify every returned byte.
    if(i===3&&process.env.EDUTEST_CLASS_AUDIO==='1'){
      const readers=30;
      for(const offset of offsets){
        const expected=bytes.subarray(offset,offset+CHUNK_SIZE);
        const batch=await Promise.all(Array.from({length:readers},()=>play(offset)));
        for(const response of batch){
          assert.equal(response.code,206);
          assert(response.body.equals(expected));
        }
      }
      console.log({readers,requests:readers*offsets.length,bytesPerReader:bytes.length});
    }
    if (i===3 && sample && process.env.EDUTEST_TEST_OUTPUT) (await import('node:fs')).writeFileSync(process.env.EDUTEST_TEST_OUTPUT,output,{flag:'wx'});
  }
});
