import test from 'node:test';
import assert from 'node:assert/strict';
import {canUseOriginal,deliveryFor,personalAssignment} from '../src/modules/exam-studio/personalExam.js';
import {assignmentFor,eligible} from '../src/modules/exam-studio/publishing.js';

const owner={id:'teacher1',role:'teacher'};
const exam={id:'exam',ownerId:owner.id,workspaceId:'A',title:'Unit 1',grade:'1',subject:'English',
 duration:35,totalScore:10,questions:[{id:'1'}],settings:{audience:'class',classes:['a'],passwordRef:'private-A'}};
test('only the owner follows a private exam across centers',()=>{
  assert.equal(canUseOriginal(exam,owner,'B'),true);
  assert.equal(canUseOriginal(exam,{id:'other',role:'teacher'},'A'),false);
  assert.equal(canUseOriginal(exam,{id:'admin-root',role:'admin'},'B'),false);
  assert.equal(canUseOriginal({...exam,loanId:'borrowed'},owner,'B'),false);
  assert.equal(canUseOriginal({...exam,ownerId:null},owner,'B'),false);
  assert.equal(canUseOriginal(exam,{...owner,role:'center'},'B'),false);
});
test('same exam, independent center settings, URLs and roster',()=>{
  const first=deliveryFor(exam,'B',[]);
  assert.equal(first.id,undefined);
  assert.equal(first.settings.passwordRef,undefined);
  assert.deepEqual(first.settings.classes,[]);
  const config={...first.settings,audience:'class',classes:['b'],mode:'practice'};
  const assignment=assignmentFor({...exam,workspaceId:'B',settings:config},[{id:'b',name:'B1'}],[]);
  const row={id:'linkB',...personalAssignment(assignment,'linkB',config)};
  assert.equal(row.shareCode,'linkB');
  assert.equal(row.examId,'exam');
  assert.equal(row.workspaceId,'B');
  assert.ok(eligible(row,{workspaceId:'B',classId:'b'}));
  assert.ok(!eligible(row,{workspaceId:'A',classId:'b'}));
  assert.deepEqual(deliveryFor(exam,'B',[row]),{id:'linkB',settings:config});
  assert.deepEqual(deliveryFor(exam,'A',[row]),{id:'exam',settings:exam.settings});
  assert.deepEqual(deliveryFor(exam,'C',[row]),first);
  assert.deepEqual(deliveryFor(exam,'B',[{...row,loanId:'loan'}]),first);
});
