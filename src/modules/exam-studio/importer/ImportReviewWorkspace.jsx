import React, { useState, useMemo, useRef } from 'react';
import {
  X, Check, AlertTriangle, Volume2, Image as ImageIcon, Plus, Trash2,
  ChevronDown, ChevronRight, Sparkles, Upload, FileText, ArrowLeft, Eye, RefreshCw
} from 'lucide-react';
import {
  PRIMARY_TASK_TYPES,
  PRIMARY_QUESTION_TYPE_OPTIONS,
  makeStableId,
  summarizeImportDocument,
} from './primaryTaskTypes.js';
import { cropImageUrlRegion } from './pdfImporter.js';
import { estimateImportDocFirestoreBytes, formatBytes } from './mediaBudget.js';

import { BlockSelect, FrontMatter, moveBlock, newTask } from './ReviewBlocks.jsx';
import './review.css';
import { StudioActions, ExitDialog, StudioMeta, PromptTools } from './StudioControls.jsx';
import {BuilderEditor} from './Builder.jsx';
import {isBuilder} from './builder.js';
import {newMatch,newPair} from './matching.js';
import {MatchingEditor,editSide} from './MatchingEditor.jsx';
import { OrderTools } from './OrderTools.jsx';
import { AudioPanel } from './StudioAudio.jsx';
import { insertAt } from './structure.js';
import { contentOrder, numbered, updateNode } from './studioModel.js';

import {selectChoice,indices,canonical} from './choices.js';
import {MaterialPanel,MaterialFields} from './MaterialPanel.jsx';
import {QuestionScore,Scores} from './Scores.jsx';
import {IssueBar} from './IssueBar.jsx';

function SharedPassage({task,patch}){
  const [editing,setEditing]=useState(false);
  return editing||task.passage?<textarea rows={2} aria-label="Đoạn đọc chung" autoFocus={editing}
    className="w-full rounded border p-2 text-sm" value={task.passage||''} placeholder="Đoạn đọc chung"
    onBlur={()=>setEditing(false)} onChange={e=>patch({passage:e.target.value})}/>:
    <button type="button" className="text-xs text-blue-700" onClick={()=>setEditing(true)}>+ Thêm đoạn đọc chung</button>;
}

// Older drafts may lack option IDs. Never apply an option edit to the question image.
function withOptionImage(options,target,mediaId){
  return options.map((o,i)=>(target.id ? o.id===target.id : i===target.index)
    ? {...o,mediaId} : o);
}

function OptionImage({label,src,media,select,upload}) {
  const file=useRef(null);
  const dialog=useRef(null);
  const [mode,setMode]=useState('');
  const open=next=>{
    setMode(next);
    dialog.current.showModal();
  };
  const images=mode==='library'?media.filter(m=>m.dataUrl && m.source!=='upload'):[];
  const action='rounded-lg border border-blue-200 bg-white px-2 py-1.5 text-xs font-semibold text-blue-800 hover:bg-blue-50';
  return <div role="group" aria-label={'Ảnh phương án '+label} className="space-y-1">
    {src&&<button type="button" className="w-full cursor-zoom-in rounded-lg border bg-white" aria-label={'Phóng to ảnh '+label} onClick={()=>open('zoom')}>
      <img src={src} alt={'Phương án '+label} className="w-full h-24 object-contain"/>
      <span className="text-xs text-blue-700">Phóng to</span>
    </button>}
    <div className="flex flex-wrap gap-1 items-center">
      {src&&<span className="text-xs font-semibold">Đổi ảnh</span>}
      <button type="button" className={action} onClick={()=>open('library')}>+ Ảnh tài liệu</button>
      <button type="button" className={action} onClick={()=>file.current.click()}>+ Tải ảnh lên</button>
      <input ref={file} type="file" accept="image/png,image/jpeg,image/webp" hidden
        onChange={e=>{upload(e.target.files?.[0]);e.target.value='';}}/>
      {src&&<button type="button" className="text-xs font-semibold text-red-700 p-1" onClick={()=>select('')}>Xóa ảnh</button>}
    </div>
    <dialog ref={dialog} aria-label={'Ảnh cho phương án '+label}
      className="m-auto w-[92vw] max-w-3xl rounded-2xl p-4 backdrop:bg-slate-950/70"
      onClose={()=>setMode('')} onClick={e=>{if(e.target===e.currentTarget)dialog.current.close();}}>
      <div className="flex items-center justify-between gap-2 mb-3">
        <strong>{mode==='library'?'Ảnh tài liệu':'Xem ảnh'} · Phương án {label}</strong>
        <button type="button" className={action} onClick={()=>dialog.current.close()}>Đóng</button>
      </div>
      {mode==='zoom'&&<img src={src} alt={'Phương án '+label} className="w-full max-h-[75dvh] object-contain"/>}
      {mode==='library'&&(images.length?<div className="grid grid-cols-2 sm:grid-cols-4 gap-2 max-h-[70dvh] overflow-auto">
        {images.map((m,i)=><button type="button" key={m.id} aria-pressed={m.dataUrl===src}
          className="min-w-0 rounded-lg border p-1 hover:border-blue-600 aria-pressed:border-blue-600"
          onClick={()=>{select(m.id);dialog.current.close();}}>
          <img src={m.dataUrl} loading="lazy" alt={'Ảnh '+(i+1)} className="w-full h-24 object-contain"/>
          <span className="block truncate text-xs">{m.name||'Ảnh '+(i+1)}</span>
        </button>)}
      </div>:<p>Chưa có ảnh trích xuất từ Word/PDF. Hãy dùng “+ Tải ảnh lên” để chọn ảnh trên máy.</p>)}
    </dialog>
  </div>;
}

