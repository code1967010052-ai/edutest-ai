import React, { useState, useMemo, useRef, useEffect } from 'react';
import {
  Check, AlertTriangle, Volume2, Image as ImageIcon, Plus, Trash2,
  ChevronDown, ChevronRight, Sparkles, FileText, Copy, Menu
} from 'lucide-react';
import {
  PRIMARY_TASK_TYPES,
  PRIMARY_QUESTION_TYPE_OPTIONS,
  makeStableId,
  summarizeImportDocument,
} from './primaryTaskTypes.js';
import { cropImageUrlRegion } from './pdfImporter.js';
import { estimateImportDocFirestoreBytes, formatBytes } from './mediaBudget.js';

import { FrontMatter, moveBlock, newTask } from './ReviewBlocks.jsx';
import './review.css';
import {
  StudioActions, ExitDialog, StudioMeta,
  QuestionTypeExtras, QuestionSupplementary,
} from './StudioControls.jsx';
import { BuilderEditor } from './Builder.jsx';
import { isBuilder } from './builder.js';
import { newMatch, newPair } from './matching.js';
import { MatchingEditor, editSide } from './MatchingEditor.jsx';
import { AudioPanel } from './StudioAudio.jsx';
import { insertAt } from './structure.js';
import { numbered, updateNode } from './studioModel.js';
import { useCardDrag, EmptyDropZone, InsertQuestionSlot } from './DragSupport.jsx';
import { handleFormatKeyDown, hasInlineFormatting, sanitizeFormattedHtml } from './richText.js';
import DocxPageSheet from './DocxPageSheet.jsx';

import { selectChoice, indices, canonical } from './choices.js';
import { MaterialPanel, MaterialFields } from './MaterialPanel.jsx';
import { QuestionScore, Scores } from './Scores.jsx';
import { IssueBar } from './IssueBar.jsx';

function SharedPassage({ task, patch }) {
  const [editing, setEditing] = useState(false);
  return editing || task.passage ? (
    <textarea
      rows={2}
      aria-label="Đoạn đọc chung"
      autoFocus={editing}
      className="w-full rounded-lg border border-slate-200 bg-white p-2 text-sm"
      value={task.passage || ''}
      placeholder="Đoạn đọc chung..."
      onKeyDown={(e) => handleFormatKeyDown(e, task.passage || '', (val) => patch({ passage: val }))}
      onBlur={() => setEditing(false)}
      onChange={(e) => patch({ passage: e.target.value })}
    />
  ) : (
    <button type="button" className="text-xs font-semibold text-blue-700 hover:underline" onClick={() => setEditing(true)}>
      + Thêm đoạn đọc chung
    </button>
  );
}

// Older drafts may lack option IDs. Never apply an option edit to the question image.
function withOptionImage(options, target, mediaId) {
  return options.map((o, i) => ((target.id ? o.id === target.id : i === target.index) ? { ...o, mediaId } : o));
}

function OptionImage({ label, src, media, select, upload }) {
  const file = useRef(null);
  const dialog = useRef(null);
  const [mode, setMode] = useState('');
  const open = (next) => {
    setMode(next);
    dialog.current.showModal();
  };
  const images = mode === 'library' ? media.filter((m) => m.dataUrl && m.source !== 'upload') : [];
  const action = 'rounded-lg border border-blue-200 bg-white px-2 py-1 text-xs font-semibold text-blue-800 hover:bg-blue-50';
  return (
    <div role="group" aria-label={'Ảnh phương án ' + label} className="space-y-1">
      {src && (
        <button
          type="button"
          className="w-full cursor-zoom-in rounded-lg border bg-white p-1"
          aria-label={'Phóng to ảnh ' + label}
          onClick={() => open('zoom')}
        >
          <img src={src} alt={'Phương án ' + label} className="w-full h-24 object-contain" />
          <span className="text-[11px] text-blue-700">Phóng to</span>
        </button>
      )}
      <div className="flex flex-wrap gap-1 items-center">
        {src && <span className="text-[11px] font-semibold text-slate-500">Đổi ảnh:</span>}
        <button type="button" className={action} onClick={() => open('library')}>+ Ảnh tài liệu</button>
        <button type="button" className={action} onClick={() => file.current.click()}>+ Tải ảnh lên</button>
        <input
          ref={file}
          type="file"
          accept="image/png,image/jpeg,image/webp"
          hidden
          onChange={(e) => { upload(e.target.files?.[0]); e.target.value = ''; }}
        />
        {src && (
          <button type="button" className="text-xs font-semibold text-red-700 px-1" onClick={() => select('')}>
            Xóa ảnh
          </button>
        )}
      </div>
      <dialog
        ref={dialog}
        aria-label={'Ảnh cho phương án ' + label}
        className="m-auto w-[92vw] max-w-3xl rounded-2xl p-4 backdrop:bg-slate-950/70"
        onClose={() => setMode('')}
        onClick={(e) => { if (e.target === e.currentTarget) dialog.current.close(); }}
      >
        <div className="flex items-center justify-between gap-2 mb-3">
          <strong>{mode === 'library' ? 'Ảnh tài liệu' : 'Xem ảnh'} · Phương án {label}</strong>
          <button type="button" className={action} onClick={() => dialog.current.close()}>Đóng</button>
        </div>
        {mode === 'zoom' && <img src={src} alt={'Phương án ' + label} className="w-full max-h-[75dvh] object-contain" />}
        {mode === 'library' && (images.length ? (
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 max-h-[70dvh] overflow-auto">
            {images.map((m, i) => (
              <button
                type="button"
                key={m.id}
                aria-pressed={m.dataUrl === src}
                className="min-w-0 rounded-lg border p-1 hover:border-blue-600 aria-pressed:border-blue-600"
                onClick={() => { select(m.id); dialog.current.close(); }}
              >
                <img src={m.dataUrl} loading="lazy" alt={'Ảnh ' + (i + 1)} className="w-full h-24 object-contain" />
                <span className="block truncate text-xs">{m.name || 'Ảnh ' + (i + 1)}</span>
              </button>
            ))}
          </div>
        ) : (
          <p>Chưa có ảnh trích xuất từ Word/PDF. Hãy dùng “+ Tải ảnh lên” để chọn ảnh trên máy.</p>
        ))}
      </dialog>
    </div>
  );
}

// Khu vực hình ảnh hợp nhất duy nhất trên mỗi câu hỏi (loại bỏ trùng lặp)
function QuestionMediaArea({ q, mediaMap, mediaList, compact = false, onUpload, onSelectDocMedia, onRemove, onCropPdf }) {
  const fileRef = useRef(null);
  const zoomRef = useRef(null);
  const [zoomSrc, setZoomSrc] = useState('');
  const attachedIds = (q.mediaIds || []).filter((id) => mediaMap?.[id]?.dataUrl);
  const primaryId = attachedIds[0] || '';
  const hasDocMedia = mediaList.length > 0;

  return (
    <div className="space-y-1.5">
      {attachedIds.length > 0 && (
        <div className="flex flex-wrap items-start gap-2">
          {attachedIds.map((id, idx) => {
            const src = mediaMap[id]?.dataUrl;
            if (!src) return null;
            return (
              <div key={id} className="relative group rounded-xl border border-slate-200 bg-slate-50 p-1.5 flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => { setZoomSrc(src); zoomRef.current?.showModal(); }}
                  className="cursor-zoom-in block"
                  title="Phóng to ảnh"
                >
                  <img
                    src={src}
                    alt={`Hình minh họa ${idx + 1}`}
                    className={`${compact ? 'max-h-28' : 'max-h-36'} w-auto max-w-[220px] object-contain rounded bg-white`}
                  />
                </button>
                <button
                  type="button"
                  onClick={() => onRemove(id)}
                  className="text-[11px] font-semibold text-red-600 hover:underline px-1"
                  title="Gỡ ảnh"
                >
                  Gỡ ảnh
                </button>
              </div>
            );
          })}
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2 text-xs">
        <button
          type="button"
          onClick={() => fileRef.current?.click()}
          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-200 bg-white hover:bg-blue-50 hover:border-blue-300 text-slate-700 font-semibold"
        >
          <ImageIcon className="w-3.5 h-3.5 text-blue-600" />
          <span>{primaryId ? 'Thay ảnh' : 'Tải ảnh'}</span>
        </button>
        <input
          ref={fileRef}
          type="file"
          className="hidden"
          accept="image/png,image/jpeg,image/webp"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) onUpload(file);
            e.target.value = '';
          }}
        />
        {hasDocMedia && (
          <select
            aria-label="Chọn ảnh từ tài liệu gốc"
            value={primaryId}
            onChange={(e) => onSelectDocMedia(e.target.value)}
            className="px-2 py-1 text-xs border border-slate-200 rounded-lg bg-slate-50 text-slate-700 max-w-[220px]"
          >
            <option value="">Ảnh từ tài liệu gốc…</option>
            {mediaList.map((m) => (
              <option key={m.id} value={m.id}>{m.name}</option>
            ))}
          </select>
        )}
        {onCropPdf && (
          <button
            type="button"
            onClick={onCropPdf}
            className="px-2.5 py-1 rounded-lg bg-blue-50 border border-blue-200 text-blue-700 font-semibold hover:bg-blue-100"
          >
            Cắt ảnh PDF
          </button>
        )}
      </div>

      <dialog
        ref={zoomRef}
        aria-label="Xem ảnh câu hỏi"
        className="m-auto w-[92vw] max-w-3xl rounded-2xl p-4 backdrop:bg-slate-950/70"
        onClose={() => setZoomSrc('')}
        onClick={(e) => { if (e.target === e.currentTarget) zoomRef.current.close(); }}
      >
        <div className="flex items-center justify-between mb-2">
          <strong>Ảnh câu hỏi</strong>
          <button type="button" className="px-2.5 py-1 rounded-lg border text-xs font-semibold" onClick={() => zoomRef.current.close()}>
            Đóng
          </button>
        </div>
        {zoomSrc && <img src={zoomSrc} alt="Ảnh phóng to" className="w-full max-h-[75dvh] object-contain" />}
      </dialog>
    </div>
  );
}

