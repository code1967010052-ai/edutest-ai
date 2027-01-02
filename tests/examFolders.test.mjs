import {test} from 'node:test';
import assert from 'node:assert/strict';
import {visibleFolder,folderOf,draftCopy,defaultFolder} from '../src/modules/exam-studio/examFolders.js';

const teacher={id:'user',name:'Teacher'};
test('folders follow teacher identity across centers and do not expose other personal folders',()=>{
  const f={id:'math',ownerId:'user',workspaceId:'center1'};
  assert.ok(visibleFolder(f,teacher,'center2'));
  assert.ok(!visibleFolder(f,{id:'other'},'center1'));
  assert.ok(!visibleFolder(f,{id:'admin-root',role:'admin'},'center1'));
  assert.ok(!visibleFolder({...f,ownerId:null},teacher,'center2'));
  assert.ok(visibleFolder({...f,ownerId:null},teacher,'center1'));
  const ids=new Set(['math']);
  assert.equal(folderOf({folderId:'math'},ids),'math');
  assert.equal(folderOf({folderId:'gone'},ids),defaultFolder);
  assert.equal(folderOf({},ids),defaultFolder);
});
test('duplicate carries content into a private draft in the same folder without delivery or revision data',()=>{
  const original={id:'e',ownerId:'user',title:'Quiz',questions:[{answer:'A'}],studioV2:{images:['image']},
    settings:{passwordRef:'secret'},isShared:true,status:'published',hasWorkingCopy:true,answerRevision:'rev'};
  const copy=draftCopy(original,teacher,'center2','math');
  assert.equal(copy.title,'Quiz (Bản sao)');
  assert.equal(copy.folderId,'math');
  assert.equal(copy.workspaceId,'center2');
  assert.equal(copy.ownerId,'user');
  assert.equal(copy.status,'draft');
  assert.equal(copy.isShared,false);
  assert.deepEqual(copy.questions,original.questions);
  assert.deepEqual(copy.studioV2,original.studioV2);
  for(const key of ['id','settings','answerRevision','hasWorkingCopy'])assert.ok(!(key in copy));
  assert.equal(original.status,'published');
});
