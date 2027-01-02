import {canonical,indices} from './importer/choices.js';

function audioTracks(q){
  if(q.studioAudio)return q.studioAudio;
  return /^(data:audio\/)|\.(mp3|wav|m4a|ogg)([?#]|$)|\/api\/listening\/audio/i.test(q.mediaUrl)
    ? [{id:q.id,url:q.mediaUrl,scope:'Câu',seek:true}] : [];
}

export function summary(exam) {
  const qs=exam.questions||[];
  const urls=new Set(qs.flatMap(q=>audioTracks(q).map(a=>a.url)).filter(Boolean));
  return {cards:qs.length,parts:qs.reduce((n,q)=>n+(q.matchKey?.length||q.statements?.length||1),0),files:urls.size};
}

export function settings(exam){
  return {audience:'everyone',classes:[],students:[],maxAttempts:1,plays:2,score:true,review:false,
    lab:false,monitor:false,shuffleQuestions:false,shuffleOptions:false,classLabel:'',
    ...exam.settings,title:exam.title,grade:exam.grade,subject:exam.subject,duration:exam.duration};
}

export function eligible(a,user){
  if(!user || user.banned || user.archived)return false;
  if(a.targetType==='class'&&a.rosterMode&&user.guest)return user.roster===a.rosterMode&&user.assignmentId===a.id&&
    user.classId===a.classId&&user.workspaceId===a.workspaceId&&!!user.id;
  if(user.guest)return a.targetType==='public' && user.assignmentId===a.id;
  if(a.targetType==='everyone'||a.targetType==='public')return true;
  if(user.workspaceId!==a.workspaceId)return false;
  if(a.targetType==='students')return !!a.allowedStudentIds?.includes(user.id);
  if(a.targetType==='class')return (a.classIds||[a.classId]).includes(user.classId);
  return !a.v3;
}

export function assignmentFor(exam,classes,students){
  const c=exam.settings;
  const practice=c.mode==='practice';
  const start=c.startTime ? new Date(c.startTime) : null;
  const end=c.endTime ? new Date(c.endTime) : null;
  if(practice && ((start&&!Number.isFinite(+start))||(end&&!Number.isFinite(+end))||(start&&end&&end<=start)))
    throw Error('Kiểm tra thời gian mở và đóng bài luyện tập.');
  const picker=c.audience==='roster';
  const ids=picker||c.audience==='class'?classes.filter(x=>c.classes.includes(x.id)):[];
  const roster=students.filter(x=>!x.archived&&(c.audience==='students'?c.students.includes(x.id):ids.some(y=>y.id===x.classId))).map(x=>x.id);
  if(picker&&(ids.length!==1||ids[0].archived||ids[0].workspaceId!==exam.workspaceId||
    !['pin','code','name','card'].includes(c.rosterMode)||!students.some(s=>s.classId===ids[0].id&&!s.archived&&!s.banned)))
    throw Error('Chọn một lớp có học sinh đang hoạt động và cách xác nhận danh tính.');
  if(picker&&c.rosterMode==='card'){
    if(practice||!c.lab)throw Error('Thẻ phòng máy chỉ dùng khi thi tại phòng máy.');
    const codes=students.filter(s=>s.classId===ids[0].id&&!s.archived&&!s.banned)
      .map(s=>String(s.studentCode||'').trim().toUpperCase());
    if(codes.some(code=>!code||code.length>64)||new Set(codes).size!==codes.length)
      throw Error('Kiểm tra mã học sinh trong lớp. Mỗi em cần một mã riêng để dùng thẻ phòng máy.');
  }
  if(!exam.questions.length||!c.title.trim()||!c.subject.trim()||!c.grade||
    !Number.isSafeInteger(c.duration)||c.duration<1||![c.maxAttempts,c.plays].every(n=>Number.isSafeInteger(n)&&n>=0))
    throw Error('Kiểm tra tên, môn, khối, thời gian và giới hạn số lượt.');
  if(c.audience==='class'&&!ids.length||c.audience==='students'&&!roster.length)throw Error('Hãy chọn lớp hoặc học sinh được giao.');
  return {v3:true,examId:exam.id,shareCode:exam.id,examTitle:c.title,workspaceId:exam.workspaceId,
    subject:c.subject,grade:c.grade,duration:c.duration,totalScore:exam.totalScore,questionCount:exam.questions.length,
    targetType:picker?'class':c.audience,rosterMode:picker?c.rosterMode:'',classId:ids[0]?.id||(c.audience==='students'?'selected_students':'all_students'),
    classIds:ids.map(x=>x.id),className:ids.map(x=>x.name).join(', ')||(c.audience==='students'?'Học sinh đã chọn':c.audience==='public'?'Link công khai':'Tất cả'),
    allowedStudentIds:c.audience==='students'?roster:[],assignedStudentIds:roster,
    mode:practice?'practice':'exam',
    ...(practice?{startTime:start?.toISOString()||'',endTime:end?.toISOString()||'',practiceAnswers:!!c.practiceAnswers}:{}),
    maxAttempts:c.maxAttempts,plays:c.plays,lab:!practice&&c.lab,monitorMode:!practice&&c.monitor?'on':'none',
    shuffleQuestions:c.shuffleQuestions,shuffleOptions:c.shuffleOptions,passwordRef:c.passwordRef||'',
    showScoreMode:c.score?'after_submit':'none',showAnswerMode:c.review?'after_submit':'none'};
}

export function prepareAttempt(questions,a,seed){
  let state=seed;
  function shuffle(items){
    for(let i=items.length-1;i>0;--i){
      state=(Math.imul(1664525,state)+1013904223)>>>0;
      const j=Math.floor(state/4294967296*(i+1));
      [items[i],items[j]]=[items[j],items[i]];
    }
    return items;
  }
  const result=questions.map(q=>{
    const item={...q};
    const tracks=audioTracks(q);
    if(tracks.length)item.studioAudio=tracks.map(t=>({...t,maxPlays:a.plays,countKey:'file:'+t.url}));
    if(a.shuffleOptions&&q.type==='mcq'&&!q.isExample&&!q.fixedOrder&&q.options?.length){
      const order=shuffle(q.options.map((_,i)=>i));
      item.optionOrder=order;
      item.options=order.map(i=>q.options[i]);
      if(q.optionImages?.length)item.optionImages=order.map(i=>q.optionImages[i]||'');
      item.answer=canonical(indices(q.answer).map(i=>order.indexOf(i)));
    }
    return item;
  });
  if(a.shuffleQuestions){
    for(let i=0;i<result.length;){
      const first=result[i];
      let end=i+1;
      while(end<result.length&&result[end].groupId===first.groupId&&result[end].sectionId===first.sectionId)end++;
      const group=result.slice(i,end);
      if(!group.some(q=>q.fixedOrder||q.isExample||q.dependsOn||q.passage||q.groupStem||q.studioReadingId||q.matching||q.mediaUrl||
        q.studioAudio?.some(t=>t.scope!=='Toàn đề')||/listen|nghe/i.test(q.groupTitle||'')))
        result.splice(i,group.length,...shuffle(group));
      i=end;
    }
  }
  return result;
}

export function practiceScoreRows(submissions){
  const rows=new Map();
  const online=submissions.filter(s=>s.source!=='paper').sort((a,b)=>
    String(a.submittedAt||'').localeCompare(String(b.submittedAt||'')));
  for(const sub of online){
    const score=Number(sub.finalScore??sub.autoScore??0);
    const row=rows.get(sub.studentId);
    if(row){
      row.count++;
      row.best=Math.max(row.best,score);
    }else rows.set(sub.studentId,{id:sub.studentId,name:sub.studentName,count:1,first:score,best:score});
  }
  return [...rows.values()].sort((a,b)=>String(a.name).localeCompare(String(b.name),'vi'));
}