// Khung phương án trắc nghiệm A/B/C/D kéo thả trực tiếp (không có nút Kéo / ↑ / ↓)
function DraggableOptionCard({ q, opt, oIdx, mediaMap, mediaList, change, patch, attachImage, onCropOption }) {
  const { props, dragClass } = useCardDrag({
    kind: 'options',
    parent: q.id,
    id: opt.id,
    horizontal: true,
    change,
  });
  const optImg = opt.mediaId ? mediaMap?.[opt.mediaId]?.dataUrl : '';
  const target = { id: opt.id, index: oIdx };
  const checked = indices(q.answer).includes(oIdx);

  return (
    <div
      {...props}
      className={`studio-draggable-card rounded-xl border p-2 space-y-1.5 transition ${
        checked ? 'border-emerald-400 bg-emerald-50/40' : 'border-slate-200 bg-slate-50/60'
      } ${dragClass}`}
    >
      <div className="studio-drag-header flex items-center gap-1.5">
        <span className="text-[11px] text-slate-400 select-none" title="Giữ và kéo khung để đổi thứ tự">⋮⋮</span>
        <input
          type={q.multiple ? 'checkbox' : 'radio'}
          name={`rev_ans_${q.id}`}
          checked={checked}
          onChange={() =>
            patch({
              answer: selectChoice(q.answer, oIdx, q.multiple),
              answerStatus: 'matched',
            })
          }
        />
        <span className="text-xs font-extrabold text-slate-700">{opt.label}.</span>
        <input
          type="text"
          value={opt.text || ''}
          onKeyDown={(e) =>
            handleFormatKeyDown(e, opt.text || '', (val) =>
              patch({ options: q.options.map((o, i) => (i === oIdx ? { ...o, text: val } : o)) })
            )
          }
          onChange={(e) => {
            const val = e.target.value;
            patch({ options: q.options.map((o, i) => (i === oIdx ? { ...o, text: val } : o)) });
          }}
          placeholder={`Đáp án ${opt.label}`}
          className="flex-1 min-w-0 px-2 py-1 text-xs border border-slate-200 rounded-lg bg-white"
        />
      </div>
      {hasInlineFormatting(opt.text) && (
        <div
          className="px-2 py-0.5 rounded bg-white/80 text-xs text-slate-700"
          dangerouslySetInnerHTML={{ __html: sanitizeFormattedHtml(opt.text) }}
        />
      )}
      <OptionImage
        label={opt.label}
        src={optImg}
        media={mediaList}
        upload={(file) => attachImage(q.id, file, target)}
        select={(mediaId) => patch({ options: withOptionImage(q.options, target, mediaId) })}
      />
      {onCropOption && (
        <button
          type="button"
          onClick={onCropOption}
          className="text-[11px] text-blue-700 font-semibold hover:underline"
        >
          Cắt ảnh cho {opt.label}
        </button>
      )}
    </div>
  );
}

// Khung câu hỏi Matching kéo thả trực tiếp
function DraggableMatchingCard({ q, sec, task, mediaMap, change, patch, upload, onBusy, onDelete, onDuplicate, crop, audioOpen, onToggleAudio }) {
  const { props, dragClass } = useCardDrag({
    kind: 'questions',
    parent: task.id,
    id: q.id,
    change,
  });

  return (
    <div
      {...props}
      id={'studio-q-' + q.id}
      className={`studio-draggable-card p-3 bg-white border border-slate-200 rounded-xl space-y-2.5 shadow-sm ${dragClass}`}
    >
      <div className="studio-drag-header flex flex-wrap items-center justify-between gap-2 pb-1.5 border-b border-slate-100">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs text-slate-400 select-none" title="Giữ và kéo toàn bộ khung câu hỏi để đổi vị trí">⋮⋮</span>
          <span className="px-2 py-0.5 rounded-md bg-slate-800 text-white text-xs font-bold">Câu {q.questionRef}</span>
          <QuestionScore q={q} patch={patch} />
          <span className="px-2 py-0.5 rounded-md bg-blue-50 text-blue-800 text-xs font-semibold">Nối cặp</span>
        </div>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={onToggleAudio}
            className={`px-2 py-1 rounded-lg border text-xs font-semibold inline-flex items-center gap-1 ${
              q.audioUrl ? 'bg-indigo-50 border-indigo-300 text-indigo-800' : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
            }`}
          >
            <Volume2 className="w-3.5 h-3.5" />
            <span>{q.audioUrl ? 'Âm thanh ✓' : 'Âm thanh'}</span>
          </button>
          <button
            type="button"
            onClick={onDuplicate}
            className="p-1.5 rounded-lg border border-slate-200 text-slate-600 hover:bg-blue-50 hover:text-blue-700"
            title="Nhân bản nhóm nối"
            aria-label="Nhân bản"
          >
            <Copy className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={onDelete}
            className="p-1.5 rounded-lg border border-slate-200 text-red-600 hover:bg-red-50"
            title="Xóa nhóm nối"
            aria-label="Xóa câu"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      <AudioPanel node={q} scope="Câu hỏi" patch={patch} upload={upload} onBusy={onBusy} expanded={audioOpen} />

      <MatchingEditor
        q={q}
        upload={upload}
        onBusy={onBusy}
        change={change}
        patch={patch}
        media={mediaMap || {}}
        remove={onDelete}
        crop={crop}
      />

      <QuestionSupplementary q={q} patch={patch} />
    </div>
  );
}