export default function ImportReviewWorkspace({
  draft,
  importDoc: source, folders=[], upload, loadSource, importNotice,
  onChangeDoc,
  onPublish, onPreview,
  onClose,
  onRunGeminiEnhance,
  geminiEnhancing = false,
  geminiError = '',
  defaultPoints = 0.25,
}) {
  const importDoc=useMemo(()=>numbered(source),[source]);
  const [activePageNum, setActivePageNum] = useState(1);
  const [hidden,setHidden]=useState(!source.pages?.some(p=>p.previewUrl) && !Object.keys(source.mediaMap || {}).length);
  const [zoomPct, setZoomPct] = useState(100);
  const [cropTarget, setCropTarget] = useState(null); // { sectionId, taskId, questionId, optionIdx?: number, label }
  const [dragBox, setDragBox] = useState(null); // { startX, startY, curX, curY } normalized 0..1
  const [collapsedTasks, setCollapsedTasks] = useState({});
  const [busyConfirm, setBusyConfirm] = useState(false);
  const pageContainerRef = useRef(null);

  const summary = useMemo(() => summarizeImportDocument(importDoc), [importDoc]);
  const budget = useMemo(() => estimateImportDocFirestoreBytes(importDoc), [importDoc]);



  const pages = importDoc.pages || [];
  const activePage = pages.find((p) => p.pageNumber === activePageNum) || pages[0] || null;
  const mediaList = Object.values(importDoc.mediaMap || {});

  const destinations=importDoc.sections.flatMap(s=>s.tasks.map(t=>({id:t.id,title:s.title+' / '+t.title})));
  const move = (block, from, to, taskId) => onChangeDoc(moveBlock(importDoc, block, from, to, taskId, defaultPoints));
  const [exit,setExit]=useState(false);
  const [uploads,setUploads]=useState(0);
  const [materialJump,setMaterialJump]=useState(null);
  const [validation,setValidation]=useState(null);
  const [error,setError]=useState('');
  const busy=busyConfirm || !!uploads || geminiEnhancing;
  const run=async action=>{
    if(busy)return;
    setBusyConfirm(true);setError('');
    try {await action(importDoc);} catch(e){if(e.issues)setValidation({doc:importDoc,issues:e.issues});else setError(e.message);}
    finally {setBusyConfirm(false);}
  };
  const leave=()=>{if(!busy) draft.dirty ? setExit(true) : onClose();};
  const actions={busy,leave,save:()=>run(()=>draft.save()),preview:()=>run(onPreview),publish:()=>run(onPublish)};
  const patch=id=>data=>onChangeDoc(doc=>updateNode(doc,id,data));
  const audio=(node,scope)=><AudioPanel node={scope==='Task' ? {maxPlays:importDoc.maxPlays,...node} : node} scope={scope} patch={patch(node.id)} upload={upload} onBusy={n=>setUploads(v=>v+n)}/>;
  const insert=(kind,parent,index,node)=>onChangeDoc(doc=>insertAt(doc,kind,parent,index,node));

  const attachImage = (questionId,file,option) => {
    if(!file || !/^image\/(png|jpeg|webp)$/i.test(file.type))return;
    const reader=new FileReader();
    reader.onerror=()=>setError('Không đọc được ảnh.');
    reader.onload=()=>{
      const id=crypto.randomUUID();
      const asset={id,name:file.name,dataUrl:reader.result,source:'upload'};
      onChangeDoc(doc=>{
        if(!doc)return doc;
        const q=doc.sections.flatMap(s=>s.tasks.flatMap(t=>t.questions)).find(x=>x.id===questionId);
        if(!q)return doc;
        const changes=option
          ? {options:withOptionImage(q.options,option,id)}
          : {mediaIds:[id,...(q.mediaIds || []).slice(1)]};
        return {...updateNode(doc,questionId,changes),mediaMap:{...doc.mediaMap,[id]:asset}};
      });
    };
    reader.readAsDataURL(file);
  };

  const updateSections = (updater) => {
    const nextSections = updater(importDoc.sections || []);
    onChangeDoc({ ...importDoc, sections: nextSections });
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

  const updateQuestion = (secId, taskId, qId, updater) => {
    updateTask(secId, taskId, (t) => ({
      ...t,
      questions: (t.questions || []).map((q) => (q.id !== qId ? q : updater(q))),
    }));
  };

  const splitQuestion = (secId, taskId, qIdx) => {
    updateTask(secId, taskId, (t) => {
      const qs = [...(t.questions || [])];
      const src = qs[qIdx];
      if (!src) return t;
      const lines = String(src.prompt || '').split('\n').map((s) => s.trim()).filter(Boolean);
      const mid = Math.max(1, Math.ceil(lines.length / 2));
      const firstPrompt = lines.length >= 2 ? lines.slice(0, mid).join('\n') : src.prompt;
      const secondPrompt = lines.length >= 2 ? lines.slice(mid).join('\n') : '';
      const cloned = {
        ...src,
        id: makeStableId('q_split', Date.now(), qIdx + 1),
        questionRef: `${src.questionRef || qIdx + 1}b`,
        prompt: secondPrompt,
        answer: '',
        answerStatus: 'missing',
        mediaIds: [],
        options: (src.options || []).map((o) => ({ ...o, mediaId: '' })),
      };
      qs[qIdx] = { ...src, prompt: firstPrompt };
      qs.splice(qIdx + 1, 0, cloned);
      return { ...t, questions: qs };
    });
  };

  const mergeWithNextQuestion = (secId, taskId, qIdx) => {
    updateTask(secId, taskId, (t) => {
      const qs = [...(t.questions || [])];
      if (qIdx < 0 || qIdx + 1 >= qs.length) return t;
      const cur = qs[qIdx];
      const nxt = qs[qIdx + 1];
      if(cur.audioUrl && nxt.audioUrl && cur.audioUrl!==nxt.audioUrl){
        window.alert('Hai câu có âm thanh khác nhau. Hãy chuyển âm thanh chung sang Task trước khi gộp.');
        return t;
      }
      qs[qIdx] = {
        ...cur,
        ...(cur.audioUrl || !nxt.audioUrl ? {} : {audioUrl:nxt.audioUrl,audioName:nxt.audioName,maxPlays:nxt.maxPlays,allowSeek:nxt.allowSeek}),
        points:Number((Number(cur.points || 0)+Number(nxt.points || 0)).toFixed(2)),
        explanation:[cur.explanation,nxt.explanation].filter(Boolean).join('\n'),
        prompt: [cur.prompt, nxt.prompt].filter(Boolean).join('\n'),
        mediaIds: [...new Set([...(cur.mediaIds || []), ...(nxt.mediaIds || [])])],
        options: (cur.options?.length ? cur.options : nxt.options) || [],
      };
      qs.splice(qIdx + 1, 1);
      return { ...t, questions: qs };
    });
  };

  const addQuestionToTask = (secId, taskId, task, index=task.questions.length) => {
    updateTask(secId, taskId, (t) => {
      const nextNum = (t.questions || []).length + 1;
      const defType = PRIMARY_TASK_TYPES[task.taskType]?.defaultQuestionType || 'short_answer';
      if(defType==='matching_pair'){
        const existing=t.questions.find(q=>q.type==='matching');
        if(existing)return {...t,questions:t.questions.map(q=>q===existing?{...q,pairs:[...q.pairs,newPair(defaultPoints)]}:q)};
        return {...t,questions:[...t.questions.slice(0,index),newMatch(defaultPoints),...t.questions.slice(index)]};
      }
      const newQ = {
        id: makeStableId('q_add', Date.now(), nextNum),
        taskId,
        questionRef: String(nextNum),
        type: defType,
        isExample: false,
        prompt: '',
        options:
          defType === 'single_choice' || defType === 'image_choice'
            ? [
                { id: 'opt_0', label: 'A', text: '', mediaId: '' },
                { id: 'opt_1', label: 'B', text: '', mediaId: '' },
                { id: 'opt_2', label: 'C', text: '', mediaId: '' },
                { id: 'opt_3', label: 'D', text: '', mediaId: '' },
              ]
            : [],
        pair: defType === 'matching_pair' ? { leftText: '', rightOptions: [], leftMediaId: '', rightMediaId: '' } : null,
        scrambledLetters: '',
        mediaIds: [],
        pageNumber: activePageNum,
        bbox: null,
        points: Number(defaultPoints)||0.25,
        answer: '',
        acceptedAnswers: [],
        answerStatus: 'missing',
        needsReview: false,
        reviewReason: '',
      };
      const questions=[...t.questions];
      questions.splice(index,0,newQ);
      return { ...t, questions };
    });
  };

  const deleteQuestion = (secId, taskId, qId) => {
    updateTask(secId, taskId, (t) => ({
      ...t,
      questions: (t.questions || []).filter((q) => q.id !== qId),
    }));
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

    if(cropTarget.side){
      onChangeDoc(doc=>editSide(doc,cropTarget.questionId,cropTarget.side,{mediaId:newMediaId},newAsset));
      setCropTarget(null);setDragBox(null);return;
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

  return (
    <div className="primary-review fixed inset-0 z-[100] bg-slate-100 flex flex-col overflow-hidden">
      <nav className="flex flex-wrap items-center gap-2 p-2 bg-slate-900 text-white text-xs font-bold shrink-0">
        <button type="button" disabled={busy} onClick={leave}>← Quay lại</button>
        <button type="button" onClick={() => setHidden(!hidden)}>{hidden ? 'Hiện' : 'Ẩn'} đề gốc</button>
        {loadSource && !pages.length && <button type="button" disabled={busy} onClick={()=>run(async()=>{await loadSource();setHidden(false);})}>Mở PDF & kho ảnh</button>}
        <button type="button" disabled={!draft.undo} onClick={draft.undo}>↶ Hoàn tác</button>
        <button type="button" disabled={!draft.redo} onClick={draft.redo}>↷ Làm lại</button>
        <button type="button" disabled={busy} onClick={actions.save}>{draft.dirty ? 'Lưu nháp trên máy' : 'Đã lưu'}</button>
        <button type="button" onClick={() => updateSections(ss => [...ss, {
          id: crypto.randomUUID(), title: 'Section ' + (ss.length + 1), tasks: [newTask(1)]
        }])}>+ Section</button>
      </nav>
      <IssueBar doc={importDoc} external={materialJump} validation={validation} dismiss={()=>setValidation(null)} expand={id=>setCollapsedTasks(prev=>({...prev,[id]:false}))}/>
      {error && <button type="button" role="alert" onClick={()=>setError('')} className="bg-red-100 text-red-900 text-sm p-2">{error} ×</button>}
      {exit && <ExitDialog stay={()=>setExit(false)} discard={()=>{draft.discard();onClose();}}
        save={()=>{setExit(false);return run(async()=>{if(await draft.save())onClose();});}}/>}
      {/* HEADER TỔNG QUAN & XÁC NHẬN */}
      <header className="max-h-[22dvh] overflow-y-auto bg-white border-b border-slate-200 px-4 sm:px-6 py-3 shadow-sm shrink-0">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="px-2 py-0.5 rounded bg-blue-600 text-white text-[11px] font-bold uppercase tracking-wide">
                Exam Studio
              </span>
              <span className="text-xs font-semibold text-slate-600">
                {importDoc.sourceType?.toUpperCase()} • {importDoc.fileName}
              </span>
              <span className="text-xs font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded">
                {summary.sectionCount} Sections • {summary.taskCount} Tasks • {summary.cardCount} thẻ • {summary.questionCount} thành phần tính điểm ({summary.totalPoints} điểm)
              </span>
              <span className="text-xs font-semibold text-blue-700 bg-blue-50 border border-blue-200 px-2 py-0.5 rounded">
                {summary.mediaCount} hình ảnh trích xuất
              </span>
              <span
                className={`text-[11px] font-semibold px-2 py-0.5 rounded border ${
                  budget.safe
                    ? 'bg-slate-50 text-slate-600 border-slate-200'
                    : 'bg-amber-50 text-amber-800 border-amber-300'
                }`}
                title="Ảnh toàn trang PDF chỉ giữ trong RAM trình duyệt, không lưu vào Firestore"
              >
                Firestore ước tính: {formatBytes(budget.bytes)} / 850 KB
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
                className="px-3 py-2 rounded-xl bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 text-indigo-800 text-xs font-bold inline-flex items-center gap-1.5 disabled:opacity-50"
              >
                <Sparkles className="w-3.5 h-3.5" />
                {geminiEnhancing ? 'Đang phân tích Vision...' : 'Phân tích tăng cường AI Vision'}
              </button>
            )}
            <StudioActions {...actions}/>
          </div>
        </div>

        {/* Dải cảnh báo tổng hợp (Missing Audio / Thiếu đáp án / Needs Review) */}
        {(summary.missingAudioTasks > 0 || summary.missingAnswerQuestions > 0 || summary.needsReviewQuestions > 0 || geminiError) && (
          <div className="mt-2 flex flex-wrap items-center gap-2 text-xs">
            {summary.missingAudioTasks > 0 && (
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-indigo-50 border border-indigo-200 text-indigo-800 font-semibold">
                <Volume2 className="w-3.5 h-3.5" /> Missing Audio: {summary.missingAudioTasks} Task nghe chưa gắn file âm thanh
              </span>
            )}
            {summary.missingAnswerQuestions > 0 && (
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-amber-50 border border-amber-200 text-amber-900 font-semibold">
                <AlertTriangle className="w-3.5 h-3.5" /> Thiếu đáp án: {summary.missingAnswerQuestions} câu (không tự suy đoán)
              </span>
            )}
            {summary.needsReviewQuestions > 0 && (
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-red-50 border border-red-200 text-red-700 font-semibold">
                Needs Review: {summary.needsReviewQuestions} câu cần xác nhận loại
              </span>
            )}
            {geminiError && (
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-red-50 border border-red-200 text-red-700 font-semibold">
                {geminiError}
              </span>
            )}
          </div>
        )}
      </header>

      {/* THÂN 2 CỘT: TRÁI = ĐỀ GỐC THEO TRANG | PHẢI = CẤU TRÚC CÂU HỎI ĐÃ NHẬN DIỆN */}
      <div className={`flex-1 min-h-0 grid grid-cols-1 ${hidden ? '' : 'grid-rows-2 lg:grid-rows-1 lg:grid-cols-2'}`}>
        {/* CỘT TRÁI: ĐỀ GỐC THEO TỪNG TRANG + KHO ẢNH + CÔNG CỤ CẮT ẢNH PDF */}
        <div className={hidden ? 'hidden' : 'flex flex-col min-h-0 bg-slate-200/70'}>
          <div className="bg-white border-b border-slate-200 px-4 py-2 flex flex-wrap items-center justify-between gap-2 shrink-0">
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
            <div className="flex items-center gap-1.5">
              {[75, 100, 125].map((z) => (
                <button
                  key={z}
                  type="button"
                  onClick={() => setZoomPct(z)}
                  className={`px-2 py-0.5 rounded text-[11px] font-bold border ${
                    zoomPct === z ? 'bg-blue-600 text-white border-blue-600' : 'bg-white text-slate-600 border-slate-300'
                  }`}
                >
                  {z}%
                </button>
              ))}
            </div>
          </div>

          {cropTarget && (
            <div className="bg-blue-600 text-white px-4 py-2 text-xs font-bold flex items-center justify-between gap-2 shrink-0">
              <span>
                Đang bật chế độ cắt ảnh từ PDF cho: <u>{cropTarget.label}</u> — Kéo chuột khoanh vùng ảnh trên trang bên dưới.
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

          <div className="flex-1 overflow-auto p-4 space-y-4">
            {activePage?.previewUrl ? (
              <div
                ref={pageContainerRef}
                onMouseDown={handleCropMouseDown}
                onMouseMove={handleCropMouseMove}
                onMouseUp={handleCropMouseUp}
                style={{ width: `${zoomPct}%` }}
                className={`relative mx-auto bg-white rounded-xl shadow-md border border-slate-300 select-none overflow-hidden ${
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
        </div>

        {/* CỘT PHẢI: CẤU TRÚC EXAM -> SECTIONS -> TASKS -> QUESTIONS CÓ THỂ CHỈNH SỬA */}
        <div className="flex flex-col min-h-0 bg-slate-50">
          <div className="bg-white border-b border-slate-200 px-4 py-2 flex flex-wrap items-center justify-between gap-2 shrink-0">
            <span className="text-xs font-extrabold text-slate-800">
              Cấu trúc câu hỏi đã nhận diện
            </span>
            <Scores doc={importDoc} summary={summary} change={onChangeDoc}/>
          </div>

          <div className="flex-1 overflow-y-auto p-1 sm:p-4 space-y-4">
            {importNotice && <div role="status" className="text-xs text-amber-800 p-2 rounded bg-amber-50">{importNotice}</div>}
            {importDoc.aiReview&&<p role="alert" className="rounded bg-amber-50 p-3">AI đề xuất · Cần kiểm tra và xác nhận đáp án, lời giải trước khi lưu.</p>}
            <MaterialPanel doc={importDoc} summary={summary} change={onChangeDoc} jump={x=>setMaterialJump({...x})}/>
            <StudioMeta doc={importDoc} change={onChangeDoc} folders={folders} />
            <AudioPanel scope="Toàn đề" node={importDoc.examAudio||{}} patch={v=>onChangeDoc({...importDoc,examAudio:{id:"exam",...importDoc.examAudio,...v}})} upload={upload} onBusy={n=>setUploads(x=>x+n)}/>
            <FrontMatter doc={importDoc} update={onChangeDoc} move={move} />
            {importDoc.sections.map((sec,si) => (
              <div key={sec.id} className="rounded-2xl border border-slate-300 bg-white overflow-hidden shadow-sm">
                <OrderTools kind="sections" items={importDoc.sections} index={si} change={onChangeDoc}
                  insert={i=>insert('sections',null,i,{id:crypto.randomUUID(),title:'Section mới',tasks:[newTask(1)]})}>Section {si+1}</OrderTools>
                <div className="bg-slate-900 text-white px-4 py-2.5 flex flex-wrap items-center justify-between gap-2">
                  <input
                    type="text"
                    value={sec.title}
                    onChange={(e) => {
                      const val = e.target.value;
                      updateSections((secs) => secs.map((s) => (s.id === sec.id ? { ...s, title: val } : s)));
                    }}
                    className="bg-transparent font-extrabold text-sm text-white outline-none flex-1"
                  />
                  <span className="text-[11px] font-semibold bg-white/15 px-2 py-0.5 rounded">
                    <button type="button" className="mr-2 p-1" onClick={() => updateSections(ss => ss.map(s =>
                      s.id === sec.id ? { ...s, tasks: [...s.tasks, newTask(s.tasks.length + 1)] } : s))}>+ Task</button>
                    {(sec.tasks || []).length} Tasks • {(sec.tasks || []).reduce((n, t) => n + (t.questions?.length || 0), 0)} câu
                  </span>
                </div>
                {audio(sec,'Section')}
                {!sec.tasks.length && <OrderTools kind="tasks" parent={sec.id} items={[]} change={onChangeDoc}/>}

                <div className="p-3 space-y-3">
                  {sec.tasks.map((task,ti) => {
                    const isCollapsed = Boolean(collapsedTasks[task.id]);
                    return (
                      <div key={task.id} id={'studio-task-'+task.id} className="rounded-xl border border-slate-200 bg-slate-50/70 p-2 space-y-1">
                        <OrderTools kind="tasks" destinations={importDoc.sections} parent={sec.id} items={sec.tasks} index={ti} change={onChangeDoc}
                          insert={i=>insert('tasks',sec.id,i,newTask(i+1))}>
                          <details className="ml-auto">
                            <summary className="cursor-pointer" title="Di chuyển khối nội dung">•••</summary>
                            <select aria-label="Dạng Task"
                              value={task.taskType}
                              onChange={(e) => {
                                const nextType = e.target.value;
                                const meta = PRIMARY_TASK_TYPES[nextType];
                                updateTask(sec.id, task.id, (t) => ({
                                  ...t,
                                  taskType: nextType,
                                  questions:meta?.defaultQuestionType==='matching_pair'&&!t.questions.length?[newMatch(defaultPoints)]:t.questions,
                                  isListening: Boolean(meta?.isListening),
                                  missingAudio: Boolean(meta?.isListening && !t.audioUrl),
                                }));
                              }}
                              className="px-2 py-1 text-xs font-semibold border border-slate-300 rounded-lg bg-white"
                            >
                              {Object.values(PRIMARY_TASK_TYPES).map((tm) => (
                                <option key={tm.id} value={tm.id}>{tm.label}</option>
                              ))}
                            </select>
                            {contentOrder(task).map((field,index)=>(field==='instruction'||task[field])&&
                              <OrderTools key={field} kind="contentOrder" destinations={destinations} parent={task.id} items={contentOrder(task)} index={index} change={onChangeDoc}>
                                <BlockSelect kind={field} change={to=>move({id:crypto.randomUUID(),prompt:task[field]},field,to,task.id)}/>
                              </OrderTools>)}
                          </details>
                        </OrderTools>
                        <div className="flex flex-wrap items-center gap-1">
                          <button type="button" aria-expanded={!isCollapsed} aria-label={'Mở hoặc thu gọn '+task.title}
                            onClick={()=>setCollapsedTasks(prev=>({...prev,[task.id]:!prev[task.id]}))}>
                            {isCollapsed?<ChevronRight size={17}/>:<ChevronDown size={17}/>}
                          </button>
                          <div className="flex flex-1 items-center rounded-lg bg-white border px-2 text-sm" style={{flexBasis:'80%'}}>
                            <input aria-label="Tên Task" className="font-bold text-blue-900" style={{width:Math.min(32,Math.max(6,(task.title||'').length+1))+'ch',maxWidth:'45%'}}
                              value={task.title||''} onChange={e=>patch(task.id)({title:e.target.value})}/>
                            {task.title&&!/[.:!?]$/.test(task.title)&&<span className="mr-1">.</span>}
                            <textarea rows={1} aria-label="Hướng dẫn Task" className="flex-1 p-1 text-slate-800" style={{fieldSizing:'content'}}
                              placeholder="Hướng dẫn Task" value={task.instruction||''} onChange={e=>patch(task.id)({instruction:e.target.value})}/>
                          </div>
                        </div>
                        {!isCollapsed && (
                          <div className="space-y-1">
                            <div className="flex flex-wrap items-center gap-2">
                            <span className="text-[11px] font-bold text-slate-600">
                              {task.questions.length} thẻ
                              {!task.questions.some(q=>q.type==='matching')&&<button type="button" onClick={()=>insert('questions',task.id,task.questions.length,newMatch(defaultPoints))}> + Nối cặp</button>}
                            </span>
                            {task.isListening && !task.audioUrl && !sec.audioUrl && !task.questions.every(q=>q.audioUrl) && (
                              <span className="px-2 py-0.5 rounded bg-indigo-100 text-indigo-800 text-[11px] font-bold">
                                Chưa có âm thanh
                              </span>
                            )}
                            <button
                              type="button"
                              onClick={() => addQuestionToTask(sec.id, task.id, task)}
                              className="px-2 py-1 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-[11px] font-bold inline-flex items-center gap-1"
                            >
                              <Plus className="w-3 h-3" /> Thêm câu
                            </button>
                              {audio(task,'Task')}
                              <MaterialFields node={task} patch={patch(task.id)}/>
                              <SharedPassage task={task} patch={patch(task.id)}/>
                            </div>
                            {!task.questions.length && <OrderTools kind="questions" parent={task.id} items={[]} change={onChangeDoc}/>}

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
                                  className="text-red-500 hover:underline text-[11px] shrink-0"
                                >
                                  Bỏ Example
                                </button>
                              </div>
                            )}

                            {task.example && <BlockSelect kind="example" change={to => move({...task.example, prompt:task.example.text}, 'example', to, task.id)} />}
                            {/* DANH SÁCH CÂU HỎI / CẶP NỐI CON */}
                            <div className="space-y-2">
                              {(task.questions || []).map((q, qIdx) => {
                                if(q.type==='matching')return <div id={'studio-q-'+q.id} key={q.id} className="p-3 bg-white border rounded-xl">
                                  <OrderTools kind="questions" destinations={destinations} parent={task.id} items={task.questions} index={qIdx} change={onChangeDoc}
                                    insert={i=>addQuestionToTask(sec.id,task.id,task,i)}>Câu {q.questionRef} <QuestionScore q={q} patch={patch(q.id)}/></OrderTools>
                                  {audio(q,'Câu hỏi')}
                                  <MaterialFields node={q} patch={patch(q.id)}/>
                                  <MatchingEditor q={q} upload={upload} onBusy={n=>setUploads(v=>v+n)} change={onChangeDoc} patch={patch(q.id)} media={importDoc.mediaMap||{}}
                                    remove={()=>deleteQuestion(sec.id,task.id,q.id)}
                                    crop={pages.length?side=>{setHidden(false);setCropTarget({questionId:q.id,side,label:'Cặp nối · Câu '+q.questionRef});}:null}/>
                                </div>;
                                const qMediaUrl = q.mediaIds?.[0] ? importDoc.mediaMap?.[q.mediaIds[0]]?.dataUrl : '';
                                return (
                                  <div
                                    data-question={q.id}
                                    onPaste={e=>{
                                      const file=e.clipboardData.files?.[0];
                                      if(file?.type.startsWith('image/')){e.preventDefault();attachImage(q.id,file);}
                                    }}
                                    key={q.id} id={'studio-q-'+q.id}
                                    className={`rounded-xl border p-2.5 bg-white space-y-2 ${
                                      q.needsReview || q.type === 'needs_review'
                                        ? 'border-red-300 bg-red-50/20'
                                        : 'border-slate-200'
                                    }`}
                                  >
                                    <OrderTools kind="questions" destinations={destinations} parent={task.id} items={task.questions} index={qIdx} change={onChangeDoc}
                                      insert={i=>addQuestionToTask(sec.id,task.id,task,i)}>Câu {q.questionRef} <QuestionScore q={q} patch={patch(q.id)}/></OrderTools>
                                    {audio(q,'Câu hỏi')}
                                    <div className="flex flex-wrap items-center justify-between gap-1.5">
                                      <div className="flex flex-wrap items-center gap-1.5">
                                        <span className="px-2 py-0.5 rounded bg-slate-800 text-white text-[11px] font-bold">
                                          Câu {q.questionRef || qIdx + 1}
                                        </span>
                                        <BlockSelect kind="question" change={to => move(q,'question',to,task.id)} />
                                        <button type="button" className="text-xs text-blue-700 font-bold" onClick={() =>
                                          updateTask(sec.id, task.id, t => {
                                            const questions = [...t.questions];
                                            questions.splice(qIdx + 1, 0, { ...structuredClone(q), id:crypto.randomUUID(), questionRef:String(questions.length + 1) });
                                            return {...t, questions};
                                          })}>Nhân bản</button>
                                        <select
                                          data-field="type" value={q.type}
                                          onChange={(e) => {
                                            const nt = e.target.value;
                                            updateQuestion(sec.id, task.id, q.id, (cur) => ({
                                              ...cur,
                                              type: nt,multiple:false,
                                              manualType:true,builder:undefined,scrambledLetters:'',
                                              answer: '',
                                              answerStatus:'missing',
                                              statements: nt==='true_false' ? cur.statements || [] : [],
                                              needsReview: nt === 'needs_review',
                                              options:
                                                (nt === 'single_choice' || nt === 'image_choice') && !(cur.options?.length >= 2)
                                                  ? [
                                                      { id: 'opt_0', label: 'A', text: '', mediaId: '' },
                                                      { id: 'opt_1', label: 'B', text: '', mediaId: '' },
                                                      { id: 'opt_2', label: 'C', text: '', mediaId: '' },
                                                      { id: 'opt_3', label: 'D', text: '', mediaId: '' },
                                                    ]
                                                  : cur.options,
                                            }));
                                          }}
                                          className="px-2 py-0.5 text-[11px] font-semibold border border-slate-300 rounded bg-slate-50"
                                        >
                                          {PRIMARY_QUESTION_TYPE_OPTIONS.map((o) => (
                                            <option key={o.id} value={o.id}>{o.label}</option>
                                          ))}
                                        </select>
                                        {!['writing_paragraph','speaking'].includes(q.type) && !(q.statements?.length && q.statements.every(s=>s.answer)) && !String(q.answer ?? '').trim() && (
                                          <span className="text-[10px] font-bold text-amber-800 bg-amber-100 px-1.5 py-0.5 rounded">
                                            Thiếu đáp án
                                          </span>
                                        )}
                                      </div>

                                      {/* Công cụ thứ tự / tách / gộp / cắt ảnh PDF / xóa */}
                                      <div className="flex items-center gap-1 text-[11px]">
                                        <button
                                          type="button"
                                          onClick={() => splitQuestion(sec.id, task.id, qIdx)}
                                          className="px-1.5 py-0.5 rounded border border-slate-200 hover:bg-slate-100 text-slate-700 font-semibold"
                                          title="Tách thành 2 câu"
                                        >
                                          Tách
                                        </button>
                                        {qIdx + 1 < (task.questions?.length || 0) && task.questions[qIdx+1].type!=='matching' && (
                                          <button
                                            type="button"
                                            onClick={() => mergeWithNextQuestion(sec.id, task.id, qIdx)}
                                            className="px-1.5 py-0.5 rounded border border-slate-200 hover:bg-slate-100 text-slate-700 font-semibold"
                                            title="Gộp với câu kế tiếp"
                                          >
                                            Gộp
                                          </button>
                                        )}
                                        {activePage?.previewUrl && (
                                          <button
                                            type="button"
                                            onClick={() => {
                                              if (q.pageNumber) setActivePageNum(q.pageNumber);
                                              setHidden(false);
                                              setCropTarget({
                                                sectionId: sec.id,
                                                taskId: task.id,
                                                questionId: q.id,
                                                label: `${task.title} - Câu ${q.questionRef || qIdx + 1}`,
                                              });
                                            }}
                                            className="px-1.5 py-0.5 rounded bg-blue-50 border border-blue-200 text-blue-700 font-semibold hover:bg-blue-100"
                                          >
                                            Cắt ảnh PDF
                                          </button>
                                        )}
                                        <button
                                          type="button"
                                          onClick={() => deleteQuestion(sec.id, task.id, q.id)}
                                          className="p-0.5 text-red-500 hover:bg-red-50 rounded"
                                          title="Xóa câu"
                                        >
                                          <Trash2 className="w-3.5 h-3.5" />
                                        </button>
                                      </div>
                                    </div>

                                    {/* Nội dung câu hỏi */}
                                    <textarea
                                      data-prompt
                                      rows={2}
                                      value={q.prompt || ''}
                                      onChange={(e) => updateQuestion(sec.id, task.id, q.id, (cur) => ({ ...cur, prompt: e.target.value }))}
                                      placeholder={isBuilder(q)?'Hướng dẫn sắp xếp':'Nội dung câu hỏi / vế trái cặp nối...'}
                                      className="w-full px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg outline-none focus:ring-1 focus:ring-blue-400"
                                    />
                                    <MaterialFields node={q} patch={patch(q.id)} explanation={false}/>
                                    {q.needsReview&&q.type!=='needs_review'&&<div className="rounded-lg bg-amber-50 text-amber-900 p-2 text-sm">
                                      {q.reviewReason||'Cần kiểm tra nội dung nhập.'}
                                      <button type="button" className="font-semibold underline ml-2" onClick={()=>patch(q.id)({needsReview:false,reviewReason:''})}>Đã kiểm tra</button>
                                    </div>}
                                    <PromptTools q={q} media={importDoc.mediaMap} change={onChangeDoc} patch={patch(q.id)}/>

                                    {/* Gắn lại ảnh từ kho ảnh đã trích xuất */}
                                    <div className="flex flex-wrap items-center gap-2">
                                      <label className="cursor-pointer text-xs text-blue-700 font-bold">
                                        {qMediaUrl ? 'Thay ảnh' : 'Tải ảnh'}
                                        <input type="file" className="hidden" accept="image/png,image/jpeg,image/webp"
                                          onChange={e => {
                                            const file = e.target.files[0];
                                            if (!file) return;
                                            e.target.value = '';
                                            attachImage(q.id,file);
                                          }} />
                                      </label>
                                      {qMediaUrl && (
                                        <div className="flex items-center gap-1.5 p-1 border border-slate-200 rounded bg-slate-50">
                                          <img src={qMediaUrl} alt="Ảnh câu" className="h-12 w-auto object-contain rounded" />
                                          <button
                                            type="button"
                                            onClick={() => updateQuestion(sec.id, task.id, q.id, (cur) => ({ ...cur, mediaIds: cur.mediaIds.slice(1), pair: cur.pair ? {...cur.pair, leftMediaId:''} : null }))}
                                            className="text-[10px] text-red-600 font-bold"
                                          >
                                            Gỡ
                                          </button>
                                        </div>
                                      )}
                                      {mediaList.length > 0 && (
                                        <select
                                          value={q.mediaIds?.[0] || ''}
                                          onChange={(e) => {
                                            const mid = e.target.value;
                                            updateQuestion(sec.id, task.id, q.id, (cur) => ({
                                              ...cur,
                                              mediaIds: [mid,...(cur.mediaIds || []).slice(1).filter(x=>x!==mid)].filter(Boolean),
                                              pair:cur.pair ? {...cur.pair,leftMediaId:mid} : null,
                                            }));
                                          }}
                                          className="px-2 py-1 text-[11px] border border-slate-200 rounded bg-slate-50"
                                        >
                                          <option value="">-- Gắn ảnh từ tài liệu --</option>
                                          {mediaList.map((m) => (
                                            <option key={m.id} value={m.id}>{m.name}</option>
                                          ))}
                                        </select>
                                      )}
                                    </div>

                                    {/* Dạng chọn hình / trắc nghiệm: options A/B/C/D + cắt ảnh riêng từng phương án */}
                                    {(q.type === 'single_choice' || q.type === 'image_choice') && (
                                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                                        {(q.options || []).map((opt, oIdx) => {
                                          const optImg = opt.mediaId ? importDoc.mediaMap?.[opt.mediaId]?.dataUrl : '';
                                          const target={id:opt.id,index:oIdx};
                                          return (
                                            <div key={opt.id || oIdx} className="border border-slate-200 rounded-lg p-1.5 space-y-1 bg-slate-50/50">
                                              <OrderTools kind="options" parent={q.id} items={q.options} index={oIdx} change={onChangeDoc}/>
                                              <div className="flex items-center gap-1">
                                                <input
                                                  type={q.multiple?'checkbox':'radio'}
                                                  name={`rev_ans_${q.id}`}
                                                  checked={indices(q.answer).includes(oIdx)}
                                                  onChange={() =>
                                                    updateQuestion(sec.id, task.id, q.id, (cur) => ({
                                                      ...cur,
                                                      answer: selectChoice(cur.answer,oIdx,cur.multiple),
                                                      answerStatus: 'matched',
                                                    }))
                                                  }
                                                />
                                                <span className="text-[11px] font-bold">{opt.label}.</span>
                                                <input
                                                  type="text"
                                                  value={opt.text || ''}
                                                  onChange={(e) => {
                                                    const val = e.target.value;
                                                    updateQuestion(sec.id, task.id, q.id, (cur) => ({
                                                      ...cur,
                                                      options: cur.options.map((o, i) => (i === oIdx ? { ...o, text: val } : o)),
                                                    }));
                                                  }}
                                                  placeholder={`Đáp án ${opt.label}`}
                                                  className="flex-1 min-w-0 px-1.5 py-0.5 text-[11px] border border-slate-200 rounded bg-white"
                                                />
                                              </div>
                                              <OptionImage label={opt.label} src={optImg} media={mediaList}
                                                upload={file=>attachImage(q.id,file,target)}
                                                select={mediaId=>patch(q.id)({options:withOptionImage(q.options,target,mediaId)})}/>
                                              {activePage?.previewUrl && (
                                                <button
                                                  type="button"
                                                  onClick={() => {
                                                    if (q.pageNumber) setActivePageNum(q.pageNumber);
                                                    setHidden(false);
                                                    setCropTarget({
                                                      sectionId: sec.id,
                                                      taskId: task.id,
                                                      questionId: q.id,
                                                      optionIdx: oIdx,
                                                      label: `Câu ${q.questionRef || qIdx + 1} - Hình ${opt.label}`,
                                                    });
                                                  }}
                                                  className="text-[10px] text-blue-700 font-semibold hover:underline"
                                                >
                                                  Cắt ảnh cho {opt.label}
                                                </button>
                                              )}
                                            </div>
                                          );
                                        })}
                                      </div>
                                    )}

                                    {['single_choice','image_choice'].includes(q.type) && <div className="text-xs space-x-2">
                                      <label><input type="checkbox" checked={!!q.multiple} onChange={e=>patch(q.id)({multiple:e.target.checked,answer:e.target.checked?q.answer:''})}/> Chọn nhiều đáp án</label>
                                      <button type="button" disabled={q.options.length>=26} onClick={()=>patch(q.id)({options:[...q.options,{id:crypto.randomUUID(),label:String.fromCharCode(65+q.options.length),text:'',mediaId:''}]})}>+ Phương án</button>
                                      <button type="button" disabled={q.options.length<=2} onClick={()=>patch(q.id)({options:q.options.slice(0,-1),answer:canonical(indices(q.answer).filter(i=>i<q.options.length-1))})}>Bỏ phương án cuối</button>
                                    </div>}
                                    {/* Dạng True / False */}
                                    {q.type === 'true_false' && !q.statements?.length && (
                                      <div className="flex items-center gap-3 text-xs">
                                        <span className="text-slate-600 font-semibold">Đáp án:</span>
                                        {['T', 'F'].map((val) => (
                                          <label key={val} className="inline-flex items-center gap-1 cursor-pointer font-semibold">
                                            <input
                                              type="radio"
                                              name={`rev_tf_${q.id}`}
                                              checked={String(q.answer).toUpperCase() === val}
                                              onChange={() =>
                                                updateQuestion(sec.id, task.id, q.id, (cur) => ({
                                                  ...cur,
                                                  answer: val,
                                                  answerStatus: 'matched',
                                                }))
                                              }
                                            />
                                            <span>{val === 'T' ? 'True (T)' : 'False (F)'}</span>
                                          </label>
                                        ))}
                                      </div>
                                    )}

                                    {/* Dạng Unscramble letters */}
                                    {isBuilder(q)&&<BuilderEditor key={q.type} q={q} patch={patch(q.id)}/>}

                                    {/* Dạng Nối cặp / Điền từ / Ngắn */}
                                    {q.type !== 'single_choice' && q.type !== 'image_choice' && q.type !== 'true_false' && !isBuilder(q) && (
                                      <div className="flex flex-wrap items-center gap-2 text-xs">
                                        <span className="text-slate-600 font-semibold">
                                          {q.type === 'matching_pair' ? 'Đáp án nối (VD: A, B...):' : 'Đáp án:'}
                                        </span>
                                        <input
                                          type="text"
                                          value={q.answer || ''}
                                          onChange={(e) =>
                                            updateQuestion(sec.id, task.id, q.id, (cur) => ({
                                              ...cur,
                                              answer: e.target.value,
                                              answerStatus: e.target.value.trim() ? 'matched' : 'missing',
                                            }))
                                          }
                                          data-answer placeholder="Nhập đáp án đúng (để trống nếu chưa có)..."
                                          className="flex-1 min-w-[150px] px-2 py-1 text-xs border border-emerald-300 rounded bg-emerald-50/30 font-semibold"
                                        />
                                      </div>
                                    )}
                                  </div>
                                );
                              })}
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}
            <div className="bg-white border rounded-xl p-3 mb-4"><StudioActions {...actions}/></div>
          </div>
        </div>
      </div>
    </div>
  );
}
