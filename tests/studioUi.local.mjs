import {createRequire} from 'node:module';
import {buildSync} from 'esbuild';
import assert from 'node:assert/strict';
import {fromQuestions,numbered,projectStudio,validateStudio} from '../src/modules/exam-studio/importer/studioModel.js';
import {relocate} from '../src/modules/exam-studio/importer/structure.js';

// Run from studioPdf.local.mjs with STUDIO_DOM_DEPS pointing at jsdom.
export async function checkUi(pdf){
  const req=createRequire(import.meta.url);
  const {JSDOM}=createRequire(process.env.STUDIO_DOM_DEPS+'/index.js')('jsdom');
  const {window}=new JSDOM('<main></main>',{url:'http://localhost/'});
  const {document}=window;
  Object.assign(globalThis,{window,document,HTMLElement:window.HTMLElement,IS_REACT_ACT_ENVIRONMENT:true});
  const React=req('react'),{act,createElement:h}=React;
  const root=req('react-dom/client').createRoot(document.querySelector('main'));
  const path='./src/modules/exam-studio/importer/';
  const out=buildSync({stdin:{contents:"export {default as View} from '"+path+"ImportReviewWorkspace.jsx';export {TrueFalseBoard} from '"+path+"TrueFalseBoard.jsx';",resolveDir:process.cwd()},bundle:true,format:'cjs',write:false,loader:{'.css':'empty'},external:['react']});
  const mod={};
  new Function('module','require',out.outputFiles[0].text)(mod,req);
  const {View,TrueFalseBoard}=mod.exports;
  const query=selector=>document.querySelector(selector);
  const all=selector=>Array.from(document.querySelectorAll(selector));
  let scrolled;
  window.HTMLElement.prototype.scrollIntoView=function(){scrolled=this;};
  window.HTMLDialogElement.prototype.showModal=function(){this.open=true;};
  window.HTMLDialogElement.prototype.close=function(){this.open=false;};
  const click=async node=>{assert(node);await act(async()=>node.click());};
  const button=label=>all('button').find(x=>x.textContent.trim()===label);
  const exam=await projectStudio(pdf);
  const tf=exam.questions.find(q=>q.type==='true_false'&&q.imageUrl);
  assert(tf);
  function Board(){
    const [value,onChange]=React.useState({});
    return h(TrueFalseBoard,{q:tf,Text:({content})=>h('p',{},content),value,onChange});
  }
  for(const width of [375,1366]){
    window.innerWidth=width;
    await act(async()=>root.render(h(Board,{key:width})));
    assert.equal(query('.tf-thumb img').src,tf.imageUrl);
    await click(query('.tf-thumb'));
    assert(query('dialog').open);
    assert.equal(query('dialog img').src,tf.imageUrl);
    act(()=>query('dialog').dispatchEvent(new window.KeyboardEvent('keydown',{key:'Escape',bubbles:true})));
    assert(!query('dialog').open);
    await click(query('.tf-thumb'));await click(query('[aria-label="Đóng ảnh"]'));
    assert(!query('dialog').open);
    for(const v of ['T','F']){
      await click(query('[data-choice='+v+']'));
      assert.equal(query('[aria-pressed=true]').dataset.choice,v);
      assert.equal(all('[aria-pressed=true]').length,1);
    }
    assert(!query('input[type=radio]'));
  }
  const text=fromQuestions([
    {id:'single',type:'mcq',options:['A','B'],prompt:'Which?'},
    {id:'group',type:'true_false',statements:[{id:'a',text:'one',answer:'T'},{id:'b',text:'two',answer:''}]},
    {id:'short',type:'short',prompt:'Why?'}
  ],{sourceType:'text',title:'Test',grade:'2',subject:'English',duration:30});
  let doc,change;
  function Editor({initial}){
    [doc,change]=React.useState(initial);
    return h(View,{draft:{dirty:true},importDoc:doc,onChangeDoc:change,onPublish:async d=>validateStudio(await projectStudio(d))});
  }
  const wait=()=>act(async()=>new Promise(resolve=>setTimeout(resolve,220)));
  for(const initial of [text,pdf]){
    await act(async()=>root.render(h(Editor,{initial:numbered(initial),key:initial.sourceType||'pdf'})));
    assert.equal(all('[aria-label="Đoạn đọc chung"]').length,0);
    await click(button('+ Thêm đoạn đọc chung'));
    const passage=query('[aria-label="Đoạn đọc chung"]');
    act(()=>{
      Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype,'value').set.call(passage,'Real passage');
      passage.dispatchEvent(new window.Event('input',{bubbles:true}));
    });
    assert.equal(doc.sections[0].tasks[0].passage,'Real passage');
    const toggle=()=>query('[aria-label^="Mở hoặc thu gọn"]');
    await click(toggle());
    await click(button('Lưu vào kho đề'));
    const issues=()=>all('[role=alert] button').filter(x=>x.textContent.startsWith('Câu '));
    assert.equal(issues().length,initial===text?3:25);
    await click(issues()[0]);
    assert.equal(toggle().getAttribute('aria-expanded'),'true');
    assert.equal(query('[aria-label="Đoạn đọc chung"]').value,'Real passage');
    assert.equal(document.activeElement,scrolled);
    if(initial===text){
      assert.equal(scrolled.name,'rev_ans_single');
      await click(scrolled);await wait();
      assert.equal(issues().length,2);
      await click(issues()[0]);
      assert.equal(scrolled.dataset.part,'b');
      const parent=doc.sections[0].tasks[0].id;
      const address=id=>({kind:'questions',parent,id});
      act(()=>change(d=>relocate(d,address('short'),address('single'))));
      await wait();
      await click(issues()[0]);
      assert.equal(scrolled.closest('[id^=studio-q]').id,'studio-q-short');
      await click(issues()[1]);assert.equal(scrolled.dataset.part,'b');
    }else{
      assert.equal(scrolled.dataset.field,'link');
      assert.equal(scrolled.closest('[data-part]').dataset.part,doc.sections[0].tasks[0].questions[0].pairs[0].id);
      for(const issue of issues()){
        await click(issue);
        assert.equal(scrolled,document.activeElement);
        assert(scrolled.closest('.studio-highlight'));
      }
      const taskBars=all('[aria-label="Dạng Task"]').map(s=>s.closest('.studio-order'));
      const data=new Map();
      const transfer={types:[],setData(k,v){data.set(k,v);this.types.push(k);},getData:k=>data.get(k)};
      function dragEvent(target,type){
        const event=new window.Event(type,{bubbles:true,cancelable:true});
        Object.assign(event,{dataTransfer:transfer,clientY:-1});
        act(()=>target.dispatchEvent(event));
      }
      const first=doc.sections[0].tasks[0];
      dragEvent(taskBars[1].querySelector('[draggable]'),'dragstart');
      dragEvent(taskBars[0],'drop');
      assert.equal(doc.sections[0].tasks[1].id,first.id);
      assert.equal(doc.sections[0].tasks[1].passage,'Real passage');
      await wait();
      await click(issues().find(x=>x.textContent.includes('cặp 1')));
      assert.equal(scrolled.closest('[data-part]').dataset.part,first.questions[0].pairs[0].id);
    }
  }
  act(()=>root.unmount());
  window.close();
  console.log('PASS DOM: PDF True/False, zoom, Escape, passage, navigation, reorder, both import modes');
}
