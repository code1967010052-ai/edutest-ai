import {test,mock} from 'node:test';
import assert from 'node:assert/strict';
import {CHUNK_SIZE} from '../api/_lib/drive.js';
process.env.GOOGLE_CLIENT_SECRET='local-only-fixture';
const STEP=CHUNK_SIZE*3;
const teacher={uid:'teacher1',sid:'test'};
let metadata,bytes=Buffer.alloc(0);
const store={
  async startResumableUpload(m){metadata=m; return {uploadUrl:'mock'};},
  async uploadResumableChunk({chunk,totalSize}){bytes=Buffer.concat([bytes,chunk]);return {done:bytes.length===totalSize};},
  async getMetadata(){return metadata;},
  async readFile({range,authorize}){authorize(metadata);const [start,end]=range.slice(6).split('-').map(Number);return {body:bytes.subarray(start,end+1)};}
};
mock.module('../api/_lib/storage/index.js',{namedExports:{getStorageProvider:()=>store}});
mock.module('../api/_lib/teacherSession.js',{namedExports:{verifiedTeacher:async req=>req.teacher || teacher}});
mock.module('../api/_lib/listeningRate.js',{namedExports:{reserveUpload:async()=>()=>{}}});
const {default:handler}=await import('../api/storage/materials.js');
async function call(body,expected=200,teacher){
  const res={setHeader(){},status(n){this.code=n;return this;},json(result){this.result=result;}};
  await handler({method:'POST',body,teacher},res);
  assert.equal(res.code,expected,JSON.stringify(res.result?.error));
  return res.result;
}
test('Private materials: upload and retrieve two parts, enforce teacher ownership',async()=>{
  const input=Buffer.alloc(STEP+3,12);
  const {session}=await call({action:'start',name:'Bài đọc.pdf',size:input.length});
  assert.equal(metadata.workspaceId,'private_teacher1');
  for(let offset=0;offset<input.length;offset+=STEP){
    await call({action:'write',offset,session,data:input.subarray(offset,offset+STEP).toString('base64')});
  }
  const parts=[];
  for(const offset of [0,STEP]){
    const {data}=await call({action:'read',remoteId:'fixture',offset});
    parts.push(Buffer.from(data,'base64'));
  }
  assert.deepEqual(Buffer.concat(parts),input);
  teacher.uid='teacher2';
  await call({action:'read',remoteId:'fixture',offset:0},403);
  await call({action:'write',session,offset:0,data:'AA=='},403);
});
test('Reject unsupported formats and oversized files before upload',async()=>{
  await call({action:'start',name:'file.exe',size:5},400);
  await call({action:'start',name:'book.pdf',size:51*1024*1024},400);
});

import {transfer,category,fold} from '../src/materialTransfer.js';
test('20 simultaneous teacher sessions keep uploads, ownership and downloads separate',async()=>{
  const files=new Map();
  store.startResumableUpload=async m=>{
    files.set(m.ownerId,{m,bytes:Buffer.alloc(0)});
    return {uploadUrl:m.ownerId};
  };
  store.uploadResumableChunk=async ({uploadUrl,chunk,totalSize})=>{
    const file=files.get(uploadUrl);
    await new Promise(r=>setImmediate(r));
    file.bytes=Buffer.concat([file.bytes,chunk]);
    return {done:file.bytes.length===totalSize};
  };
  store.readFile=async ({remoteId,range,authorize})=>{
    const file=files.get(remoteId); authorize(file.m);
    const [a,b]=range.slice(6).split('-').map(Number);
    return {body:file.bytes.subarray(a,b+1)};
  };
  await Promise.all(Array.from({length:20},async (_,i)=>{
    const who={uid:'teacher_'+i,sid:'session_'+i};
    const input=Buffer.alloc(i<3?STEP+15:15001,i);
    const {session,step}=await call({action:'start',name:'sample.pdf',size:input.length},200,who);
    assert.equal(step,STEP);
    const parts=[];
    for(let offset=0;offset<input.length;offset+=step){
      const data=input.subarray(offset,offset+step).toString('base64');
      await call({action:'write',session,offset,data},200,who);
      parts.push(Buffer.from((await call({action:'read',remoteId:who.uid,offset},200,who)).data,'base64'));
    }
    assert.deepEqual(Buffer.concat(parts),input);
    await call({action:'read',remoteId:'teacher_'+((i+1)%20),offset:0},403,who);
  }));
});
test('Drive probe resumes after partial receipt and lost final response',async t=>{
  const input=Buffer.from('abcdefghij');
  const original=global.fetch;
  t.after(()=>{global.fetch=original});
  let received=Buffer.alloc(0),probes=0;
  global.fetch=async (url,opts)=>{
    probes++;
    assert.equal(opts.headers['Content-Range'],'bytes */10');
    return received.length===10 ? Response.json({id:'fixture',size:10,sha256Checksum:'ok'}):
      new Response(null,{status:308,headers:{range:'bytes=0-'+(received.length-1)}});
  };
  const {session}=await call({action:'start',name:'sample.pdf',size:10});
  const completed=await transfer({session,step:4,file:new Blob([input]),progress:()=>{},
    encode:async blob=>Buffer.from(await blob.arrayBuffer()),recover:(_,n)=>assert.ok(n<=2),
    call:async body=>{
      if(body.action==='probe') return call(body);
      assert.equal(body.offset,received.length);
      received=Buffer.concat([received,body.offset===0?body.data.subarray(0,2):body.data]);
      if(body.offset===0 || received.length===10) throw Error('offline');
      return {done:false};
    }});
  assert.equal(probes,2);assert.equal(completed.checksum,'ok');assert.deepEqual(input,received);
});
test('Vietnamese search and automatic categories',()=>{
  assert.equal(fold(' ĐỀ Thi Ảnh '),'de thi anh');
  assert.deepEqual(['a.JPG','a.PDF','a.DoCx','a.mp3'].map(category),['Ảnh','PDF','Word','Âm thanh']);
});

test('Only the owner may move a library file to Drive Trash',async t=>{
  const previousFetch=global.fetch;
  const previousMetadata=store.getMetadata;
  const requests=[];
  const who={uid:'teacher_owner',sid:'session'};
  process.env.GOOGLE_CLIENT_ID='fixture-client';
  process.env.GOOGLE_REFRESH_TOKEN='fixture-refresh';
  store.getMetadata=async()=>({remoteId:'sample1',ownerId:who.uid,workspaceId:'private_'+who.uid,category:'sources'});
  global.fetch=async (url,options)=>{
    if(String(url).startsWith('https://oauth2.googleapis.com/'))return Response.json({access_token:'fixture-token',expires_in:3600});
    requests.push({url:String(url),method:options.method,body:JSON.parse(options.body)});
    return Response.json({id:'sample1',trashed:true});
  };
  t.after(()=>{global.fetch=previousFetch;store.getMetadata=previousMetadata;});
  await call({action:'trash',remoteId:'sample1'},403,{uid:'teacher_other',sid:'other'});
  assert.equal(requests.length,0);
  await call({action:'trash',remoteId:'sample1'},200,who);
  assert.deepEqual(requests,[{
    url:'https://www.googleapis.com/drive/v3/files/sample1?fields=id,trashed',
    method:'PATCH',
    body:{trashed:true}
  }]);
});
