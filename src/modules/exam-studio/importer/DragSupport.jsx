// Cơ chế kéo thả trực tiếp toàn bộ khung (giống PowerPoint) cho Section, Task, Câu hỏi, Phương án và Cặp nối.
// Không kích hoạt kéo khi người dùng đang gõ chữ, bôi đen văn bản, chọn đáp án hoặc thao tác nút chức năng.

import React, { useEffect, useState } from 'react';
import { relocate } from './structure.js';

export const DRAG_MIME = 'application/x-edutest-block';

const INTERACTIVE_SELECTOR = 'input, textarea, select, button, a, label, audio, video, summary, dialog, [contenteditable="true"], [data-no-drag="true"]';

// Biến mô-đun chia sẻ trạng thái đang kéo để hiển thị chỉ báo vị trí thả mượt mà giữa các khung anh em
let activeDragPayload = null;

export function useStudioDragScroll() {
  useEffect(() => {
    let frame = 0;
    let pane = null;
    let speed = 0;
    const stop = () => {
      cancelAnimationFrame(frame);
      frame = 0;
      pane = null;
    };
    const scroll = () => {
      if (!pane || !activeDragPayload) return stop();
      pane.scrollTop += speed;
      frame = requestAnimationFrame(scroll);
    };
    const track = event => {
      if (!activeDragPayload) return stop();
      const target = event.target.closest?.('[data-studio-editor-scroll]');
      if (!target) return stop();
      const {top, bottom, height} = target.getBoundingClientRect();
      const edge = Math.min(80, height / 3);
      const up = Math.max(0, 1 - (event.clientY - top) / edge);
      const down = Math.max(0, 1 - (bottom - event.clientY) / edge);
      speed = 18 * (down - up);
      if (!speed) return stop();
      pane = target;
      if (!frame) frame = requestAnimationFrame(scroll);
    };
    const leaveWindow = event => {
      if (!event.relatedTarget && (event.clientX <= 0 || event.clientY <= 0 ||
          event.clientX >= window.innerWidth || event.clientY >= window.innerHeight)) stop();
    };
    document.addEventListener('dragover', track, true);
    document.addEventListener('dragleave', leaveWindow, true);
    document.addEventListener('drop', stop, true);
    document.addEventListener('dragend', stop, true);
    return () => {
      stop();
      document.removeEventListener('dragover', track, true);
      document.removeEventListener('dragleave', leaveWindow, true);
      document.removeEventListener('drop', stop, true);
      document.removeEventListener('dragend', stop, true);
    };
  }, []);
}

export function isInteractiveTarget(target) {
  if (!target || typeof target.closest !== 'function') return false;
  return Boolean(target.closest(INTERACTIVE_SELECTOR));
}

export function hasActiveTextSelection() {
  if (typeof window === 'undefined' || typeof window.getSelection !== 'function') return false;
  const sel = window.getSelection();
  return Boolean(sel && !sel.isCollapsed && String(sel.toString() || '').trim().length > 0);
}

