import {eligible} from './modules/exam-studio/publishing.js';

export function fullName(value) {
  return value.normalize('NFC').trim().replace(/\s+/g,' ').toLocaleLowerCase('vi')
    .replace(/(^|[\s'-])\p{L}/gu, s=>s.toLocaleUpperCase('vi'));
}

const plain = value => String(value || '').toLowerCase().normalize('NFD')
  .replace(/\p{M}/gu,'').replace(/đ/g,'d').replace(/\s+/g,' ').trim();

export function matchesAssignment(a, input) {
  const term=plain(input);
  const teacher=term.replace(/^(thay|co|gv)\s+/,'');
  return plain(a.examTitle).includes(term) || plain(a.createdBy).includes(teacher);
}

export function guestKey(assignmentId,name) {
  return 'edutest_guest_'+encodeURIComponent(assignmentId)+'_'+fullName(name);
}

export function stored(key) {
  try { return localStorage.getItem(key) || ''; } catch { return ''; }
}

export function beginGuest(assignment, name, expectedId) {
  name=fullName(name);
  if(!/\p{L}/u.test(name))throw Error('Em hãy nhập họ và tên trước khi làm bài.');
  const key=guestKey(assignment.id,name);
  if(stored(key)!==expectedId)throw Error('Tên vừa được dùng ở tab khác. Hãy tải lại để kiểm tra số lượt.');
  const id=expectedId || 'guest_'+crypto.randomUUID();
  try {
    localStorage.setItem(key,id);
    if(!assignment.lab)localStorage.setItem('edutest_guest_name',name);
  } catch { throw Error('Em hãy bật lưu dữ liệu trên trình duyệt để có thể tiếp tục bài làm.'); }
  return {id,name,studentCode:'',classId:'',role:'student',guest:true,assignmentId:assignment.id,workspaceId:assignment.workspaceId};
}

export function hasProgress(a,id,count) {
  try {
    const draft=JSON.parse(stored('edutest_session_'+a.id+'_'+id));
    return Boolean(draft && (!draft.attempt || draft.attempt===count+1));
  } catch {return false;}
}

export function studentRows(assignments,submissions,user,now=Date.now()) {
  const mine=new Map();
  for(const s of submissions) {
    if(s.studentId!==user.id || s.source==='paper')continue;
    if(!mine.has(s.assignmentId))mine.set(s.assignmentId,[]);
    mine.get(s.assignmentId).push(s);
  }
  const rows=[];
  for(const a of assignments) {
    if(!eligible(a,user))continue;
    const attempts=mine.get(a.id)||[];
    const resume=hasProgress(a,user.id,attempts.length);
    if((a.targetType==='public'||a.workspaceId!==user.workspaceId)&&!attempts.length&&!resume)continue;
    const latest=attempts.sort((x,y)=>Date.parse(y.submittedAt)-Date.parse(x.submittedAt))[0];
    const due=Date.parse(a.endTime)||Infinity;
    const expired=due<now;
    const upcoming=Date.parse(a.startTime)>now;
    const canStart=!expired&&!upcoming&&!(a.maxAttempts>0&&attempts.length>=a.maxAttempts);
    const status=resume&&canStart?'Đang làm':latest?'Đã nộp':expired?'Quá hạn':upcoming?'Chưa mở':'Cần làm';
    rows.push({a,status,due,latest,canStart,resume,count:attempts.length});
  }
  const order=['Đang làm','Cần làm','Chưa mở','Đã nộp','Quá hạn'];
  return rows.sort((x,y)=>order.indexOf(x.status)-order.indexOf(y.status) || x.due-y.due ||
    Date.parse(y.a.createdAt)-Date.parse(x.a.createdAt));
}
