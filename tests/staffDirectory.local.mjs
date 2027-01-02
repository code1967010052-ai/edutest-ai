import {createRequire} from 'node:module';
import assert from 'node:assert/strict';
import {build} from 'esbuild';
const req=createRequire(process.env.STUDIO_TEST_DEPS+'/index.js');
const React=req('react'),{act,create}=req('react-test-renderer');
globalThis.IS_REACT_ACT_ENVIRONMENT=true;
const out=await build({entryPoints:['src/components/StaffDirectory.jsx'],platform:'node',bundle:true,format:'cjs',write:false,
 loader:{'.css':'empty'},external:['react'],plugins:[{name:'mock',setup(b){b.onResolve({filter:/\/firebase$/},()=>({path:'memory',external:true}));}}]});
const mod={};
new Function('module','require',out.outputFiles[0].text)(mod,key=>key==='memory'?{ensureAuth:async()=>({getIdToken:async()=> 'mock'})}:req(key));
const calls=[];
globalThis.fetch=async(_,opts)=>{
  calls.push(JSON.parse(opts.body));
  return {ok:true,json:async()=>({limits:{t1:false,t2:true}})};
};
let tree;
const teachers=[{id:'t1',username:'one',fullName:'Đặng Hoàng'},{id:'t2',username:'two',staffRole:'admin',fullName:'Hoàng'}];
act(()=>{tree=create(React.createElement(mod.exports.default,{account:{id:'admin-root'},rootName:'Root',rootLogin:'Admin',teachers}))});
await act(async()=>{await new Promise(resolve=>setTimeout(resolve,350))});
const audio=()=>tree.root.findByProps({'aria-label':'Âm thanh one'});
assert.equal(audio().props.value,false);
await act(async()=>audio().props.onChange({target:{value:'true'}}));
assert.equal(audio().props.value,true);
assert.equal(calls.at(-1).id,'t1');
act(()=>tree.root.findByProps({type:'search'}).props.onChange({target:{value:'dang hoang'}}));
assert.equal(tree.root.findAllByType('article').length,1);
act(()=>tree.root.findByProps({'aria-label':'Lọc vai trò'}).props.onChange({target:{value:'admin'}}));
assert.equal(tree.root.findAllByType('article').length,0);
act(()=>tree.unmount());
