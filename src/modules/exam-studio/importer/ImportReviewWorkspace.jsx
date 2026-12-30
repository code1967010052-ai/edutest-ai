import React, { useState, useMemo, useRef, useEffect, useLayoutEffect } from 'react';
import {
  Check, AlertTriangle, Volume2, Image as ImageIcon, Plus, Trash2,
  ChevronDown, ChevronLeft, ChevronRight, Sparkles, FileText, Copy, Menu, Minus, Scissors, MoreHorizontal
} from 'lucide-react';
import {
  PRIMARY_TASK_TYPES,
  PRIMARY_QUESTION_TYPE_OPTIONS,
  makeStableId,
  summarizeImportDocument,
} from './primaryTaskTypes.js';
import {
  cropPdfRegion,
  cropDocxDomRegion,
  finalizeCroppedImage,
  getNormalizedPagePoint,
} from './cropHelper.js';
import {
  sortStudioMediaList,
  formatStudioMediaOptionLabel,
  isManualCropMedia,
} from './mediaOrder.js';
import { estimateImportDocFirestoreBytes, formatBytes } from './mediaBudget.js';

import { FrontMatter, moveBlock, newTask } from './ReviewBlocks.jsx';
import './review.css';
import {
  StudioActions, ExitDialog, StudioMeta,
  AnswerVariants, QuestionTypeExtras, QuestionSupplementary,
} from './StudioControls.jsx';
import { BuilderEditor } from './Builder.jsx';
import { isBuilder } from './builder.js';
import { newMatch, newPair } from './matching.js';
import {tickCrossColors} from '../../../tickCrossColors.js';
import { MatchingEditor, editSide } from './MatchingEditor.jsx';
import { AudioPanel } from './StudioAudio.jsx';
import { numbered, updateNode } from './studioModel.js';
import { groupQuestions, taskChoices, ungroupTask } from './taskGroups.js';
import TaskPicker from './TaskPicker.jsx';
import { useCardDrag, EmptyDropZone, InsertQuestionSlot, useStudioDragScroll } from './DragSupport.jsx';
import { handleFormatKeyDown, hasInlineFormatting, sanitizeFormattedHtml } from './richText.js';
import DocxPageSheet from './DocxPageSheet.jsx';

import { selectChoice, indices, canonical } from './choices.js';
import { MaterialPanel, MaterialFields } from './MaterialPanel.jsx';
import { QuestionScore, Scores, ScoreInput } from './Scores.jsx';
import { IssueBar } from './IssueBar.jsx';
import { expandReadingBlanks, isReadingBlank, readingMode, readingParts, removeReadingBlank } from './reading.js';
import { splitScore } from './scores.js';

function SharedPassage({ task, patch }) {
  const [editing, setEditing] = useState(false);
  if (!task.passage && !editing) return null;
  return (
    <details className="space-y-1 rounded-lg border border-slate-200 bg-white p-2">
      <summary className="cursor-pointer text-xs font-semibold text-slate-600">Đoạn đọc chung</summary>
      <textarea
        rows={2}
        aria-label="Đoạn đọc chung"
        className="w-full rounded-lg border border-slate-200 bg-white p-2 text-sm"
        value={task.passage || ''}
        placeholder="Nhập đoạn đọc chung cho Task..."
        onKeyDown={(e) => handleFormatKeyDown(e, task.passage || '', (val) => patch({ passage: val }))}
        onFocus={() => setEditing(true)}
        onBlur={() => setEditing(false)}
        onChange={(e) => patch({ passage: e.target.value })}
      />
    </details>
  );
}

// Older drafts may lack option IDs. Never apply an option edit to the question image.
function withOptionImage(options, target, mediaId) {
  return options.map((o, i) => ((target.id ? o.id === target.id : i === target.index) ? { ...o, mediaId } : o));
}

function OptionImage({ label, src, media, select, upload, onCrop }) {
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
        {onCrop && (
          <button type="button" className={action + ' inline-flex items-center gap-1'} onClick={onCrop}>
            <Scissors className="w-3 h-3" />
            <span>Cắt ảnh</span>
          </button>
        )}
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
            {images.map((m, i) => {
              const cropped = isManualCropMedia(m);
              return (
                <button
                  type="button"
                  key={m.id}
                  aria-pressed={m.dataUrl === src}
                  className="relative min-w-0 rounded-lg border p-1 hover:border-blue-600 aria-pressed:border-blue-600"
                  onClick={() => { select(m.id); dialog.current.close(); }}
                >
                  {cropped && (
                    <span className="absolute top-1 left-1 px-1.5 py-0.5 rounded bg-amber-100 border border-amber-300 text-[10px] font-bold text-amber-900">
                      ✂ Ảnh cắt
                    </span>
                  )}
                  <img src={m.dataUrl} loading="lazy" alt={'Ảnh ' + (i + 1)} className="w-full h-24 object-contain" />
                  <span className="block truncate text-xs" title={m.name}>
                    {cropped ? `[Ảnh cắt] ${m.name}` : `${i + 1}. ${m.name || 'Ảnh ' + (i + 1)}`}
                  </span>
                </button>
              );
            })}
          </div>
        ) : (
          <p>Chưa có ảnh trích xuất từ Word/PDF. Hãy dùng “+ Tải ảnh lên” để chọn ảnh trên máy.</p>
        ))}
      </dialog>
    </div>
  );
}

// Khu vực hình ảnh hợp nhất duy nhất trên mỗi câu hỏi (loại bỏ trùng lặp)
function QuestionMediaArea({ q, mediaMap, mediaList, compact = false, large = false, onUpload, onSelectDocMedia, onRemove, onCrop }) {
  const fileRef = useRef(null);
  const zoomRef = useRef(null);
  const [zoomSrc, setZoomSrc] = useState('');
  const attachedIds = (q.mediaIds || []).filter((id) => mediaMap?.[id]?.dataUrl);
  const primaryId = attachedIds[0] || '';
  const hasDocMedia = mediaList.length > 0;

  return (
    <div className="studio-question-media space-y-1.5">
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
                    className={`${large ? 'max-h-80 max-w-full' : compact ? 'max-h-28 max-w-full' : 'max-h-36 max-w-[220px]'} w-auto object-contain rounded bg-white`}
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
          <span>{primaryId ? 'Thay ảnh' : 'Thêm ảnh'}</span>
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
            className="px-2 py-1 text-xs border border-slate-200 rounded-lg bg-slate-50 text-slate-700 min-w-0 max-w-full"
          >
            <option value="">Ảnh từ tài liệu gốc…</option>
            {mediaList.map((m, idx) => (
              <option key={m.id} value={m.id}>{formatStudioMediaOptionLabel(m, idx)}</option>
            ))}
          </select>
        )}
        {onCrop && (
          <button
            type="button"
            onClick={onCrop}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-blue-50 border border-blue-200 text-blue-700 font-semibold hover:bg-blue-100"
          >
            <Scissors className="w-3.5 h-3.5" />
            <span>Cắt ảnh</span>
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
        onCrop={onCropOption}
      />
    </div>
  );
}

// Khung câu hỏi Matching kéo thả trực tiếp
import {BinaryStyle} from '../../../components/BinaryStyle.jsx';
function QuestionTypeSelect({q, patch, label='Dạng câu hỏi', onOpenReading}) {
  const isChoice = type => type === 'single_choice' || type === 'image_choice';
  const isText = type => ['short_answer','look_and_write','fill_in_blanks'].includes(type);

  function changeType(type) {
    const mediaIds = q.type === 'matching'
      ? [...new Set([...(q.mediaIds || []), ...q.pairs.flatMap(pair=>[pair.left.mediaId,pair.right.mediaId])].filter(Boolean))]
      : q.mediaIds || [];
    if (type === 'matching_pair') {
      const match = newMatch(q.points);
      const pairs = mediaIds.map((mediaId,index)=>{
        const pair = newPair(Number(q.points || 0.25) / mediaIds.length);
        return {...pair,left:{...pair.left,mediaId},right:{...pair.right,text:q.type==='listen_and_number'?String(index+1):''}};
      });
      patch({...match,id:q.id,manualType:true,pairs:pairs.length ? pairs : match.pairs,needsReview:false});
      return;
    }
    const keepAnswer = (isChoice(q.type) && isChoice(type)) || (isText(q.type) && isText(type));
    const options = isChoice(type) && (!isChoice(q.type) || !(q.options?.length >= 2))
      ? ['A','B','C','D'].map(label=>({id:crypto.randomUUID(),label,text:'',mediaId:''}))
      : q.options || [];
    patch({
      type,mediaIds,options,manualType:true,builder:undefined,scrambledLetters:'',binaryStyle:'words',
      multiple:isChoice(type) && isChoice(q.type) && Boolean(q.multiple),
      answer:keepAnswer?q.answer:'',
      answerStatus:keepAnswer && String(q.answer ?? '').trim()?'matched':'missing',
      statements:type==='true_false'?q.statements || []:[],
      pairs:[],links:{},pair:null,needsReview:type==='needs_review',
    });
  }

  const displayType = ['fill_in_blanks', 'look_and_write'].includes(q.type)
    ? 'short_answer'
    : q.type === 'listen_tick_cross' ? 'true_false' : q.type;
  return <><select data-field="type" aria-label={label} value={displayType}
    onChange={e=>e.target.value==='open-reading' ? onOpenReading() : changeType(e.target.value)}
    className="min-w-0 max-w-full rounded-lg border border-slate-300 bg-slate-50 px-2 py-1 text-xs font-semibold">
    {q.type==='matching' && <option value="matching">Nối cặp</option>}
    {q.type==='listen_and_number' && <option value="listen_and_number">Dạng cũ · Chọn Nối cặp để chuyển</option>}
    {PRIMARY_QUESTION_TYPE_OPTIONS.filter(option=>option.id!=='listen_tick_cross'&&(q.type!=='matching' || option.id!=='matching_pair')).map(option=>
      <option key={option.id} value={option.id}>{option.id==='true_false'?'Đúng / Sai (True / False, ✓ / ✗)':option.label}</option>)}
    {onOpenReading && <option value="open-reading">Bài đọc (Reading) · Mở khung đoạn đọc</option>}
  </select>
  {q.type==='true_false'&&<BinaryStyle value={q.binaryStyle} onChange={binaryStyle=>{
    if(binaryStyle==='tick'&&!q.statements?.length){
      patch({type:'listen_tick_cross',binaryStyle,answer:({T:'0',F:'1'})[q.answer]??''});
    }else patch({binaryStyle});
  }}/>}
  {q.type==='listen_tick_cross'&&q.mediaIds?.length>1&&<BinaryStyle value={q.binaryStyle||'tick'} onChange={binaryStyle=>patch({binaryStyle})}/>}
  </>;
}

