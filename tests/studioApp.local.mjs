// Local React smoke test with in-memory Firestore, no production services.
import {build} from 'esbuild';
import {createRequire} from 'node:module';
import assert from 'node:assert/strict';
const req=createRequire(process.env.STUDIO_TEST_DEPS+'/index.js');
const React=req('react'), {create,act}=req('react-test-renderer');
const out=await build({entryPoints:['src/App.jsx'],platform:'node',bundle:true,format:'cjs',write:false,loader:{'.css':'empty'},external:['react','firebase/*','mammoth'],define:{'import.meta.env':'{}'},
plugins:[{name:'memory',setup(b){b.onResolve({filter:/\/firebase$/},()=>({path:'memory',external:true}));}}]});
const mod={};
const center=process.env.TEST_CENTER==='1';
let createdClass;
const user={id:'test',name:'Test',role:center?'center':'teacher',workspaceIds:center?[]:['ws']};
const settings=new Map(),spoken=[];
let cancellations=0;
globalThis.localStorage={getItem:key=>key==='edutest_session_user_v1'?JSON.stringify(user):settings.get(key)??null,setItem:(k,v)=>settings.set(k,v),removeItem:k=>settings.delete(k)};
globalThis.window={location:{search:'',origin:'http://127.0.0.1:4173'},addEventListener(){},removeEventListener(){},confirm:()=>true};
globalThis.document={documentElement:{style:{}},body:{style:{}},addEventListener(){},removeEventListener(){}};
window.navigator={userActivation:{isActive:true}};
globalThis.cancelAnimationFrame=()=>{};
window.speechSynthesis={getVoices:()=>[{name:'Nam Minh',lang:'vi-VN'},{name:'Hoài My',lang:'vi-VN'}],speak:u=>spoken.push(u),cancel:()=>cancellations++};
globalThis.SpeechSynthesisUtterance=class{constructor(text){this.text=text;}};
let saved,notify,assignment;
const copies=[];
const submitted=[];
const storage=new Map();
const ref=(...a)=>a.at(-1);
let failSubmit=false;
const firestore={
  where:(field,op,value)=>({field,op,value}),
  query:(ref)=>ref,
  getDocsFromServer:async()=>({size:submitted.length,docs:submitted.map((_,i)=>({ref:'result-'+i}))}),
  runTransaction:async (db,fn)=>{
    if(failSubmit)throw Error('offline');
    let reads=0;
    await fn({get:async key=>key==='result-0'?{ref:key,exists:()=>true,data:()=>submitted[0]}:({data:()=>key==='exam'?(reads++?assignment:saved):key==='task'?assignment:user,exists:()=>false}),
      update:(key,patch)=>{if(key==='result-0')return Object.assign(submitted[0],patch);assert.equal(key,'exam');Object.assign(patch.questions?saved:assignment,patch)},set:(key,data)=>{if(key!=='lastSubmission'&&!data.changedAt)submitted.push(data)}});
  },
  setDoc:async(id,data)=>{assert.equal(id,'exam');saved=structuredClone(data);notify({docs:[{id,data:()=>saved}]})},
  writeBatch:()=>({update:(id,patch)=>{assert.equal(id,'exam');Object.assign(saved,patch)},set:(id,data)=>{if(data.questions)saved=structuredClone(data);else assignment=data},commit:async()=>notify({docs:[{id:'exam',data:()=>saved}]})}),
  collection:ref,doc:(...args)=>args.length===1&&args[0]==='assignments'?{id:'second-link'}:ref(...args),getDoc:async()=>({exists:()=>true,data:()=>({})}),
  onSnapshot:(name,cb)=>{
    if(center&&name==='teachers')cb({docs:[{id:'test',data:()=>({staffRole:'admin',managedCenters:['ws']})}]});
    if(center&&name==='classes')cb({docs:['test','other'].map(id=>({id,data:()=>({createdBy:id,name:'Class-'+id,workspaceId:'ws'})}))});
    if(name==='folders')cb({docs:[{id:'archive',data:()=>({name:'Review folder',ownerId:'test',workspaceId:'origin'})}]});
    if(name==='workspaces')cb({docs:[{id:'ws',data:()=>({name:'Test'})}]});
    if(name==='exams'){
      notify=cb;
      if(saved)cb({docs:[{id:'exam',data:()=>saved}]});
    }
    if(name==='assignments'&&assignment)cb({docs:[{id:'task',data:()=>assignment}]});
    if(name==='students'&&assignment)cb({docs:[{id:user.id,data:()=>user}]});
    if(name==='submissions')cb({docs:submitted.map((data,i)=>({id:String(i),data:()=>data}))});
    return ()=>{};
  },
  addDoc:async(name,data)=>{
    if(name==='classes')createdClass=data;
    if(name==='submissions')submitted.push(JSON.parse(JSON.stringify(data)));
    if(name==='exams'&&data.title.endsWith('(Bản sao)')){copies.push(data);return {id:'copy'}}
    if(name==='exams'){saved=JSON.parse(JSON.stringify(data));notify({docs:[{id:'exam',data:()=>saved}]});}
    return {id:'exam'};
  },
};
const mocks={memory:{ensureAuth:async()=>({})},'firebase/firestore':firestore,'firebase/auth':{},mammoth:{}};
new Function('module','require',out.outputFiles[0].text)(mod,key=>mocks[key]||req(key));
let tree;
const text=n=>typeof n==='string'?n:n.children.map(text).join('');
const click=async label=>{
  const buttons=tree.root.findAllByType('button');
  const b=buttons.find(b=>text(b).includes(label));
  if(!b) throw Error('Missing '+label+': '+buttons.map(text).join(' / ').slice(0,600));
  assert(!b.props.disabled);
  await act(async()=>{await b.props.onClick({preventDefault(){}});});
};
try{
  await act(async()=>{tree=create(React.createElement(mod.exports.default));});
  const speaker=label=>tree.root.findByProps({title:label});
  assert.equal(spoken.length,1);
  assert.equal(spoken[0].voice.name,'Hoài My');
  assert.equal(spoken[0].rate,.95);
  assert(spoken[0].text.startsWith('Chào mừng thầy cô'));
  act(()=>speaker('Tắt giọng chào mừng').props.onClick());
  assert.equal(cancellations,1);
  act(()=>tree.unmount());
  await act(async()=>{tree=create(React.createElement(mod.exports.default), {
    createNodeMock: element => element.type === 'dialog' ? { showModal() {} } : null,
  });});
  assert.equal(spoken.length,1);
  act(()=>speaker('Bật giọng chào mừng').props.onClick());
  assert.equal(spoken.length,2);
  act(()=>speaker('Tắt giọng chào mừng').props.onClick());
  if(center){
    await click('Cài đặt & Cỡ chữ');
    assert(text(tree.root).includes('Quản lý tài khoản giáo viên'));
    assert(!text(tree.root).includes('Phân quyền & tạo tài khoản'));
    await click('Quản lý tài khoản giáo viên');
    assert(text(tree.root).includes('Tạo tài khoản giáo viên'));
    assert(!text(tree.root).includes('Quản trị viên hệ thống'));
    await click('Lớp học');
    assert(text(tree.root).includes('Class-test'));
    assert(!text(tree.root).includes('Class-other'));
    act(()=>tree.root.findByProps({placeholder:'Ví dụ: Lớp 5B, Lớp 6A, SA6...'}).props.onChange({target:{value:'My class'}}));
    await act(async()=>tree.root.findByType('form').props.onSubmit({preventDefault(){}}));
    assert.equal(createdClass.createdBy,'test');
    assert.equal(createdClass.workspaceId,'ws');
    await click('Trang chủ');
  }
  await click('Tạo đề mới');
  await click('Nhập đề từ tài liệu');
  const pasteArea=()=>tree.root.findAll(n=>n.type==='div'&&n.props.onPaste&&n.props.className?.includes('bg-white min-w-0'))[0];
  const src='Task 1. Fill in blanks.\n1. This is my ____.\nANSWER KEY\nTask 1\n1. book';
  const event={target:{closest:()=>null},clipboardData:{files:[],getData:()=>src},preventDefault(){}};
  const canvas=req('@napi-rs/canvas');
  const picture=canvas.createCanvas(24,24);
  const image=new File([picture.toBuffer('image/png')],'clipboard.png',{type:'image/png'});
  globalThis.Image=canvas.Image;
  globalThis.FileReader=class{async readAsDataURL(file){const buf=await file.arrayBuffer();this.onload({target:{result:'data:image/png;base64,'+Buffer.from(buf).toString('base64')}});}};
  document.createElement=()=>canvas.createCanvas(1,1);
  await act(async()=>pasteArea().props.onPaste({...event,clipboardData:{files:[image],getData:()=>src}}));
  assert(tree.root.findAllByType('img').some(n=>n.props.src?.startsWith('data:image/jpeg')));
  await act(async()=>pasteArea().props.onPaste({...event,target:{closest:()=>true},preventDefault(){throw Error('intercepted normal paste');}}));
  await act(async()=>pasteArea().props.onPaste(event));
  assert(tree.root.findAllByType('textarea').some(n=>n.props.value===src));
  await click('Mở Exam Studio');
  const hasTeacherTopbar=()=>tree.root.findAllByType('header').some(node=>node.props.className?.includes('teacher-topbar'));
  assert(!hasTeacherTopbar());
  assert(!text(tree.root).includes('Khối chuyển thành câu hỏi sẽ vào Task đầu tiên.'));
  assert(tree.root.findAllByProps({'data-answer':true}).some(x=>x.props.value==='book'));
  assert(!text(tree.root).includes('+ Section'));
  const beforeGrouping = tree.root.findAllByProps({'aria-label':'Tên Task'}).length;
  await click('Tạo nhóm câu hỏi');
  const picker = tree.root.findAllByType('dialog').find(node => text(node).includes('Chọn câu để đưa vào nhóm'));
  act(() => picker.findAllByType('input').find(node => node.props.type === 'checkbox').props.onChange());
  act(() => picker.findByType('form').props.onSubmit({preventDefault(){}}));
  const groupDelete = tree.root.findAllByProps({'aria-label':'Tách Task'})[0];
  act(() => groupDelete.props.onClick());
  assert.equal(tree.root.findAllByProps({'aria-label':'Tên Task'}).length, beforeGrouping - 1);
  assert(tree.root.findAllByProps({'data-answer':true}).some(node => node.props.value === 'book'));
  await click('Hoàn tác');
  await click('Hoàn tác');
  assert(!tree.root.findAllByType('textarea').some(n=>n.props.rows===6&&n.props.value===src));
  const answerField=()=>tree.root.findAllByProps({'data-answer':true})[0];
  act(()=>answerField().props.onChange({target:{value:'manual'}}));
  window.confirm=()=>false;
  await click('Phân tích và ghép lại đáp án');assert.equal(answerField().props.value,'manual');
  window.confirm=()=>true;
  await click('Phân tích và ghép lại đáp án');assert.equal(answerField().props.value,'book');
  await click('Hoàn tác');assert.equal(answerField().props.value,'manual');
  act(()=>tree.unmount());
  await act(async()=>{tree=create(React.createElement(mod.exports.default));});
  await click('Tạo đề mới');
  await click('Tùy chọn nhập văn bản hoặc dùng Gemini');
  const area=tree.root.findAllByType('textarea').find(a=>a.props.rows===4);
  act(()=>area.props.onChange({target:{value:'Câu 1. 2 + 3 = ?\nA. 4\nB. 5\nC. 6\nD. 7'}}));
  await click('Tách câu và mở Exam Studio');
  const firstType=tree.root.findAllByType('select').find(s=>s.findAllByProps({value:'single_choice'}).length);
  act(()=>firstType.props.onChange({target:{value:'single_choice'}}));
  for(const [i,label] of ['A','B','C'].entries()){
    act(()=>tree.root.findByProps({placeholder:'Đáp án '+label}).props.onChange({target:{value:String(i+4)}}));
  }
  assert.equal(tree.root.findAllByProps({'data-prompt':true}).length,1);
  const audioInputs=()=>tree.root.findAllByType('input').filter(n=>n.props.placeholder?.includes('Dán đường dẫn âm thanh'));
  assert.equal(audioInputs().length,3);
  for (let i=0;i<3;i++)act(()=>audioInputs()[i].props.onChange({target:{value:'https://example.invalid/'+i+'.mp3'}}));
  const add=tree.root.findAllByType('button').filter(b=>text(b).includes('Thêm câu hỏi')).at(-1);
  act(()=>add.props.onClick());
  const matching=tree.root.findAllByType('select').filter(s=>s.findAllByProps({value:'matching_pair'}).length).at(-1);
  act(()=>matching.props.onChange({target:{value:'matching_pair'}}));
  await click('Thêm cặp nối');
  const fill=(label,value)=>act(()=>tree.root.findByProps({'aria-label':label}).props.onChange({target:{value}}));
  fill('Vế trái 1','A whole sentence stays together.');
  fill('Vế phải 1','Một câu.');
  fill('Vế trái 2','Two');
  fill('Vế phải 2','Hai');
  const addBuilder=async(type,answer)=>{
    const addBtn=tree.root.findAllByType('button').filter(b=>b.children.join('').includes('Thêm câu')).at(-1);
    await act(async()=>{await addBtn.props.onClick();});
    const sel=tree.root.findAllByType('select').filter(s=>s.findAllByProps({value:'single_choice'}).length).at(-1);
    act(()=>sel.props.onChange({target:{value:type}}));
    act(()=>tree.root.findAllByProps({'aria-label':'Đáp án sắp xếp'}).at(-1).props.onChange({target:{value:answer}}));
  };
  await addBuilder('unscramble_letters','quả lê');
  await addBuilder('sentence_builder','This is my book.');
  await click('Ghép →');
  await click('Thẻ nhiễu');
  fill('Thẻ nhiễu 1','wrong');
  await click('Xem trước');
  const bank=i=>tree.root.findAllByProps({'aria-label':'Thẻ nguồn'})[i].findAllByType('button');
  const row=i=>tree.root.findAllByProps({'aria-label':'Hàng đáp án'})[i].findAllByType('button');
  const take=(i,label)=>act(()=>bank(i).find(t=>text(t)===label).props.onClick());
  const drop=(from,to)=>{
    let id;
    act(()=>from.props.onDragStart({dataTransfer:{setData:(_,v)=>{id=v;}}}));
    act(()=>to.props.onDrop({preventDefault(){},dataTransfer:{getData:()=>id}}));
  };
  take(0,'u');take(0,'q');
  drop(row(0)[1],row(0)[0]);
  assert.equal(text(row(0)[0]),'q');
  act(()=>row(0)[1].props.onClick());
  for(const c of ['u','ả','l','ê'])take(0,c);
  assert.equal(row(0).map(text).join(''),'quảlê');
  for(const c of ['This is','my','book.'])take(1,c);
  assert.equal(row(1).map(text).join(' '),'This is my book.');
  assert.equal(text(bank(1)[0]),'wrong');
  assert(bank(1)[0].props.disabled);
  const cards=()=>tree.root.findAllByType('button').filter(b=>b.props.className?.startsWith('match-card'));
  assert.equal(cards().length,4);
  act(()=>cards()[0].props.onClick());
  act(()=>cards()[1].props.onClick());
  assert.equal(tree.root.findAllByType('line').filter(x=>x.props.stroke==='#0284c7').length,1);
  let data;
  act(()=>cards()[2].props.onDragStart({dataTransfer:{setData:(_,v)=>{data=v;}}}));
  act(()=>cards()[3].props.onDrop({preventDefault(){},dataTransfer:{getData:()=>data}}));
  assert.equal(tree.root.findAllByType('line').filter(x=>x.props.stroke==='#0284c7').length,2);
  assert(!cards().some(b=>/hit|miss/.test(b.props.className)));
  await click('Làm lại');
  assert.equal(tree.root.findAllByType('line').filter(x=>x.props.stroke==='#0284c7').length,0);
  assert.equal(tree.root.findAllByType('audio').length,3);
  const tracks=tree.root.findAllByType('audio');
  assert(tracks[0].props.src.endsWith('.mp3'));
  act(()=>tracks[0].props.onPlay({currentTarget:{pause(){}}}));
  assert.equal(spoken.length,2);
  await click('Chấm thử');
  await click('Xem kết quả');
  const result=text(tree.root);
  assert(result.includes('KẾT QUẢ LÀM THỬ ĐỀ'));
  assert(result.includes('quả lê')&&result.includes('This is my book.'));
  assert.equal(tree.root.findAllByType('div').filter(x=>x.props.className?.includes('border-emerald-300 bg-emerald-50/50')).length,2);
  await click('Quay lại Exam Studio');
  assert.equal(tree.root.findAllByProps({'data-prompt':true}).length,3);
  const radios=tree.root.findAllByProps({type:'radio'}).filter(x=>x.props.name?.startsWith('rev_ans_'));
  if(radios.length)act(()=>radios[1].props.onChange());
  else {
    const answer=tree.root.findAllByType('input').find(x=>x.props.placeholder?.includes('Nhập đáp án đúng'));
    act(()=>answer.props.onChange({target:{value:'5'}}));
  }
  await click('Lưu và Xuất bản');
  assert(saved?.studioV2);
  assert.equal(saved.questions.length,4);
  assert.equal(saved.questions[1].matchKey.length,2);
  assert.equal(saved.questions[1].matching.left[0].text,'A whole sentence stays together.');
  assert.equal(saved.workspaceId,'ws');
  assert.equal(saved.questions[0].studioAudio.length,3);
  assert.equal(saved.status,'draft');
  assert(text(tree.root).includes('Bạn muốn dùng đề này để làm gì?'));
  await click('Tổ chức kiểm tra');
  assert(text(tree.root).includes('Thiết lập bài thi'));
  const duration=()=>tree.root.findAllByType('input').find(x=>x.props.type==='number'&&x.props.min===1);
  act(()=>duration().props.onChange({target:{value:'42'}}));
  await click('Lưu bản nháp');
  await click('Về kho đề');
  await click('Thiết lập');
  assert.equal(duration().props.value,42);
  await click('Quay lại chỉnh sửa đề');
  await click('Lưu và Xuất bản');
  await act(async()=>tree.root.findByType('form').props.onSubmit({preventDefault(){}}));
  assert.equal(saved.status,'published');
  assert.equal(assignment.examId,'exam');
  assert.equal(assignment.maxAttempts,1);
  assert.equal(assignment.duration,42);
  assert.equal(tree.root.findByProps({readOnly:true}).props.value,'http://127.0.0.1:4173/?exam=exam');
  await click('Chỉnh sửa thiết lập');
  await click('Quay lại chỉnh sửa đề');
  assert.equal(tree.root.findAllByProps({'data-prompt':true}).length,3);
  assert.deepEqual(tree.root.findAllByProps({'aria-label':'Đáp án sắp xếp'}).map(x=>x.props.value),['quả lê','This is my book.']);
  assert.equal(audioInputs()[2].props.value,'https://example.invalid/2.mp3');
  const messages=[];
  window.alert=msg=>messages.push(msg);
  submitted.push({examId:'exam',finalScore:7.5,answers:{}});

  const before=structuredClone(assignment);
  await click('Chia điểm');
  await click('Áp dụng');
  await click('Lưu thay đổi');
  assert(saved.answerRevision);
  assert.equal(saved.totalScore,10);
  assert.equal(assignment.shareCode,before.shareCode);
  assert.equal(assignment.duration,42);
  assert.equal(submitted.length,1);
  assert.equal(submitted[0].finalScore,0);
  assert.deepEqual(submitted[0].answers,{});
  assert(messages[0].includes('chấm lại 1 bài'));

  submitted.pop();
  const oldExam=structuredClone(saved);
  const oldDelivery=assignment;
  saved.workspaceId='origin';
  oldDelivery.workspaceId='origin';
  const originSettings=structuredClone(saved.settings);
  await act(async()=>notify({docs:[{id:'exam',data:()=>saved}]}));
  assert(!text(tree.root).includes('Tạo bản sao tại đơn vị này'));
  assert(text(tree.root).includes('Sửa đề'));
  const chooseExam=async()=>{
    const button=tree.root.findAllByType('button').find(b=>text(b).trim()==='Chọn');
    await act(async()=>button.props.onClick());
    act(()=>tree.root.findByProps({'aria-label':'Chọn đề '+saved.title}).props.onChange({target:{checked:true}}));
  };
  const folderButton=tree.root.findAllByType('button').find(b=>text(b)==='Review folder'&&b.props.onContextMenu);
  const folderEvent={currentTarget:{getBoundingClientRect:()=>({left:0,bottom:0})},preventDefault(){},stopPropagation(){}};
  act(()=>folderButton.props.onContextMenu(folderEvent));
  assert(text(tree.root).includes('Tạo thư mục con'));
  await click('Đổi tên');
  const inline=tree.root.findByProps({'aria-label':'Tên mới'});
  assert.equal(inline.props.defaultValue,'Review folder');
  act(()=>inline.props.onKeyDown({...folderEvent,key:'Escape'}));
  assert.equal(tree.root.findAllByProps({'aria-label':'Tên mới'}).length,0);
  await chooseExam();
  await click('Di chuyển');
  const dest=tree.root.findAllByType('button').filter(b=>text(b).includes('Review folder'));
  assert.equal(dest.length,2);
  await act(async()=>dest.at(-1).props.onClick());
  assert.equal(saved.folderId,'archive');
  assert.equal(saved.workspaceId,'origin');
  await chooseExam();
  await click('Nhân bản đề');
  assert.equal(copies.length,1);
  assert.equal(copies[0].folderId,'archive');
  assert.equal(copies[0].status,'draft');
  await click('Đề cá nhân (Mặc định)');
  assert(!text(tree.root).includes('Sửa đề'));
  await click('Review folder');
  await click('Thiết lập');
  await click('Tổ chức kiểm tra');
  act(()=>duration().props.onChange({target:{value:'29'}}));
  await act(async()=>tree.root.findByType('form').props.onSubmit({preventDefault(){}}));
  assert.equal(tree.root.findByProps({readOnly:true}).props.value,'http://127.0.0.1:4173/?exam=second-link');
  assert.equal(assignment.workspaceId,'ws');
  assert.equal(assignment.examId,'exam');
  assert.equal(assignment.duration,29);
  assert.equal(oldDelivery.shareCode,'exam');
  assert.equal(oldDelivery.duration,42);
  assert.equal(saved.workspaceId,'origin');
  assert.deepEqual(saved.settings,originSettings);
  saved=oldExam;
  console.log('PASS: App import, student preview, back, save and reopen with Firestore mock');
  act(()=>tree.unmount());
  Object.assign(user,{role:'student',workspaceId:'ws',studentCode:'S1',classId:'class',id:process.env.TEST_STUDENT||'student'});
  globalThis.localStorage={getItem:k=>k==='edutest_session_user_v1'?JSON.stringify(user):storage.get(k)??null,
    setItem:(k,v)=>storage.set(k,v),removeItem:k=>storage.delete(k)};
  assignment={workspaceId:'ws',classId:'class',targetType:'class',examTitle:saved.title,examId:'exam',duration:35,
    totalScore:saved.totalScore,showAnswerMode:'after_submit',showScoreMode:'after_submit',shuffleMode:'all',monitorMode:'none'};
  const mount=async()=>{
    await act(async()=>{tree=create(React.createElement(mod.exports.default));});
    await click(text(tree.root).includes('Đang làm')?'Tiếp tục':text(tree.root).includes('Làm lại')?'Làm lại':'Làm bài');
    await click(text(tree.root).includes('Tiếp tục làm bài')?'Tiếp tục làm bài':assignment.mode==='practice'?'Bắt đầu luyện tập':'Bắt đầu thi');
    assert(!text(tree.root).includes('Chơi thử thách'));
  };
  const choose=(left,right)=>{
    for(const v of [left,right])act(()=>cards().find(x=>text(x).includes(v)).props.onClick());
  };
  const builderIndex = size => tree.root.findAllByProps({'aria-label':'Hàng đáp án'})
    .findIndex(board => board.findAllByType('button').length === size);
  await mount();
  const option=()=>tree.root.findAllByProps({type:'radio'}).find(x=>x.parent.findAllByProps({content:'5'}).length);
  if(saved.questions[0].type==='mcq')act(()=>option().props.onChange());
  choose('A whole sentence','Một câu.');
  for(const c of ['q','u','ả','l','ê'])take(builderIndex(5),c);
  for(const c of ['This is','my','book.'])take(builderIndex(3),c);
  act(()=>tree.unmount());
  await mount();
  assert.equal(row(builderIndex(5)).map(text).join(''),'quảlê');
  assert.equal(row(builderIndex(3)).map(text).join(' '),'This is my book.');
  if(saved.questions[0].type==='mcq')assert(option().props.checked);
  assert.equal(tree.root.findAllByType('line').filter(x=>x.props.stroke==='#0284c7').length,1);
  choose('Two','Hai');
  await click('Nộp bài');
  await click('Nộp ngay');
  assert.equal(submitted.length,1);
  assert.equal(submitted[0].correctCount,saved.questions[0].type==='mcq'?4:3);
  if(saved.questions[0].type==='mcq')assert.equal(submitted[0].answers[saved.questions[0].id],saved.questions[0].answer);
  assert(!storage.has('edutest_session_task_'+user.id));
  assert(!text(tree.root).includes('Chơi thử thách'));
  assert(text(tree.root).includes('Chi tiết đáp án'));
  act(()=>tree.unmount());
  assignment={...assignment,v3:true,mode:'practice',practiceAnswers:false,plays:2};
  await mount();
  const sound=tree.root.findByProps({'aria-label':'Tắt âm phản hồi'});
  act(()=>sound.props.onClick());
  const radio=tree.root.findAllByProps({type:'radio'});
  act(()=>radio.find(x=>x!==option()).props.onChange());
  assert(text(tree.root).includes('Chưa đúng'));
  assert(!text(tree.root).includes('Đáp án đúng'));
  act(()=>option().props.onChange());
  assert(text(tree.root).includes('Đúng rồi'));
  for(const label of ['A whole sentence','Một câu.','Two','Hai'])act(()=>cards().find(x=>text(x).includes(label)).props.onClick());
  const board=tree.root.findAllByProps({className:'practice-feedback'}).find(node=>node.findAllByType('button').some(button=>!button.props.disabled));
  act(()=>board.findByType('button').props.onClick());
  assert(text(board).includes('Đúng rồi'));
  await click('Nộp bài');await click('Nộp ngay');
  assert.equal(submitted.length,2);
  assert.equal(submitted.at(-1).correctCount,2);
  assert.equal(submitted.at(-1).events.length,0);
  assert(!text(tree.root).includes('Chơi thử thách'));
  act(()=>tree.unmount());
  assignment={...assignment,mode:'exam',v3:false};
  assignment={...assignment,showAnswerMode:'none',showScoreMode:'none'};
  await mount();
  await click('Nộp bài');await click('Nộp ngay');
  assert(!text(tree.root).includes('Chơi thử thách'));
  assert(!text(tree.root).includes('Chi tiết đáp án'));
  for(const pending of [true,false]){
    act(()=>tree.unmount());
    assignment={...assignment,showAnswerMode:'after_all',assignedStudentIds:pending?[user.id,'absent']:[user.id]};
    await mount();await click('Nộp bài');await click('Nộp ngay');
    assert.equal(text(tree.root).includes('Chi tiết đáp án'),!pending);
  }
  act(()=>tree.unmount());
  const listeners={};
  document.addEventListener=window.addEventListener=(key,fn)=>listeners[key]=fn;
  document.removeEventListener=window.removeEventListener=()=>{};
  const notices=[];
  globalThis.alert=msg=>notices.push(msg);
  assignment={...assignment,v3:true,lab:true,monitorMode:'on',maxAttempts:1,plays:2,shuffleOptions:true,showAnswerMode:'none'};
  submitted.length=0;
  window.location.search='?exam=task';
  if(process.env.TEST_BACKUP)globalThis.indexedDB=req('fake-indexeddb').indexedDB;
  const enter=async()=>{
    await act(async()=>{tree=create(React.createElement(mod.exports.default))});
    await click(text(tree.root).includes('Tiếp tục làm bài')?'Tiếp tục làm bài':'Bắt đầu thi');
    if(process.env.TEST_BACKUP)await act(async()=>{await new Promise(r=>setTimeout(r,100))});
  };
  await enter();
  if(process.env.TEST_BACKUP||process.env.TEST_QUOTA)localStorage.setItem=()=>{throw Error('quota')};
  act(()=>listeners.blur());
  document.hidden=true;
  act(()=>listeners.visibilitychange());
  document.hidden=false;
  act(()=>listeners.focus());
  const player=tree.root.findAllByType('audio')[0];
  const playback={currentTarget:{pause(){}}};
  assert(tree.root.findAllByType('button').some(button=>text(button)==='Nghe bài'));
  act(()=>player.props.onPlay(playback));
  assert(tree.root.findAllByType('button').some(button=>text(button)==='Tạm dừng'));
  assert(text(tree.root).includes('Còn 2/2'));
  act(()=>player.props.onPlaying(playback));
  act(()=>player.props.onPlaying(playback));
  assert(text(tree.root).includes('Còn 1/2'));
  if(process.env.TEST_QUOTA){
    assert(text(tree.root).includes('Không lưu được trên máy'));
    localStorage.setItem=(k,v)=>storage.set(k,v);
    await new Promise(r=>setTimeout(r,350));
    act(()=>listeners.blur());
    act(()=>listeners.focus());
  }
  if(process.env.TEST_BACKUP){
    await act(async()=>{await new Promise(r=>setTimeout(r,100))});
    assert(text(tree.root).includes('Đã lưu trên máy'));
    storage.clear();
    localStorage.setItem=(k,v)=>storage.set(k,v);
  }
  act(()=>tree.unmount());
  await enter();
  assert(text(tree.root).includes('Còn 1/2'));
  const key='edutest_session_task_'+user.id;
  const deadline=JSON.parse(storage.get(key)).deadline;
  choose('A whole sentence','Một câu.');
  if(process.env.TEST_TIMEOUT){
    window.navigator.onLine=false;
    act(()=>listeners.offline());
    const now=Date.now;
    Date.now=()=>deadline+100;
    try{await act(async()=>{await new Promise(r=>setTimeout(r,1200))})}finally{Date.now=now}
    assert.equal(JSON.parse(storage.get(key)).queued.autoTimeout,true);
  }else{
    failSubmit=true;
    await click('Nộp bài');await click('Nộp ngay');
    assert(text(tree.root).includes('Chưa nhận được xác nhận'));
  }
  if(process.env.TEST_BACKUP)await act(async()=>{await new Promise(r=>setTimeout(r,100))});
  const frozen=JSON.parse(storage.get(key));
  assert(Object.keys(frozen.answers).length>0);
  assert(frozen.queued.receiptCode);
  assert.equal(submitted.length,0);
  failSubmit=false;
  act(()=>tree.unmount());
  window.navigator.onLine=false;
  await enter();
  assert(text(tree.root).includes('Mất mạng'));
  assert.equal(JSON.parse(storage.get(key)).deadline,deadline);
  assert.equal(submitted.length,0);
  if(process.send){
    await new Promise(resolve=>{process.once('message',resolve);process.send({ready:user.id})});
  }
  window.navigator.onLine=true;
  act(()=>listeners.online());
  for(let i=0;i<100&&!submitted.length;i++)await act(async()=>{await new Promise(r=>setTimeout(r,60))});
  assert.equal(submitted.length,1);
  assert.equal(submitted[0].receiptCode,frozen.queued.receiptCode);
  assert.deepEqual(submitted[0].answers,frozen.answers);
  assert.equal(submitted[0].studentId,user.id);
  assert(!storage.has(key),JSON.stringify(notices));
  if(process.send)process.send({done:user.id});
  assert.equal(submitted.length,1);
  assert.equal(submitted[0].tabSwitchCount,process.env.TEST_QUOTA?2:1);
  assert.equal(submitted[0].events.length,frozen.queued.events.length);
  assert(frozen.queued.events.length>=3);
  assert(text(tree.root).includes('Nộp bài thành công'));
  act(()=>tree.unmount());
  await act(async()=>{tree=create(React.createElement(mod.exports.default))});
  assert(text(tree.root).includes('đã dùng hết'));
  console.log('PASS V3: link, events, audio resume, reload, failed submission, lab logout, attempt cap');
  assert(!spoken.some(u=>u.text.includes('đến với bài thi')));
  console.log('PASS: Student Exam, reload, submission, release policy and published practice',saved.questions.map(q=>q.type));
}finally{if(tree)act(()=>tree.unmount());}
