import React from 'react';
export function BinaryStyle({value,onChange}){
  return <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700">
    Hiển thị
    <select aria-label="Kiểu hiển thị Đúng / Sai" className="rounded-lg border border-slate-300 bg-white px-2 py-1.5" value={value||'words'}
      onChange={event=>onChange(event.target.value)}>
      <option value="words">True / False</option>
      <option value="tick">✓ / ✗</option>
    </select>
  </label>;
}
