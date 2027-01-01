import { convertImportDocToPrimaryQuestions } from './adapterToAppQuestions.js';
import { compressDataUrlImage, estimateUtf8Bytes, FIRESTORE_SAFE_DOC_BYTES } from './mediaBudget.js';
import { bindReadingSlots, isReadingBlank, readingMode } from './reading.js';

const uid = () => crypto.randomUUID();
const kinds = { mcq:'single_choice', short:'short_answer', essay:'writing_paragraph', true_false:'true_false', error_correction:'error_correction' };

export function fromQuestions(items, meta) {
  const mediaMap = {};
  function addImage(dataUrl) {
    if (!dataUrl) return '';
    const id = uid();
    mediaMap[id] = {id, dataUrl, name:'Ảnh ' + (Object.keys(mediaMap).length + 1)};
    return id;
  }
  const tasks = [];
  const seen = new Set();
  for (const item of items) {
    const { imageUrl, optionImages, mediaUrl, options, ...rest } = item;
    let task = tasks.at(-1);
    if (!task || task.originalGroup !== item.groupId || task.passage !== (item.groupStem || '')) {
      task = {id:uid(), originalGroup:item.groupId, title:item.groupTitle || 'Task ' + (tasks.length+1),
        passage:item.groupStem || '', instruction:'', taskType:'general', questions:[], mediaIds:[]};
      tasks.push(task);
    }
    const id = item.id && !seen.has(item.id) ? item.id : uid();
    seen.add(id);
    task.questions.push({
      ...rest, id, taskId:task.id, type:item.listeningPictureKind === 'tick' ? 'listen_tick_cross' : kinds[item.type] || 'short_answer', points:item.points ?? 1,
      mediaIds:[addImage(imageUrl)].filter(Boolean), audioUrl:mediaUrl || '', answer:String(item.answer ?? ''),
      options:(options || []).map((text,i)=>({id:uid(),label:String.fromCharCode(65+i),text,mediaId:addImage(optionImages?.[i])})),
    });
  }
  return {schemaVersion:'import_v2', ...meta, pages:[], mediaMap, sections:[{id:uid(),title:'Section 1',tasks}]};
}

import {prepareBuilder,isBuilder,validBuilder} from './builder.js';
import {groupTask,total,validMatch} from './matching.js';
export function numbered(doc) {
  let n=0;
  return {...doc,sections:doc.sections.map(s=>({...s,tasks:s.tasks.map(groupTask).map(bindReadingSlots).map(t=>({...t,questions:t.questions.map(prepareBuilder).map(q=>({
    ...(q.type==="matching"?{...q,points:total(q.pairs)}:q),
    taskId:t.id,questionRef:q.isExample ? 'Ví dụ' : String(++n),
  }))}))}))};
}

export function updateNode(doc,id,patch) {
  const merge = node => node.id === id ? {...node,...patch} : node;
  return {...doc,sections:doc.sections.map(s=>merge({...s,tasks:s.tasks.map(t=>merge({...t,questions:t.questions.map(merge)}))}))};
}

export const contentOrder = t => t.contentOrder || ['instruction','passage'];
const cleanVariants = value => String(value ?? '').split('|').filter(answer => answer.trim()).join('|');

function audio(node,scope, fallback=0) {
  if (!node?.audioUrl) return null;
  return {id:scope+'-'+node.id,scope,url:node.audioUrl,name:node.audioName || '',
    maxPlays:Number(node.maxPlays ?? fallback), seek:node.allowSeek !== false};
}

function taskRuns(section, task) {
  const runs = [];
  for (const question of task.questions) {
    const origin = question.inheritedTask;
    const usesContext = origin && (origin.instruction || origin.passage || origin.audioUrl || section.audioUrl ||
      origin.sectionAudio || origin.example || question.type === 'listen_tick_cross');
    const context = usesContext ? origin : null;
    const last = runs.at(-1);
    if (last && last.context?.id === context?.id) last.questions.push(question);
    else runs.push({ context, questions: [question] });
  }
  return runs;
}