// Khung câu hỏi chuẩn 6 phần tinh giản + kéo thả trực tiếp giống PowerPoint
function DraggableQuestionCard({
  q, qIdx, sec, task, importDoc, mediaList, activePage,
  change, patch, attachImage, upload, onBusy, onDelete, onDuplicate, onMoveBlock,
  onStartCrop, audioOpen, onToggleAudio,
}) {
  const { props, dragClass } = useCardDrag({
    kind: 'questions',
    parent: task.id,
    id: q.id,
    change,
  });

  const missingAnswer =
    !['writing_paragraph', 'speaking'].includes(q.type) &&
    !(q.statements?.length && q.statements.every((s) => s.answer)) &&
    !String(q.answer ?? '').trim();

  return (
    <div
      {...props}
      data-question={q.id}
      id={'studio-q-' + q.id}
      onPaste={(e) => {
        const file = e.clipboardData?.files?.[0];
        if (file?.type?.startsWith('image/')) {
          e.preventDefault();
          attachImage(q.id, file);
        }
      }}
      className={`studio-draggable-card rounded-xl border p-3 bg-white space-y-2.5 shadow-sm ${
        q.needsReview || q.type === 'needs_review' ? 'border-red-300 bg-red-50/20' : 'border-slate-200'
      } ${dragClass}`}
    >
      {/* 1 & 2. HÀNG TIÊU ĐỀ: SỐ CÂU, ĐIỂM, DẠNG CÂU, CẢNH BÁO THIẾU ĐÁP ÁN + ÂM THANH, NHÂN BẢN, XÓA */}
      <div className="studio-drag-header flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-100">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-xs text-slate-400 select-none" title="Giữ và kéo khung câu hỏi đến vị trí mong muốn">⋮⋮</span>
          <span className="px-2 py-0.5 rounded-md bg-slate-800 text-white text-xs font-bold">
            Câu {q.questionRef || qIdx + 1}
          </span>
          <QuestionScore q={q} patch={patch} />
          <select
            data-field="type"
            aria-label="Dạng câu hỏi"
            value={q.type}
            onChange={(e) => {
              const nt = e.target.value;
              patch({
                type: nt,
                multiple: false,
                manualType: true,
                builder: undefined,
                scrambledLetters: '',
                answer: '',
                answerStatus: 'missing',
                statements: nt === 'true_false' ? q.statements || [] : [],
                needsReview: nt === 'needs_review',
                options:
                  (nt === 'single_choice' || nt === 'image_choice') && !(q.options?.length >= 2)
                    ? [
                        { id: crypto.randomUUID(), label: 'A', text: '', mediaId: '' },
                        { id: crypto.randomUUID(), label: 'B', text: '', mediaId: '' },
                        { id: crypto.randomUUID(), label: 'C', text: '', mediaId: '' },
                        { id: crypto.randomUUID(), label: 'D', text: '', mediaId: '' },
                      ]
                    : q.options,
              });
            }}
            className="px-2 py-1 text-xs font-semibold border border-slate-300 rounded-lg bg-slate-50"
          >
            {PRIMARY_QUESTION_TYPE_OPTIONS.map((o) => (
              <option key={o.id} value={o.id}>{o.label}</option>
            ))}
          </select>
          {missingAnswer && (
            <span className="text-[11px] font-bold text-amber-800 bg-amber-100 border border-amber-200 px-2 py-0.5 rounded-md">
              Thiếu đáp án
            </span>
          )}
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={onToggleAudio}
            aria-expanded={audioOpen}
            className={`px-2 py-1 rounded-lg border text-xs font-semibold inline-flex items-center gap-1 transition ${
              q.audioUrl
                ? 'bg-indigo-50 border-indigo-300 text-indigo-800'
                : audioOpen
                ? 'bg-blue-50 border-blue-300 text-blue-800'
                : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
            }`}
            title="Thêm hoặc chỉnh sửa âm thanh câu hỏi"
          >
            <Volume2 className="w-3.5 h-3.5" />
            <span>{q.audioUrl ? 'Âm thanh ✓' : 'Âm thanh'}</span>
          </button>
          <button
            type="button"
            onClick={onDuplicate}
            className="px-2 py-1 rounded-lg border border-slate-200 text-slate-700 hover:bg-blue-50 hover:text-blue-700 text-xs font-semibold inline-flex items-center gap-1"
            title="Nhân bản câu hỏi"
          >
            <Copy className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Nhân bản</span>
          </button>
          <button
            type="button"
            onClick={onDelete}
            className="p-1.5 rounded-lg border border-slate-200 text-red-600 hover:bg-red-50"
            title="Xóa câu hỏi"
            aria-label="Xóa câu"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* KHU VỰC CẤU HÌNH ÂM THANH (MẶC ĐỊNH THU GỌN) */}
      <AudioPanel node={q} scope="Câu hỏi" patch={patch} upload={upload} onBusy={onBusy} expanded={audioOpen} />

      {/* 3. NỘI DUNG CÂU HỎI (HỖ TRỢ CTRL+B / CTRL+I / CTRL+U, KHÔNG CÓ THANH CÔNG CỤ RƯỜM RÀ) */}
      <div className="space-y-1">
        <textarea
          data-prompt
          rows={2}
          value={q.prompt || ''}
          onKeyDown={(e) => handleFormatKeyDown(e, q.prompt || '', (val) => patch({ prompt: val }))}
          onChange={(e) => patch({ prompt: e.target.value })}
          placeholder={
            isBuilder(q)
              ? 'Hướng dẫn sắp xếp (Ctrl+B / Ctrl+I / Ctrl+U để định dạng chữ)...'
              : 'Nhập nội dung câu hỏi (Ctrl+B đậm, Ctrl+I nghiêng, Ctrl+U gạch chân)...'
          }
          className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg outline-none focus:ring-2 focus:ring-blue-400/50"
        />
        {hasInlineFormatting(q.prompt) && (
          <div className="px-2.5 py-1.5 rounded-lg bg-slate-50 border border-slate-200 text-xs text-slate-800 whitespace-pre-wrap">
            <span className="text-slate-400 mr-1.5">Hiển thị:</span>
            <span dangerouslySetInnerHTML={{ __html: sanitizeFormattedHtml(q.prompt) }} />
          </div>
        )}
      </div>

      {q.needsReview && q.type !== 'needs_review' && (
        <div className="rounded-lg bg-amber-50 border border-amber-200 text-amber-900 p-2 text-xs">
          {q.reviewReason || 'Cần kiểm tra nội dung nhập.'}
          <button
            type="button"
            className="font-semibold underline ml-2"
            onClick={() => patch({ needsReview: false, reviewReason: '' })}
          >
            Đã kiểm tra
          </button>
        </div>
      )}

      {/* 4. HÌNH ẢNH MINH HỌA (MỘT KHU VỰC HỢP NHẤT DUY NHẤT) */}
      <QuestionMediaArea
        q={q}
        mediaMap={importDoc.mediaMap || {}}
        mediaList={mediaList}
        compact={q.type === 'true_false'}
        onUpload={(file) => attachImage(q.id, file)}
        onSelectDocMedia={(mid) =>
          patch({
            mediaIds: [mid, ...(q.mediaIds || []).slice(1).filter((x) => x !== mid)].filter(Boolean),
            pair: q.pair ? { ...q.pair, leftMediaId: mid } : null,
          })
        }
        onRemove={(id) =>
          patch({
            mediaIds: (q.mediaIds || []).filter((x) => x !== id),
            pair: q.pair && q.pair.leftMediaId === id ? { ...q.pair, leftMediaId: '' } : q.pair,
          })
        }
        onCropPdf={
          activePage?.previewUrl
            ? () => onStartCrop({ sectionId: sec.id, taskId: task.id, questionId: q.id, label: `${task.title} - Câu ${q.questionRef || qIdx + 1}` })
            : null
        }
      />

      {/* 5. PHƯƠNG ÁN TRẢ LỜI & LỰA CHỌN ĐÁP ÁN ĐÚNG */}
      {(q.type === 'single_choice' || q.type === 'image_choice') && (
        <div className="space-y-2">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {(q.options || []).map((opt, oIdx) => (
              <DraggableOptionCard
                key={opt.id || oIdx}
                q={q}
                opt={opt}
                oIdx={oIdx}
                mediaMap={importDoc.mediaMap || {}}
                mediaList={mediaList}
                change={change}
                patch={patch}
                attachImage={attachImage}
                onCropOption={
                  activePage?.previewUrl
                    ? () =>
                        onStartCrop({
                          sectionId: sec.id,
                          taskId: task.id,
                          questionId: q.id,
                          optionIdx: oIdx,
                          label: `Câu ${q.questionRef || qIdx + 1} - Hình ${opt.label}`,
                        })
                    : null
                }
              />
            ))}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-xs">
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={(q.options || []).length >= 26}
                onClick={() =>
                  patch({
                    options: [
                      ...(q.options || []),
                      {
                        id: crypto.randomUUID(),
                        label: String.fromCharCode(65 + (q.options || []).length),
                        text: '',
                        mediaId: '',
                      },
                    ],
                  })
                }
                className="px-2.5 py-1 rounded-lg border border-blue-200 bg-blue-50/70 hover:bg-blue-100 text-blue-800 font-bold"
              >
                + Thêm ý
              </button>
              <button
                type="button"
                disabled={(q.options || []).length <= 2}
                onClick={() => {
                  const nextOpts = (q.options || []).slice(0, -1).map((o, idx) => ({
                    ...o,
                    label: String.fromCharCode(65 + idx),
                  }));
                  const nextAnswer = canonical(indices(q.answer).filter((i) => i < nextOpts.length));
                  patch({
                    options: nextOpts,
                    answer: nextAnswer,
                    answerStatus: nextAnswer ? 'matched' : 'missing',
                  });
                }}
                className="px-2.5 py-1 rounded-lg border border-slate-200 bg-white hover:bg-red-50 hover:border-red-200 hover:text-red-700 text-slate-700 font-bold"
              >
                − Bỏ ý
              </button>
            </div>
            <label className="inline-flex items-center gap-1.5 text-slate-600 cursor-pointer">
              <input
                type="checkbox"
                checked={!!q.multiple}
                onChange={(e) => patch({ multiple: e.target.checked, answer: e.target.checked ? q.answer : '' })}
              />
              <span>Chọn nhiều đáp án</span>
            </label>
          </div>
        </div>
      )}

      {/* True / False: hai khung lựa chọn lớn rõ ràng */}
      {q.type === 'true_false' && !q.statements?.length && (
        <div className="studio-tf-choices" role="group" aria-label={`Đáp án True/False câu ${q.questionRef || qIdx + 1}`}>
          {['T', 'F'].map((val) => {
            const active = String(q.answer || '').toUpperCase() === val;
            return (
              <button
                key={val}
                type="button"
                data-choice={val}
                aria-pressed={active}
                onClick={() => patch({ answer: val, answerStatus: 'matched' })}
                className="studio-tf-btn"
              >
                {active && <Check className="w-4 h-4" aria-hidden="true" />}
                <span>{val === 'T' ? 'True' : 'False'}</span>
              </button>
            );
          })}
        </div>
      )}

      <QuestionTypeExtras q={q} patch={patch} change={change} />

      {isBuilder(q) && <BuilderEditor key={q.type} q={q} patch={patch} />}

      {q.type !== 'single_choice' && q.type !== 'image_choice' && q.type !== 'true_false' && !isBuilder(q) && (
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="text-slate-600 font-semibold">
            {q.type === 'matching_pair' ? 'Đáp án nối (VD: A, B...):' : 'Đáp án:'}
          </span>
          <input
            type="text"
            data-answer
            value={q.answer || ''}
            onKeyDown={(e) => handleFormatKeyDown(e, q.answer || '', (val) => patch({ answer: val, answerStatus: val.trim() ? 'matched' : 'missing' }))}
            onChange={(e) => patch({ answer: e.target.value, answerStatus: e.target.value.trim() ? 'matched' : 'missing' })}
            placeholder="Nhập đáp án đúng (để trống nếu chưa có)..."
            className="flex-1 min-w-[150px] px-2.5 py-1.5 text-xs border border-emerald-300 rounded-lg bg-emerald-50/30 font-semibold"
          />
        </div>
      )}

      {/* 6. LỜI GIẢI VÀ NỘI DUNG BỔ SUNG (CUỐI KHUNG, MẶC ĐỊNH THU GỌN, BAO GỒM AUDIO SCRIPT) */}
      <QuestionSupplementary q={q} patch={patch} onMoveBlock={onMoveBlock} />
    </div>
  );
}

