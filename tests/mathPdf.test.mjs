import test from 'node:test';
import assert from 'node:assert/strict';
import {planMathPdf,composeMathPdf} from '../src/modules/exam-studio/importer/mathPdf.js';
import {projectStudio,validateStudio,packStudio,unpackStudio} from '../src/modules/exam-studio/importer/studioModel.js';
import {prepareAttempt} from '../src/modules/exam-studio/publishing.js';

const line=(pageNumber,y,plainText)=>({pageNumber,plainText,bbox:{x:.06,y,w:.8,h:.017}});
const lines=[
  line(1,.1,'Môn: Toán học'),
  line(1,.2,'Phần I: Trắc nghiệm nhiều phương án lựa chọn. Thí sinh trả lời từ câu 1 đến câu 1.'),
  line(1,.73,'Câu 1. u 1 = 2'),
  line(2,.06,'D. 5'),
  line(2,.2,'Phần II: Câu trắc nghiệm đúng sai.'),
  line(2,.3,'Câu 1. Xét tích phân'),
  line(2,.5,'Phần III: Trắc nghiệm trả lời ngắn.'),
  line(2,.6,'Câu 1. Tính giá trị của x'),
  line(2,.75,'--- Hết ---'),
  line(3,.15,'Phần I: Trắc nghiệm nhiều phương án lựa chọn (3 điểm)'),
  line(3,.2,'1) D'),
  line(3,.3,'Câu 1. Bản chép câu hỏi trong phần lời giải'),
  line(4,.15,'Phần II: Trắc nghiệm đúng sai (4 điểm)'),
  line(4,.2,'1) ĐSĐS'),
  line(5,.15,'Phần III: Trắc nghiệm trả lời ngắn (3 điểm)'),
  line(5,.2,'1) 0,86'),
];

test('imports original math crops across pages, uses scoped keys and keeps the printed option order',async()=>{
  const plan=planMathPdf(lines,'math.pdf');
  assert.deepEqual(plan.map(section=>section.questions.map(q=>q.answer)),[['D'],['ĐSĐS'],['0,86']]);
  assert.deepEqual(plan[0].questions[0].ranges.map(r=>r.pageNumber),[1,2]);
  const raw={fileName:'math.pdf',pages:[1,2,3,4,5].map(pageNumber=>({pageNumber,previewUrl:'page-'+pageNumber}))};
  const doc=await composeMathPdf(raw,plan,async url=>'image-'+url);
  Object.assign(doc,{subject:'Toán',grade:'Lớp 12',duration:90});
  const exam=await projectStudio(doc);
  validateStudio(exam);
  assert.equal(exam.totalScore,10);
  assert.deepEqual(exam.questions.map(q=>q.type),['mcq','true_false','short']);
  assert.equal(exam.questions[0].answer,'3');
  assert.deepEqual(exam.questions[0].extraImages,['image-page-2']);
  assert.deepEqual(exam.questions[1].statements.map(s=>s.answer),['T','F','T','F']);
  assert.equal(exam.questions[2].answer,'0,86|0.86');
  assert.deepEqual(prepareAttempt(exam.questions,{shuffleQuestions:true,shuffleOptions:true},41),exam.questions);
  assert(unpackStudio(packStudio(doc,exam)).sections[0].tasks[0].questions[0].pdfQuestion);
});

test('declines incomplete layouts and leaves contradictory answers empty',()=>{
  assert.equal(planMathPdf(lines.filter(l=>!l.plainText.startsWith('Phần II: Câu')),'math.pdf'),null);
  const conflicting=[...lines.slice(0,11),line(3,.22,'1) C'),...lines.slice(11)];
  assert.equal(planMathPdf(conflicting,'math.pdf')[0].questions[0].answer,'');
});

test('attaches only the scoped PDF solution and retains automatic answer counts after reopening',async()=>{
  const sample=[...lines.slice(0,12),line(3,.4,'Phương pháp:'),line(3,.5,'Cách giải:'),
    line(4,.06,'Đáp án: D.'),...lines.slice(12)];
  const plan=planMathPdf(sample,'math.pdf');
  const pages=[1,2,3,4,5].map(pageNumber=>({pageNumber,previewUrl:'page-'+pageNumber}));
  const doc=await composeMathPdf({pages,fileName:'math.pdf'},plan,async url=>url,.25,parts=>parts.join('+'));
  const exam=await projectStudio(doc);
  const questions=unpackStudio(packStudio(doc,exam)).sections.map(s=>s.tasks[0].questions[0]);
  assert.deepEqual(questions.map(q=>q.autoFields.answer),['3','TFTF','0,86|0.86']);
  assert.equal(questions[0].explanationImageUrl,'page-3+page-4');
  assert.equal(questions[1].explanationImageUrl,undefined);
  const {y,h}=plan[0].questions[0].solutionRanges[1].bbox;
  assert.ok(y+h<.15);
  assert.equal(Object.keys(doc.mediaMap).length,4);
});
