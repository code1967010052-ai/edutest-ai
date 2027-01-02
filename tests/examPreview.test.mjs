import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {preview} from '../api/exam.js';

const html=readFileSync('index.html','utf8');
test('share card uses assignment title safely and keeps the app and parent image',async()=>{
  const row={data:()=>({examTitle:'Toán "A" & <B> $&',mode:'practice',studentName:'secret'})};
  const db={collection:()=>({where(){return this},select(){return this},limit(){return this},get:()=>({docs:[row]})})};
  const result=await preview(html,'abc123',()=>db);
  assert.ok(result.includes('og:title" content="Toán &quot;A&quot; &amp; &lt;B&gt; $&amp; | EduTest AI'));
  assert.ok(result.includes('/?exam=abc123'));
  assert.ok(result.includes('Bài luyện tập'));
  assert.ok(result.includes('og-phu-huynh.png'));
  assert.ok(result.includes('id="root"'));
  assert.ok(!result.includes('secret'));
  assert.equal(await preview(html,'../test'),html);
});
test('legacy assignment IDs fall back to document lookup',async()=>{
  const db={collection:()=>({where(){return this},select(){return this},limit(){return this},get:()=>({docs:[]}),doc:id=>id}),
    getAll:id=>[{data:()=>id==='old'?{examTitle:'English 2'}:undefined}]};
  assert.ok((await preview(html,'old',()=>db)).includes('English 2 | EduTest AI'));
  assert.equal(await preview(html,'missing',()=>db),html);
});