export async function projectStudio(source) {
  const doc=numbered(source);
  const base=await convertImportDocToPrimaryQuestions(doc,{keepExample:false});
  const byId=new Map(base.questions.map(q=>[q.id,q]));
  const questions=[];
  let pendingExamples=[];
  for (const sec of doc.sections) for (const task of sec.tasks) for (const [runIndex, run] of taskRuns(sec, task).entries()) {
    const { context, questions: rows } = run;
    const sectionAudio = context ? audio(context.sectionAudio, 'Section') : audio(sec, 'Section');
    const taskAudio = audio(task, 'Task', doc.maxPlays);
    const originalAudio = audio(context, 'Task', doc.maxPlays);
    const mode=readingMode(task);
    const passageImage=doc.mediaMap[task.readingMediaId]?.dataUrl || '';
    const reading=mode && (task.passage?.trim() || passageImage);
    const stem = contentOrder(task).filter(key=>!reading || key!=='passage').map(key => task[key]).filter(Boolean);
    if (context) stem.push(...contentOrder(context).map(key => context[key]).filter(Boolean));
    const example = task.example || context?.example;
    const showExample = example && (doc.keepExample !== false || example.manual);
    const exampleText = showExample ? example.text?.trim() : '';
    if (exampleText && !example.matchNumber) stem.push(example.manual ? 'Câu mẫu\n'+exampleText : exampleText);
    const exampleImage = showExample && doc.mediaMap[example.mediaIds?.[0]]?.dataUrl;
    const firstQuestion = rows.find(q => !q.isExample);
    const firstTick = rows.find(q => q.type === 'listen_tick_cross' && !q.isExample);
    const binaryExamples = rows.filter(q => q.isExample && (doc.keepExample !== false || q.showBinaryExample) &&
      ['true_false','listen_tick_cross'].includes(q.type)).map(q => {
      const item=byId.get(q.id);
      const tick=q.type==='listen_tick_cross';
      return {id:q.id, prompt:q.prompt || '', imageUrl:doc.mediaMap[q.mediaIds?.[0]]?.dataUrl || '',
        binaryStyle:q.binaryStyle || (tick ? 'tick' : 'words'),
        statements:tick ? [{id:q.id, answer:({'0':'T','1':'F'})[String(q.answer)] || ''}]
          : q.statements?.length ? q.statements : item.statements};
    });
    const tickExample = rows.find(q => q.type === 'listen_tick_cross' && q.isExample);
    if (!firstQuestion) pendingExamples.push(...binaryExamples);
    const groupId = task.ungrouped && !reading && !stem.length && !exampleImage && !taskAudio && !originalAudio && !sectionAudio && !firstTick
      ? '' : context || runIndex ? task.id + '-part-' + runIndex : task.id;
    for (const q of rows) {
      if(q.isExample) {
        if (q.prompt && doc.keepExample !== false && !['true_false','listen_tick_cross'].includes(q.type)) stem.push(q.prompt);
        continue;
      }
      const item=byId.get(q.id);
      const complexTF=q.type==='true_false' && q.statements?.length;
      const sampleStatements = complexTF ? q.statements.filter(statement=>statement.isExample) : [];
      const examples = q===firstQuestion ? [...pendingExamples.splice(0), ...binaryExamples] : [];
      if (sampleStatements.length) examples.push({id:q.id+'-sample', prompt:q.prompt || '',
        imageUrl:doc.mediaMap[q.mediaIds?.[0]]?.dataUrl || '', binaryStyle:q.binaryStyle || 'words', statements:sampleStatements});
      questions.push({
        ...item,...(q.multiple && q.type!=='listen_tick_cross'?{multiple:true}:{}), sectionId:sec.id, groupId,
        ...(q.tfProgressive&&complexTF&&q.statements.length-sampleStatements.length===4?{tfProgressive:true}:{}),
        ...(q.pdfQuestion?{pdfQuestion:true,fixedOrder:true}:{}),
        groupTitle: groupId ? [sec.title,task.title].filter(Boolean).join(' · ') : '',
        ...(reading ? {
          studioReadingId:groupId,
          ...(mode==='blanks' && isReadingBlank(q) ? {readingSlot:q.readingSlot} : {}),
          ...(q===firstQuestion ? {studioReading:{mode,text:task.passage || '',imageUrl:passageImage,
            words:mode==='blanks' && task.readingInput==='bank'
              ? [...new Set(String(task.readingWords || '').split(/[\n|]/).map(word=>word.trim()).filter(Boolean))] : []}} : {}),
        } : {}),
        ...(examples.length ? {studioBinaryExamples:examples} : {}),
        ...(q===firstTick && tickExample && doc.keepExample!==false && ['0','1'].includes(String(tickExample.answer)) ? {
          groupExample: String(tickExample.answer)==='0' ? '✓' : '✗',
          groupExampleImage: doc.mediaMap[tickExample.mediaIds?.[0]]?.dataUrl || '',
        } : {}),
        ...(q.type === 'matching' && example?.matchNumber && exampleImage
          ? {matching: {...item.matching, example: {text: example.text?.trim() || '0', imageUrl: exampleImage}}}
          : q === firstQuestion && exampleImage ? {studioExampleImage: exampleImage} : {}),
        groupStem:stem.join('\n\n'), points:Number(q.points ?? 0.25),
        type:q.type==='error_correction' ? q.type : item.type,
        prompt:complexTF ? q.prompt || '' : item.prompt || (reading && mode==='blanks' && q.readingSlot ? '('+q.readingSlot+')' : ''),
        statements:complexTF ? q.statements.filter(statement=>!statement.isExample) : item.statements,
        correctionText:cleanVariants(q.correctionText), explanation:q.explanation || '', explanationImageUrl:q.explanationImageUrl || '',
        ...(q.workedSolution ? {workedSolution:q.workedSolution} : {}),
        prefixText:q.prefixText || '', passage:q.passage || '', answer:item.type==='short' && q.type!=='error_correction' ? cleanVariants(q.answer) : q.answer ?? '',
        mediaUrl:q.audioUrl || '', maxPlays:Number(q.maxPlays || 0),
        studioAudio:[audio(doc.examAudio || { }, "Toàn đề"),sectionAudio,taskAudio,originalAudio,audio(q,'Câu'),
          ...(q.pairs||[]).map((p,i)=>p.pairAudio&&audio(p.pairAudio,'Cặp '+(i+1)))].filter(Boolean),
        extraImages:(q.mediaIds || []).slice(1).map(id=>doc.mediaMap[id]?.dataUrl).filter(Boolean),
      });
    }
  }
  if (!questions.length) throw Error('Hãy thêm ít nhất một câu hỏi.');
  if (pendingExamples.length) {
    const last=questions.at(-1);
    last.studioTrailingExamples=pendingExamples;
  }
  return {targetScore:doc.targetScore,title:doc.title,grade:doc.grade,subject:doc.subject,duration:Number(doc.duration),folderId:doc.folderId,
    description:doc.description || '',totalScore:Number(questions.reduce((n,q)=>n+q.points,0).toFixed(2)),questions};
}

