import test from 'node:test';
import assert from 'node:assert/strict';
import {pinSheet} from '../src/modules/exam-studio/pinSheet.js';

test('PIN sheet keeps codes, class and names as plain text in groups of ten',()=>{
  const cards=Array.from({length:23},(_,i)=>({number:i+1,name:'Học sinh <script>'+i,code:'HS'+i,pin:String(100000+i)}));
  const html=pinSheet(cards,'Lớp 2A & B');
  assert.equal(html.match(/<article>/g).length,23);
  assert.deepEqual(html.split('<section>').slice(1).map(page=>page.match(/<article>/g).length),[10,10,3]);
  assert.ok(html.includes('Lớp 2A &amp; B'));
  assert.ok(!html.includes('<script>'));
  assert.ok(html.includes('HS22</b>'));
  for(const row of cards)assert.equal(html.split('<em>'+row.pin+'</em>').length,2);
  assert.ok(!pinSheet([], 'B').includes('<article>'));
});
