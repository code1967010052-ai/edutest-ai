// Exercise the full app without accessing live students or Firestore.
import {build} from 'esbuild';
import {createRequire} from 'node:module';
import assert from 'node:assert/strict';
const req=createRequire(process.env.STUDIO_TEST_DEPS+'/index.js');
const React=req('react'), {create,act}=req('react-test-renderer');
const out=await build({entryPoints:['src/App.jsx'],platform:'node',bundle:true,format:'cjs',write:false,
  loader:{'.css':'empty'},external:['react','firebase/*','mammoth'],define:{'import.meta.env':'{}'},
  plugins:[{name:'memory',setup(b){b.onResolve({filter:/\/firebase$/},()=>({path:'memory',external:true}));}}]});
const mod={},store=new Map(),submitted=[];
const exam={title:'Bài mẫu',status:'published',questions:[
  {id:'q1',type:'mcq',prompt:'2 + 3 = ?',options:['5','6'],answer:'0',points:4,groupId:'one',groupTitle:'Task 1'},
  {id:'q2',type:'short',prompt:'The colour is ____.',answer:'Black|Jet black',points:3},
  {id:'q3',type:'word_bank',prompt:'Write the sentence.',answer:'This is English book .',points:3}
]};
const task={v3:true,workspaceId:'ws',shareCode:'math',examTitle:exam.title,examId:'exam',createdBy:'Trần Thị Hà',subject:'Toán',
  duration:35,totalScore:10,targetType:'public',monitorMode:'none',questionCount:3,maxAttempts:1,showAnswerMode:'none',showScoreMode:'after_submit'};
const student={id:'me',role:'student',name:'An',classId:'3A',workspaceId:'ws',studentCode:'S1'};
globalThis.localStorage={getItem:key=>store.get(key)??null,setItem:(k,v)=>store.set(k,v),removeItem:k=>store.delete(k)};
globalThis.window={location:{search:'?exam=math',origin:'https://example.org',href:'https://example.org/?exam=math'},history:{replaceState(){}},
  addEventListener(){},removeEventListener(){},confirm:()=>true,navigator:{onLine:true}};