function questionImages(q) {
  return [q.imageUrl,...q.optionImages,...q.extraImages,q.explanationImageUrl,...q.statements.map(s=>s.imageUrl),
    ...(q.matching?.left||[]).map(x=>x.imageUrl),...(q.matching?.right||[]).map(x=>x.imageUrl),
    q.groupExampleImage,q.studioExampleImage,q.matching?.example?.imageUrl,
    ...[...(q.studioBinaryExamples||[]), ...(q.studioTrailingExamples||[])].flatMap(example =>
      [example.imageUrl,...example.statements.map(statement=>statement.imageUrl)]),q.studioReading?.imageUrl,
    ...(q.matching?.examples||[]).flatMap(sample=>[sample.left.imageUrl,sample.right?.imageUrl])];
}

// Store editor structure without duplicating the image data already used by the exam.
// Page previews stay local. Imported text, teacher annotations and stable IDs
// survive reopening in Studio without becoming student-facing question prompts.
export function packStudio(doc, exam) {
  const {pages,answerKeyRaw,audioScriptRaw,...structure}=numbered(doc);
  const locations=new Map();
  exam.questions.forEach((q,i)=>{
    questionImages(q)
      .forEach((url,j)=>{if(url) locations.set(url,[i,j]);});
  });
  const studioV2=JSON.stringify(structure,(_,v)=>typeof v==='string' && locations.has(v) ? {studioImage:locations.get(v)} : v);
  const result=JSON.parse(JSON.stringify({...exam,studioV2}));
  if (estimateUtf8Bytes(result) > FIRESTORE_SAFE_DOC_BYTES)
    throw Object.assign(Error('Đề vượt 850 KB sau khi chuẩn bị. Bạn vẫn có thể lưu bản nháp.'), {code: 'studio-size'});
  return result;
}

// Reduce only the storage copy of oversized Word images. Keep the local originals.
export async function prepareForStorage(source){
  if(source.sourceType!=='docx'||estimateUtf8Bytes(source.mediaMap)<FIRESTORE_SAFE_DOC_BYTES*.8)return source;
  const mediaMap={...source.mediaMap};
  for(const [id,asset] of Object.entries(mediaMap)){
    const dataUrl=await compressDataUrlImage(asset.dataUrl,760,.78);
    if(dataUrl?.length<asset.dataUrl?.length)mediaMap[id]={...asset,dataUrl};
  }
  return {...source,mediaMap};
}

// Measure the actual publication data after each pass. Keep the editable draft intact.
export async function prepareStudioPublication(source) {
  const exam = await projectStudio(source);
  validateStudio(exam);
  const {pages, ...structure} = source;
  let error;
  for (const level of [null, [760,.78], [600,.72], [480,.66], [380,.60], [300,.54]]) {
    const replacements = new Map();
    const copy = async value => {
      if (typeof value === 'string' && /^data:image\/(?:png|jpe?g|webp);base64,/i.test(value)) {
        if (!replacements.has(value)) replacements.set(value, compressDataUrlImage(value, ...level)
          .then(image => image && image.length < value.length ? image : value));
        return replacements.get(value);
      }
      if (Array.isArray(value)) return Promise.all(value.map(copy));
      if (value && typeof value === 'object')
        return Object.fromEntries(await Promise.all(Object.entries(value).map(async ([key, item]) => [key, await copy(item)])));
      return value;
    };
    const doc = level ? await copy(structure) : source;
    try {
      return packStudio(doc, level ? await projectStudio(doc) : exam);
    } catch (failure) {
      if (failure.code !== 'studio-size') throw failure;
      error = failure;
    }
  }
  throw error;
}

