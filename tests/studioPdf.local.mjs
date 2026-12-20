// Optional local integration run. Supply a real PDF and isolated test dependencies.
import fs from 'node:fs';
import http from 'node:http';
import {createRequire} from 'node:module';
import assert from 'node:assert/strict';
import {extractPdfDocument} from '../src/modules/exam-studio/importer/pdfImporter.js';
import {analyzeExtractedDocument} from '../src/modules/exam-studio/importer/documentAnalyzer.js';
import {summarizeImportDocument} from '../src/modules/exam-studio/importer/primaryTaskTypes.js';
import {projectStudio, packStudio, unpackStudio, numbered} from '../src/modules/exam-studio/importer/studioModel.js';

import {buildSync} from 'esbuild';

if (!process.env.STUDIO_PDF || !process.env.STUDIO_TEST_DEPS) throw Error('Set STUDIO_PDF and STUDIO_TEST_DEPS');
const req=createRequire(process.env.STUDIO_TEST_DEPS+'/index.js');
const canvas=req('@napi-rs/canvas');
Object.assign(globalThis,{DOMMatrix:canvas.DOMMatrix,Path2D:canvas.Path2D,ImageData:canvas.ImageData});
const pdfjsLib=req('pdfjs-dist');
const pdfRequire=createRequire(req.resolve('pdfjs-dist'));
req.cache[req.resolve('pdfjs-dist')].require=name=>name==='canvas'?canvas:pdfRequire(name);
globalThis.window={pdfjsLib,requestAnimationFrame:setImmediate,addEventListener(){},removeEventListener(){},confirm:()=>true,alert:msg=>{throw Error(msg)}};
globalThis.document={createElement:()=>canvas.createCanvas(1,1)};
const server=http.createServer((_,res)=>fs.createReadStream(process.env.STUDIO_PDF).pipe(res));
await new Promise(ok=>server.listen(0,'127.0.0.1',ok));
let raw;
try {
  const url='http://127.0.0.1:'+server.address().port;
  const file=new File([await (await fetch(url)).blob()],'exam.pdf');
  console.log(url,file.size);
  raw=await extractPdfDocument(file);
}finally{server.close();}
const doc=numbered({...analyzeExtractedDocument(raw),subject:'Tiếng Anh',grade:'Lớp 2',duration:35});
const info=summarizeImportDocument(doc);
console.log(info);
assert.deepEqual([doc.pages.length,info.sectionCount,info.taskCount,info.questionCount],[4,2,7,25]);
assert.equal(info.mediaCount,26);
assert.equal(info.referencedMediaCount,26);
const React=req('react'),{create,act}=req('react-test-renderer');
const dir='./src/modules/exam-studio/importer/';
const build=buildSync({stdin:{contents:"export {default as View} from '"+dir+"ImportReviewWorkspace.jsx';export * from '"+dir+"useReviewDraft.js';",resolveDir:process.cwd()},bundle:true,format:'cjs',write:false,loader:{'.css':'empty'},external:['react']});
const mod={};
new Function('module','require',build.outputFiles[0].text)(mod,req);
const {View,useReviewDraft}=mod.exports;
globalThis.indexedDB=req('fake-indexeddb').indexedDB;
let h,tree,preview,closed=false;
const sample=process.env.STUDIO_MP3 ? new File([fs.readFileSync(process.env.STUDIO_MP3)],'real.mp3',{type:'audio/mpeg'}) : null;
let uploads=0;
async function upload(file) {
  assert(file.size>0);
  return '/api/listening/audio?id=testmock'+(++uploads);
}
function App(){
  h=useReviewDraft('test');
  return h.current?React.createElement(View,{draft:h,importDoc:h.current,onChangeDoc:h.change,upload,
    onPreview:async d=>{preview=await projectStudio(d);},onClose:()=>{closed=true;}}):null;
}
act(()=>{tree=create(React.createElement(App));});
act(()=>h.reset(doc));
const button=text=>tree.root.findAllByType('button').find(b=>b.children.join('').includes(text));
const click=async text=>act(async()=>{await button(text).props.onClick();});
const inputs=()=>tree.root.findAllByType('input').filter(b=>b.props.accept?.includes('.mp3'));
assert.equal(inputs().length,34);
const typeSelects=tree.root.findAllByType('select').filter(s=>s.findAllByProps({value:'single_choice'}).length);
assert.equal(typeSelects.length,25);
act(()=>typeSelects.at(-1).props.onChange({target:{value:'unscramble_letters'}}));
act(()=>typeSelects[4].props.onChange({target:{value:'single_choice'}}));
if(sample){
  for (const i of [0,1,2,7,33])await act(async()=>{inputs()[i].props.onChange({target:{files:[sample]}});});
  assert.equal(uploads,5);
}
const [s1,s2]=h.current.sections;
console.log('Tested types after teacher selection:',s1.tasks[0].questions[0].type,s1.tasks[1].questions[0].type,s2.tasks.at(-1).questions.at(-1).type);
if(sample) for(const node of [s1,s1.tasks[0],s1.tasks[0].questions[0],s1.tasks[1].questions[0],s2.tasks.at(-1).questions.at(-1)]) assert(node.audioUrl?.startsWith('/api/listening/audio'));
function drag(kind,sourceIndex,targetIndex){
  const handles=tree.root.findAll(n=>n.type==='button' && n.props.draggable && n.parent.children.includes(kind));
  const data=new Map();
  const event={preventDefault(){},stopPropagation(){},dataTransfer:{setData:(k,v)=>data.set(k,v),getData:k=>data.get(k)},currentTarget:{getBoundingClientRect:()=>({top:0,height:20})},clientY:1};
  act(()=>{handles[sourceIndex].props.onDragStart(event);handles[targetIndex].parent.props.onDrop(event);});
}
drag('Section ',1,0);
assert.equal(h.current.sections[0].id,s2.id);
await click('Hoàn tác');assert.equal(h.current.sections[0].id,s1.id);
await click('Làm lại');assert.equal(h.current.sections[0].id,s2.id);
await click('+ Sau');assert.equal(h.current.sections[2].id,s1.id);
await click('Hoàn tác');
const src=s1.tasks[1], dst=s2.tasks[0],q=src.questions[0];
const order=h.current.sections.flatMap(s=>s.tasks.flatMap(t=>t.questions.map(q=>q.id)));
drag('Câu ',order.indexOf(q.id),0);
const moved=h.current.sections[0].tasks[0].questions[0];
assert.equal(moved.taskId,dst.id);
assert.equal(moved.id,q.id);
assert.deepEqual(moved.mediaIds,q.mediaIds);
assert.equal(moved.audioUrl,q.audioUrl);
assert.equal(moved.answer,q.answer);
await click('Xác nhận');
assert.equal(preview.questions.length,25);
assert.equal(preview.questions[0].id,q.id);
assert.equal(closed,false);
assert.equal(tree.root.findAllByProps({role:'dialog'}).length,0);
await click('Quay lại');
assert.equal(tree.root.findAllByProps({role:'dialog'}).length,1);
await click('Tiếp tục chỉnh sửa');
await click('Quay lại');await click('Lưu và rời trang');assert(closed);assert(!h.dirty);
closed=false;
act(()=>h.change({...h.current,title:'temp'}));
await click('Quay lại');await click('Rời trang không lưu');assert(closed);assert.notEqual(h.current.title,'temp');
const original=h.current;
act(()=>h.reset(null));
await act(async()=>{await h.restore();});
assert.deepEqual(h.current.sections,original.sections);
assert.deepEqual(h.current.mediaMap,original.mediaMap);
const bytes=async p=>Buffer.from(await (await fetch(p.previewUrl)).arrayBuffer());
for(let i=0;i<4;i++)assert((await bytes(h.current.pages[i])).equals(await bytes(original.pages[i])));
const packed=packStudio(h.current,preview);
const reopened=unpackStudio(JSON.parse(JSON.stringify(packed)));
assert.deepEqual(reopened.sections,JSON.parse(JSON.stringify(h.current.sections)));
assert.deepEqual(reopened.mediaMap,JSON.parse(JSON.stringify(original.mediaMap)));
console.log('PASS',uploads,'mock uploads; exam bytes',Buffer.byteLength(JSON.stringify(packed)));
