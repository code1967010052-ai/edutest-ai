import {createRequire} from 'node:module';
import assert from 'node:assert/strict';
import {build} from 'esbuild';
const req=createRequire(process.env.STUDIO_TEST_DEPS+'/index.js');
const React=req('react'),{act,create}=req('react-test-renderer');
const out=await build({entryPoints:['src/components/StaffCreateForm.jsx'],platform:'node',bundle:true,format:'cjs',write:false,
 external:['react'],plugins:[{name:'mock',setup(b){b.onResolve({filter:/\/firebase$/},()=>({path:'memory',external:true}));}}]});
const mod={};
new Function('module','require',out.outputFiles[0].text)(mod,key=>key==='memory'?{ensureAuth:async()=>({getIdToken:async()=> 'mock'})}:req(key));
let tree,saved=0,notice='';
const calls=[];
const payload={action:'create',username:'example',staffRole:'teacher',password:'new-user',fullName:'Test',workspaceIds:['ws']};
const account={id:'admin-root',username:'Admin'};
const answers=[[401,{}],[401,{}],[200,{uid:account.id,manager:true}],[200,{id:'new'}],[403,{error:'denied'}]];
globalThis.fetch=async (_,opts)=>{
  calls.push(JSON.parse(opts.body));
  const [status,data]=answers.shift();
  return {status,ok:status===200,json:async()=>data};
};
act(()=>{tree=create(React.createElement(mod.exports.default,{account,payload,teachers:[],notify:v=>notice=v,onCreated:()=>saved++}))});
const send=async(password)=>{
  const input={value:password};
  await act(async()=>tree.root.findAllByType('form')[password?1:0].props.onSubmit({preventDefault(){},currentTarget:{elements:{namedItem:()=>input}}}));
  if(password)assert.equal(input.value,'');
};
await send();
await send('wrong');
assert.equal(saved,0);
assert.equal(tree.root.findAllByProps({role:'alert'}).length,1);
await send('correct');
assert.equal(saved,1);
assert.deepEqual(calls.map(c=>c.action),['create','login','login','create']);
assert.deepEqual(calls[3],payload);
assert.equal(tree.root.findAllByType('dialog').length,0);
await send();
assert.match(notice,/denied/);
assert.equal(tree.root.findAllByType('dialog').length,0);
act(()=>tree.unmount());