function DraggableMatchingCard({ q, sec, task, mediaMap, mediaList, change, patch, upload, onBusy, onDelete, onDuplicate, crop, audioOpen, onToggleAudio, onOpenReading }) {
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
          <QuestionTypeSelect q={q} patch={patch} label="Dạng câu hỏi nhóm nối" onOpenReading={onOpenReading}/>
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
        mediaList={mediaList}
        crop={crop}
      />

      <QuestionSupplementary q={q} patch={patch} />
    </div>
  );
}

// Khung câu hỏi chuẩn 6 phần tinh giản + kéo thả trực tiếp giống PowerPoint
function DraggableQuestionCard({
  q, qIdx, sec, task, importDoc, mediaList, canCrop,
  change, patch, attachImage, upload, onBusy, onDelete, onDuplicate,
  onStartCrop, audioOpen, onToggleAudio, reading, onOpenReading,
}) {
  const { props, dragClass } = useCardDrag({
    kind: 'questions',
    parent: task.id,
    id: q.id,
    change,
  });

  const missingAnswer =
    !['writing_paragraph', 'speaking'].includes(q.type) &&
    !(q.statements?.length && q.statements.every((s) => s.isExample || s.answer)) &&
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
            {q.isExample ? 'Câu mẫu' : 'Câu ' + (q.questionRef || qIdx + 1)}
          </span>
          {!q.isExample && <QuestionScore q={q} patch={patch} />}
          <QuestionTypeSelect q={q} patch={patch} onOpenReading={onOpenReading}/>
          {q.type === 'true_false' && <label className="inline-flex items-center gap-1 text-xs font-semibold">
            <input type="checkbox" checked={Boolean(q.isExample)}
              onChange={event => {
                const isExample = event.target.checked;
                patch({isExample,showBinaryExample:isExample,
                  ...(!isExample && q.statements?.length && q.statements.every(s=>s.isExample)
                    ? {statements:q.statements.map(s=>({...s,isExample:false}))} : {})});
              }}/> Câu mẫu (0 điểm)
          </label>}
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
      <div className={reading ? 'studio-reading-question' : 'space-y-2.5'}>
      <div className="min-w-0 space-y-1">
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
          className="w-full resize-y px-3 py-2 text-sm border border-slate-200 rounded-lg outline-none focus:ring-2 focus:ring-blue-400/50"
        />
        {hasInlineFormatting(q.prompt) && (
          <div className="px-2.5 py-1.5 rounded-lg bg-slate-50 border border-slate-200 text-xs text-slate-800 whitespace-pre-wrap">
            <span className="text-slate-400 mr-1.5">Hiển thị:</span>
            <span dangerouslySetInnerHTML={{ __html: sanitizeFormattedHtml(q.prompt) }} />
          </div>
        )}
      </div>

      {/* 4. HÌNH ẢNH MINH HỌA (MỘT KHU VỰC HỢP NHẤT DUY NHẤT) */}
      <QuestionMediaArea
        q={q}
        mediaMap={importDoc.mediaMap || {}}
        mediaList={mediaList}
        compact={reading || q.type === 'true_false'}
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
        onCrop={
          canCrop
            ? () => onStartCrop({ sectionId: sec.id, taskId: task.id, questionId: q.id, pageNumber: q.pageNumber || task.pageNumber || 1, label: `${task.title} - Câu ${q.questionRef || qIdx + 1}` })
            : null
        }
      />
      </div>
      {q.needsReview && q.type !== 'needs_review' && (
        <div className="rounded-lg bg-amber-50 border border-amber-200 text-amber-900 p-2 text-xs">
          {q.reviewReason || 'Cần kiểm tra nội dung nhập.'}
          <button type="button" className="font-semibold underline ml-2"
            onClick={() => patch({ needsReview: false, reviewReason: '' })}>Đã kiểm tra</button>
        </div>
      )}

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
                  canCrop
                    ? () =>
                        onStartCrop({
                          sectionId: sec.id,
                          taskId: task.id,
                          questionId: q.id,
                          optionIdx: oIdx,
                          pageNumber: q.pageNumber || task.pageNumber || 1,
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
      {q.type==='true_false'&&q.statements?.map((s,i)=>{
        const edit=data=>patch({statements:q.statements.map((item,index)=>i===index?{...item,...data}:item)});
        return <div key={s.id} className="flex flex-wrap gap-2 items-center">
          <input className="min-w-0 flex-1 rounded-lg border p-2 text-sm" aria-label={'Nhận định '+(i+1)} value={s.text||''} onChange={e=>edit({text:e.target.value})}/>
          {['T','F'].map((answer,j)=><button type="button" key={answer} aria-pressed={s.answer===answer}
            className={'rounded-lg border-2 px-3 py-1 '+tickCrossColors(j===1,s.answer===answer)}
            onClick={()=>edit({answer})}>{(q.binaryStyle==='tick'?['✓','✗']:['True','False'])[j]}</button>)}
        </div>
      })}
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

      {q.type === 'listen_tick_cross' && <fieldset className="flex flex-wrap items-center gap-2">
        <legend className="text-xs font-semibold text-slate-700">Đáp án đúng</legend>
        <label className="order-last flex w-full items-center gap-2 text-xs">
          <input type="checkbox" checked={Boolean(q.isExample)} onChange={e=>patch({isExample:e.target.checked,showBinaryExample:e.target.checked})}/>Câu mẫu (0 điểm)
        </label>
        {(q.binaryStyle==='words'?['True','False']:['✓','✗']).map((label,index)=><button key={label} type="button"
          aria-pressed={String(q.answer)===String(index)}
          className={'grid h-10 w-10 place-items-center rounded-lg border text-lg font-bold '+(String(q.answer)===String(index)?'border-blue-600 bg-blue-100':'border-slate-300 bg-white')}
          onClick={()=>patch({answer:String(index),answerStatus:'matched'})}>{label}</button>)}
        {(q.mediaIds || []).length > 1 && <button type="button" className="rounded-lg border px-3 py-2 text-sm" onClick={()=>{
          const images=q.mediaIds;
          change(doc=>({...doc,sections:doc.sections.map(section=>section.id!==sec.id?section:{
            ...section,tasks:section.tasks.map(group=>group.id!==task.id?group:{
              ...group,questions:group.questions.flatMap(item=>item.id!==q.id?[item]:images.map((mediaId,index)=>({
                ...item,id:index===0?item.id:crypto.randomUUID(),mediaIds:[mediaId],answer:'',
                answerStatus:'missing',isExample:index===0 && Boolean(item.isExample),points:Number(q.points ?? 0.25)
              })))
            })
          })}));
        }}>Tách thành một ý cho mỗi ảnh</button>}
      </fieldset>}

      <QuestionTypeExtras q={q} patch={patch} change={change} mediaList={mediaList} />

      {isBuilder(q) && <BuilderEditor key={q.type} q={q} patch={patch} />}

      {['short_answer','look_and_write','fill_in_blanks'].includes(q.type) ? (
        <AnswerVariants primaryField={{'data-answer':true}} label="Đáp án đúng" placeholder="Nhập đáp án đúng (để trống nếu chưa có)..."
          value={String(q.answer ?? '')}
          onChange={answer => patch({answer, answerStatus: answer.split('|').some(part=>part.trim()) ? 'matched' : 'missing'})} />
      ) : q.type !== 'single_choice' && q.type !== 'image_choice' && q.type !== 'true_false' && q.type !== 'listen_tick_cross' && !isBuilder(q) && (
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="text-slate-600 font-semibold">
            {q.type === 'matching_pair' ? 'Đáp án nối (VD: A, B...):' : q.type === 'error_correction' ? 'Từ sai:' : 'Đáp án:'}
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

      {/* 6. LỜI GIẢI VÀ NỘI DUNG BỔ SUNG (CUỐI KHUNG, MẶC ĐỊNH THU GỌN: CHỈ LỜI GIẢI & AUDIO SCRIPT) */}
      <QuestionSupplementary q={q} patch={patch} />
    </div>
  );
}

// Khung Task thiết kế lại đơn giản, rộng rãi: Tên Task | Đề bài song ngữ toàn chiều rộng + 1 nút âm thanh gọn
function TickCrossEditor({items, importDoc, mediaList, patch, attachImage, add, remove, crop, setStyle}) {
  const [picked,setPicked] = useState([]);
  const [guidance,setGuidance] = useState('');
  const deletable = items.filter(item=>picked.includes(item.id));
  function deleteSelected() {
    if (!deletable.length) {
      setGuidance('Bấm vào ô tròn bên trái ảnh và đáp án để chọn mục cần xóa.');
      return;
    }
    remove(new Set(deletable.map(item=>item.id)));
    setPicked([]);
    setGuidance('');
  }
  let number = 0;
  return <section aria-label="Ảnh và đáp án ✓ hoặc ✗" className="space-y-3 rounded-xl border border-emerald-200 bg-emerald-50/40 p-3">
    <BinaryStyle value={items[0].binaryStyle||'tick'} onChange={setStyle}/>
    <div className="w-full pb-2">
      <div className="flex w-full flex-wrap items-stretch gap-3">
        {items.map(q=>{
          const label=q.isExample?'Mẫu':String(++number);
          const selected=picked.includes(q.id);
          return <div key={q.id} className="flex min-w-0 flex-[1_1_13rem] items-start gap-2">
            <input type="checkbox" aria-label={'Chọn để xóa hình '+label} checked={selected}
              className="mt-2 h-5 w-5 shrink-0 cursor-pointer appearance-none rounded-full border-2 border-emerald-900 bg-white checked:bg-emerald-800 focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:ring-offset-2"
              onChange={e=>{
                setPicked(old=>e.target.checked?[...old,q.id]:old.filter(id=>id!==q.id));
                setGuidance('');
              }}/>
            <div className="min-w-0 flex-1 space-y-2 rounded-xl border border-slate-200 bg-white p-2">
              <strong className="text-sm">Hình {label}</strong>
              <QuestionTypeSelect q={q} patch={patch(q.id)} label={'Dạng câu hỏi hình '+label}/>
              <QuestionMediaArea q={q} compact mediaMap={importDoc.mediaMap || {}} mediaList={mediaList}
                onUpload={file=>attachImage(q.id,file)}
                onSelectDocMedia={id=>patch(q.id)({mediaIds:[id].filter(Boolean)})}
                onRemove={id=>patch(q.id)({mediaIds:(q.mediaIds||[]).filter(media=>media!==id)})}
                onCrop={crop ? ()=>crop(q) : null}/>
              <input className="w-full rounded-lg border p-2 text-sm" aria-label={'Nội dung hình '+label} placeholder="Thêm chữ (tùy chọn)"
                value={q.prompt||''} onChange={e=>patch(q.id)({prompt:e.target.value})}/>
              <div className="grid grid-cols-2 gap-2" role="group" aria-label={'Đáp án hình '+label}>
                {(q.binaryStyle==='words'?['True','False']:['✓','✗']).map((symbol,index)=>{
                  const active=String(q.answer ?? '')===String(index);
                  return <button key={symbol} type="button" aria-pressed={active}
                    aria-label={symbol+' hình '+label}
                    className={'h-10 rounded-lg border-2 text-xl font-bold '+tickCrossColors(index===1,active)}
                    onClick={()=>patch(q.id)({answer:String(index),answerStatus:'matched'})}>{symbol}</button>;
                })}
              </div>
              <label className="flex items-center gap-1 text-xs"><input type="checkbox" checked={Boolean(q.isExample)}
                onChange={e=>patch(q.id)({isExample:e.target.checked,showBinaryExample:e.target.checked})}/>Câu mẫu (0 điểm)</label>
              {!q.isExample && <label className="flex items-center gap-1 text-xs">Điểm
                <input type="number" min="0" step="0.01" aria-label={'Điểm hình '+label} value={q.points ?? ''}
                  className="w-16 rounded border px-1" onChange={e=>patch(q.id)({points:e.target.value})}/>
              </label>}
            </div>
          </div>;
        })}
      </div>
    </div>
    <div className="flex flex-wrap gap-2">
      <button type="button" className="rounded-lg bg-emerald-800 px-3 py-2 text-sm font-bold text-white" onClick={add}>+ Thêm ảnh và đáp án</button>
      <button type="button" className="rounded-lg border border-red-200 bg-white px-3 py-2 text-sm font-bold text-red-700" onClick={deleteSelected}>Xóa{deletable.length ? ' ('+deletable.length+')' : ''}</button>
    </div>
    {guidance && <p role="alert" className="text-sm font-semibold text-amber-900">{guidance}</p>}
  </section>;
}

function DraggableTaskCard({
  sec, task, isCollapsed, onToggleCollapse, importDoc, mediaList, canCrop,
  change, patch, upload, onBusy, addQuestionToTask, deleteQuestion, duplicateQuestion,
  updateTask, attachImage, onStartCrop, openTaskPicker, openAudioIds, toggleAudioId,
  selectedReadingId, selectReading,
}) {
  const { props, dragClass } = useCardDrag({
    kind: 'tasks',
    parent: sec.id,
    id: task.id,
    change,
  });
  const tickItems = task.questions.filter(q=>q.type==='listen_tick_cross' && (q.mediaIds?.length || 0)<=1);
  const taskAudioOpen = Boolean(openAudioIds[task.id]);
  const empty = task.questions.length === 0;
  const mode = readingMode(task);
  const selectedQuestion = task.questions.find(q=>q.id===selectedReadingId) || task.questions[0];
  const readingText = useRef(null);
  const openReading = questionId => {
    selectReading(questionId);
    if (!mode) patch(task.id)({readingMode:'questions'});
    requestAnimationFrame(() => readingText.current?.scrollIntoView?.({block:'nearest'}));
  };
  const [previewReading, setPreviewReading] = useState(false);
  const [readingTotal, setReadingTotal] = useState(null);
  const [readingError, setReadingError] = useState('');
  const updateReading = data => patch(task.id)(data);
  const missingSlots = readingParts(task.passage).some(part=>part.slot &&
    !task.questions.some(q=>q.readingSlot===part.slot));
  const insertBlank = () => {
    setPreviewReading(false);
    const slot = Math.max(0,...readingParts(task.passage).map(part=>part.slot || 0),
      ...task.questions.map(q=>q.readingSlot || 0)) + 1;
    const input = readingText.current;
    const text = task.passage || '';
    const start = input?.selectionStart ?? text.length;
    const end = input?.selectionEnd ?? start;
    const id = crypto.randomUUID();
    updateTask(sec.id,task.id,current=>({...current,
      passage: text.slice(0,start)+'('+slot+') ___'+text.slice(end),
      questions:[...current.questions,{id,type:'fill_in_blanks',readingSlot:slot,prompt:'',
        answer:'',points:.25,options:[],mediaIds:[],pageNumber:current.pageNumber}],
    }));
    selectReading(id);
  };
  const divideReadingPoints = () => {
    try {
      const blanks=task.questions.filter(isReadingBlank);
      const total=readingTotal ?? blanks.reduce((sum,q)=>sum+Math.round(Number(q.points)*100),0)/100;
      const weights=splitScore(total,blanks.length);
      const pointsById=new Map(blanks.map((q,index)=>[q.id,weights[index]]));
      updateTask(sec.id,task.id,current=>({...current,questions:current.questions.map(q=>
        pointsById.has(q.id) ? {...q,points:pointsById.get(q.id)} : q)}));
      setReadingError('');
      setReadingTotal(null);
    } catch (error) {
      setReadingError(error.message);
    }
  };
  const hasTaskTools = mode || !task.ungrouped || task.audioUrl || task.passage || task.instruction || task.example;
  const canAddExample = !task.example && (empty || task.questions.some(q => !['true_false','listen_tick_cross'].includes(q.type)));
  const editExample = update => updateTask(sec.id, task.id, current => ({...current, example:update(current.example)}));
  const addExample = event => {
    event.currentTarget.closest('details')?.removeAttribute('open');
    const example = {id:crypto.randomUUID(), text:'', points:0, mediaIds:[], manual:true};
    editExample(current=>current || example);
  };
  const instructionRows = Math.max(2, Math.min(5, String(task.instruction || '').split('\n').length + (String(task.instruction || '').length > 75 ? 1 : 0)));

  return (
    <div
      {...props}
      id={'studio-task-' + task.id}
      className={`studio-draggable-card teacher-studio-task rounded-xl border border-slate-200 bg-slate-50/70 p-3 space-y-2.5 ${dragClass}`}
    >
      {/* HÀNG 1: TÊN TASK GỌN | ĐỀ BÀI SONG NGỮ CHIẾM TOÀN BỘ CHIỀU RỘNG CÒN LẠI */}
      {!task.ungrouped && <div className="studio-drag-header flex items-start gap-2">
        <div className="flex items-center gap-1 pt-1.5 shrink-0">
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
        </div>

        <div className="flex-1 min-w-0 flex flex-col sm:flex-row sm:items-start gap-1.5 rounded-lg bg-white border border-slate-200 px-2.5 py-1.5">
          <div className="flex items-center gap-1.5 shrink-0 pt-0.5">
            <input
              aria-label="Tên Task"
              className="font-extrabold text-sm text-blue-900 bg-transparent outline-none"
              style={{ width: Math.min(20, Math.max(6, (task.title || '').length + 1)) + 'ch' }}
              value={task.title || ''}
              onChange={(e) => patch(task.id)({ title: e.target.value })}
            />
            <span className="text-slate-300 font-bold select-none hidden sm:inline" aria-hidden="true">|</span>
          </div>
          <textarea
            rows={instructionRows}
            aria-label="Hướng dẫn Task"
            className="flex-1 min-w-0 w-full text-sm leading-relaxed text-slate-800 bg-transparent outline-none resize-y"
            placeholder="Nhập đề bài / hướng dẫn tiếng Anh và tiếng Việt..."
            value={task.instruction || ''}
            onKeyDown={(e) => handleFormatKeyDown(e, task.instruction || '', (val) => patch(task.id)({ instruction: val }))}
            onChange={(e) => patch(task.id)({ instruction: e.target.value, ...(mode && {readingMode:mode}) })}
          />
        </div>
        <button type="button"
          title={empty ? 'Xóa nhóm trống' : 'Tách Task và giữ lại các câu hỏi'}
          aria-label={empty ? 'Xóa nhóm trống' : 'Tách Task'}
          className="shrink-0 rounded-lg border border-red-200 bg-white p-2 text-red-700 hover:bg-red-50"
          onClick={() => change(doc => ungroupTask(doc, sec.id, task.id))}>
          <Trash2 className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>}

      {(!isCollapsed || task.ungrouped) && (
        <div className="space-y-2.5">
          {/* HÀNG 2: NÚT ÂM THANH GỌN + CẢNH BÁO + MENU BỔ SUNG THU GỌN */}
          {hasTaskTools && <>
          {task.ungrouped && task.instruction && <p className="whitespace-pre-wrap text-sm">{task.instruction}</p>}
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                aria-expanded={taskAudioOpen}
                onClick={() => toggleAudioId(task.id)}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border font-semibold transition ${
                  task.audioUrl
                    ? 'bg-indigo-50 border-indigo-300 text-indigo-800'
                    : taskAudioOpen
                    ? 'bg-blue-50 border-blue-300 text-blue-800'
                    : 'bg-white border-slate-200 text-slate-700 hover:bg-indigo-50/60 hover:border-indigo-200'
                }`}
              >
                <Volume2 className="w-3.5 h-3.5" />
                <span>{task.audioUrl ? `♫ ${task.audioName || 'Đã gắn âm thanh'}` : '+ Thêm âm thanh'}</span>
              </button>
              {task.isListening && !task.audioUrl && !sec.audioUrl && !task.questions.every((q) => q.audioUrl) && (
                <span className="px-2 py-0.5 rounded bg-indigo-100 text-indigo-800 text-[11px] font-bold">
                  Chưa có âm thanh
                </span>
              )}
              {task.scoreWarning && (
                <span className="px-2 py-0.5 rounded bg-amber-100 text-amber-900 text-[11px] font-semibold" title={task.scoreWarning}>
                  ⚠ {task.scoreWarning}
                </span>
              )}
            </div>

            <details className="relative">
              <summary className="list-none cursor-pointer inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-100 font-semibold select-none">
                <MoreHorizontal className="w-3.5 h-3.5" />
                <span>Bổ sung</span>
              </summary>
              <div className="mt-1.5 p-2.5 rounded-xl border border-slate-200 bg-white shadow-sm space-y-2 min-w-[240px]">
                <details>
                  <summary className="cursor-pointer">Kịch bản nghe và giải thích</summary>
                  <MaterialFields node={task} patch={patch(task.id)} />
                </details>
                {canAddExample && <button type="button" onClick={addExample}
                  className="border-t border-slate-100 pt-1 text-xs font-semibold text-blue-700 hover:underline">
                  + Thêm câu mẫu
                </button>}
                {!mode && <button type="button" onClick={()=>updateReading({readingMode:'questions'})}
                  className="block text-xs font-semibold text-blue-700 hover:underline">Thiết lập bài đọc</button>}
              </div>
            </details>
          </div>

          {/* KHU VỰC CẤU HÌNH ÂM THANH TASK (MẶC ĐỊNH THU GỌN) */}
          <AudioPanel
            node={{ maxPlays: importDoc.maxPlays, ...task }}
            scope="Task"
            patch={patch(task.id)}
            upload={upload}
            onBusy={onBusy}
            expanded={taskAudioOpen}
          />

          {!mode && <SharedPassage task={task} patch={patch(task.id)} />}
          </>}
          {!hasTaskTools && canAddExample && <button type="button" onClick={addExample}
            className="rounded-lg border border-blue-200 bg-white px-2 py-1 text-xs font-semibold text-blue-700">
            + Thêm câu mẫu
          </button>}

          {task.example && (
            <section className="space-y-2 rounded-xl border border-slate-200 bg-white p-3 text-xs shadow-sm" aria-label="Câu mẫu">
              <div className="flex items-center justify-between gap-2">
                <strong className="text-sm text-blue-900">Câu mẫu · 0 điểm</strong>
                <button type="button" className="inline-flex items-center gap-1 rounded border border-red-200 px-2 py-1 text-red-700 hover:bg-red-50"
                  onClick={() => editExample(()=>null)}>
                  <Trash2 size={14} aria-hidden="true" /> Xóa câu mẫu
                </button>
              </div>
              <textarea rows={2} aria-label="Nội dung câu mẫu" placeholder="Nhập nội dung câu mẫu"
                autoFocus={task.example.manual && !task.example.text}
                value={task.example.text || ''}
                onChange={event => {
                  const text = event.currentTarget.value;
                  editExample(current=>current && {...current,text});
                }}
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:ring-2 focus:ring-blue-400/50" />
              <QuestionMediaArea q={task.example} mediaMap={importDoc.mediaMap} mediaList={mediaList}
                onUpload={file=>attachImage(task.example.id,file)}
                onSelectDocMedia={id=>editExample(current=>current && {...current,mediaIds:id ? [id] : []})}
                onRemove={id=>editExample(current=>current && {...current,mediaIds:(current.mediaIds||[]).filter(mediaId=>mediaId!==id)})}
                onCrop={canCrop ? ()=>onStartCrop({sectionId:sec.id,taskId:task.id,example:true,
                  pageNumber:task.pageNumber || 1,label:'Câu mẫu'}) : null}/>
            </section>
          )}

          {/* DANH SÁCH CÂU HỎI + NÚT "+ THÊM CÂU HỎI" GIỮA CÁC CÂU VÀ ĐẦU/CUỐI TASK */}
          <div className={mode ? 'studio-reading-layout' : 'space-y-1'}>
            {mode && <section className="min-w-0 space-y-3 rounded-xl border border-blue-200 bg-white p-3" aria-label="Đoạn đọc và các ô">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <strong className="text-sm text-blue-900">Bài đọc</strong>
                <select aria-label="Dạng bài đọc" value={mode} onChange={e=>updateReading({readingMode:e.target.value})}
                  className="rounded border border-slate-300 bg-white px-2 py-1 text-xs">
                  <option value="questions">Đọc và trả lời câu hỏi</option><option value="blanks">Đọc và điền từ</option>
                  <option value="">Bố cục thường</option>
                </select>
              </div>
              <button type="button" className="text-xs font-semibold text-blue-700 hover:underline"
                onClick={()=>setPreviewReading(value=>!value)}>
                {previewReading ? 'Sửa đoạn đọc' : 'Xem đoạn đọc'}
              </button>
              {previewReading ? <div className="whitespace-pre-wrap rounded-lg bg-blue-50 p-3 text-sm leading-relaxed">
                {readingParts(task.passage).map((part,index)=>{
                  if (!part.slot) return part.text;
                  const question=task.questions.find(q=>q.readingSlot===part.slot);
                  return question ? <button key={index} type="button" aria-pressed={question.id===selectedQuestion?.id}
                    onClick={()=>selectReading(question.id)}
                    className="mx-1 rounded border border-blue-300 bg-white px-2 font-semibold text-blue-800 aria-pressed:bg-blue-200">({part.slot})</button>
                    : '('+part.slot+') ___';
                })}
              </div> : <textarea ref={readingText} aria-label="Nội dung đoạn đọc" rows={7} value={task.passage || ''}
                placeholder="Nhập hoặc dán đoạn đọc"
                onChange={e=>updateReading({passage:e.target.value, readingMode:mode})}
                onPaste={e=>{
                  const image=Array.from(e.clipboardData?.files||[]).find(file=>file.type.startsWith('image/'));
                  if (image) {e.preventDefault();attachImage(task.id,image,{reading:true});}
                }}
                className="block w-full resize-y rounded-lg border border-slate-300 p-3 text-sm leading-relaxed"/>}
              <QuestionMediaArea q={{mediaIds:task.readingMediaId ? [task.readingMediaId] : []}}
                mediaMap={importDoc.mediaMap} mediaList={mediaList} large
                onUpload={file=>attachImage(task.id,file,{reading:true})}
                onSelectDocMedia={id=>updateReading({readingMediaId:id})}
                onRemove={()=>updateReading({readingMediaId:''})}
                onCrop={canCrop ? ()=>onStartCrop({sectionId:sec.id,taskId:task.id,reading:true,pageNumber:task.pageNumber || 1,label:'Đoạn đọc'}) : null}/>
              {mode==='blanks' && <div className="space-y-2">
                <div className="flex flex-wrap gap-2 text-xs">
                  <button type="button" className="teacher-outline" onClick={insertBlank}>+ Chèn ô trống</button>
                  {missingSlots && <button type="button" className="teacher-outline"
                    onClick={()=>updateTask(sec.id,task.id,current=>expandReadingBlanks(current))}>Tạo ô từ đoạn đọc</button>}
                  <select aria-label="Cách học sinh điền" value={task.readingInput || 'typing'}
                    onChange={e=>updateReading({readingInput:e.target.value})} className="rounded border px-2">
                    <option value="typing">Tự gõ</option><option value="bank">Chọn từ cho sẵn</option>
                  </select>
                </div>
                {task.readingInput==='bank' && <textarea rows={3} aria-label="Ngân hàng từ" placeholder="Mỗi từ hoặc cụm từ trên một dòng"
                  value={task.readingWords || ''} onChange={e=>updateReading({readingWords:e.target.value})}
                  className="w-full rounded-lg border p-2 text-sm"/>}
                {task.questions.some(isReadingBlank) && <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span>Tổng điểm các ô</span>
                  <ScoreInput label="Tổng điểm các ô" field="readingTotal" value={readingTotal ??
                    task.questions.filter(isReadingBlank).reduce((sum,q)=>sum+Math.round(Number(q.points)*100),0)/100} onChange={setReadingTotal}/>
                  <button type="button" className="teacher-outline" onClick={divideReadingPoints}>Chia đều</button>
                </div>}
                {readingError && <p role="alert" className="text-xs text-red-700">{readingError}</p>}
              </div>}
              {!!task.questions.length && <div className="grid grid-cols-[repeat(auto-fit,minmax(5.5rem,1fr))] gap-2">
                {task.questions.map((q,index)=><button key={q.id} type="button" aria-pressed={q.id===selectedQuestion?.id}
                  onClick={()=>selectReading(q.id)}
                  className={'rounded-lg border px-2 py-1.5 text-sm font-semibold '+(q.id===selectedQuestion?.id ? 'border-blue-600 bg-blue-100 text-blue-900' : 'border-slate-300 bg-white')}>
                  {mode==='blanks' && q.readingSlot ? 'Ô ('+q.readingSlot+')' : 'Câu '+(index+1)}
                </button>)}
              </div>}
            </section>}
            <div className="min-w-0 space-y-1">
            {empty ? (
              <div className="space-y-1.5">
                {task.ungrouped && <div className="flex justify-end">
                  <button type="button" className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-red-700 hover:bg-red-50"
                    onClick={() => change(doc => ungroupTask(doc, sec.id, task.id))}>
                    <Trash2 size={14} aria-hidden="true" /> Xóa nhóm trống
                  </button>
                </div>}
                <EmptyDropZone kind="questions" parent={task.id} label="Kéo thả câu hỏi vào đây" change={change} />
                <InsertQuestionSlot onGroup={openTaskPicker} onClick={() => addQuestionToTask(sec.id, task.id, task, 0)} />
              </div>
            ) : (
              <>
                <InsertQuestionSlot onGroup={openTaskPicker} compact onClick={() => addQuestionToTask(sec.id, task.id, task, 0)} />
                {task.questions.map((q, qIdx) => mode && q.id!==selectedQuestion?.id && !tickItems.includes(q) ? null : tickItems.includes(q) ? q!==tickItems[0] ? null : (
                  <TickCrossEditor key={q.id} items={tickItems} importDoc={importDoc} mediaList={mediaList} patch={patch} attachImage={attachImage}
                    setStyle={binaryStyle=>updateTask(sec.id,task.id,t=>({...t,questions:t.questions.map(item=>item.type==='listen_tick_cross'?{...item,binaryStyle}:item)}))}
                    add={()=>addQuestionToTask(sec.id,task.id,task,task.questions.length,'listen_tick_cross')}
                    remove={ids=>updateTask(sec.id,task.id,t=>({...t,questions:t.questions.filter(item=>!ids.has(item.id))}))}
                    crop={canCrop ? item=>onStartCrop({sectionId:sec.id,taskId:task.id,questionId:item.id,pageNumber:item.pageNumber || task.pageNumber || 1,label:task.title}) : null}/>
                ) : (
                  <React.Fragment key={q.id}>
                    {q.type === 'matching' ? (
                      <DraggableMatchingCard
                        q={q}
                        sec={sec}
                        task={task}
                        mediaMap={importDoc.mediaMap || {}}
                        mediaList={mediaList}
                        change={change}
                        patch={patch(q.id)}
                        upload={upload}
                        onBusy={onBusy}
                        onDelete={() => deleteQuestion(sec.id, task.id, q.id)}
                        onDuplicate={() => duplicateQuestion(sec.id, task.id, q, qIdx)}
                        crop={
                          canCrop
                            ? (side) => onStartCrop({ questionId: q.id, side, pageNumber: q.pageNumber || task.pageNumber || 1, label: 'Cặp nối · Câu ' + q.questionRef })
                            : null
                        }
                        audioOpen={Boolean(openAudioIds[q.id])}
                        onToggleAudio={() => toggleAudioId(q.id)}
                        onOpenReading={() => openReading(q.id)}
                      />
                    ) : (
                      <DraggableQuestionCard
                        reading={Boolean(mode)}
                        q={q}
                        qIdx={qIdx}
                        sec={sec}
                        task={task}
                        importDoc={importDoc}
                        mediaList={mediaList}
                        canCrop={canCrop}
                        change={change}
                        patch={patch(q.id)}
                        attachImage={attachImage}
                        upload={upload}
                        onBusy={onBusy}
                        onDelete={() => deleteQuestion(sec.id, task.id, q.id)}
                        onDuplicate={() => duplicateQuestion(sec.id, task.id, q, qIdx)}
                        onStartCrop={onStartCrop}
                        audioOpen={Boolean(openAudioIds[q.id])}
                        onToggleAudio={() => toggleAudioId(q.id)}
                        onOpenReading={() => openReading(q.id)}
                      />
                    )}
                    <InsertQuestionSlot onGroup={openTaskPicker} onClick={() => addQuestionToTask(sec.id, task.id, task, qIdx + 1)} />
                  </React.Fragment>
                ))}
              </>
            )}
            </div>
          </div>
        </div>
      )}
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
  onSaveDraft,
  leaveRequested,
  onCancelLeave,
  onPreview,
  onClose,
  onRunGeminiEnhance,
  geminiEnhancing = false,
  geminiError = '',
  defaultPoints = 0.25,
  embedded = false,
  onToggleMobileSidebar,
}) {
  useStudioDragScroll();
  const importDoc = useMemo(() => numbered(source), [source]);
  const [activePageNum, setActivePageNum] = useState(1);
  const [sourceZoom, setSourceZoom] = useState(100);
  const hasVisualSource =
    Boolean(source.pages?.some((p) => p.previewUrl || p.docxBlocks?.length)) ||
    Object.keys(source.mediaMap || {}).length > 0 || Boolean(loadSource);
  const [hidden, setHidden] = useState(!hasVisualSource);
  const [splitPct, setSplitPct] = useState(40); // Mặc định 40% đề gốc / 60% biên tập
  const [resizing, setResizing] = useState(false);
  const [isDesktop, setIsDesktop] = useState(
    () => (typeof window === 'undefined' ? true : window.innerWidth >= 1024)
  );
  const [cropTarget, setCropTarget] = useState(null);
  const [dragBox, setDragBox] = useState(null);
  const [pendingCrop, setPendingCrop] = useState(null);
  const [cropWarning, setCropWarning] = useState(null);

  function removeCroppedImage(image) {
    if (!isManualCropMedia(image)) return;
    function references(value) {
      if (value === image.id) return true;
      return Boolean(value && typeof value === 'object' && Object.values(value).some(references));
    }
    const locations = [];
    for (const [sectionIndex, section] of importDoc.sections.entries()) {
      for (const [taskIndex, task] of section.tasks.entries()) {
        const label = `${section.title || 'Phần ' + (sectionIndex + 1)} / ${task.title || 'Nhóm ' + (taskIndex + 1)}`;
        for (const [index, question] of task.questions.entries()) {
          if (!references(question) && !question.statements?.some(statement => statement.imageUrl === image.dataUrl)) continue;
          const options = (question.options || []).filter(references).map(option => option.label).filter(Boolean);
          locations.push(`${label}, câu ${question.questionRef || index + 1}${options.length ? ', đáp án ' + options.join(', ') : ''}`);
        }
        if (references(task.example)) locations.push(`${label}, ví dụ`);
      }
    }
    const { mediaMap, sections, pages, ...metadata } = importDoc;
    if (locations.length || references(metadata) || references(pages) || sections.some(section =>
      references(section.tasks.map(({ questions, example, ...task }) => task)))) {
      setCropWarning({ id: image.id, text: locations.length
        ? 'Ảnh đang được dùng tại ' + locations.join(' · ') + '. Hãy gỡ hoặc thay ảnh trước khi xóa.'
        : 'Ảnh đang được dùng trong tài liệu. Hãy gỡ hoặc thay ảnh trước khi xóa.' });
      return;
    }
    const nextMediaMap = { ...mediaMap };
    delete nextMediaMap[image.id];
    setCropWarning(null);
    onChangeDoc({ ...importDoc, mediaMap: nextMediaMap });
  }
  const [croppingBusy, setCroppingBusy] = useState(false);
  const [collapsedTasks, setCollapsedTasks] = useState({});
  const [openAudioIds, setOpenAudioIds] = useState({});
  const [busyConfirm, setBusyConfirm] = useState(false);
  const pageContainerRef = useRef(null);
  const workspaceRef = useRef(null);
  const sourceFileInput = useRef(null);
  const pendingEditorScroll = useRef(null);

  useLayoutEffect(() => {
    const pending = pendingEditorScroll.current;
    pendingEditorScroll.current = null;
    if (pending?.field === document.activeElement) pending.pane.scrollTop = pending.top;
  }, [importDoc]);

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
  const pageIndex = pages.indexOf(activePage);
  const canCrop = pages.some((p) => Boolean(p.previewUrl || p.docxBlocks?.length));
  const mediaList = useMemo(
    () => sortStudioMediaList(importDoc.mediaMap, importDoc),
    [importDoc.mediaMap, importDoc.pages, importDoc.sections]
  );

  const move = (block, from, to, taskId) => onChangeDoc(moveBlock(importDoc, block, from, to, taskId, defaultPoints));
  const [exit, setExit] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);
  const [uploads, setUploads] = useState(0);
  const [materialJump, setMaterialJump] = useState(null);
  const [readingSelections, setReadingSelections] = useState({});
  const selectReading = (taskId, questionId) => setReadingSelections(prev=>({...prev,[taskId]:questionId}));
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
  useEffect(() => {
    if (!leaveRequested || busy) return;
    if (draft.dirty) setExit(true);
    else onClose();
  }, [leaveRequested, busy, draft.dirty]);

  const saveDraft = async (source, close = false) => {
    await onSaveDraft(source);
    draft.markSaved();
    setSavedNotice(true);
    if (close) {
      setExit(false);
      onClose();
    }
  };
  const actions = {
    busy,
    leave,
    save: () => run(saveDraft),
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
        if (option?.reading) {
          const updated=updateNode(doc,questionId,{readingMediaId:id});
          return {...updated,mediaMap:{...doc.mediaMap,[id]:asset}};
        }
        const q = doc.sections.flatMap((s) => s.tasks.flatMap((t) => t.questions)).find((x) => x.id === questionId);
        if (!q) {
          const sections = doc.sections.map(section => ({
            ...section, tasks: section.tasks.map(task => task.example?.id === questionId
              ? {...task, example: {...task.example, mediaIds: [id]}} : task),
          }));
          return {...doc, sections, mediaMap: {...doc.mediaMap, [id]: asset}};
        }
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

  const [newTaskId, setNewTaskId] = useState('');
  const [taskPickerOpen, setTaskPickerOpen] = useState(false);
  const choices = useMemo(() => taskChoices(importDoc), [importDoc]);
  useEffect(() => {
    if (newTaskId) document.getElementById?.('studio-task-' + newTaskId)?.scrollIntoView?.({ block: 'start' });
  }, [newTaskId]);

  const createGroup = (ids, title) => {
    const group = newTask(importDoc.sections.reduce((count, section) =>
      count + section.tasks.filter(task => !task.ungrouped).length, 0) + 1);
    onChangeDoc(doc => groupQuestions(doc, ids, title ? { ...group, title } : group));
    setTaskPickerOpen(false);
    setNewTaskId(group.id);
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

  const withNewQuestion = (t, index, chosenType) => {
      const taskId = t.id;
      const nextNum = (t.questions || []).length + 1;
      const defType = chosenType || (t.questions.some(q=>q.type==='listen_tick_cross') ? 'listen_tick_cross' : PRIMARY_TASK_TYPES[t.taskType]?.defaultQuestionType || 'short_answer');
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
        ...(defType==='listen_tick_cross'?{binaryStyle:t.questions.find(q=>q.type===defType)?.binaryStyle||'tick'}:{}),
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
  };
  const addQuestionToTask = (secId, taskId, task, index = task.questions.length, chosenType) => {
    updateTask(secId, taskId, current => withNewQuestion(current, index, chosenType));
  };
  const addLooseQuestion = () => {
    const container = { id: crypto.randomUUID(), title: '', tasks: [] };
    const task = withNewQuestion({ ...newTask(1), title: '', ungrouped: true }, 0);
    onChangeDoc(doc => ({ ...doc, sections: [...doc.sections, { ...container, tasks: [task] }] }));
    setNewTaskId(task.id);
  };

  const duplicateQuestion = (secId, taskId, q, qIdx) => {
    updateTask(secId, taskId, (t) => {
      const questions = [...t.questions];
      const cloned = structuredClone(q);
      cloned.id = crypto.randomUUID();
      delete cloned.readingSlot;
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
      passage:readingMode(t)==='blanks'
        ? removeReadingBlank(t.passage,t.questions.find(q=>q.id===qId)?.readingSlot) : t.passage,
      questions: (t.questions || []).filter((q) => q.id !== qId),
    }));
  };

  const startCrop = (target) => {
    if (target.pageNumber && pages.some((p) => p.pageNumber === target.pageNumber)) {
      setActivePageNum(target.pageNumber);
    }
    setHidden(false);
    setDragBox(null);
    setPendingCrop(null);
    setCropTarget(target);
  };

  const cancelCrop = () => {
    setCropTarget(null);
    setDragBox(null);
    setPendingCrop(null);
    setCroppingBusy(false);
  };

  const switchCropPage = (pageNum) => {
    setActivePageNum(pageNum);
    setDragBox(null);
    setPendingCrop(null);
  };

  // --- Cắt vùng ảnh tương tác trực tiếp trên trang PDF & DOCX bên trái (có xem trước + xác nhận) ---
  const activePageCroppable = Boolean(activePage?.previewUrl || activePage?.docxBlocks?.length);

  const handleCropMouseDown = (e) => {
    if (!cropTarget || !activePageCroppable || croppingBusy) return;
    e.preventDefault();
    e.stopPropagation();
    const pt = getNormalizedPagePoint(pageContainerRef.current, e.clientX, e.clientY);
    if (!pt) return;
    setPendingCrop(null);
    setDragBox({ startX: pt.x, startY: pt.y, curX: pt.x, curY: pt.y });
  };

  const handleCropMouseMove = (e) => {
    if (!dragBox) return;
    e.stopPropagation();
    const pt = getNormalizedPagePoint(pageContainerRef.current, e.clientX, e.clientY);
    if (!pt) return;
    setDragBox((prev) => (prev ? { ...prev, curX: pt.x, curY: pt.y } : null));
  };

  const handleCropMouseUp = async (e) => {
    if (!dragBox || !cropTarget || !activePageCroppable) {
      setDragBox(null);
      return;
    }
    e?.stopPropagation?.();
    const x = Math.min(dragBox.startX, dragBox.curX);
    const y = Math.min(dragBox.startY, dragBox.curY);
    const w = Math.abs(dragBox.curX - dragBox.startX);
    const h = Math.abs(dragBox.curY - dragBox.startY);
    setDragBox(null);

    if (w < 0.02 || h < 0.02) return;
    setCroppingBusy(true);
    try {
      const rawUrl = activePage.previewUrl
        ? await cropPdfRegion(activePage.previewUrl, { x, y, w, h }, 820, 0.82)
        : await cropDocxDomRegion(pageContainerRef.current, { x, y, w, h }, 820, 0.82);
      const dataUrl = await finalizeCroppedImage(rawUrl);
      if (!dataUrl) {
        setError('Không thể cắt vùng đã chọn. Hãy kéo chọn lại vùng chứa hình ảnh.');
        return;
      }
      setPendingCrop({
        bbox: { x, y, w, h },
        dataUrl,
        pageNumber: activePage.pageNumber,
        sourceKind: activePage.previewUrl ? 'pdf_manual_crop' : 'docx_manual_crop',
      });
    } finally {
      setCroppingBusy(false);
    }
  };

  const confirmCrop = () => {
    if (!cropTarget || !pendingCrop?.dataUrl) return;
    const { bbox, dataUrl, pageNumber, sourceKind } = pendingCrop;
    const createdAt = Date.now();
    const newMediaId = makeStableId('med_crop', pageNumber, createdAt);
    const newAsset = {
      id: newMediaId,
      name: `Cắt trang ${pageNumber} (${cropTarget.label})`,
      source: sourceKind,
      isManualCrop: true,
      createdAt,
      pageNumber,
      bbox,
      dataUrl,
    };

    if (cropTarget.side) {
      onChangeDoc((doc) => editSide(doc, cropTarget.questionId, cropTarget.side, { mediaId: newMediaId }, newAsset));
      cancelCrop();
      return;
    }

    const nextMediaMap = { ...(importDoc.mediaMap || {}), [newMediaId]: newAsset };
    const nextSections = (importDoc.sections || []).map((sec) => {
      if (sec.id !== cropTarget.sectionId) return sec;
      return {
        ...sec,
        tasks: (sec.tasks || []).map((t) => {
          if (t.id !== cropTarget.taskId) return t;
          if (cropTarget.reading) return {...t,readingMediaId:newMediaId};
          if (cropTarget.example && t.example) return {...t, example: {...t.example, mediaIds: [newMediaId]}};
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
                pageNumber,
              };
            }),
          };
        }),
      };
    });

    onChangeDoc({ ...importDoc, mediaMap: nextMediaMap, sections: nextSections });
    cancelCrop();
  };

  const activeBox = dragBox
    ? {
        x: Math.min(dragBox.startX, dragBox.curX),
        y: Math.min(dragBox.startY, dragBox.curY),
        w: Math.abs(dragBox.curX - dragBox.startX),
        h: Math.abs(dragBox.curY - dragBox.startY),
      }
    : pendingCrop && pendingCrop.pageNumber === activePage?.pageNumber
    ? pendingCrop.bbox
    : null;

  const dragPreviewStyle = activeBox
    ? {
        left: `${activeBox.x * 100}%`,
        top: `${activeBox.y * 100}%`,
        width: `${activeBox.w * 100}%`,
        height: `${activeBox.h * 100}%`,
      }
    : null;

  const rootLayoutClass = embedded
    ? 'primary-review teacher-studio w-full flex-1 min-h-0 min-w-0 bg-slate-100 flex flex-col overflow-hidden'
    : 'primary-review teacher-studio fixed inset-0 z-[100] bg-slate-100 flex flex-col overflow-hidden';

  return (
    <div className={rootLayoutClass}>
      <nav className="teacher-studio-tools flex flex-wrap items-center gap-2 px-3 py-1.5 bg-blue-50 border-b border-blue-100 text-slate-800 text-xs font-bold shrink-0">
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
        <button type="button" onClick={() => setHidden(!hidden)}>{hidden ? 'Hiện' : 'Ẩn'} đề gốc</button>
        <button type="button" disabled={!draft.undo} onClick={draft.undo}>↶ Hoàn tác</button>
        <button type="button" disabled={!draft.redo} onClick={draft.redo}>↷ Làm lại</button>
      </nav>

      <IssueBar
        doc={importDoc}
        external={materialJump}
        validation={validation}
        dismiss={() => setValidation(null)}
        expand={(id, questionId) => {
          setCollapsedTasks(prev=>({...prev,[id]:false}));
          if (questionId) selectReading(id,questionId);
        }}
      />
      {error && (
        <button type="button" role="alert" onClick={() => setError('')} className="bg-red-100 text-red-900 text-sm p-2">
          {error} ×
        </button>
      )}
      {exit && (
        <ExitDialog
          stay={() => { setExit(false); onCancelLeave?.(); }}
          busy={busy}
          error={error}
          discard={() => { draft.discard(); onClose(); }}
          save={() => run((source) => saveDraft(source, true))}
        />
      )}

      {savedNotice && !draft.dirty && <p role="status" className="bg-emerald-50 px-4 py-1 text-xs text-emerald-800">Đã lưu vào Kho đề → Đề đang thiết kế.</p>}
      {/* HEADER TỔNG QUAN & XÁC NHẬN */}
      <header className="teacher-studio-header overflow-y-auto bg-white border-b border-slate-200 px-3 sm:px-5 py-2 shadow-sm shrink-0">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="px-2 py-0.5 rounded bg-blue-600 text-white text-[11px] font-bold uppercase tracking-wide">
                Exam Studio
              </span>
              <span className="text-xs font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded">
                {summary.cardCount} thẻ • {summary.questionCount} thành phần ({summary.totalPoints}đ)
              </span>
              <span className="text-xs font-semibold text-blue-700 bg-blue-50 border border-blue-200 px-2 py-0.5 rounded">
                {summary.mediaCount} ảnh
              </span>
              {!budget.safe && <span
                className={`text-[11px] font-semibold px-2 py-0.5 rounded border ${
                  budget.safe ? 'bg-slate-50 text-slate-600 border-slate-200' : 'bg-amber-50 text-amber-800 border-amber-300'
                }`}
                title="Dung lượng ước tính khi xuất bản. Bản nháp lưu riêng cả trang đề gốc."
              >
                Firestore: {formatBytes(budget.bytes)} / 850 KB
              </span>}
            </div>
            <input
              type="text"
              aria-label="Tên đề kiểm tra"
              value={importDoc.title || ''}
              onChange={(e) => onChangeDoc({ ...importDoc, title: e.target.value })}
              className="mt-1 text-lg sm:text-xl font-extrabold text-slate-900 bg-transparent border-b border-transparent hover:border-slate-300 focus:border-blue-500 outline-none w-full max-w-xl"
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
        className="teacher-studio-frame flex-1 min-h-0 flex flex-col lg:flex-row overflow-hidden"
      >
        {/* KHUNG TRÁI: ĐỀ GỐC THEO TỪNG TRANG (PDF & DOCX) + KHO ẢNH */}
        {!hidden && (
          <section
            aria-label="Khung đề gốc"
            style={isDesktop ? { flexBasis: `${splitPct}%`, width: `${splitPct}%` } : undefined}
            className="teacher-studio-panel flex flex-col min-w-0 min-h-0 h-1/2 lg:h-full lg:shrink-0 overflow-hidden"
          >
            <div className="bg-white border-b border-slate-200 px-3 py-2 flex flex-wrap items-center justify-between gap-2 shrink-0">
              <div className="flex w-full min-w-0 items-center gap-2">
                <FileText size={19} className="shrink-0 text-blue-700" />
                <strong className="truncate text-sm">Đề gốc{importDoc.fileName ? ' · ' + importDoc.fileName : ''}</strong>
              </div>
              <div className="flex items-center gap-1 flex-wrap">
                {pages.length > 0 && <button type="button" className="teacher-outline teacher-icon-button" aria-label="Trang trước"
                  disabled={pageIndex <= 0} onClick={() => switchCropPage(pages[pageIndex - 1].pageNumber)}><ChevronLeft size={16} /></button>}
                {pages.map((pg) => (
                  <button
                    key={pg.pageNumber}
                    type="button"
                    onClick={() => switchCropPage(pg.pageNumber)}
                    className={`px-2.5 py-1 rounded-lg text-xs font-bold border transition ${
                      activePageNum === pg.pageNumber
                        ? 'bg-slate-900 text-white border-slate-900'
                        : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                    }`}
                  >
                    Trang {pg.pageNumber}
                  </button>
                ))}
                {pages.length > 0 && <button type="button" className="teacher-outline teacher-icon-button" aria-label="Trang sau"
                  disabled={pageIndex >= pages.length - 1} onClick={() => switchCropPage(pages[pageIndex + 1].pageNumber)}><ChevronRight size={16} /></button>}
              </div>
              {activePage && <div className="flex items-center gap-1">
                <button type="button" aria-label="Thu nhỏ đề gốc" className="teacher-outline teacher-icon-button" disabled={sourceZoom <= 75}
                  onClick={() => setSourceZoom(value => value - 25)}><Minus size={15} /></button>
                <button type="button" aria-label="Đặt thu phóng 100%" className="teacher-outline teacher-icon-button"
                  onClick={() => setSourceZoom(100)}>{sourceZoom}%</button>
                <button type="button" aria-label="Phóng to đề gốc" className="teacher-outline teacher-icon-button" disabled={sourceZoom >= 200}
                  onClick={() => setSourceZoom(value => value + 25)}><Plus size={15} /></button>
              </div>}
            </div>

            {cropTarget && (
              <div role="region" aria-label="Chế độ cắt ảnh" className="bg-blue-700 text-white px-3 py-2.5 text-xs space-y-2 shrink-0">
                <div className="flex flex-wrap items-center justify-between gap-2 font-bold">
                  <span>
                    ✂ Cắt ảnh cho: <u>{cropTarget.label}</u>
                    {!pendingCrop && ' — Chọn trang và kéo chuột khoanh vùng ảnh bên dưới.'}
                  </span>
                  <button
                    type="button"
                    onClick={cancelCrop}
                    className="px-2.5 py-1 rounded-lg bg-white/20 hover:bg-white/30 text-white text-xs font-bold"
                  >
                    Hủy
                  </button>
                </div>
                {croppingBusy && (
                  <div className="text-[11px] text-blue-100">Đang xử lý vùng ảnh đã chọn...</div>
                )}
                {pendingCrop?.dataUrl && (
                  <div className="rounded-xl bg-white text-slate-900 p-2 flex flex-wrap items-center gap-3 shadow-sm">
                    <img
                      src={pendingCrop.dataUrl}
                      alt="Xem trước ảnh đã cắt"
                      className="h-16 max-w-[140px] object-contain rounded border border-slate-200 bg-slate-50 p-0.5"
                    />
                    <div className="flex flex-wrap items-center gap-2 flex-1">
                      <button
                        type="button"
                        onClick={confirmCrop}
                        className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold"
                      >
                        Cắt và gắn ảnh
                      </button>
                      <button
                        type="button"
                        onClick={() => setPendingCrop(null)}
                        className="px-2.5 py-1.5 rounded-lg border border-slate-300 bg-slate-50 hover:bg-slate-100 text-slate-700 text-xs font-semibold"
                      >
                        Kéo chọn lại
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}

            <div className="flex-1 overflow-auto bg-slate-100/70 p-3 space-y-3">
              {activePage?.previewUrl || activePage?.docxBlocks?.length ? (
                <div
                  ref={pageContainerRef}
                  data-crop-surface="true"
                  style={{ width: `${sourceZoom}%` }}
                  onMouseDown={handleCropMouseDown}
                  onMouseMove={handleCropMouseMove}
                  onMouseUp={handleCropMouseUp}
                  className={`relative mx-auto w-full rounded-xl overflow-hidden ${
                    activePage?.previewUrl ? 'bg-white shadow-md border border-slate-300' : ''
                  } ${cropTarget ? 'cursor-crosshair select-none ring-4 ring-blue-500/50' : ''}`}
                >
                  {activePage?.previewUrl ? (
                    <img
                      src={activePage.previewUrl}
                      alt={`Trang gốc ${activePage.pageNumber}`}
                      draggable={false}
                      className="w-full h-auto block"
                    />
                  ) : (
                    <div className={cropTarget ? 'pointer-events-none select-none' : ''}>
                      <DocxPageSheet page={activePage} mediaMap={importDoc.mediaMap || {}} />
                    </div>
                  )}
                  {dragPreviewStyle && (
                    <div
                      style={dragPreviewStyle}
                      data-crop-selection="true"
                      className="absolute border-2 border-blue-600 bg-blue-500/20 shadow-[0_0_0_9999px_rgba(15,23,42,0.18)] pointer-events-none z-10"
                    />
                  )}
                </div>
              ) : (
                <div className="bg-white rounded-xl border border-slate-200 p-4 space-y-2">
                  <div className="text-xs font-bold text-slate-700 flex items-center gap-1.5">
                    <FileText className="w-4 h-4 text-blue-600" />
                    {importDoc.fileName || 'Đề gốc'}
                  </div>
                  {loadSource && <>
                    <p className="text-sm text-slate-600">Chọn lại tệp gốc để xem đúng bố cục từng trang và cắt ảnh. Các câu hỏi và đáp án đã lưu sẽ được giữ.</p>
                    <button type="button" disabled={busy} className="teacher-outline" onClick={() => sourceFileInput.current?.click()}>
                      Mở lại {importDoc.fileName?.toLowerCase().endsWith('.pdf') ? 'PDF' : 'Word'} gốc
                    </button>
                    <input ref={sourceFileInput} type="file" hidden
                      aria-label="Chọn lại tệp đề gốc"
                      accept={importDoc.fileName?.toLowerCase().endsWith('.pdf') ? '.pdf' : '.docx'}
                      onChange={event => {
                        const file = event.currentTarget.files?.[0];
                        event.currentTarget.value = '';
                        if (!file) return;
                        run(async doc => {
                          await loadSource(doc, file);
                          setActivePageNum(1);
                          setSourceZoom(100);
                        });
                      }}/>
                  </>}
                  <p className="text-xs text-slate-500 whitespace-pre-wrap">
                    {importDoc.sourceText || 'Ảnh và nội dung đã nhập được giữ trong bản nháp.'}
                  </p>
                </div>
              )}

              {/* KHO HÌNH ẢNH TRÍCH XUẤT TỪ TÀI LIỆU (ĐÃ SẮP XẾP ĐÚNG THỨ TỰ XUẤT HIỆN TRONG ĐỀ GỐC, ẢNH CẮT THỦ CÔNG XẾP CUỐI) */}
              {mediaList.length > 0 && (
                <div className="bg-white rounded-xl border border-slate-200 p-3 space-y-2">
                  <div className="text-xs font-bold text-slate-700">
                    Hình ảnh trích xuất từ đề gốc ({mediaList.length} hình)
                  </div>
                  {cropWarning && mediaList.some(image => image.id === cropWarning.id) && (
                    <p role="alert" className="rounded-lg border border-amber-300 bg-amber-50 p-2 text-xs text-amber-900">
                      {cropWarning.text}
                    </p>
                  )}
                  <div className="teacher-source-gallery">
                    {mediaList.map((m, idx) => {
                      const cropped = isManualCropMedia(m);
                      return (
                        <div
                          key={m.id}
                          className={`relative border rounded-lg p-1.5 space-y-1 text-center ${
                            cropped ? 'border-amber-300 bg-amber-50/50' : 'border-slate-200 bg-slate-50'
                          }`}
                        >
                          {cropped && (
                            <span className="mr-5 inline-block px-1.5 py-0.5 rounded bg-amber-100 border border-amber-300 text-[9px] font-bold text-amber-900">
                              ✂ Ảnh cắt
                            </span>
                          )}
                          {cropped && (
                            <button type="button" aria-label={`Xóa ảnh cắt ${m.name}`} title="Xóa ảnh cắt"
                              className="absolute right-1 top-1 grid h-6 w-6 place-items-center rounded-full border border-red-200 bg-white font-bold text-red-700 hover:bg-red-100"
                              onClick={() => removeCroppedImage(m)}>
                              ×
                            </button>
                          )}
                          <img src={m.dataUrl} alt={m.name} className="h-16 w-full object-contain bg-white rounded" />
                          <div className="text-xs font-semibold leading-snug text-slate-700 [overflow-wrap:anywhere]">
                            {cropped ? m.name : `${idx + 1}. ${m.name}`}
                          </div>
                        </div>
                      );
                    })}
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
        <section aria-label="Khung biên tập đề" className="teacher-studio-panel flex-1 min-w-0 min-h-0 flex flex-col overflow-hidden">
          <div className="bg-white border-b border-slate-200 px-4 py-2 flex flex-wrap items-center justify-between gap-2 shrink-0">
            <Scores doc={importDoc} summary={summary} change={onChangeDoc} />
          </div>

          <div data-studio-editor-scroll className="flex-1 overflow-y-auto overflow-x-hidden p-2 sm:p-4 space-y-3.5"
            onChangeCapture={e => {
              if (e.nativeEvent.inputType?.startsWith('delete') && e.target.matches('textarea, input[type="text"], input:not([type])')) {
                pendingEditorScroll.current = {field:e.target, pane:e.currentTarget, top:e.currentTarget.scrollTop};
              }
            }}>
            {importNotice && <div role="status" className="text-xs text-amber-800 p-2 rounded bg-amber-50">{importNotice}</div>}
            {importDoc.aiReview && (
              <p role="alert" className="rounded bg-amber-50 p-3 text-xs">
                AI đề xuất · Cần kiểm tra và xác nhận đáp án, lời giải trước khi lưu.
              </p>
            )}
            <div className="teacher-studio-options">
              <MaterialPanel doc={importDoc} summary={summary} change={onChangeDoc} jump={(x) => setMaterialJump({ ...x })} />
              <details className="rounded-lg bg-white">
                <summary>Mô tả và thư mục</summary>
                <StudioMeta doc={importDoc} change={onChangeDoc} folders={folders} />
              </details>
              <AudioPanel compact scope="Toàn đề" node={importDoc.examAudio || {}}
                patch={v => onChangeDoc({ ...importDoc, examAudio: { id: 'exam', ...importDoc.examAudio, ...v } })}
                upload={upload} onBusy={n => setUploads(x => x + n)} />
              <FrontMatter doc={importDoc} update={onChangeDoc} move={move} />
            </div>

            {importDoc.sections.map(sec => <React.Fragment key={sec.id}>
              {sec.audioUrl && sec.tasks.length > 0 && (
                <AudioPanel compact node={sec} scope="Âm thanh chung" patch={patch(sec.id)} upload={upload}
                  onBusy={n => setUploads(value => value + n)} />
              )}
              {sec.tasks.map(task => <DraggableTaskCard key={task.id} sec={sec} task={task}
                isCollapsed={Boolean(collapsedTasks[task.id])}
                onToggleCollapse={() => setCollapsedTasks(prev => ({ ...prev, [task.id]: !prev[task.id] }))}
                importDoc={importDoc} mediaList={mediaList} canCrop={canCrop}
                change={onChangeDoc} patch={patch} upload={upload} onBusy={n => setUploads(value => value + n)}
                addQuestionToTask={addQuestionToTask} openTaskPicker={() => setTaskPickerOpen(true)}
                deleteQuestion={deleteQuestion} duplicateQuestion={duplicateQuestion} updateTask={updateTask}
                attachImage={attachImage} onStartCrop={startCrop}
                selectedReadingId={readingSelections[task.id]} selectReading={id=>selectReading(task.id,id)}
                openAudioIds={openAudioIds} toggleAudioId={toggleAudioId}
              />)}
            </React.Fragment>)}
            <InsertQuestionSlot onClick={addLooseQuestion} onGroup={choices.length ? () => setTaskPickerOpen(true) : undefined} />
            {taskPickerOpen && <TaskPicker choices={choices} onCancel={() => setTaskPickerOpen(false)} onCreate={createGroup} />}

            <div className="bg-white border border-slate-200 rounded-xl p-3 mb-4">
              <StudioActions {...actions} />
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