// Khung Task kéo thả trực tiếp (không có OrderTools ⠿ Kéo / ↑ / ↓ / + Trước / + Sau)
function DraggableTaskCard({
  sec, task, isCollapsed, onToggleCollapse, importDoc, mediaList, activePage,
  change, patch, upload, onBusy, addQuestionToTask, deleteQuestion, duplicateQuestion,
  move, updateTask, attachImage, onStartCrop, defaultPoints, openAudioIds, toggleAudioId,
}) {
  const { props, dragClass } = useCardDrag({
    kind: 'tasks',
    parent: sec.id,
    id: task.id,
    change,
  });

  return (
    <div
      {...props}
      id={'studio-task-' + task.id}
      className={`studio-draggable-card rounded-xl border border-slate-200 bg-slate-50/70 p-2.5 space-y-2 ${dragClass}`}
    >
      <div className="studio-drag-header flex flex-wrap items-center gap-1.5">
        <span className="text-xs text-slate-400 select-none" title="Giữ và kéo khung Task để thay đổi thứ tự">⋮⋮</span>
        <button
          type="button"
          aria-expanded={!isCollapsed}
          aria-label={'Mở hoặc thu gọn ' + task.title}
          onClick={onToggleCollapse}
          className="p-0.5 rounded hover:bg-slate-200 text-slate-600"
        >
          {isCollapsed ? <ChevronRight size={17} /> : <ChevronDown size={17} />}
        </button>
        <div className="flex flex-1 items-center rounded-lg bg-white border border-slate-200 px-2 text-sm min-w-[200px]">
          <input
            aria-label="Tên Task"
            className="font-bold text-blue-900 bg-transparent outline-none"
            style={{ width: Math.min(32, Math.max(6, (task.title || '').length + 1)) + 'ch', maxWidth: '45%' }}
            value={task.title || ''}
            onChange={(e) => patch(task.id)({ title: e.target.value })}
          />
          {task.title && !/[.:!?]$/.test(task.title) && <span className="mr-1">.</span>}
          <textarea
            rows={1}
            aria-label="Hướng dẫn Task"
            className="flex-1 p-1 text-slate-800 bg-transparent outline-none"
            style={{ fieldSizing: 'content' }}
            placeholder="Hướng dẫn Task"
            value={task.instruction || ''}
            onKeyDown={(e) => handleFormatKeyDown(e, task.instruction || '', (val) => patch(task.id)({ instruction: val }))}
            onChange={(e) => patch(task.id)({ instruction: e.target.value })}
          />
        </div>
        <select
          aria-label="Dạng Task"
          value={task.taskType}
          onChange={(e) => {
            const nextType = e.target.value;
            const meta = PRIMARY_TASK_TYPES[nextType];
            updateTask(sec.id, task.id, (t) => ({
              ...t,
              taskType: nextType,
              questions: meta?.defaultQuestionType === 'matching_pair' && !t.questions.length ? [newMatch(defaultPoints)] : t.questions,
              isListening: Boolean(meta?.isListening),
              missingAudio: Boolean(meta?.isListening && !t.audioUrl),
            }));
          }}
          className="px-2 py-1 text-xs font-semibold border border-slate-200 rounded-lg bg-white max-w-[190px]"
        >
          {Object.values(PRIMARY_TASK_TYPES).map((tm) => (
            <option key={tm.id} value={tm.id}>{tm.label}</option>
          ))}
        </select>
        {task.isListening && !task.audioUrl && !sec.audioUrl && !task.questions.every((q) => q.audioUrl) && (
          <span className="px-2 py-0.5 rounded bg-indigo-100 text-indigo-800 text-[11px] font-bold">
            Chưa có âm thanh
          </span>
        )}
      </div>

      {!isCollapsed && (
        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <AudioPanel
              compact
              node={{ maxPlays: importDoc.maxPlays, ...task }}
              scope="Task"
              patch={patch(task.id)}
              upload={upload}
              onBusy={onBusy}
            />
            <MaterialFields node={task} patch={patch(task.id)} />
            <SharedPassage task={task} patch={patch(task.id)} />
            {!task.questions.some((q) => q.type === 'matching') && (
              <button
                type="button"
                onClick={() => change((doc) => insertAt(doc, 'questions', task.id, task.questions.length, newMatch(defaultPoints)))}
                className="text-xs font-semibold text-blue-700 hover:underline"
              >
                + Nối cặp
              </button>
            )}
          </div>

          {/* Example mẫu (0 điểm) */}
          {task.example && (
            <div className="p-2 rounded-lg bg-amber-50 border border-amber-200 text-xs flex items-center justify-between gap-2">
              <div className="flex-1">
                <span className="font-bold text-amber-800 mr-1.5">[Example — 0 điểm]</span>
                <input
                  type="text"
                  value={task.example.text}
                  onChange={(e) =>
                    updateTask(sec.id, task.id, (t) => ({
                      ...t,
                      example: { ...t.example, text: e.target.value },
                    }))
                  }
                  className="w-full mt-1 px-2 py-1 rounded border border-amber-200 bg-white text-xs"
                />
              </div>
              <button
                type="button"
                onClick={() => updateTask(sec.id, task.id, (t) => ({ ...t, example: null }))}
                className="text-red-600 font-semibold hover:underline text-[11px] shrink-0"
              >
                Bỏ Example
              </button>
            </div>
          )}

          {/* DANH SÁCH CÂU HỎI + NÚT "+ THÊM CÂU HỎI" GIỮA CÁC CÂU VÀ ĐẦU/CUỐI TASK */}
          <div className="space-y-1">
            {task.questions.length === 0 ? (
              <div className="space-y-1.5">
                <EmptyDropZone kind="questions" parent={task.id} label="Kéo thả câu hỏi vào đây" change={change} />
                <InsertQuestionSlot onClick={() => addQuestionToTask(sec.id, task.id, task, 0)} />
              </div>
            ) : (
              <>
                <InsertQuestionSlot compact onClick={() => addQuestionToTask(sec.id, task.id, task, 0)} />
                {task.questions.map((q, qIdx) => (
                  <React.Fragment key={q.id}>
                    {q.type === 'matching' ? (
                      <DraggableMatchingCard
                        q={q}
                        sec={sec}
                        task={task}
                        mediaMap={importDoc.mediaMap || {}}
                        change={change}
                        patch={patch(q.id)}
                        upload={upload}
                        onBusy={onBusy}
                        onDelete={() => deleteQuestion(sec.id, task.id, q.id)}
                        onDuplicate={() => duplicateQuestion(sec.id, task.id, q, qIdx)}
                        crop={
                          importDoc.pages?.some((p) => p.previewUrl)
                            ? (side) => onStartCrop({ questionId: q.id, side, label: 'Cặp nối · Câu ' + q.questionRef })
                            : null
                        }
                        audioOpen={Boolean(openAudioIds[q.id])}
                        onToggleAudio={() => toggleAudioId(q.id)}
                      />
                    ) : (
                      <DraggableQuestionCard
                        q={q}
                        qIdx={qIdx}
                        sec={sec}
                        task={task}
                        importDoc={importDoc}
                        mediaList={mediaList}
                        activePage={activePage}
                        change={change}
                        patch={patch(q.id)}
                        attachImage={attachImage}
                        upload={upload}
                        onBusy={onBusy}
                        onDelete={() => deleteQuestion(sec.id, task.id, q.id)}
                        onDuplicate={() => duplicateQuestion(sec.id, task.id, q, qIdx)}
                        onMoveBlock={(to) => move(q, 'question', to, task.id)}
                        onStartCrop={onStartCrop}
                        audioOpen={Boolean(openAudioIds[q.id])}
                        onToggleAudio={() => toggleAudioId(q.id)}
                      />
                    )}
                    <InsertQuestionSlot onClick={() => addQuestionToTask(sec.id, task.id, task, qIdx + 1)} />
                  </React.Fragment>
                ))}
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

// Khung Section kéo thả trực tiếp
function DraggableSectionCard({
  sec, si, importDoc, mediaList, activePage, collapsedTasks, setCollapsedTasks,
  change, patch, upload, onBusy, updateSections, addQuestionToTask, deleteQuestion,
  duplicateQuestion, move, updateTask, attachImage, onStartCrop, defaultPoints,
  openAudioIds, toggleAudioId,
}) {
  const { props, dragClass } = useCardDrag({
    kind: 'sections',
    parent: null,
    id: sec.id,
    change,
  });

  return (
    <div
      {...props}
      className={`studio-draggable-card rounded-2xl border border-slate-300 bg-white overflow-hidden shadow-sm ${dragClass}`}
    >
      <div className="studio-drag-header bg-slate-900 text-white px-4 py-2.5 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 flex-1 min-w-[180px]">
          <span className="text-slate-400 select-none text-xs" title="Giữ và kéo khung Section để đổi vị trí">⋮⋮</span>
          <input
            type="text"
            aria-label={`Tên Section ${si + 1}`}
            value={sec.title}
            onChange={(e) => {
              const val = e.target.value;
              updateSections((secs) => secs.map((s) => (s.id === sec.id ? { ...s, title: val } : s)));
            }}
            className="bg-transparent font-extrabold text-sm text-white outline-none flex-1"
          />
        </div>
        <div className="flex items-center gap-2 text-[11px] font-semibold">
          <button
            type="button"
            className="px-2 py-1 rounded bg-white/15 hover:bg-white/25 text-white"
            onClick={() =>
              updateSections((ss) =>
                ss.map((s) => (s.id === sec.id ? { ...s, tasks: [...s.tasks, newTask(s.tasks.length + 1)] } : s))
              )
            }
          >
            + Task
          </button>
          <span className="bg-white/15 px-2 py-1 rounded">
            {(sec.tasks || []).length} Tasks • {(sec.tasks || []).reduce((n, t) => n + (t.questions?.length || 0), 0)} câu
          </span>
        </div>
      </div>

      <div className="px-3 pt-2">
        <AudioPanel compact node={sec} scope="Section" patch={patch(sec.id)} upload={upload} onBusy={onBusy} />
      </div>

      <div className="p-3 space-y-3">
        {!sec.tasks.length && <EmptyDropZone kind="tasks" parent={sec.id} label="Kéo thả Task vào Section này" change={change} />}
        {sec.tasks.map((task) => (
          <DraggableTaskCard
            key={task.id}
            sec={sec}
            task={task}
            isCollapsed={Boolean(collapsedTasks[task.id])}
            onToggleCollapse={() => setCollapsedTasks((prev) => ({ ...prev, [task.id]: !prev[task.id] }))}
            importDoc={importDoc}
            mediaList={mediaList}
            activePage={activePage}
            change={change}
            patch={patch}
            upload={upload}
            onBusy={onBusy}
            addQuestionToTask={addQuestionToTask}
            deleteQuestion={deleteQuestion}
            duplicateQuestion={duplicateQuestion}
            move={move}
            updateTask={updateTask}
            attachImage={attachImage}
            onStartCrop={onStartCrop}
            defaultPoints={defaultPoints}
            openAudioIds={openAudioIds}
            toggleAudioId={toggleAudioId}
          />
        ))}
      </div>
    </div>
  );
}

export default function ImportReviewWorkspace({
  draft,
  importDoc: source,
  folders = [],
  upload,
  loadSource,
  importNotice,
  onChangeDoc,
  onPublish,
  onPreview,
  onClose,
  onRunGeminiEnhance,
  geminiEnhancing = false,
  geminiError = '',
  defaultPoints = 0.25,
  embedded = false,
  onToggleMobileSidebar,
}) {
  const importDoc = useMemo(() => numbered(source), [source]);
  const [activePageNum, setActivePageNum] = useState(1);
  const hasVisualSource =
    Boolean(source.pages?.some((p) => p.previewUrl || p.docxBlocks?.length)) ||
    Object.keys(source.mediaMap || {}).length > 0;
  const [hidden, setHidden] = useState(!hasVisualSource);
  const [splitPct, setSplitPct] = useState(40); // Mặc định 40% đề gốc / 60% biên tập
  const [resizing, setResizing] = useState(false);
  const [isDesktop, setIsDesktop] = useState(
    () => (typeof window === 'undefined' ? true : window.innerWidth >= 1024)
  );
  const [cropTarget, setCropTarget] = useState(null);
  const [dragBox, setDragBox] = useState(null);
  const [collapsedTasks, setCollapsedTasks] = useState({});
  const [openAudioIds, setOpenAudioIds] = useState({});
  const [busyConfirm, setBusyConfirm] = useState(false);
  const pageContainerRef = useRef(null);
  const workspaceRef = useRef(null);

  useEffect(() => {
    if (typeof window === 'undefined') return undefined;
    const onResize = () => setIsDesktop(window.innerWidth >= 1024);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  // Kéo thanh phân cách dọc thay đổi chiều rộng hai khung liên tục
  useEffect(() => {
    if (!resizing) return undefined;
    const prevCursor = document.body.style.cursor;
    const prevSelect = document.body.style.userSelect;
    document.body.style.cursor = 'col-resize';
    document.body.style.userSelect = 'none';

    const onMove = (e) => {
      const box = workspaceRef.current?.getBoundingClientRect();
      if (!box || box.width <= 0) return;
      const pct = ((e.clientX - box.left) / box.width) * 100;
      const clamped = Math.max(24, Math.min(68, pct));
      setSplitPct(Number(clamped.toFixed(2)));
    };
    const onUp = () => setResizing(false);

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
    return () => {
      document.body.style.cursor = prevCursor;
      document.body.style.userSelect = prevSelect;
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
    };
  }, [resizing]);

  const summary = useMemo(() => summarizeImportDocument(importDoc), [importDoc]);
  const budget = useMemo(() => estimateImportDocFirestoreBytes(importDoc), [importDoc]);

  const pages = importDoc.pages || [];
  const activePage = pages.find((p) => p.pageNumber === activePageNum) || pages[0] || null;
  const mediaList = Object.values(importDoc.mediaMap || {});

  const move = (block, from, to, taskId) => onChangeDoc(moveBlock(importDoc, block, from, to, taskId, defaultPoints));
  const [exit, setExit] = useState(false);
  const [uploads, setUploads] = useState(0);
  const [materialJump, setMaterialJump] = useState(null);
  const [validation, setValidation] = useState(null);
  const [error, setError] = useState('');
  const busy = busyConfirm || !!uploads || geminiEnhancing;

  const run = async (action) => {
    if (busy) return;
    setBusyConfirm(true);
    setError('');
    try {
      await action(importDoc);
    } catch (e) {
      if (e.issues) setValidation({ doc: importDoc, issues: e.issues });
      else setError(e.message);
    } finally {
      setBusyConfirm(false);
    }
  };
  const leave = () => {
    if (!busy) draft.dirty ? setExit(true) : onClose();
  };
  const actions = {
    busy,
    leave,
    save: () => run(() => draft.save()),
    preview: () => run(onPreview),
    publish: () => run(onPublish),
  };
  const patch = (id) => (data) => onChangeDoc((doc) => updateNode(doc, id, data));
  const toggleAudioId = (id) => setOpenAudioIds((prev) => ({ ...prev, [id]: !prev[id] }));

  const attachImage = (questionId, file, option) => {
    if (!file || !/^image\/(png|jpeg|webp)$/i.test(file.type)) return;
    const reader = new FileReader();
    reader.onerror = () => setError('Không đọc được ảnh.');
    reader.onload = () => {
      const id = crypto.randomUUID();
      const asset = { id, name: file.name, dataUrl: reader.result, source: 'upload' };
      onChangeDoc((doc) => {
        if (!doc) return doc;
        const q = doc.sections.flatMap((s) => s.tasks.flatMap((t) => t.questions)).find((x) => x.id === questionId);
        if (!q) return doc;
        const changes = option
          ? { options: withOptionImage(q.options, option, id) }
          : { mediaIds: [id, ...(q.mediaIds || []).slice(1)] };
        return { ...updateNode(doc, questionId, changes), mediaMap: { ...doc.mediaMap, [id]: asset } };
      });
    };
    reader.readAsDataURL(file);
  };

  const updateSections = (updater) => {
    const nextSections = updater(importDoc.sections || []);
    onChangeDoc(numbered({ ...importDoc, sections: nextSections }));
  };

  const updateTask = (secId, taskId, updater) => {
    updateSections((secs) =>
      secs.map((s) =>
        s.id !== secId
          ? s
          : {
              ...s,
              tasks: (s.tasks || []).map((t) => (t.id !== taskId ? t : updater(t))),
            }
      )
    );
  };

  const addQuestionToTask = (secId, taskId, task, index = task.questions.length) => {
    updateTask(secId, taskId, (t) => {
      const nextNum = (t.questions || []).length + 1;
      const defType = PRIMARY_TASK_TYPES[task.taskType]?.defaultQuestionType || 'short_answer';
      if (defType === 'matching_pair') {
        const existing = t.questions.find((q) => q.type === 'matching');
        if (existing) {
          return {
            ...t,
            questions: t.questions.map((q) => (q === existing ? { ...q, pairs: [...q.pairs, newPair(defaultPoints)] } : q)),
          };
        }
        return { ...t, questions: [...t.questions.slice(0, index), newMatch(defaultPoints), ...t.questions.slice(index)] };
      }
      const newQ = {
        id: crypto.randomUUID(),
        taskId,
        questionRef: String(nextNum),
        type: defType,
        isExample: false,
        prompt: '',
        options:
          defType === 'single_choice' || defType === 'image_choice'
            ? [
                { id: crypto.randomUUID(), label: 'A', text: '', mediaId: '' },
                { id: crypto.randomUUID(), label: 'B', text: '', mediaId: '' },
                { id: crypto.randomUUID(), label: 'C', text: '', mediaId: '' },
                { id: crypto.randomUUID(), label: 'D', text: '', mediaId: '' },
              ]
            : [],
        pair: defType === 'matching_pair' ? { leftText: '', rightOptions: [], leftMediaId: '', rightMediaId: '' } : null,
        scrambledLetters: '',
        mediaIds: [],
        pageNumber: activePageNum,
        bbox: null,
        points: Number(defaultPoints) || 0.25,
        answer: '',
        acceptedAnswers: [],
        answerStatus: 'missing',
        needsReview: false,
        reviewReason: '',
      };
      const questions = [...t.questions];
      questions.splice(index, 0, newQ);
      return { ...t, questions };
    });
  };

  const duplicateQuestion = (secId, taskId, q, qIdx) => {
    updateTask(secId, taskId, (t) => {
      const questions = [...t.questions];
      const cloned = structuredClone(q);
      cloned.id = crypto.randomUUID();
      if (Array.isArray(cloned.options)) {
        cloned.options = cloned.options.map((o) => ({ ...o, id: crypto.randomUUID() }));
      }
      if (Array.isArray(cloned.statements)) {
        cloned.statements = cloned.statements.map((s) => ({ ...s, id: crypto.randomUUID() }));
      }
      if (Array.isArray(cloned.pairs)) {
        const leftMap = new Map();
        const rightMap = new Map();
        cloned.pairs = cloned.pairs.map((p) => {
          const nl = crypto.randomUUID();
          const nr = crypto.randomUUID();
          leftMap.set(p.left.id, nl);
          rightMap.set(p.right.id, nr);
          return { ...p, id: crypto.randomUUID(), left: { ...p.left, id: nl }, right: { ...p.right, id: nr } };
        });
        cloned.links = Object.fromEntries(
          Object.entries(cloned.links || {})
            .map(([l, r]) => [leftMap.get(l), rightMap.get(r)])
            .filter(([l, r]) => l && r)
        );
      }
      questions.splice(qIdx + 1, 0, cloned);
      return { ...t, questions };
    });
  };

  const deleteQuestion = (secId, taskId, qId) => {
    updateTask(secId, taskId, (t) => ({
      ...t,
      questions: (t.questions || []).filter((q) => q.id !== qId),
    }));
  };

  const startCrop = (target) => {
    if (target.pageNumber) setActivePageNum(target.pageNumber);
    setHidden(false);
    setCropTarget(target);
  };

  // --- Cắt vùng ảnh tương tác trực tiếp trên trang PDF bên trái ---
  const getRelativePoint = (e) => {
    const rect = pageContainerRef.current?.getBoundingClientRect();
    if (!rect || rect.width <= 0 || rect.height <= 0) return null;
    const x = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    const y = Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height));
    return { x, y };
  };

  const handleCropMouseDown = (e) => {
    if (!cropTarget || !activePage?.previewUrl) return;
    e.preventDefault();
    const pt = getRelativePoint(e);
    if (!pt) return;
    setDragBox({ startX: pt.x, startY: pt.y, curX: pt.x, curY: pt.y });
  };

  const handleCropMouseMove = (e) => {
    if (!dragBox) return;
    const pt = getRelativePoint(e);
    if (!pt) return;
    setDragBox((prev) => (prev ? { ...prev, curX: pt.x, curY: pt.y } : null));
  };

  const handleCropMouseUp = async () => {
    if (!dragBox || !cropTarget || !activePage?.previewUrl) {
      setDragBox(null);
      return;
    }
    const x = Math.min(dragBox.startX, dragBox.curX);
    const y = Math.min(dragBox.startY, dragBox.curY);
    const w = Math.abs(dragBox.curX - dragBox.startX);
    const h = Math.abs(dragBox.curY - dragBox.startY);
    setDragBox(null);

    if (w < 0.02 || h < 0.02) return;
    const croppedDataUrl = await cropImageUrlRegion(activePage.previewUrl, { x, y, w, h }, 820, 0.82);
    if (!croppedDataUrl) return;

    const newMediaId = makeStableId('med_crop', activePage.pageNumber, Date.now());
    const newAsset = {
      id: newMediaId,
      name: `Cắt trang ${activePage.pageNumber} (${cropTarget.label})`,
      source: 'pdf_manual_crop',
      pageNumber: activePage.pageNumber,
      bbox: { x, y, w, h },
      dataUrl: croppedDataUrl,
    };

    if (cropTarget.side) {
      onChangeDoc((doc) => editSide(doc, cropTarget.questionId, cropTarget.side, { mediaId: newMediaId }, newAsset));
      setCropTarget(null);
      setDragBox(null);
      return;
    }
    const nextMediaMap = { ...(importDoc.mediaMap || {}), [newMediaId]: newAsset };
    const nextSections = (importDoc.sections || []).map((sec) => {
      if (sec.id !== cropTarget.sectionId) return sec;
      return {
        ...sec,
        tasks: (sec.tasks || []).map((t) => {
          if (t.id !== cropTarget.taskId) return t;
          return {
            ...t,
            questions: (t.questions || []).map((q) => {
              if (q.id !== cropTarget.questionId) return q;
              if (typeof cropTarget.optionIdx === 'number' && q.options?.[cropTarget.optionIdx]) {
                const nextOpts = q.options.map((o, oi) =>
                  oi === cropTarget.optionIdx ? { ...o, mediaId: newMediaId } : o
                );
                return { ...q, options: nextOpts };
              }
              return {
                ...q,
                mediaIds: [newMediaId, ...(q.mediaIds || []).filter((id) => id !== newMediaId)],
                pageNumber: activePage.pageNumber,
              };
            }),
          };
        }),
      };
    });

    onChangeDoc({ ...importDoc, mediaMap: nextMediaMap, sections: nextSections });
    setCropTarget(null);
  };

  const dragPreviewStyle = dragBox
    ? {
        left: `${Math.min(dragBox.startX, dragBox.curX) * 100}%`,
        top: `${Math.min(dragBox.startY, dragBox.curY) * 100}%`,
        width: `${Math.abs(dragBox.curX - dragBox.startX) * 100}%`,
        height: `${Math.abs(dragBox.curY - dragBox.startY) * 100}%`,
      }
    : null;

  const rootLayoutClass = embedded
    ? 'primary-review w-full h-[100dvh] min-w-0 bg-slate-100 flex flex-col overflow-hidden'
    : 'primary-review fixed inset-0 z-[100] bg-slate-100 flex flex-col overflow-hidden';

  return (
    <div className={rootLayoutClass}>
      <nav className="flex flex-wrap items-center gap-2 p-2 bg-slate-900 text-white text-xs font-bold shrink-0">
        {embedded && onToggleMobileSidebar && (
          <button
            type="button"
            onClick={onToggleMobileSidebar}
            className="lg:hidden inline-flex items-center justify-center"
            aria-label="Mở thanh điều hướng"
          >
            <Menu className="w-4 h-4" />
          </button>
        )}
        <button type="button" disabled={busy} onClick={leave}>← Quay lại</button>
        <button type="button" onClick={() => setHidden(!hidden)}>{hidden ? 'Hiện' : 'Ẩn'} đề gốc</button>
        {loadSource && !pages.length && (
          <button type="button" disabled={busy} onClick={() => run(async () => { await loadSource(); setHidden(false); })}>
            Mở PDF &amp; kho ảnh
          </button>
        )}
        <button type="button" disabled={!draft.undo} onClick={draft.undo}>↶ Hoàn tác</button>
        <button type="button" disabled={!draft.redo} onClick={draft.redo}>↷ Làm lại</button>
        <button type="button" disabled={busy} onClick={actions.save}>{draft.dirty ? 'Lưu nháp trên máy' : 'Đã lưu'}</button>
        <button
          type="button"
          onClick={() =>
            updateSections((ss) => [...ss, { id: crypto.randomUUID(), title: 'Section ' + (ss.length + 1), tasks: [newTask(1)] }])
          }
        >
          + Section
        </button>
      </nav>

      <IssueBar
        doc={importDoc}
        external={materialJump}
        validation={validation}
        dismiss={() => setValidation(null)}
        expand={(id) => setCollapsedTasks((prev) => ({ ...prev, [id]: false }))}
      />
      {error && (
        <button type="button" role="alert" onClick={() => setError('')} className="bg-red-100 text-red-900 text-sm p-2">
          {error} ×
        </button>
      )}
      {exit && (
        <ExitDialog
          stay={() => setExit(false)}
          discard={() => { draft.discard(); onClose(); }}
          save={() => { setExit(false); return run(async () => { if (await draft.save()) onClose(); }); }}
        />
      )}

      {/* HEADER TỔNG QUAN & XÁC NHẬN */}
      <header className="max-h-[20dvh] overflow-y-auto bg-white border-b border-slate-200 px-4 sm:px-5 py-2.5 shadow-sm shrink-0">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="px-2 py-0.5 rounded bg-blue-600 text-white text-[11px] font-bold uppercase tracking-wide">
                Exam Studio
              </span>
              <span className="text-xs font-semibold text-slate-600">
                {importDoc.sourceType?.toUpperCase()} • {importDoc.fileName}
              </span>
              <span className="text-xs font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded">
                {summary.sectionCount} Sections • {summary.taskCount} Tasks • {summary.cardCount} thẻ • {summary.questionCount} thành phần ({summary.totalPoints}đ)
              </span>
              <span className="text-xs font-semibold text-blue-700 bg-blue-50 border border-blue-200 px-2 py-0.5 rounded">
                {summary.mediaCount} ảnh
              </span>
              <span
                className={`text-[11px] font-semibold px-2 py-0.5 rounded border ${
                  budget.safe ? 'bg-slate-50 text-slate-600 border-slate-200' : 'bg-amber-50 text-amber-800 border-amber-300'
                }`}
                title="Ảnh toàn trang PDF và cấu trúc trang DOCX chỉ giữ cục bộ, không lưu vào Firestore"
              >
                Firestore: {formatBytes(budget.bytes)} / 850 KB
              </span>
            </div>
            <input
              type="text"
              value={importDoc.title || ''}
              onChange={(e) => onChangeDoc({ ...importDoc, title: e.target.value })}
              className="mt-1 text-base font-extrabold text-slate-900 bg-transparent border-b border-transparent hover:border-slate-300 focus:border-blue-500 outline-none w-full max-w-xl"
              placeholder="Tên đề kiểm tra..."
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {onRunGeminiEnhance && (
              <button
                type="button"
                disabled={busy}
                onClick={() => { if (window.confirm('Phân tích lại có thể thay đổi các chỉnh sửa. Tiếp tục?')) onRunGeminiEnhance(); }}
                className="px-3 py-1.5 rounded-lg bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 text-indigo-800 text-xs font-bold inline-flex items-center gap-1.5 disabled:opacity-50"
              >
                <Sparkles className="w-3.5 h-3.5" />
                {geminiEnhancing ? 'Đang phân tích Vision...' : 'AI Vision'}
              </button>
            )}
            <StudioActions {...actions} />
          </div>
        </div>

        {(summary.missingAudioTasks > 0 || summary.missingAnswerQuestions > 0 || summary.needsReviewQuestions > 0 || geminiError) && (
          <div className="mt-1.5 flex flex-wrap items-center gap-2 text-xs">
            {summary.missingAudioTasks > 0 && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-indigo-50 border border-indigo-200 text-indigo-800 font-semibold">
                <Volume2 className="w-3.5 h-3.5" /> Chưa có âm thanh: {summary.missingAudioTasks} Task
              </span>
            )}
            {summary.missingAnswerQuestions > 0 && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-amber-50 border border-amber-200 text-amber-900 font-semibold">
                <AlertTriangle className="w-3.5 h-3.5" /> Thiếu đáp án: {summary.missingAnswerQuestions} câu
              </span>
            )}
            {summary.needsReviewQuestions > 0 && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-red-50 border border-red-200 text-red-700 font-semibold">
                Cần rà soát: {summary.needsReviewQuestions} câu
              </span>
            )}
            {geminiError && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-red-50 border border-red-200 text-red-700 font-semibold">
                {geminiError}
              </span>
            )}
          </div>
        )}
      </header>

      {/* HAI KHUNG LÀM VIỆC CÓ THANH PHÂN CÁCH DỌC KÉO ĐƯỢC (MẶC ĐỊNH 40% / 60%) */}
      <div
        ref={workspaceRef}
        className="flex-1 min-h-0 flex flex-col lg:flex-row overflow-hidden"
      >
        {/* KHUNG TRÁI: ĐỀ GỐC THEO TỪNG TRANG (PDF & DOCX) + KHO ẢNH */}
        {!hidden && (
          <section
            aria-label="Khung đề gốc"
            style={isDesktop ? { flexBasis: `${splitPct}%`, width: `${splitPct}%` } : undefined}
            className="flex flex-col min-w-0 min-h-0 h-1/2 lg:h-full lg:shrink-0 bg-slate-200/70 overflow-hidden"
          >
            <div className="bg-white border-b border-slate-200 px-3 py-2 flex flex-wrap items-center justify-between gap-2 shrink-0">
              <div className="flex items-center gap-1.5 flex-wrap">
                <span className="text-xs font-bold text-slate-700 mr-1">Đề gốc:</span>
                {pages.map((pg) => (
                  <button
                    key={pg.pageNumber}
                    type="button"
                    onClick={() => setActivePageNum(pg.pageNumber)}
                    className={`px-2.5 py-1 rounded-lg text-xs font-bold border transition ${
                      activePageNum === pg.pageNumber
                        ? 'bg-slate-900 text-white border-slate-900'
                        : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                    }`}
                  >
                    Trang {pg.pageNumber}
                  </button>
                ))}
              </div>
              <span className="text-[11px] font-medium text-slate-400 hidden sm:inline">
                Tự căn theo khung
              </span>
            </div>

            {cropTarget && (
              <div className="bg-blue-600 text-white px-4 py-2 text-xs font-bold flex items-center justify-between gap-2 shrink-0">
                <span>
                  Cắt ảnh PDF cho: <u>{cropTarget.label}</u> — Kéo chuột khoanh vùng ảnh bên dưới.
                </span>
                <button
                  type="button"
                  onClick={() => { setCropTarget(null); setDragBox(null); }}
                  className="px-2 py-0.5 rounded bg-white/20 hover:bg-white/30 text-white text-xs"
                >
                  Hủy cắt
                </button>
              </div>
            )}

            <div className="flex-1 overflow-y-auto overflow-x-hidden p-3 sm:p-4 space-y-4">
              {activePage?.previewUrl ? (
                <div
                  ref={pageContainerRef}
                  onMouseDown={handleCropMouseDown}
                  onMouseMove={handleCropMouseMove}
                  onMouseUp={handleCropMouseUp}
                  className={`relative mx-auto w-full bg-white rounded-xl shadow-md border border-slate-300 select-none overflow-hidden ${
                    cropTarget ? 'cursor-crosshair ring-4 ring-blue-400/50' : ''
                  }`}
                >
                  <img
                    src={activePage.previewUrl}
                    alt={`Trang gốc ${activePage.pageNumber}`}
                    draggable={false}
                    className="w-full h-auto block"
                  />
                  {dragPreviewStyle && (
                    <div
                      style={dragPreviewStyle}
                      className="absolute border-2 border-blue-600 bg-blue-500/20 pointer-events-none"
                    />
                  )}
                </div>
              ) : activePage?.docxBlocks?.length ? (
                <DocxPageSheet page={activePage} mediaMap={importDoc.mediaMap || {}} />
              ) : (
                <div className="bg-white rounded-xl border border-slate-200 p-4 space-y-2">
                  <div className="text-xs font-bold text-slate-700 flex items-center gap-1.5">
                    <FileText className="w-4 h-4 text-blue-600" />
                    {importDoc.fileName || 'Đề gốc'}
                  </div>
                  <p className="text-xs text-slate-500 whitespace-pre-wrap">
                    {importDoc.sourceText || 'Ảnh và nội dung đã nhập được giữ trong bản nháp.'}
                  </p>
                </div>
              )}

              {/* KHO HÌNH ẢNH TRÍCH XUẤT TỪ TÀI LIỆU */}
              {mediaList.length > 0 && (
                <div className="bg-white rounded-xl border border-slate-200 p-3 space-y-2">
                  <div className="text-xs font-bold text-slate-700">
                    Hình ảnh trích xuất từ đề gốc ({mediaList.length} hình)
                  </div>
                  <div className="grid grid-cols-3 sm:grid-cols-4 gap-2">
                    {mediaList.map((m) => (
                      <div
                        key={m.id}
                        className="border border-slate-200 rounded-lg p-1.5 bg-slate-50 space-y-1 text-center"
                      >
                        <img src={m.dataUrl} alt={m.name} className="h-16 w-full object-contain bg-white rounded" />
                        <div className="text-[10px] font-semibold text-slate-600 truncate" title={m.name}>
                          {m.name}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </section>
        )}

        {/* THANH PHÂN CÁCH DỌC KÉO ĐƯỢC GIỮA HAI KHUNG (DESKTOP) */}
        {!hidden && isDesktop && (
          <div
            role="separator"
            tabIndex={0}
            aria-orientation="vertical"
            aria-label="Kéo để điều chỉnh chiều rộng khung đề gốc và khung biên tập"
            aria-valuemin={24}
            aria-valuemax={68}
            aria-valuenow={Math.round(splitPct)}
            data-dragging={resizing ? 'true' : 'false'}
            onPointerDown={(e) => {
              e.preventDefault();
              setResizing(true);
            }}
            onKeyDown={(e) => {
              if (e.key === 'ArrowLeft') { e.preventDefault(); setSplitPct((p) => Math.max(24, p - 3)); }
              if (e.key === 'ArrowRight') { e.preventDefault(); setSplitPct((p) => Math.min(68, p + 3)); }
            }}
            className="studio-splitter"
            title="Giữ và kéo trái/phải để đổi tỷ lệ hai khung"
          >
            <div className="studio-splitter-grip" aria-hidden="true">
              <span />
              <span />
              <span />
            </div>
          </div>
        )}

        {/* KHUNG PHẢI: BIÊN TẬP CẤU TRÚC & NỘI DUNG CÂU HỎI */}
        <section aria-label="Khung biên tập đề" className="flex-1 min-w-0 min-h-0 flex flex-col bg-slate-50 overflow-hidden">
          <div className="bg-white border-b border-slate-200 px-4 py-2 flex flex-wrap items-center justify-between gap-2 shrink-0">
            <span className="text-xs font-extrabold text-slate-800">
              Biên tập câu hỏi <span className="font-normal text-slate-500">· Kéo khung để đổi thứ tự · Ctrl+B/I/U định dạng chữ</span>
            </span>
            <Scores doc={importDoc} summary={summary} change={onChangeDoc} />
          </div>

          <div className="flex-1 overflow-y-auto overflow-x-hidden p-2 sm:p-4 space-y-3.5">
            {importNotice && <div role="status" className="text-xs text-amber-800 p-2 rounded bg-amber-50">{importNotice}</div>}
            {importDoc.aiReview && (
              <p role="alert" className="rounded bg-amber-50 p-3 text-xs">
                AI đề xuất · Cần kiểm tra và xác nhận đáp án, lời giải trước khi lưu.
              </p>
            )}
            <MaterialPanel doc={importDoc} summary={summary} change={onChangeDoc} jump={(x) => setMaterialJump({ ...x })} />
            <StudioMeta doc={importDoc} change={onChangeDoc} folders={folders} />
            <AudioPanel
              compact
              scope="Toàn đề"
              node={importDoc.examAudio || {}}
              patch={(v) => onChangeDoc({ ...importDoc, examAudio: { id: 'exam', ...importDoc.examAudio, ...v } })}
              upload={upload}
              onBusy={(n) => setUploads((x) => x + n)}
            />
            <FrontMatter doc={importDoc} update={onChangeDoc} move={move} />

            {importDoc.sections.map((sec, si) => (
              <DraggableSectionCard
                key={sec.id}
                sec={sec}
                si={si}
                importDoc={importDoc}
                mediaList={mediaList}
                activePage={activePage}
                collapsedTasks={collapsedTasks}
                setCollapsedTasks={setCollapsedTasks}
                change={onChangeDoc}
                patch={patch}
                upload={upload}
                onBusy={(n) => setUploads((v) => v + n)}
                updateSections={updateSections}
                addQuestionToTask={addQuestionToTask}
                deleteQuestion={deleteQuestion}
                duplicateQuestion={duplicateQuestion}
                move={move}
                updateTask={updateTask}
                attachImage={attachImage}
                onStartCrop={startCrop}
                defaultPoints={defaultPoints}
                openAudioIds={openAudioIds}
                toggleAudioId={toggleAudioId}
              />
            ))}

            <div className="bg-white border border-slate-200 rounded-xl p-3 mb-4">
              <StudioActions {...actions} />
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
