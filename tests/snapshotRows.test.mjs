import {test} from 'node:test';
import assert from 'node:assert/strict';
import {snapshotRows} from '../src/snapshotRows.js';
test('Firestore changes preserve untouched rows, prior state and order',()=>{
  const states=[];
  const receive=snapshotRows(rows=>states.push(rows));
  let reads=0;
  const doc=id=>({id,data:()=>{reads++;return {};}});
  receive({docs:[doc('a'),doc('b'),doc('c')]});
  receive({docChanges:()=>[
    {oldIndex:2,newIndex:0,doc:doc('c')},
    {oldIndex:2,newIndex:-1,doc:doc('b')},
    {oldIndex:-1,newIndex:1,doc:doc('d')}
  ]});
  receive({docChanges:()=>[]});
  assert.equal(states.length,2);
  assert.equal(reads,5);
  assert.deepEqual(states[0].map(x=>x.id),['a','b','c']);
  assert.deepEqual(states[1].map(x=>x.id),['c','d','a']);
  assert.equal(states[1][2],states[0][0]);
});
