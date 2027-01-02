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
let confirmRole=false;
globalThis.fetch=async(_,opts)=>{
  calls.push(JSON.parse(opts.body));
  const body=calls.at(-1);
  if(body.action==='staff-role')return {ok:true,json:async()=>confirmRole?
    {ok:true,id:body.id,staffRole:body.role,managedCenters:body.ids,authRevision:'new'}:{ok:true}};
  return {ok:true,json:async()=>({limits:{t1:false,t2:true}})};
};
let tree;
const teachers=[{id:'t1',username:'one',fullName:'Đặng Hoàng'},{id:'t2',username:'two',staffRole:'admin',fullName:'Hoàng'}];
function Directory(){
  const [rows,setRows]=React.useState(teachers);
  return React.createElement(mod.exports.default,{teachers:rows,onSaved:(prev,fields)=>setRows(rows.map(t=>t.id===prev.id?{...t,...fields}:t)),account:{id:'admin-root'},rootName:'Root',rootLogin:'Admin',workspaces:[{id:'w1',name:'Class'}]});
}
act(()=>{tree=create(React.createElement(Directory))});
await act(async()=>{await new Promise(resolve=>setTimeout(resolve,350))});
const audio=()=>tree.root.findByProps({'aria-label':'Âm thanh one'});
assert.equal(audio().props.value,false);
await act(async()=>audio().props.onChange({target:{value:'true'}}));
assert.equal(audio().props.value,true);
assert.equal(calls.at(-1).id,'t1');
act(()=>tree.root.findByProps({type:'search'}).props.onChange({target:{value:'dang hoang'}}));
assert.equal(tree.root.findAllByType('article').length,1);
const button=text=>tree.root.findAllByType('button').find(b=>b.props.children===text||b.children.includes(text));
act(()=>button('Phân quyền').props.onClick());
const role=tree.root.findByProps({'aria-label':'Vai trò'});
act(()=>role.props.onChange({target:{value:'admin'}}));
assert.equal(button('Lưu phân quyền').props.disabled,true);
act(()=>tree.root.findByType('dialog').findByProps({type:'checkbox'}).props.onChange({target:{checked:true}}));
await act(async()=>button('Lưu phân quyền').props.onClick());
assert.deepEqual(calls.at(-1),{action:'staff-role',role:'admin',id:'t1',ids:['w1']});
assert.equal(tree.root.findAllByType('dialog').length,1);
confirmRole=true;
await act(async()=>button('Lưu phân quyền').props.onClick());
assert.equal(tree.root.findAllByType('dialog').length,0);
act(()=>button('Phân quyền').props.onClick());
assert.equal(tree.root.findByProps({'aria-label':'Vai trò'}).props.value,'admin');
assert.equal(tree.root.findByType('dialog').findByProps({type:'checkbox'}).props.checked,true);
act(()=>tree.root.findByProps({'aria-label':'Vai trò'}).props.onChange({target:{value:'teacher'}}));
await act(async()=>button('Lưu phân quyền').props.onClick());
assert.deepEqual(calls.at(-1).ids,[]);
globalThis.window={confirm:()=>true};
await act(async()=>{button('Khôi phục mật khẩu').props.onClick();await new Promise(resolve=>setTimeout(resolve,10))});
assert.deepEqual(calls.at(-1),{action:'staff-reset',id:'t1'});
act(()=>tree.root.findByProps({'aria-label':'Lọc vai trò'}).props.onChange({target:{value:'admin'}}));
assert.equal(tree.root.findAllByType('article').length,0);
act(()=>tree.unmount());
