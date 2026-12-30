import {test} from 'node:test';
import assert from 'node:assert/strict';
import {fromQuestions,projectStudio,packStudio,unpackStudio,validateStudio,updateNode,numbered} from '../src/modules/exam-studio/importer/studioModel.js';
import {relocate,insertAt} from '../src/modules/exam-studio/importer/structure.js';
import {buildAnswerSheet} from '../src/modules/exam-studio/answerSheet.js';
import {groupQuestions, taskChoices, ungroupTask} from '../src/modules/exam-studio/importer/taskGroups.js';

test('Group selected cards across tasks and dissolve without losing questions or shared materials', async () => {
  const doc = fromQuestions([
    { ...items[0], groupId: 'reading' },
    { ...items[1], groupId: 'reading' },
    { ...items[2], groupId: 'listening' },
  ], meta);
  const section = doc.sections[0];
  section.tasks[0].passage = 'Đoạn đọc cần giữ';
  section.tasks[1].audioUrl = 'https://example.invalid/listening.mp3';
  const grouped = groupQuestions(doc, ['c', 'b'], {
    id: 'new-task', title: 'Nhóm ôn tập', taskType: 'general', questions: [],
  });
  assert.deepEqual(grouped.sections[0].tasks.map(task => task.questions.map(q => q.id)), [['a'], ['b', 'c']]);
  const separated = ungroupTask(grouped, section.id, 'new-task');
  assert.equal(separated.sections[0].tasks[1].ungrouped, true);
  assert.deepEqual(taskChoices(separated).flatMap(choice => choice.questions.map(q => q.id)), ['a', 'b', 'c']);
  const exam = await projectStudio(separated);
  assert.equal(exam.totalScore, 6);
  assert.deepEqual(exam.questions[1].statements, items[1].statements);
  assert.match(exam.questions[1].groupStem, /Đoạn đọc cần giữ/);
  assert.equal(exam.questions[2].studioAudio[0].url, section.tasks[1].audioUrl);
});

test('Binary display keeps answer keys, text, and paper choice indices',async()=>{
  const doc=fromQuestions([{id:'pic',groupId:'g',type:'mcq',listeningPictureKind:'tick',prompt:'A blue bag',options:['✓','✗'],answer:'1',points:1},
    {...items[1],binaryStyle:'tick'}],meta);
  const first=await projectStudio(doc);
  assert.deepEqual(first.questions[0].options,['✓','✗']);
  doc.sections[0].tasks[0].questions[0].binaryStyle='words';
  const exam=await projectStudio(doc);
  assert.deepEqual(exam.questions[0].options,['True','False']);
  assert.equal(exam.questions[0].prompt,'A blue bag');
  assert.equal(exam.questions[0].answer,'1');
  assert.deepEqual(exam.questions[1].statements,items[1].statements);
  const rows=buildAnswerSheet(exam).flat();
  assert.deepEqual(rows[0].options.map(o=>o.text),['T','F']);
  assert.deepEqual(rows[1].options,[{text:'✓',index:0},{text:'✗',index:1}]);
});

const meta={title:'Ôn tập',subject:'Toán',grade:'Lớp 11',duration:45,description:'Kiểm tra'};
const items=[
  {id:'a',type:'mcq',prompt:'<u>2</u> + 3',options:['4','5','6'],answer:'1',points:2,explanation:'Cộng hai số.'},
  {id:'b',type:'true_false',prompt:'Xét các mệnh đề',statements:[{id:'st1',text:'0 < 1',answer:'T'},{id:'st2',text:'2 = 3',answer:'F'}],points:3},
  {id:'c',type:'error_correction',prompt:'<u>XX</u>',answer:'XX',correctionText:'X',points:1},
  {id:'d',type:'essay',prompt:'Chứng minh',points:4},
];

test('a manual task example works with imported examples turned off', async () => {
  const doc=fromQuestions([items[0]], {...meta,keepExample:false});
  const task=doc.sections[0].tasks[0];
  task.ungrouped=true;
  task.passage='Shared reading';
  task.example={id:'sample',text:'An example with the answer in the text.',points:0,manual:true,mediaIds:['sample-img']};
  doc.mediaMap['sample-img']={id:'sample-img',dataUrl:'data:image/png;base64,QQ=='};
  const exam=await projectStudio(doc);
  assert.equal(exam.questions.length,1);
  assert.equal(exam.totalScore,items[0].points);
  assert.equal(exam.questions[0].groupStem,'Shared reading\n\nCâu mẫu\nAn example with the answer in the text.');
  assert.equal(exam.questions[0].studioExampleImage,doc.mediaMap['sample-img'].dataUrl);
  assert.deepEqual(await projectStudio(unpackStudio(packStudio(doc,exam))),exam);
});

