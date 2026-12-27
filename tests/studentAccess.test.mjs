import test from 'node:test';
import assert from 'node:assert/strict';
import {eligible,assignmentFor,settings} from '../src/modules/exam-studio/publishing.js';
import {fullName,matchesAssignment,beginGuest,studentRows} from '../src/studentAccess.js';

const exam={id:'test',workspaceId:'room',grade:'3',title:'Đề cuối kỳ',subject:'Anh',duration:35,questions:[{},{}]};
const link={...assignmentFor({...exam,settings:{...settings(exam),audience:'public'}},[],[]),id:'a'};
const user={id:'me',workspaceId:'room',classId:'3A'};

test('Only explicit public assignments accept the matching guest',()=>{
  const guest={guest:true,assignmentId:'a'};
  assert.equal(link.questionCount,2);
  assert(eligible(link,guest));
  assert(eligible(link,user));
  assert(!eligible(link,{...user,banned:true}));
  assert(!eligible({...link,id:'b'},guest));
  for(const targetType of ['class','students','everyone',undefined]){
    assert(!eligible({...link,targetType},guest));
  }
});
test('Vietnamese name and guest identity per assignment and browser',()=>{
  const store=new Map();
  globalThis.localStorage={getItem:k=>store.get(k),setItem:(k,v)=>store.set(k,v)};
  assert.equal(fullName('   ngUYỄn   đỨC hÀ  '),'Nguyễn Đức Hà');
  const one=beginGuest(link,'  LÊ an ','');
  assert.equal(beginGuest(link,'lê An',one.id).id,one.id);
  assert.notEqual(beginGuest(link,'Lê Ân','').id,one.id);
  assert.notEqual(beginGuest({...link,id:'b'},'Lê An','').id,one.id);
  assert.throws(()=>beginGuest(link,'  ',''));
  assert.throws(()=>beginGuest(link,'Lê An',''));
  delete globalThis.localStorage;
});
test('Search by title or teacher is accent-insensitive',()=>{
  const a={examTitle:'Đề kiểm tra giữa kỳ',createdBy:'Đặng Ngọc Ánh'};
  for(const term of ['de KIEM','thầy Dang','cô ánh','ngoc anh'])assert(matchesAssignment(a,term));
  assert(!matchesAssignment(a,'cô lan'));
});
test('Student list respects class, personal selection, dates, attempts and unrelated links',()=>{
  const group={...link,id:'g',targetType:'class',classIds:['3A']};
  const personal={...link,id:'p',targetType:'students',allowedStudentIds:['me']};
  const rows=studentRows([link,group,personal,{...group,id:'wrong',classIds:['2B']},
    {...personal,id:'notme',allowedStudentIds:['another']},{...group,id:'old',endTime:'2001-01-01'},
    {...group,id:'future',startTime:'2099-01-01'}],
    [{studentId:'me',assignmentId:'g'},{studentId:'another',assignmentId:'p'},{studentId:'me',assignmentId:'p',source:'paper'}],user);
  assert.deepEqual(rows.map(r=>[r.a.id,r.status,r.canStart]),[['p','Cần làm',true],['future','Chưa mở',false],['g','Đã nộp',false],['old','Quá hạn',false]]);
});
