// Local React smoke test with in-memory Firestore, no production services.
import {build} from 'esbuild';
import {createRequire} from 'node:module';
import assert from 'node:assert/strict';
const req=createRequire(process.env.STUDIO_TEST_DEPS+'/index.js');
const React=req('react'), {create,act}=req('react-test-renderer');
const out=await build({entryPoints:['src/App.jsx'],platform:'node',bundle:true,format:'cjs',write:false,loader:{'.css':'empty'},external:['react','firebase/*','mammoth'],define:{'import.meta.env':'{}'},
plugins:[{name:'memory',setup(b){b.onResolve({filter:/\/firebase$/},()=>({path:'memory',external:true}));}}]});
const mod={};
const user={id:'test',name:'Test',role:'teacher',workspaceIds:['ws']};
globalThis.localStorage={getItem:key=>key==='edutest_session_user_v1'?JSON.stringify(user):null,setItem(){},removeItem(){}};
globalThis.window={location:{search:''},addEventListener(){},removeEventListener(){},confirm:()=>true};
globalThis.document={documentElement:{style:{}},body:{style:{}}};
let saved,notify;
const ref=(...a)=>a.at(-1);
const firestore={
  collection:ref,doc:ref,getDoc:async()=>({exists:()=>true,data:()=>({})}),
  onSnapshot:(name,cb)=>{
    if(name==='workspaces')cb({docs:[{id:'ws',data:()=>({name:'Test'})}]});
    if(name==='exams')notify=cb;
    return ()=>{};
  },
  addDoc:async(name,data)=>{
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
  await click('Tạo đề mới');
  await click('Tạo đề không có hình ảnh');
  const area=tree.root.findAllByType('textarea').find(a=>a.props.rows===4);
  act(()=>area.props.onChange({target:{value:'Câu 1. 2 + 3 = ?\nA. 4\nB. 5\nC. 6\nD. 7'}}));
  await click('Quét');
  assert.equal(tree.root.findAllByProps({'data-prompt':true}).length,1);
  const audioInputs=()=>tree.root.findAllByType('input').filter(n=>n.props.placeholder?.includes('Dán đường dẫn âm thanh'));
  assert.equal(audioInputs().length,3);
  for (let i=0;i<3;i++)act(()=>audioInputs()[i].props.onChange({target:{value:'https://example.invalid/'+i+'.mp3'}}));
  await click('Xác nhận & Xem trước');
  assert.equal(tree.root.findAllByType('audio').length,3);
  await click('Quay lại Exam Studio');
  assert.equal(tree.root.findAllByProps({'data-prompt':true}).length,1);
  const radios=tree.root.findAllByProps({type:'radio'}).filter(x=>x.props.name?.startsWith('rev_ans_'));
  if(radios.length)act(()=>radios[1].props.onChange());
  else {
    const answer=tree.root.findAllByType('input').find(x=>x.props.placeholder?.includes('Nhập đáp án đúng'));
    act(()=>answer.props.onChange({target:{value:'5'}}));
  }
  await click('Lưu vào kho đề');
  assert(saved?.studioV2);
  assert.equal(saved.questions.length,1);
  assert.equal(saved.workspaceId,'ws');
  assert.equal(saved.questions[0].studioAudio.length,3);
  await click('Chỉnh sửa câu hỏi & đáp án');
  assert.equal(tree.root.findAllByProps({'data-prompt':true}).length,1);
  assert.equal(audioInputs()[2].props.value,'https://example.invalid/2.mp3');
  console.log('PASS: App import, student preview, back, save and reopen with Firestore mock');
}finally{if(tree)act(()=>tree.unmount());}
