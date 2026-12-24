import {test,mock} from 'node:test';
import assert from 'node:assert/strict';
import {CHUNK_SIZE} from '../api/_lib/drive.js';
process.env.GOOGLE_CLIENT_SECRET='local-only-fixture';
const teacher={uid:'teacher1',sid:'test'};
let metadata,bytes=Buffer.alloc(0);
const store={
  async startResumableUpload(m){metadata=m; return {uploadUrl:'mock'};},
  async uploadResumableChunk({chunk,totalSize}){bytes=Buffer.concat([bytes,chunk]);return {done:bytes.length===totalSize};},
  async getMetadata(){return metadata;},
  async readFile({range,authorize}){authorize(metadata);const [start,end]=range.slice(6).split('-').map(Number);return {body:bytes.subarray(start,end+1)};}
};
mock.module('../api/_lib/storage/index.js',{namedExports:{getStorageProvider:()=>store}});
mock.module('../api/_lib/teacherSession.js',{namedExports:{verifiedTeacher:async()=>teacher}});
mock.module('../api/_lib/listeningRate.js',{namedExports:{reserveUpload:async()=>()=>{}}});
const {default:handler}=await import('../api/storage/materials.js');
async function call(body,expected=200){
  const res={setHeader(){},status(n){this.code=n;return this;},json(result){this.result=result;}};
  await handler({method:'POST',body},res);
  assert.equal(res.code,expected,JSON.stringify(res.result?.error));
  return res.result;
}
test('Private materials: upload and retrieve two parts, enforce teacher ownership',async()=>{
  const input=Buffer.alloc(CHUNK_SIZE+3,12);
  const {session}=await call({action:'start',name:'Bài đọc.pdf',size:input.length});
  assert.equal(metadata.workspaceId,'private_teacher1');
  for(let offset=0;offset<input.length;offset+=CHUNK_SIZE){
    await call({action:'write',offset,session,data:input.subarray(offset,offset+CHUNK_SIZE).toString('base64')});
  }
  const parts=[];
  for(const offset of [0,CHUNK_SIZE]){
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
