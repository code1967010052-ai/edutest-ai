import React, { useEffect, useRef, useState } from 'react';

export default function TaskPicker({ choices, onCancel, onCreate }) {
  const dialog = useRef(null);
  const [selected, setSelected] = useState([]);
  const [title, setTitle] = useState('');
  useEffect(() => {
    dialog.current.showModal();
  }, []);

  return <dialog ref={dialog} onCancel={onCancel}
    className="m-auto max-h-[85dvh] w-[min(92vw,38rem)] rounded-2xl border border-slate-200 p-4 shadow-xl backdrop:bg-slate-900/60">
    <form className="flex flex-col gap-3" onSubmit={event => {
      event.preventDefault();
      if (selected.length) onCreate(selected, title.trim());
    }}>
      <h2 className="text-lg font-bold">Tạo nhóm câu hỏi</h2>
      <input aria-label="Tên nhóm" placeholder="Tên nhóm (tùy chọn)" value={title}
        className="rounded-lg border p-2" onChange={event => setTitle(event.target.value)} />
      <fieldset className="max-h-[46dvh] space-y-1 overflow-y-auto">
        <legend className="mb-2 text-sm font-semibold">Chọn câu để đưa vào nhóm</legend>
        {!choices.length && <p className="text-sm text-slate-600">Chưa có câu hỏi để chọn.</p>}
        {choices.map(({ task, questions }) => {
          const ids = questions.map(question => question.id);
          const checked = ids.every(id => selected.includes(id));
          const refs = questions.filter(question => !question.isExample).map(question => question.questionRef);
          const description = questions[0].prompt?.replace(/<[^>]+>/g, '')?.trim();
          return <label key={ids[0]} className="flex items-start gap-3 rounded-lg border p-2 text-sm hover:bg-slate-50">
            <input type="checkbox" checked={checked} className="mt-1"
              onChange={() => setSelected(previous => checked
                ? previous.filter(id => !ids.includes(id))
                : [...previous, ...ids])} />
            <span className="min-w-0 break-words">
              <strong>{refs.length ? (refs.length > 1 ? 'Các câu ' : 'Câu ') + refs.join(', ') : 'Ví dụ'}</strong>
              {description && <span> · {description}</span>}
              {!task.ungrouped && <span className="block text-xs text-slate-500">{task.title}</span>}
            </span>
          </label>;
        })}
      </fieldset>
      <div className="flex justify-end gap-2">
        <button type="button" className="rounded-lg border px-3 py-2" onClick={onCancel}>Hủy</button>
        <button type="submit" disabled={!selected.length}
          className="rounded-lg bg-blue-700 px-3 py-2 font-semibold text-white disabled:opacity-40">Tạo nhóm</button>
      </div>
    </form>
  </dialog>;
}
