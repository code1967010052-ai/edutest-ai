import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createListeningPictureQuestions} from '../src/listeningPictureTemplates.js';
test('Listening picture templates use grouped, individually graded choices and a display-only example',()=>{
  let serial=0;
  const make=type=>({id:String(++serial),type});
  for(const [kind,labels,options,example,points] of [
    ['number',['A','B','C','D'],['1','2','3','4'],'0',1],
    ['tick',['1','2','3'],['✓','✗'],'✓',0.75],
  ]){
    const questions=createListeningPictureQuestions(kind,make);
    assert.deepEqual(questions.map(q=>q.questionRef),labels);
    assert.ok(questions.every(q=>q.type==='mcq'&&q.isListening&&q.fixedOrder&&q.answer===''));
    assert.ok(questions.every(q=>q.groupId===questions[0].groupId));
    assert.deepEqual(questions[0].options,options);
    assert.equal(questions.reduce((sum,q)=>sum+q.points,0),points);
    assert.deepEqual(questions.flatMap(q=>q.groupExample ? [q.groupExample] : []),[example]);
  }
});