test('binary samples retain their selected answers and images without entering grading', async () => {
  const doc = fromQuestions([
    {...items[1], id:'sample', imageUrl:'data:image/png;base64,QQ=='},
    {...items[1], id:'graded'},
    {id:'tick', type:'mcq', listeningPictureKind:'tick', options:['✓','✗'], answer:'1', prompt:'A pencil', points:2},
  ], meta);
  const [sample, graded, tick] = doc.sections[0].tasks[0].questions;
  sample.isExample = true;
  sample.showBinaryExample = true;
  graded.statements = graded.statements.map((statement, index) => ({...statement, isExample:index === 0}));
  tick.isExample = true;
  tick.showBinaryExample = true;
  doc.keepExample = false;
  const exam = await projectStudio(doc);
  assert.equal(exam.totalScore, 3);
  assert.deepEqual(exam.questions.map(q=>q.id), ['graded']);
  assert.deepEqual(exam.questions[0].statements.map(st=>st.id), ['st2']);
  const [trueFalse, tickCross, sampleStatement] = exam.questions[0].studioBinaryExamples;
  assert.equal(trueFalse.imageUrl, 'data:image/png;base64,QQ==');
  assert.equal(tickCross.statements[0].answer, 'F');
  assert.equal(sampleStatement.statements[0].answer, 'T');
  assert.deepEqual(await projectStudio(unpackStudio(packStudio(doc, exam))), exam);
});

test('plain exam keeps question types, formatting, points and keys on round trip',async()=>{
  const doc=fromQuestions(items,meta);
  assert.equal(Object.keys(doc.mediaMap).length,0);
  const exam=await projectStudio(doc);
  validateStudio(exam);
  assert.equal(exam.totalScore,10);
  for(const [i,q] of items.entries()) for(const k of Object.keys(q))assert.deepEqual(exam.questions[i][k],q[k]);
  const reopened=unpackStudio(JSON.parse(JSON.stringify(packStudio(doc,exam))));
  assert.deepEqual(await projectStudio(reopened),exam);
});

test('cross-task move respects cancellation, moves the question audio and uses destination context',async()=>{
  const doc=fromQuestions(items,meta);
  const s=doc.sections[0], task=s.tasks[0];
  s.audioUrl='https://example.invalid/section.mp3';
  task.audioUrl='https://example.invalid/task.mp3';
  task.questions[0].audioUrl='https://example.invalid/question.mp3';
  const other={id:'t2',title:'Next',questions:[],passage:'Read this',instruction:'Select one',audioUrl:'https://example.invalid/other.mp3',allowSeek:false,maxPlays:1};
  const next=insertAt(doc,'tasks',s.id,0,other);
  const from={kind:'questions',parent:task.id,id:'a'},to={kind:'questions',parent:'t2'};
  assert.equal(relocate(next,from,to,false,()=>false),next);
  const moved=relocate(next,from,to,false,()=>true);
  const exam=await projectStudio(moved);
  assert.equal(exam.questions[0].groupId,'t2');
  assert.deepEqual(exam.questions[0].studioAudio.map(a=>a.url),[s.audioUrl,other.audioUrl,task.questions[0].audioUrl]);
  assert.equal(exam.questions[0].studioAudio[1].seek,false);
  assert.equal(exam.questions[0].studioAudio[1].maxPlays,1);
  assert.equal(exam.questions[1].studioAudio[1].url,task.audioUrl);
  assert.deepEqual(await projectStudio(unpackStudio(packStudio(moved,exam))),exam);
});

test('task movement preserves children, option reorder preserves answer, statement and passage order persist',async()=>{
  const doc=fromQuestions(items,meta);
  const s=doc.sections[0], t=s.tasks[0];
  t.passage='P';t.instruction='I';
  const other={id:'other',title:'Section 2',tasks:[]};
  let next=insertAt(doc,'sections',null,0,other);
  next=relocate(next,{kind:'tasks',parent:s.id,id:t.id},{kind:'tasks',parent:'other'},false,()=>true);
  const swap=(kind,parent,a,b)=>{next=relocate(next,{kind,parent,id:a},{kind,parent,id:b},false,()=>true);};
  swap('contentOrder',t.id,'passage','instruction');
  swap('statements','b','st2','st1');
  const [first,second]=t.questions[0].options;
  swap('options','a',second.id,first.id);
  const exam=await projectStudio(next);
  assert.equal(exam.questions[0].sectionId,'other');
  assert.equal(exam.questions[0].answer,'0');
  assert.equal(exam.questions[0].options[0],'5');
  assert.equal(exam.questions[0].groupStem,'P\n\nI');
  assert.equal(exam.questions[1].statements[0].id,'st2');
  assert.equal(doc.sections[0].tasks[0].questions[0].answer,'1');
});

test('incomplete drafts stay editable and invalid audio cannot be published',async()=>{
  const doc=numbered(fromQuestions(items,meta));
  assert.throws(()=>validateStudio({}),/tên đề/);
  const missing=await projectStudio(updateNode(doc,'a',{answer:''}));
  assert.throws(()=>validateStudio(missing),/đáp án/);
  const blob=await projectStudio(updateNode(doc,'b',{audioUrl:'blob:local'}));
  assert.throws(()=>validateStudio(blob),/âm thanh/);
  assert.throws(()=>packStudio({...doc,mediaMap:{big:{dataUrl:'x'.repeat(900000)}}},missing),/850 KB/);
});