// Tạo các props kéo thả toàn bộ khung cho Section / Task / Question / Option / Pair
export function useCardDrag({ kind, parent, id, horizontal = false, change, onDragStateChange }) {
  const [dragging, setDragging] = useState(false);
  const [dropPosition, setDropPosition] = useState(''); // '' | 'before' | 'after'

  const address = { kind, parent, id };

  const computeAfter = (e) => {
    const rect = e.currentTarget.getBoundingClientRect();
    if (horizontal) {
      return e.clientX > rect.left + rect.width / 2;
    }
    return e.clientY > rect.top + rect.height / 2;
  };

  const canAccept = (e) => {
    if (activeDragPayload) {
      return activeDragPayload.kind === kind && activeDragPayload.id !== id;
    }
    return Boolean(e.dataTransfer?.types?.includes(DRAG_MIME));
  };

  const props = {
    draggable: true,
    'data-drag-kind': kind,
    'data-drag-id': id,
    onDragStart: (e) => {
      if (isInteractiveTarget(e.target) || hasActiveTextSelection()) {
        e.preventDefault();
        return;
      }
      e.stopPropagation();
      activeDragPayload = address;
      setDragging(true);
      if (onDragStateChange) onDragStateChange(true);
      try {
        e.dataTransfer.effectAllowed = 'move';
        e.dataTransfer.setData(DRAG_MIME, JSON.stringify(address));
        // Kéo toàn bộ khung câu hỏi theo con chuột (giống PowerPoint)
        if (typeof e.dataTransfer.setDragImage === 'function' && e.currentTarget) {
          const rect = e.currentTarget.getBoundingClientRect();
          const ox = Math.max(12, Math.min(rect.width - 12, (e.clientX || rect.left) - rect.left));
          const oy = Math.max(12, Math.min(rect.height - 12, (e.clientY || rect.top) - rect.top));
          e.dataTransfer.setDragImage(e.currentTarget, ox, oy);
        }
      } catch (_) { /* jsdom fallback */ }
    },
    onDragEnd: () => {
      activeDragPayload = null;
      setDragging(false);
      setDropPosition('');
      if (onDragStateChange) onDragStateChange(false);
    },
    onDragOver: (e) => {
      if (!canAccept(e)) return;
      e.preventDefault();
      e.stopPropagation();
      if (e.dataTransfer) e.dataTransfer.dropEffect = 'move';
      const pos = computeAfter(e) ? 'after' : 'before';
      if (dropPosition !== pos) setDropPosition(pos);
    },
    onDragLeave: (e) => {
      if (!e.currentTarget.contains(e.relatedTarget)) {
        setDropPosition('');
      }
    },
    onDrop: (e) => {
      const raw = e.dataTransfer?.getData(DRAG_MIME);
      let src = activeDragPayload;
      if (raw) {
        try { src = JSON.parse(raw); } catch (_) { /* ignore */ }
      }
      setDropPosition('');
      activeDragPayload = null;
      if (!src || src.kind !== kind || src.id === id) return;
      e.preventDefault();
      e.stopPropagation();
      const after = computeAfter(e);
      const accept =
        src.parent === parent ||
        window.confirm(
          'Di chuyển sang nhóm khác có thể thay đổi hướng dẫn, đoạn đọc hoặc âm thanh chung. Tiếp tục?'
        );
      if (accept) {
        change((doc) => relocate(doc, src, address, after, () => true));
      }
    },
  };

  const dragClass = [
    dragging ? 'studio-card-dragging' : '',
    dropPosition === 'before' ? (horizontal ? 'studio-drop-left' : 'studio-drop-before') : '',
    dropPosition === 'after' ? (horizontal ? 'studio-drop-right' : 'studio-drop-after') : '',
  ]
    .filter(Boolean)
    .join(' ');

  return { props, dragging, dropPosition, dragClass };
}

export function EmptyDropZone({ kind, parent, label = 'Thả vào đây', change }) {
  const [over, setOver] = useState(false);
  return (
    <div
      data-empty-drop={kind}
      onDragOver={(e) => {
        if ((activeDragPayload && activeDragPayload.kind === kind) || e.dataTransfer?.types?.includes(DRAG_MIME)) {
          e.preventDefault();
          e.stopPropagation();
          setOver(true);
        }
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        setOver(false);
        const raw = e.dataTransfer?.getData(DRAG_MIME);
        let src = activeDragPayload;
        if (raw) {
          try { src = JSON.parse(raw); } catch (_) { /* ignore */ }
        }
        activeDragPayload = null;
        if (!src || src.kind !== kind) return;
        e.preventDefault();
        e.stopPropagation();
        const accept =
          src.parent === parent ||
          window.confirm('Di chuyển sang nhóm khác có thể thay đổi hướng dẫn, đoạn đọc hoặc âm thanh chung. Tiếp tục?');
        if (accept) {
          change((doc) => relocate(doc, src, { kind, parent, id: null }, false, () => true));
        }
      }}
      className={`rounded-xl border border-dashed px-3 py-2 text-center text-xs transition ${
        over ? 'border-blue-500 bg-blue-50 text-blue-700 font-semibold' : 'border-slate-300 text-slate-400'
      }`}
    >
      {label}
    </div>
  );
}

export function InsertQuestionSlot({ onClick, onAddSection, label = '+ Thêm câu hỏi', compact = false }) {
  return (
    <div className={`studio-insert-slot ${compact ? 'py-0.5' : 'py-1'}`}>
      <span className="studio-insert-line" aria-hidden="true" />
      <button
        type="button"
        onClick={onClick}
        className="studio-insert-btn"
      >
        {label}
      </button>
      {onAddSection && <button type="button" className="studio-insert-btn" onClick={onAddSection}>+ Section</button>}
      <span className="studio-insert-line" aria-hidden="true" />
    </div>
  );
}
