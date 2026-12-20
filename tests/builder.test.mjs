import test from 'node:test';
import assert from 'node:assert/strict';
import {WORD,SENTENCE,repunctuate,prepareBuilder,generate,projectBuilder,letters,filled,assembled,correctBuilder,builderKey,validBuilder,place,tile} from '../src/modules/exam-studio/importer/builder.js';
import {numbered,projectStudio,packStudio,unpackStudio,validateStudio} from '../src/modules/exam-studio/importer/studioModel.js';

const make=(type,answer,mode)=>({type,answer,builder:generate(type,answer,mode)});
const project=q=>({...projectBuilder(q),answer:q.answer,builderKey:builderKey(q)});
test('Unicode graphemes, spaces, case and repeated letters',()=>{
  const q=project(make(WORD,'  quả lê  '.normalize('NFD')));
  assert.deepEqual(q.builder.groups,[3,2]);
  assert.equal(letters('ắ'.normalize('NFD')).length,1);
  assert.equal(letters('👩‍🏫').length,1);
  assert.equal(assembled(q,q.builderKey),'quả lê');
  assert(correctBuilder({...q,answer:'QUẢ LÊ'},q.builderKey));
  assert(!correctBuilder({...q,answer:'qua lê'},q.builderKey));
  const repeated=project(make(WORD,'book'));
  const ids=repeated.builderKey;
  assert.notEqual(ids[1],ids[2]);
  assert(correctBuilder(repeated,place(ids,ids[1],2)));
  assert(!filled(repeated.builder,[ids[0],ids[1],ids[1],ids[3]]));
  assert(!correctBuilder(repeated,ids.slice(1)));
  assert(!correctBuilder(repeated,[...ids].reverse()));
});
test('PDF slash sequence has no inferred answer and old short questions remain short',()=>{
  const q=prepareBuilder({id:'q',type:'needs_review',prompt:'z / u / i / q',answer:''});
  assert.equal(q.type,WORD);
  assert.equal(q.answer,'');
  assert(!validBuilder(project(q)));
  assert.equal(prepareBuilder(q),q);
  assert.equal(prepareBuilder({type:'short_answer',prompt:'What is it?'}).type,'short_answer');
  assert.equal(prepareBuilder({...q,type:'short_answer',builder:null,manualType:true,prompt:'a/b/c'}).type,'short_answer');
});
test('Sentence uses whole phrases, separate punctuation, exact completion and distractors',()=>{
  const item=make(SENTENCE,'This is my book.','separate');
  const b=item.builder;
  b.parts.splice(0,2,tile('This is'));
  b.extras.push(tile('their'));
  b.order=[...b.extras,...b.parts].map(t=>t.id);
  const q=project(item);
  const joined=repunctuate(b,'attached');
  assert.deepEqual(joined.parts.map(t=>t.text),['This is','my','book.']);
  assert.deepEqual(repunctuate(joined,'separate').parts.map(t=>t.text),['This is','my','book','.']);
  assert.equal(q.builder.cards.at(-1).text,'.');
  assert.equal(assembled(q,q.builderKey),item.answer);
  assert(validBuilder(q));
  assert(!correctBuilder(q,q.builderKey.slice(0,-1)));
  assert(!correctBuilder(q,q.builderKey.with(1,b.extras[0].id)));
  assert(!correctBuilder(q,q.builderKey.with(0,'unknown')));
});
test('Builder preserves cards, image, audio, points and excludes Example through storage',async()=>{
  const item={id:'a',...make(WORD,'quiz'),mediaIds:['img'],audioUrl:'https://example.invalid/test.mp3',points:.75};
  const doc=numbered({title:'Test',grade:'2',subject:'English',duration:15,mediaMap:{img:{dataUrl:'https://example.invalid/image.png'}},
    sections:[{id:'s',tasks:[{id:'t',questions:[{...item,id:'ex',isExample:true},item]}]}]});
  const exam=await projectStudio(doc);
  validateStudio(exam);
  assert.equal(exam.questions.length,1);
  assert.equal(exam.totalScore,.75);
  const restored=await projectStudio(unpackStudio(packStudio(doc,exam)));
  const [q]=restored.questions;
  assert.deepEqual(q.builder,exam.questions[0].builder);
  assert.equal(q.imageUrl,doc.mediaMap.img.dataUrl);
  assert.equal(q.studioAudio[0].url,item.audioUrl);
  assert(correctBuilder(q,q.builderKey));
  q.builder.cards[0].text='xx';
  assert.throws(()=>validateStudio(restored));
});
