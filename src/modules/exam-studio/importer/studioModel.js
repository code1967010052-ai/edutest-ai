import { convertImportDocToPrimaryQuestions } from './adapterToAppQuestions.js';
import { estimateUtf8Bytes, FIRESTORE_SAFE_DOC_BYTES } from './mediaBudget.js';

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
      ...rest, id, taskId:task.id, type:kinds[item.type] || 'short_answer', points:item.points ?? 1,
      mediaIds:[addImage(imageUrl)].filter(Boolean), audioUrl:mediaUrl || '', answer:String(item.answer ?? ''),
      options:(options || []).map((text,i)=>({id:uid(),label:String.fromCharCode(65+i),text,mediaId:addImage(optionImages?.[i])})),
    });
  }
  return {schemaVersion:'import_v2', ...meta, pages:[], mediaMap, sections:[{id:uid(),title:'Section 1',tasks}]};
}

export function numbered(doc) {
  let n=0;
  return {...doc,sections:doc.sections.map(s=>({...s,tasks:s.tasks.map(t=>({...t,questions:t.questions.map(q=>({
    ...q,taskId:t.id,questionRef:q.isExample ? 'Ví dụ' : String(++n),
  }))}))}))};
}

export function updateNode(doc,id,patch) {
  const merge = node => node.id === id ? {...node,...patch} : node;
  return {...doc,sections:doc.sections.map(s=>merge({...s,tasks:s.tasks.map(t=>merge({...t,questions:t.questions.map(merge)}))}))};
}

export const contentOrder = t => t.contentOrder || ['instruction','passage'];

function audio(node,scope, fallback=0) {
  if (!node.audioUrl) return null;
  return {id:scope+'-'+node.id,scope,url:node.audioUrl,name:node.audioName || '',
    maxPlays:Number(node.maxPlays ?? fallback), seek:node.allowSeek !== false};
}

export async function projectStudio(source) {
  const doc=numbered(source);
  const base=await convertImportDocToPrimaryQuestions(doc,{keepExample:false});
  const byId=new Map(base.questions.map(q=>[q.id,q]));
  const questions=[];
  for (const sec of doc.sections) for (const task of sec.tasks) {
    const sectionAudio=audio(sec,'Section');
    const taskAudio=audio(task,'Task',doc.maxPlays);
    const stem=contentOrder(task).map(k=>task[k]).filter(Boolean);
    if (task.example && doc.keepExample!==false) stem.push(task.example.text);
    for (const q of task.questions) {
      if(q.isExample) { stem.push(q.prompt); continue; }
      const item=byId.get(q.id);
      const complexTF=q.type==='true_false' && q.statements?.length;
      questions.push({
        ...item, sectionId:sec.id, groupTitle:[sec.title,task.title].filter(Boolean).join(' · '),
        groupStem:stem.join('\n\n'), points:Number(q.points ?? 0.25),
        type:q.type==='error_correction' ? q.type : item.type,
        prompt:complexTF ? q.prompt || '' : item.prompt, statements:complexTF ? q.statements : item.statements,
        correctionText:q.correctionText || '', explanation:q.explanation || '', explanationImageUrl:q.explanationImageUrl || '',
        prefixText:q.prefixText || '', passage:q.passage || '', answer:q.answer ?? '',
        mediaUrl:q.audioUrl || '', maxPlays:Number(q.maxPlays || 0),
        studioAudio:[sectionAudio,taskAudio,audio(q,'Câu')].filter(Boolean),
        extraImages:(q.mediaIds || []).slice(1).map(id=>doc.mediaMap[id]?.dataUrl).filter(Boolean),
      });
    }
  }
  if (!questions.length) throw Error('Hãy thêm ít nhất một câu hỏi.');
  return {title:doc.title,grade:doc.grade,subject:doc.subject,duration:Number(doc.duration),folderId:doc.folderId,
    description:doc.description || '',totalScore:Number(questions.reduce((n,q)=>n+q.points,0).toFixed(2)),questions};
}

// Store editor structure without duplicating the image data already used by the exam.
// Original pages, teacher-only notes and transcripts remain in the local draft.
export function packStudio(doc, exam) {
  const {pages,answerKeyRaw,audioScriptRaw,sourceText,...structure}=numbered(doc);
  const locations=new Map();
  exam.questions.forEach((q,i)=>{
    [q.imageUrl,...q.optionImages,...q.extraImages,q.explanationImageUrl,...q.statements.map(s=>s.imageUrl)]
      .forEach((url,j)=>{if(url) locations.set(url,[i,j]);});
  });
  const studioV2=JSON.stringify(structure,(_,v)=>typeof v==='string' && locations.has(v) ? {studioImage:locations.get(v)} : v);
  const result=JSON.parse(JSON.stringify({...exam,studioV2}));
  if(estimateUtf8Bytes(result)>FIRESTORE_SAFE_DOC_BYTES) throw Error('Đề vượt 850 KB. Hãy lưu nháp trên máy và giảm dung lượng ảnh trước khi lưu vào kho. Không ảnh nào bị tự động xóa.');
  return result;
}

export function unpackStudio(exam) {
  const doc=JSON.parse(exam.studioV2,(_,v)=>{
    if (!Array.isArray(v?.studioImage)) return v;
    const [i,j]=v.studioImage, q=exam.questions[i];
    return [q.imageUrl,...q.optionImages,...q.extraImages,q.explanationImageUrl,...q.statements.map(s=>s.imageUrl)][j];
  });
  return {...doc,pages:[],title:exam.title,subject:exam.subject,grade:exam.grade,duration:exam.duration,folderId:exam.folderId,description:exam.description};
}

export function validateStudio(exam) {
  if(!exam.title?.trim() || !exam.grade?.trim() || !exam.subject?.trim() || !(exam.duration>0)) throw Error('Cần tên đề, môn, khối lớp và thời gian làm bài.');
  if (exam.questions.some(q=>q.studioAudio.some(a=>!/^https?:\/\/|^\/api\/listening\/audio\?id=/.test(a.url)))) throw Error('Có âm thanh tạm hoặc liên kết không hợp lệ. Hãy tải lên Drive hoặc gỡ liên kết trước khi lưu.');
  const missing=exam.questions.filter(q=>{
    if(q.needsReview || !Number.isFinite(q.points) || q.points<0) return true;
    if(!q.prompt?.trim() && !q.imageUrl && !q.statements?.length && !q.studioAudio.length && !q.optionImages.some(Boolean))return true;
    if(q.type==='essay') return false;
    if(q.type==='true_false') return !q.statements.length || q.statements.some(s=>!['T','F'].includes(s.answer));
    if(q.type==='mcq' && (!q.options.some((_,i)=>String(i)===String(q.answer)) ||
        q.options.filter((text,i)=>String(text).trim() || q.optionImages[i]).length<2 ||
        !(String(q.options[q.answer] ?? '').trim() || q.optionImages[q.answer]))) return true;
    return !String(q.answer ?? '').trim() || (q.type==='error_correction' && !q.correctionText);
  });
  if(missing.length) throw Error('Cần kiểm tra dạng câu, điểm hoặc đáp án ở câu ' + missing.map(q=>q.questionRef).join(', ') + '. Bạn vẫn có thể lưu nháp.');
}