export function unpackStudio(exam) {
  const doc=JSON.parse(exam.studioV2,(_,v)=>{
    if (!Array.isArray(v?.studioImage)) return v;
    const [i,j]=v.studioImage, q=exam.questions[i];
    return questionImages(q)[j];
  });
  return {...doc,pages:[],title:exam.title,subject:exam.subject,grade:exam.grade,duration:exam.duration,folderId:exam.folderId,description:exam.description};
}

export function validateStudio(exam) {
  if(!exam.title?.trim() || !exam.grade?.trim() || !exam.subject?.trim() || !(exam.duration>0)) throw Error('Cần tên đề, môn, khối lớp và thời gian làm bài.');
  if (exam.questions.some(q=>q.studioAudio.some(a=>!/^https?:\/\/|^\/api\/listening\/audio\?id=/.test(a.url)))) throw Error('Có âm thanh tạm hoặc liên kết không hợp lệ. Hãy tải lên Drive hoặc gỡ liên kết trước khi lưu.');
  const issues=studioIssues(exam);
  if(issues.length)throw Object.assign(Error('Cần kiểm tra dạng câu, điểm hoặc đáp án ở câu '+[...new Set(issues.map(x=>x.ref))].join(', ')+'. Bạn vẫn có thể lưu nháp.'),{issues});
}

export function studioIssues(exam){
  const missing=exam.questions.filter(q=>{
    if(q.needsReview || !Number.isFinite(q.points) || q.points<0) return true;
    if(isBuilder(q))return !validBuilder(q);
    if(q.type==='matching')return !validMatch(q);
    if(!q.prompt?.trim() && !q.imageUrl && !q.statements?.length && !q.studioAudio.length && !q.optionImages.some(Boolean))return true;
    if(q.type==='essay') return false;
    if(q.type==='true_false') return !q.statements.length || q.statements.some(s=>!['T','F'].includes(s.answer));
    if(q.type==='mcq'&&q.multiple){
      const keys=String(q.answer??'').split(',');
      return q.options.filter((text,i)=>text.trim()||q.optionImages[i]).length<2||keys.some(k=>!/^\d+$/.test(k)||!(q.options[k]?.trim()||q.optionImages[k]));
    }
    if(q.type==='mcq' && (!q.options.some((_,i)=>String(i)===String(q.answer)) ||
        q.options.filter((text,i)=>String(text).trim() || q.optionImages[i]).length<2 ||
        !(String(q.options[q.answer] ?? '').trim() || q.optionImages[q.answer]))) return true;
    return !String(q.answer ?? '').trim() || (q.type==='error_correction' && !q.correctionText);
  });
  return missing.flatMap(q=>{
    const base={id:q.id,ref:q.questionRef};
    if(q.needsReview)return {...base,field:'type'};
    if(!Number.isFinite(q.points)||q.points<0)return {...base,field:'points'};
    if(q.type==='matching'){
      const rows=q.matchKey.flatMap((p,i)=>{
        const empty=x=>!x?.text?.trim()&&!x?.imageUrl;
        const side=empty(q.matching.left[i])?1:empty(q.matching.right[i])?2:0;
        const duplicate=q.matchKey.some(other=>other!==p&&other.rightId===p.rightId);
        if(side||duplicate||!q.matching.right.some(x=>x.id===p.rightId)||!Number.isFinite(p.points)||p.points<0)
          return [{...base,part:p.id,label:'cặp '+(i+1),side,field:side?'side':!Number.isFinite(p.points)||p.points<0?'pairPoints':'link'}];
        return [];
      });
      const samples=(q.matching.examples||[]).flatMap(sample=>
        [sample.left,sample.right].every(x=>x?.text?.trim()||x?.imageUrl) ? [] :
          [{...base,part:sample.id,label:'cặp mẫu',field:'link'}]);
      if(rows.length||samples.length)return [...rows,...samples];
    }
    if(q.type==='true_false'){
      const rows=q.statements.flatMap((st,i)=>['T','F'].includes(st.answer)?[]:[{...base,part:st.id,label:q.statements.length>1?'ý '+(i+1):''}]);
      if(rows.length)return rows;
    }
    if(q.type==='error_correction'&&q.answer&&!q.correctionText)return {...base,field:'fix'};
    return base;
  });
}
