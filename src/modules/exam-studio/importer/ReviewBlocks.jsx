import React from 'react';

const labels = {
  header: 'Đầu đề', section: 'Section', instruction: 'Hướng dẫn Task',
  passage: 'Đoạn đọc chung', example: 'Ví dụ', question: 'Câu hỏi',
  answerKeyRaw: 'Đáp án giáo viên', audioScriptRaw: 'Kịch bản nghe',
};

export function newTask(n) {
  return { id: crypto.randomUUID(), title: 'Task ' + n, instruction: '', passage: '',
    taskType: 'general', questions: [], isListening: false, mediaIds: [] };
}

// Move the original block, including its source and media references.
export function moveBlock(doc, block, from, to, taskId, points) {
  const next = { ...doc };
  const headers = doc.headerBlocks || [];
  next.headerBlocks = headers.filter(h => h.id !== block.id);
  let target;
  next.sections = doc.sections.map(s => ({
    ...s, tasks: s.tasks.map(t => {
      const task = { ...t, questions: t.questions.filter(q => q.id !== block.id) };
      if (t.id === taskId) {
        target = task;
        if (from === 'example') task.example = null;
        if (from === 'passage' || from === 'instruction') task[from] = '';
      }
      return task;
    }),
  }));
  if (from === 'answerKeyRaw' || from === 'audioScriptRaw') next[from] = '';
  const text = block.prompt || '';
  if (to === 'header') next.headerBlocks.push(block);
  else if (to === 'section') {
    next.sections.push({ id: crypto.randomUUID(), title: text, tasks: [], sourceBlock: block });
  } else if (to === 'answerKeyRaw' || to === 'audioScriptRaw') {
    next[to] = [next[to], text].filter(Boolean).join('\n');
  } else {
    if (!target) {
      const sec = next.sections[0] || { id: crypto.randomUUID(), title: 'Section 1', tasks: [] };
      if (!next.sections.length) next.sections.push(sec);
      target = sec.tasks[0] || newTask(1);
      if (!sec.tasks.length) sec.tasks.push(target);
    }
    if (to === 'question') {
      target.questions.push({ type: 'needs_review', points, options: [], answer: '',
        ...block, isExample: false, taskId: target.id, questionRef: block.questionRef || String(target.questions.length + 1) });
    } else if (to === 'example') {
      const old = target.example;
      target.example = { ...block, text: [old?.text, text].filter(Boolean).join('\n'),
        mediaIds: [...(old?.mediaIds || []), ...(block.mediaIds || [])] };
    } else {
      target[to] = [target[to], text].filter(Boolean).join('\n');
      target.mediaIds = [...new Set([...(target.mediaIds || []), ...(block.mediaIds || [])])];
    }
  }
  return next;
}

export function BlockSelect({ kind, change }) {
  return <select aria-label="Loại khối" value={kind} onChange={e => change(e.target.value)}
    className="rounded border bg-white text-slate-800 p-1 text-xs">
    {Object.entries(labels).map(([k,v]) => <option key={k} value={k}>{v}</option>)}
  </select>;
}

export function FrontMatter({ doc, update, move }) {
  const blocks = doc.headerBlocks || [];
  return <details className="rounded-xl border bg-white p-3 text-xs space-y-2">
    <summary className="font-bold cursor-pointer">Đầu đề ({blocks.length}) · Đáp án và kịch bản nghe · Không tính điểm</summary>
    <p>Khối chuyển thành câu hỏi sẽ vào Task đầu tiên.</p>
    {blocks.map(b => <div key={b.id} className="flex flex-wrap gap-2">
      <BlockSelect kind="header" change={to => move(b,'header',to)} />
      <textarea aria-label="Đầu đề" className="flex-1 border rounded p-1" value={b.prompt}
        onChange={e => update({ ...doc, headerBlocks: blocks.map(x => x.id === b.id ? {...x, prompt:e.target.value} : x) })} />
    </div>)}
    {['answerKeyRaw','audioScriptRaw'].map(k => <div key={k}>
      <BlockSelect kind={k} change={to => move({ id:crypto.randomUUID(), prompt:doc[k] },k,to)} />
      <textarea aria-label={labels[k]} className="w-full border rounded p-1" value={doc[k] || ''}
        onChange={e => update({ ...doc, [k]: e.target.value })} />
    </div>)}
  </details>;
}
