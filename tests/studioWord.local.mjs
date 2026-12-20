import assert from 'node:assert/strict';
import {importStudio} from '../src/modules/exam-studio/importer/studioImport.js';
import {mergeMaterial} from '../src/modules/exam-studio/importer/teacherMaterial.js';
import {prepareForStorage,projectStudio,packStudio,unpackStudio,validateStudio} from '../src/modules/exam-studio/importer/studioModel.js';
import {allocate} from '../src/modules/exam-studio/importer/scores.js';

let tested=0;
import fs from 'node:fs';
import {createRequire} from 'node:module';
import {extractDocxDocument} from '../src/modules/exam-studio/importer/docxImporter.js';
import {analyzeExtractedDocument} from '../src/modules/exam-studio/importer/documentAnalyzer.js';
const {JSDOM}=createRequire(process.env.STUDIO_DOM_DEPS+'/index.js')('jsdom');
globalThis.DOMParser=new JSDOM().window.DOMParser;
const folder=process.env.STUDIO_WORD_DIR||process.env.USERPROFILE+'/Downloads/';
const canvas=createRequire(process.env.STUDIO_TEST_DEPS+'/index.js')('@napi-rs/canvas');
globalThis.document={createElement:()=>canvas.createCanvas(1,1)};
globalThis.Image=canvas.Image;
for(const f of ['End-of-term test 1 (Semester 1).docx','End-of-term test 1 (Semester 1) .docx']){
const raw=await extractDocxDocument(new File([fs.readFileSync(folder+f)],f));
const d=importStudio(raw);
const tasks=d.sections.flatMap(s=>s.tasks);
const nine=f.includes(') .');
assert.equal(tasks.length,nine?9:5);
const units=tasks.flatMap(t=>t.questions.flatMap(q=>q.pairs||[q]));
const keys=units.filter(x=>x.autoFields?.answer).length;
const scripts=units.filter(x=>x.audioScript).length;
assert.equal(keys,nine?24:15);
assert.equal(scripts,nine?12:8);
assert.equal(d.materialWarnings.length,nine?6:1);
assert(d.sourceText.includes('ANSWER KEY'));
if(nine){
  assert.equal(tasks[0].questions[0].links[tasks[0].questions[0].pairs[0].left.id],tasks[0].questions[0].pairs[3].right.id);
  assert(tasks[4].questions.concat(tasks[5].questions).every(q=>!q.answer));
  assert.equal(tasks[2].questions[0].answer,'September');
  assert.equal(tasks[7].questions[0].mediaIds.length,0);
}else{
  assert.equal(tasks[1].questions[3].answer,'');
  assert.equal(tasks[3].questions[1].answer,'10|10 years old');
  assert(tasks[4].explanation.includes('Suggested questions'));
}
assert(!units.some(x=>x.audioUrl));
const doc=await prepareForStorage({...allocate(d,10),grade:'3',subject:'English',duration:35});
const exam=await projectStudio(doc);
assert.equal(exam.totalScore,10);
assert.throws(()=>validateStudio(exam));
assert(!JSON.stringify(exam.questions).includes('Audio script:'));
const packed=packStudio(doc,exam);
const restored=unpackStudio(packed);
assert.deepEqual(restored.sections,JSON.parse(JSON.stringify(doc.sections)));
assert.equal(Object.keys(restored.mediaMap).length,Object.keys(raw.mediaMap).length);
const edited=restored.sections[0].tasks[nine?2:0].questions[0];
edited.answer='manual';
assert.equal(mergeMaterial(restored,restored.teacherRaw).sections[0].tasks[nine?2:0].questions[0].answer,'manual');
console.log('PASS',f,{tasks:tasks.length,keys,scripts,issues:d.materialWarnings.length,bytes:Buffer.byteLength(JSON.stringify(packed))});
tested++;
}
assert.equal(tested,2);
