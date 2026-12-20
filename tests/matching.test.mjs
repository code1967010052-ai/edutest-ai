import test from 'node:test';
import assert from 'node:assert/strict';
import {newMatch,newPair,connect,groupTask,gradeMatch,validMatch,solution,complete} from '../src/modules/exam-studio/importer/matching.js';
import {numbered,projectStudio,packStudio,unpackStudio,validateStudio} from '../src/modules/exam-studio/importer/studioModel.js';
import {relocate} from '../src/modules/exam-studio/importer/structure.js';

test('Import keeps a sentence, excludes Example and never guesses the key from order',()=>{
  const rows=['A sentence with multiple words.','Two'].map((text,i)=>({type:'matching_pair',id:String(i),pair:{leftText:text,rightOptions:[{label:'A',text:'red'},{label:'B',text:'blue'}]},answer:i?'':'B'}));
  const example={...rows[0],id:'ex',isExample:true};
  const task=groupTask({questions:[example,...rows]});
  const [ex,g]=task.questions;
  assert.equal(ex,example);
  assert.equal(g.pairs.length,2);
  assert.equal(g.pairs[0].left.text,rows[0].pair.leftText);
  assert.deepEqual(g.links,{[g.pairs[0].left.id]:g.pairs[1].right.id});
  assert.equal(groupTask(task),task);
});

test('Grouping older matching questions keeps separate audio and play limits',async()=>{
  const rows=[1,2].map(n=>({id:'old'+n,type:'matching_pair',audioUrl:'https://example.invalid/'+n+'.mp3',maxPlays:n,allowSeek:false}));
  const exam=await projectStudio({sections:[{id:'s',tasks:[{id:'t',questions:rows}]}],mediaMap:{}});
  assert.equal(exam.questions.length,1);
  assert.deepEqual(exam.questions[0].studioAudio.map(a=>[a.url,a.maxPlays,a.seek]),rows.map(q=>[q.audioUrl,q.maxPlays,false]));
});

test('Image, text, number and audio matching survives movement and scores weighted pairs by stable IDs',async()=>{
  const g=newMatch(.15);
  g.audioUrl='https://example.invalid/sample.mp3';
  g.pairs.push(newPair(.35),newPair(.5));
  const [a,b,c]=g.pairs;
  a.left.mediaId='a';a.right.text='An entire sentence.';
  b.left.mediaId='b';b.right.mediaId='c';
  c.left.text='3';c.right.mediaId='d';
  for(const p of g.pairs)g.links=connect(g.links,p.left.id,p.right.id);
  const doc=numbered({title:'Test',grade:'2',subject:'English',duration:15,
    mediaMap:Object.fromEntries(['a','b','c','d'].map(k=>[k,{dataUrl:'https://example.invalid/'+k}])),
    sections:[{id:'s',tasks:[{id:'one',questions:[g]},{id:'two',questions:[]}]}]});
  const addr=(parent,id,kind='pairs')=>({parent,id,kind});
  const reordered=relocate(doc,addr(g.id,c.id),addr(g.id,a.id),false,()=>true);
  const moved=relocate(reordered,addr('one',g.id,'questions'),addr('two',null,'questions'),false,()=>true);
  const exam=await projectStudio(moved);
  validateStudio(exam);
  const [q]=exam.questions;
  assert.equal(q.groupId,'two');
  assert.equal(q.points,1);
  assert.equal(q.matchKey[0].id,c.id);
  assert.equal(q.studioAudio[0].url,g.audioUrl);
  assert.deepEqual(gradeMatch(q,solution(q)),{earned:1,correct:3,isCorrect:true});
  const changed=connect(solution(q),b.left.id,c.right.id);
  assert(!complete(q,changed));
  assert.equal(changed[c.left.id],undefined);
  assert.deepEqual(gradeMatch(q,changed),{earned:.15,correct:1,isCorrect:false});
  const restored=await projectStudio(unpackStudio(packStudio(moved,exam)));
  assert.deepEqual(restored.questions[0].matching,q.matching);
  assert.deepEqual(restored.questions[0].matchKey,q.matchKey);
  q.matchKey[0].rightId=q.matchKey[1].rightId;
  assert(!validMatch(q));
  assert.throws(()=>validateStudio(exam));
  q.matchKey[0].rightId='';
  assert(!validMatch(q));
});
