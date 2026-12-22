// Optional local integration run. Supply a real PDF and isolated test dependencies.
import fs from 'node:fs';
import http from 'node:http';
import {createRequire} from 'node:module';
import assert from 'node:assert/strict';
import {extractPdfDocument} from '../src/modules/exam-studio/importer/pdfImporter.js';
import {importStudio} from '../src/modules/exam-studio/importer/studioImport.js';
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
const doc=numbered({...importStudio(raw),subject:'Tiếng Anh',grade:'Lớp 2',duration:35});
const info=summarizeImportDocument(doc);
console.log(info);
if(process.env.STUDIO_LAYOUT_TEST){
  assert.deepEqual([doc.pages.length,info.sectionCount,info.taskCount,info.cardCount,info.questionCount,info.totalPoints],[4,3,5,14,15,7.5]);
  assert.equal(info.mediaCount,19);
  assert.equal(info.referencedMediaCount,19);
  assert.equal(info.missingAnswerQuestions,15);
  const [pictures,words,tf,match,writing]=doc.sections.flatMap(s=>s.tasks.map(t=>t.questions));
  assert.deepEqual(pictures.map(q=>q.options.length),[3,3,3]);
  assert.deepEqual(words.map(q=>q.options.map(o=>o.text)),[['doing a quiz','riding a bike','colouring a square'],['juice','jam','jelly']]);
  assert.deepEqual(tf.map(q=>q.prompt),['jam','answer a question','pasta']);
  assert(tf.every(q=>q.type==='true_false'));
  assert.deepEqual(match[0].pairs.map(p=>p.left.text),['I am at the seaside.','Let’s look at the sail!']);
  assert.deepEqual(writing.map(q=>q.builder.parts.map(p=>p.text).join('/')),['popcorn/I/like','kite/a/It’s','orange/It/is','jelly/the/Pass/me','a/van/It’s']);
  const ids=[...pictures.flatMap(q=>q.options.map(o=>o.mediaId)),...tf.flatMap(q=>q.mediaIds),
    ...match[0].pairs.map(p=>p.right.mediaId),...writing.flatMap(q=>q.mediaIds)];
  assert.deepEqual(ids,raw.mediaList.map(m=>m.id));
  const exam=await projectStudio(doc);
  assert.equal(exam.totalScore,7.5);
  const restored=unpackStudio(packStudio(doc,exam));
  assert.deepEqual((await projectStudio(restored)).questions.map(q=>q.optionImages),exam.questions.map(q=>q.optionImages));
  console.log('PASS real PDF: all 19 images assigned in source order and options restored');
  process.exit(0);
}
assert.deepEqual([doc.pages.length,info.sectionCount,info.taskCount,info.questionCount],[4,2,7,25]);
assert.equal(info.cardCount,20);
assert.equal(info.mediaCount,26);
assert.equal(info.referencedMediaCount,26);
const React=req('react'),{create,act}=req('react-test-renderer');
const dir='./src/modules/exam-studio/importer/';
const build=buildSync({stdin:{contents:"export {Practice} from '"+dir+"Practice.jsx';export {default as View} from '"+dir+"ImportReviewWorkspace.jsx';export * from '"+dir+"useReviewDraft.js';",resolveDir:process.cwd()},bundle:true,format:'cjs',write:false,loader:{'.css':'empty'},external:['react']});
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
assert.equal(inputs().length,30);
await click('Chia điểm');
const sum=()=>summarizeImportDocument(h.current).totalPoints;
assert.equal(sum(),10);
assert(h.current.sections.flatMap(s=>s.tasks.flatMap(t=>t.questions.flatMap(q=>q.pairs||[q]))).every(x=>x.points===.4));
await click('Hoàn tác');assert.equal(sum(),6.25);
await click('Làm lại');assert.equal(sum(),10);
const score=tree.root.findByProps({'aria-label':'Điểm câu 2'});
act(()=>score.props.onChange({target:{value:'0,2'}}));
assert.equal(sum(),9.8);
assert(JSON.stringify(tree.toJSON()).includes('Thiếu'));
act(()=>score.props.onBlur());
await click('Hoàn tác');assert.equal(sum(),10);
const matchGroups=doc.sections.flatMap(s=>s.tasks.flatMap(t=>t.questions)).filter(q=>q.type==='matching');
assert.deepEqual(matchGroups.map(q=>q.pairs.length),[4,3]);
for(const g of matchGroups){
  assert.deepEqual(g.links,{});
  assert(g.pairs.every(p=>doc.mediaMap[p.right.mediaId]?.dataUrl));
}
assert.deepEqual(matchGroups[0].pairs.map(p=>p.left.text),['1','2','3','4']);
assert(matchGroups[1].pairs.some(p=>p.left.text.includes('sunny day')));
const keySelect=tree.root.findAllByType('select').find(x=>x.findAllByType('option').some(o=>o.children.includes('Chưa ghép')));
const [first,second]=matchGroups[0].pairs;
act(()=>keySelect.props.onChange({target:{value:second.right.id}}));
drag('Cặp ',1,0);
const movedGroup=h.current.sections[0].tasks[0].questions[0];
assert.equal(movedGroup.pairs[0].id,second.id);
assert.equal(movedGroup.links[first.left.id],second.right.id);
const typeSelects=tree.root.findAllByType('select').filter(s=>s.findAllByProps({value:'single_choice'}).length);
assert.equal(typeSelects.length,18);
const lastTask=h.current.sections.at(-1).tasks.at(-1);
assert(lastTask.questions.every(q=>q.type==='unscramble_letters'&&!q.answer));
assert.equal(lastTask.questions[1].builder.parts.map(t=>t.text).join(''),'zuiq');
act(()=>tree.root.findAllByProps({'aria-label':'Đáp án sắp xếp'})[1].props.onChange({target:{value:'quiz'}}));
act(()=>typeSelects[0].props.onChange({target:{value:'single_choice'}}));
if(sample){
  for (const i of [1,2,3,5,29])await act(async()=>{inputs()[i].props.onChange({target:{files:[sample]}});});
  assert.equal(uploads,5);
}
// Use extracted assets to author new pairs without changing the fixture for later checks.
const baseline=h.current;
await click('Thêm cặp nối');
const group=()=>h.current.sections[0].tasks[0].questions[0];
const field=(label,value)=>act(()=>tree.root.findAllByProps({'aria-label':label})[0].props.onChange({target:{value}}));
const [img1,img2]=Object.keys(doc.mediaMap);
field('Bố cục nối','caption');
field('Kho ảnh Vế trái 5',img1);
field('Vế phải 5','This is a complete sentence.');
const added=group().pairs.at(-1);
assert.equal(group().links[added.left.id],added.right.id);
assert.equal(group().pairs.length,5);
field('Bố cục nối','images');
await click('Thêm cặp nối');
field('Kho ảnh Vế trái 6',img2);
field('Kho ảnh Vế phải 6',img1);
const imagePair=group().pairs.at(-1);
assert.equal(group().links[imagePair.left.id],imagePair.right.id);
assert.equal(imagePair.right.mediaId,img1);
const pairImage=doc.mediaMap[img2].dataUrl;
const realImage=new File([await (await fetch(pairImage)).blob()],'picture.png',{type:'image/png'});
globalThis.FileReader=class{
  readAsDataURL(file){this.result=pairImage;assert.equal(file,realImage);this.onload();}
};
act(()=>tree.root.findAllByProps({'aria-label':'Kho ảnh Vế phải 6'})[0].parent.props.onPaste({preventDefault(){},clipboardData:{files:[realImage]}}));
assert.equal(h.current.mediaMap[group().pairs.at(-1).right.mediaId].dataUrl,pairImage);
assert.equal(group().links[imagePair.left.id],imagePair.right.id);
act(()=>h.reset(baseline));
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
assert.equal(preview.questions.length,20);
const quiz=preview.questions.find(q=>q.id===lastTask.questions[1].id);
assert.equal(quiz.answer,'quiz');
assert.deepEqual(quiz.builder.groups,[4]);
assert.equal(quiz.imageUrl,doc.mediaMap[lastTask.questions[1].mediaIds[0]]?.dataUrl||'');
assert.equal(preview.questions[0].id,q.id);
const listening=preview.questions.find(x=>x.id===movedGroup.id);
assert.equal(listening.matchKey[1].rightId,second.right.id);
assert.equal(listening.matching.right[0].imageUrl,doc.mediaMap[second.right.mediaId].dataUrl);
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
const restoredExam=await projectStudio(reopened);
assert.deepEqual(restoredExam.questions.map(q=>q.id),preview.questions.map(q=>q.id));
for(const q of restoredExam.questions){
  const original=preview.questions.find(item=>item.id===q.id);
  for(const field of ['matching','matchKey','builder','builderKey','studioAudio','imageUrl','optionImages','points'])
    assert.deepEqual(q[field],original[field]);
}
act(()=>tree.unmount());
const {correctBuilder}=await import('../src/modules/exam-studio/importer/builder.js');
const restoredQuiz=restoredExam.questions.find(q=>q.id===quiz.id);
act(()=>{tree=create(React.createElement(mod.exports.Practice,{
  questions:[restoredQuiz],Text:({content})=>React.createElement('p',{},content),
  evaluate:([q],answers)=>({details:[{isCorrect:correctBuilder(q,answers[q.id])}]})
}));});
await click('Chơi thử thách');
if(quiz.imageUrl)assert(tree.root.findAllByProps({src:quiz.imageUrl}).length);
for(const c of 'quiz'){
  const t=tree.root.findByProps({'aria-label':'Thẻ nguồn'}).findAllByType('button').find(x=>x.children[0]===c);
  act(()=>t.props.onClick());
}
await click('Kiểm tra đáp án');
assert(JSON.stringify(tree.toJSON()).includes('Chính xác'));
await click('Tổng kết');
assert(JSON.stringify(tree.toJSON()).includes('Hoàn thành'));
act(()=>tree.unmount());
if(process.env.STUDIO_DOM_DEPS)await (await import('./studioUi.local.mjs')).checkUi(doc);
console.log('PASS',uploads,'mock uploads; exam bytes',Buffer.byteLength(JSON.stringify(packed)));