globalThis.document={documentElement:{style:{}},body:{style:{}},addEventListener(){},removeEventListener(){}};
const announcements=[];
globalThis.SpeechSynthesisUtterance=class{constructor(text){this.text=text}};
window.speechSynthesis={getVoices:()=>[{lang:'vi-VN',name:'Hoài My'}],cancel(){},speak:u=>announcements.push(u.text)};
window.navigator.userActivation={isActive:true};
const ref=(...args)=>args.at(-1);
const doc=(id,value)=>({id,data:()=>value,exists:()=>!!value});
let notify=()=>{},directoryReads=0,examReads=0;
const firestore={collection:ref,doc:ref,where:(k,op,v)=>({k,v}),query:(name,cond)=>({name,cond}),
  getDoc:async id=>{if(id==='exam')examReads++;return doc(id,id==='exam'?exam:{})},
  onSnapshot:(target,cb)=>{
    const name=target.name||target;
    if(name==='students')directoryReads++;
    if(name==='assignments')cb({docs:[doc('task',task)]});
    if(name==='students')cb({docs:[doc('me',student)]});
    if(name==='exams')cb({docs:[doc('exam',exam)]});
    if(name==='submissions'){
      notify=()=>cb({docs:submitted.filter(d=>!target.cond||d.studentId===target.cond.v).map((d,i)=>doc(String(i),d))});
      notify();
    }
    return ()=>{};
  },
  runTransaction:async(_,fn)=>fn({get:async id=>doc(id,id==='task'?task:id==='me'?student:id==='exam'?exam:null),
    set:(id,data)=>{if(id!=='lastSubmission'){submitted.push(data);notify()}}})
};
const mocks={memory:{ensureAuth:async()=>({getIdToken:async()=>'mock'})},'firebase/firestore':firestore,'firebase/auth':{},mammoth:{}};
new Function('module','require',out.outputFiles[0].text)(mod,key=>mocks[key]||req(key));
let tree;
const text=n=>typeof n==='string'?n:n.children.map(text).join('');
const mount=async()=>{await act(async()=>{tree?.unmount();tree=create(React.createElement(mod.exports.default))})};
const click=async label=>{
  const b=tree.root.findAllByType('button').find(b=>text(b).includes(label));
  assert(b&&!b.props.disabled,label+' unavailable '+text(tree.root).slice(0,450));
  await act(async()=>{await b.props.onClick({preventDefault(){}})});
};
const name=()=>tree.root.findByProps({'aria-label':'Họ và tên thí sinh'});
const type=async value=>act(async()=>{name().props.onChange({target:{value}});name().props.onBlur({target:{value}})});
try{
  await mount();
  assert.equal(directoryReads,0);
  assert(text(tree.root).includes('35 phút'));
  await click('Bắt đầu thi');
  assert.equal(examReads,0);
  await type('  lÊ   đỨc an ');
  assert.equal(name().props.value,'Lê Đức An');
  await click('Bắt đầu thi');
  const radio=()=>tree.root.findAllByProps({type:'radio'})[0];
  const square=label=>tree.root.findByProps({'aria-label':label});
  assert(text(tree.root).includes('Bài 1'));
  assert.equal(square('Câu 1, chưa xong').props['aria-current'],'step');
  assert(announcements.at(-1).includes('bắt đầu'));
  await act(async()=>radio().props.onChange());
  assert.equal(square('Câu 1, đã làm').props['data-answered'],true);
  assert.equal(square('Câu 2, chưa xong').props['data-answered'],false);
  assert.equal(tree.root.findByProps({className:'exam-inline-answer'}).findAllByType('input').length,1);
  const written=['Đáp án câu 2','Đáp án câu 3'].map(label=>tree.root.findByProps({'aria-label':label}));
  await act(async()=>{
    written[0].props.onChange({target:{value:'jet black.'}});
    written[1].props.onChange({target:{value:'this is english book'}});
  });
  const key=[...store.keys()].find(k=>k.startsWith('edutest_session_task_guest_'));
  const first=JSON.parse(store.get(key));
  assert(Object.keys(first.answers).length);
  await mount();
  assert.equal(name().props.value,'Lê Đức An');
  await click('Tiếp tục làm bài');
  assert(announcements.at(-1).includes('tiếp tục'));
  assert.equal(JSON.parse(store.get(key)).deadline,first.deadline);
  assert(radio().props.checked);
  exam.answerRevision='corrected';
  exam.questions=[{...exam.questions[0],answer:'1'}, ...exam.questions.slice(1)];
  await click('Nộp bài');await click('Nộp ngay');
  assert.equal(submitted.length,1);
  assert.equal(submitted[0].studentName,'Lê Đức An');
  assert.equal(submitted[0].onlineGuest,true);
  assert.equal(submitted[0].finalScore,6);
  assert.equal(submitted[0].answerRevision,'corrected');
  assert(text(tree.root).includes('Tổng điểm: 6 / 10'));
  assert(!store.has(key));
  assert(!store.has('edutest_session_user_v1'));
  await click('Quay lại thông tin đề');
  assert(text(tree.root).includes('đã dùng hết'));
  await type('Bình');
  assert(!text(tree.root).includes('đã dùng hết'));
  assert.equal(directoryReads,0);
  Object.assign(task,{targetType:'class',classId:'3A',classIds:['3A'],className:'3A',rosterMode:'pin'});
  exam.workspaceId='ws';
  const oldFetch=globalThis.fetch;
  globalThis.fetch=async(url,opts)=>{
    const {action,value,token}=JSON.parse(opts.body);
    const ok=action!=='roster-verify'||value==='654321';
    const rows=[1,2].map(number=>({name:'Lê Đức An',number,token:'seat'+number}));
    return {ok,json:async()=>!ok?{error:'Sai mã'}:action==='roster-list'?{rows}:
      action==='roster-verify'?{name:rows[0].name,id:'me',start:'mock'}:{ok:true}};
  };
  await mount();
  const searchBox=tree.root.findByProps({'aria-label':'Tìm tên của em'});
  act(()=>searchBox.props.onChange({target:{value:'duc'}}));
  const choose=()=>click('1Lê Đức An');
  const verify=async value=>{
    act(()=>tree.root.findByProps({type:'password'}).props.onChange({target:{value}}));
    await act(async()=>tree.root.findByType('form').props.onSubmit({preventDefault(){}}));
  };
  await choose();
  await verify('999999');
  assert(text(tree.root).includes('Sai mã'));
  await verify('654321');
  await click('Bắt đầu thi');
  await act(async()=>radio().props.onChange());
  await mount();
  await choose();await verify('654321');await click('Tiếp tục làm bài');
  assert(radio().props.checked);
  await click('Nộp bài');await click('Nộp ngay');
  assert.equal(submitted.at(-1).studentId,'me');
  assert.equal(submitted.at(-1).rosterMode,'pin');
  await click('Đổi học sinh');
  await choose();await verify('654321');
  assert(text(tree.root).includes('Đã hoàn thành'));
  assert.equal(directoryReads,0);
  submitted.pop();
  Object.assign(task,{lab:true,rosterMode:'card',personalDelivery:true,shareCode:'task'});
  exam.workspaceId='origin';exam.ownerId='teacher';
  window.location.search='?exam=task';
  await mount();
  assert(text(tree.root).includes('Thi phòng máy'));
  assert(!text(tree.root).includes('Lê Đức An'));
  act(()=>tree.root.findByProps({maxLength:64}).props.onChange({target:{value:'HS1'}}));
  await verify('654321');
  await click('Bắt đầu thi');
  await act(async()=>radio().props.onChange());
  await click('Nộp bài');await click('Nộp ngay');
  assert.equal(submitted.at(-1).rosterMode,'card');
  assert(text(tree.root).includes('Thi phòng máy'));
  assert(!text(tree.root).includes('Lê Đức An'));
  assert.equal(tree.root.findByProps({maxLength:64}).props.value,'');
  submitted.pop();
  Object.assign(task,{lab:false,shareCode:'math',personalDelivery:false});
  window.location.search='?exam=math';
  exam.workspaceId='ws';
  delete task.rosterMode;
  globalThis.fetch=oldFetch;
  console.log('PASS roster PIN, reload, saved answer, submission, switch and cap');
  console.log('PASS guest name, attempt cap, scoring, reload + answers, deadline, separate names and no roster');
  task.targetType='class';task.classIds=['3A'];task.subject='English';
  await mount();
  assert(text(tree.root).includes('Mã học sinh'));
  store.set('edutest_session_user_v1',JSON.stringify(student));
  window.location.search='';
  await mount();
  assert(announcements.at(-1).includes(task.examTitle));
  assert.equal(tree.root.findAllByProps({'data-greeting':''}).length,0);
  const bell=()=>tree.root.findAllByType('button').find(b=>b.props['aria-label']?.startsWith('Thông báo học sinh'));
  act(()=>bell().props.onClick());
  assert(text(tree.root).includes('Đánh dấu đã đọc'));
  await click('Đánh dấu đã đọc');
  assert(bell().props['aria-label'].includes('0 chưa đọc'));
  act(()=>bell().props.onClick());
  await click('Bài được giao');
  const search=()=>tree.root.findByProps({'aria-label':'Tìm tên đề hoặc tên thầy cô'});
  for(const [term,visible] of [['cô Lan',false],['co ha',true],['bai mau',true]]){
    await act(async()=>search().props.onChange({target:{value:term}}));
    assert.equal(text(tree.root).includes('Bài mẫu'),visible);
  }
  await click('Làm bài');
  assert(name().props.readOnly);
  await click('Bắt đầu thi');
  assert.equal(square('Question 1, unfinished').props['aria-current'],'step');
  assert(text(tree.root).includes('Task 1'));
  await click('Nộp bài');await click('Nộp ngay');
  assert.equal(submitted[1].studentId,'me');
  await click('Về Trang chủ học sinh');
  await click('Lịch sử (1)');
  assert(text(tree.root).includes('Kết quả bài đã nộp'));
  console.log('PASS restricted login, signed-in class assignment, teacher + title search, submission and history');
}finally{act(()=>tree?.unmount())}
