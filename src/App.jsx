import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  LayoutDashboard, Home, GraduationCap, Database, Users, BookOpen, Send,
  Sparkles, Settings, ShieldCheck, LogOut, LogIn, Lock, HelpCircle, Menu, X,
  CheckCircle2, Clock, AlertTriangle, Trash2,
  KeyRound, Building2, UserPlus, Play, Award,
  RefreshCw, Upload, FileUp, Check, Wand2,
  Folder, FolderPlus, Search, Edit3, Link2, Copy,
  ChevronRight, ChevronDown, ChevronLeft, User, Type, ArrowLeft, FileText,
  Plus, Underline, Image as ImageIcon, Volume2, Camera, PenTool, Save,
  Eye, EyeOff, Ban, ShieldAlert, ExternalLink, BarChart3, Globe, Share2, Download, TrendingUp, Bell, VolumeX,
  Calendar, Shuffle, Trophy, ListOrdered, CheckSquare, Square, UserCog
} from 'lucide-react';
import {
  collection, doc, getDoc, setDoc, updateDoc, deleteDoc,
  onSnapshot, addDoc
} from 'firebase/firestore';
import mammoth from 'mammoth';
import { db, appId, ensureAuth } from './firebase';
import {
  EduTestBrandLogo,
  SidebarMascotRobot,
  DashboardWaveBackdrop,
  PaperPlaneTrailAccent,
  StatCardWave,
  PrimaryActionWave,
  LoginHeaderBanner,
  LoginCardBottomWave
} from './components/EduTestVisuals';

async function ensurePdfJsLib() {
  if (window.pdfjsLib) return window.pdfjsLib;
  return new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js';
    script.onload = () => {
      window.pdfjsLib.GlobalWorkerOptions.workerSrc = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
      resolve(window.pdfjsLib);
    };
    script.onerror = reject;
    document.head.appendChild(script);
  });
}

async function renderPdfToPageDataUrls(file, maxPages = 12, scale = 1.65) {
  const pdfjsLib = await ensurePdfJsLib();
  const arrayBuffer = await file.arrayBuffer();
  const pdf = await pdfjsLib.getDocument({ data: arrayBuffer }).promise;
  const count = Math.min(pdf.numPages, maxPages);
  const pages = [];
  for (let i = 1; i <= count; i++) {
    const page = await pdf.getPage(i);
    const viewport = page.getViewport({ scale });
    const canvas = document.createElement('canvas');
    canvas.width = viewport.width;
    canvas.height = viewport.height;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    await page.render({ canvasContext: ctx, viewport }).promise;
    pages.push(canvas.toDataURL('image/jpeg', 0.85));
  }
  return pages;
}

function cropRegionFromDataUrl(pageDataUrl, box) {
  return new Promise((resolve) => {
    if (!pageDataUrl || !Array.isArray(box) || box.length !== 4) {
      resolve('');
      return;
    }
    const [ymin, xmin, ymax, xmax] = box.map(Number);
    if (isNaN(ymin) || isNaN(xmin) || isNaN(ymax) || isNaN(xmax) || ymax <= ymin || xmax <= xmin) {
      resolve('');
      return;
    }
    const img = new Image();
    img.onload = () => {
      const pad = 12;
      const sx = Math.max(0, Math.floor((xmin / 1000) * img.width) - pad);
      const sy = Math.max(0, Math.floor((ymin / 1000) * img.height) - pad);
      const sw = Math.min(img.width - sx, Math.ceil(((xmax - xmin) / 1000) * img.width) + pad * 2);
      const sh = Math.min(img.height - sy, Math.ceil(((ymax - ymin) / 1000) * img.height) + pad * 2);
      if (sw < 15 || sh < 15) {
        resolve('');
        return;
      }
      const canvas = document.createElement('canvas');
      canvas.width = sw;
      canvas.height = sh;
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, sw, sh);
      ctx.drawImage(img, sx, sy, sw, sh, 0, 0, sw, sh);
      resolve(canvas.toDataURL('image/jpeg', 0.82));
    };
    img.onerror = () => resolve('');
    img.src = pageDataUrl;
  });
}

async function ensureXlsxLib() {
  if (window.XLSX) return window.XLSX;
  return new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = 'https://cdn.sheetjs.com/xlsx-0.20.3/package/dist/xlsx.full.min.js';
    script.onload = () => resolve(window.XLSX);
    script.onerror = reject;
    document.head.appendChild(script);
  });
}

function speakAiVoice(text, enabled = true) {
  if (!enabled || !text) return;
  try {
    if ('speechSynthesis' in window) {
      window.speechSynthesis.cancel();
      const utter = new SpeechSynthesisUtterance(text);
      utter.lang = 'vi-VN';
      utter.rate = 0.98;
      utter.pitch = 1.03;
      const voices = window.speechSynthesis.getVoices();
      const viVoice = voices.find(v => v.lang && v.lang.toLowerCase().includes('vi'));
      if (viVoice) utter.voice = viVoice;
      window.speechSynthesis.speak(utter);
    }
  } catch (e) {
    console.warn('Speech synthesis skipped:', e);
  }
}

function playParentAlertSound() {
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (AudioCtx) {
      const ctx = new AudioCtx();
      const notes = [523.25, 659.25, 783.99, 1046.5];
      notes.forEach((freq, i) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(freq, ctx.currentTime + i * 0.14);
        gain.gain.setValueAtTime(0.35, ctx.currentTime + i * 0.14);
        gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + i * 0.14 + 0.45);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(ctx.currentTime + i * 0.14);
        osc.stop(ctx.currentTime + i * 0.14 + 0.45);
      });
    }
    if ('speechSynthesis' in window) {
      window.speechSynthesis.cancel();
      const utter = new SpeechSynthesisUtterance('Em đã hoàn thành bài kiểm tra. Mời phụ huynh kiểm tra kết quả.');
      utter.lang = 'vi-VN';
      utter.rate = 0.98;
      window.speechSynthesis.speak(utter);
    }
  } catch (e) {
    console.warn('Audio alert skipped:', e);
  }
}

async function sha256(message) {
  const msgBuffer = new TextEncoder().encode(message);
  const hashBuffer = await crypto.subtle.digest('SHA-256', msgBuffer);
  const hashArray = Array.from(new Uint8Array(hashBuffer));
  return hashArray.map(b => b.toString(16).padStart(2, '0')).join('');
}

function fileToBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const base64 = reader.result.split(',')[1];
      resolve(base64);
    };
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

function compressImageToDataUrl(fileOrBlob, maxWidth = 1100, quality = 0.72) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = (e) => {
      const img = new Image();
      img.onload = () => {
        let w = img.width;
        let h = img.height;
        if (w > maxWidth) {
          h = Math.round((h * maxWidth) / w);
          w = maxWidth;
        }
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, w, h);
        ctx.drawImage(img, 0, 0, w, h);
        resolve(canvas.toDataURL('image/jpeg', quality));
      };
      img.onerror = reject;
      img.src = e.target.result;
    };
    reader.onerror = reject;
    reader.readAsDataURL(fileOrBlob);
  });
}

function getEmbeddedMediaInfo(urlOrData) {
  if (!urlOrData) return null;
  const val = urlOrData.trim();
  if (val.startsWith('data:audio/') || val.match(/\.(mp3|wav|ogg|m4a)(\?.*)?$/i)) {
    return { kind: 'audio', src: val };
  }
  if (val.startsWith('data:video/') || val.match(/\.(mp4|webm)(\?.*)?$/i)) {
    return { kind: 'video', src: val };
  }
  const driveMatch = val.match(/drive\.google\.com\/file\/d\/([a-zA-Z0-9_-]+)/) || val.match(/drive\.google\.com\/open\?id=([a-zA-Z0-9_-]+)/);
  if (driveMatch) {
    return { kind: 'iframe', src: `https://drive.google.com/file/d/${driveMatch[1]}/preview` };
  }
  const ytMatch = val.match(/(?:youtube\.com\/watch\?v=|youtu\.be\/)([a-zA-Z0-9_-]+)/);
  if (ytMatch) {
    return { kind: 'iframe', src: `https://www.youtube.com/embed/${ytMatch[1]}?rel=0&modestbranding=1` };
  }
  return { kind: 'audio', src: val };
}

function normalizeAnswer(str) {
  return (str ?? '')
    .toString()
    .trim()
    .toLowerCase()
    .replace(/[.?!]+$/g, '')
    .replace(/\s+/g, ' ');
}

function parseUnderlineSegments(htmlText) {
  const regex = /<u>(.*?)<\/u>/gi;
  const parts = [];
  let lastIndex = 0;
  let match;
  let uIndex = 0;
  while ((match = regex.exec(htmlText || '')) !== null) {
    if (match.index > lastIndex) {
      parts.push({ type: 'text', content: htmlText.slice(lastIndex, match.index) });
    }
    const cleanWord = match[1].replace(/<[^>]+>/g, '').trim();
    parts.push({ type: 'underline', content: cleanWord, index: uIndex++ });
    lastIndex = regex.lastIndex;
  }
  if (lastIndex < (htmlText || '').length) {
    parts.push({ type: 'text', content: (htmlText || '').slice(lastIndex) });
  }
  return parts;
}

function generateCaptchaCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let res = '';
  for (let i = 0; i < 5; i++) {
    res += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return res;
}

function detectInAppBrowser() {
  const ua = navigator.userAgent || navigator.vendor || '';
  if (/Zalo/i.test(ua)) return 'Zalo';
  if (/FBAN|FBAV|Messenger/i.test(ua)) return 'Facebook / Messenger';
  if (/Line\//i.test(ua)) return 'LINE';
  return '';
}

const GRADE_OPTIONS = [
  'Lớp 1', 'Lớp 2', 'Lớp 3', 'Lớp 4', 'Lớp 5',
  'Lớp 6', 'Lớp 7', 'Lớp 8', 'Lớp 9',
  'Lớp 10', 'Lớp 11', 'Lớp 12',
  'Đại học', 'Khác'
];

function shuffleArray(arr) {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function buildStudentExamQuestions(rawQs, shuffleMode = 'none', selectedShuffleIds = []) {
  if (!Array.isArray(rawQs) || rawQs.length === 0) return [];
  const cloneWithShuffledOptions = (q) => {
    if (q.type !== 'mcq' || !Array.isArray(q.options) || q.options.length < 2) return { ...q };
    const indexed = q.options.map((opt, idx) => ({ opt, origIdx: idx }));
    const shuffled = shuffleArray(indexed);
    const newAnswerIdx = shuffled.findIndex(item => String(item.origIdx) === String(q.answer));
    return {
      ...q,
      options: shuffled.map(item => item.opt),
      answer: newAnswerIdx >= 0 ? String(newAnswerIdx) : q.answer
    };
  };

  if (shuffleMode === 'none') {
    return rawQs.map(q => ({ ...q }));
  }
  if (shuffleMode === 'all') {
    return shuffleArray(rawQs).map(cloneWithShuffledOptions);
  }
  if (shuffleMode === 'selected') {
    const targetSet = new Set(selectedShuffleIds || []);
    const pickedIndices = [];
    const pickedItems = [];
    rawQs.forEach((q, idx) => {
      if (targetSet.has(q.id)) {
        pickedIndices.push(idx);
        pickedItems.push(cloneWithShuffledOptions(q));
      }
    });
    const shuffledPicked = shuffleArray(pickedItems);
    const result = rawQs.map(q => ({ ...q }));
    pickedIndices.forEach((origPos, i) => {
      result[origPos] = shuffledPicked[i];
    });
    return result;
  }
  return rawQs.map(q => ({ ...q }));
}

const SESSION_STORAGE_KEY = 'edutest_session_user_v1';

function readSavedSessionUser() {
  try {
    const raw = localStorage.getItem(SESSION_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || !parsed.id || !parsed.role) return null;
    return parsed;
  } catch {
    return null;
  }
}

function writeSavedSessionUser(userObj) {
  try {
    if (!userObj) {
      localStorage.removeItem(SESSION_STORAGE_KEY);
      return;
    }
    const safeSession = {
      id: userObj.id,
      role: userObj.role,
      name: userObj.name || '',
      username: userObj.username || '',
      dob: userObj.dob || '',
      workspaceIds: Array.isArray(userObj.workspaceIds) ? userObj.workspaceIds : [],
      studentCode: userObj.studentCode || '',
      classId: userObj.classId || '',
      workspaceId: userObj.workspaceId || ''
    };
    localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(safeSession));
  } catch (e) {
    console.warn('Session storage write skipped:', e);
  }
}

const ADMIN_DOC_REF = () => doc(db, 'artifacts', appId, 'public', 'data', 'system_config', 'admin_credentials');
const TEACHERS_COL = () => collection(db, 'artifacts', appId, 'public', 'data', 'teachers');
const WORKSPACES_COL = () => collection(db, 'artifacts', appId, 'public', 'data', 'workspaces');
const CLASSES_COL = () => collection(db, 'artifacts', appId, 'public', 'data', 'classes');
const STUDENTS_COL = () => collection(db, 'artifacts', appId, 'public', 'data', 'students');
const FOLDERS_COL = () => collection(db, 'artifacts', appId, 'public', 'data', 'folders');
const EXAMS_COL = () => collection(db, 'artifacts', appId, 'public', 'data', 'exams');
const DRAFTS_COL = () => collection(db, 'artifacts', appId, 'public', 'data', 'exam_drafts');
const ASSIGNMENTS_COL = () => collection(db, 'artifacts', appId, 'public', 'data', 'assignments');
const SUBMISSIONS_COL = () => collection(db, 'artifacts', appId, 'public', 'data', 'submissions');

const DEFAULT_FOLDER_ID = 'default_general';
const DRAFTS_FOLDER_ID = 'system_drafts_folder';
const SHARED_BANK_FOLDER_ID = 'system_shared_bank';

const QUESTION_TYPE_LABELS = {
  mcq: 'Trắc nghiệm (A/B/C/D)',
  error_correction: 'Tìm & Sửa lỗi sai',
  short: 'Điền từ / Trả lời ngắn',
  essay: 'Tự luận / Nộp ảnh bài làm'
};

const MATH_SYMBOLS = [
  'x²', 'x³', '√', '∛', '±', '≤', '≥', '≠', '≈',
  'π', '°', '∠', '△', '⊥', '∥', '∈', '∉', '∀', '∃', '⇒', '⇔', '∞'
];

function DrawingPadModal({ onClose, onSaveImage }) {
  const canvasRef = useRef(null);
  const [drawing, setDrawing] = useState(false);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 2.5;
    ctx.lineCap = 'round';
  }, []);

  const getPos = (e) => {
    const rect = canvasRef.current.getBoundingClientRect();
    const clientX = e.touches ? e.touches[0].clientX : e.clientX;
    const clientY = e.touches ? e.touches[0].clientY : e.clientY;
    return {
      x: ((clientX - rect.left) / rect.width) * canvasRef.current.width,
      y: ((clientY - rect.top) / rect.height) * canvasRef.current.height
    };
  };

  const startDraw = (e) => {
    setDrawing(true);
    const { x, y } = getPos(e);
    const ctx = canvasRef.current.getContext('2d');
    ctx.beginPath();
    ctx.moveTo(x, y);
  };

  const moveDraw = (e) => {
    if (!drawing) return;
    const { x, y } = getPos(e);
    const ctx = canvasRef.current.getContext('2d');
    ctx.lineTo(x, y);
    ctx.stroke();
  };

  const endDraw = () => setDrawing(false);

  const clearCanvas = () => {
    const canvas = canvasRef.current;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  };

  const handleSave = () => {
    const dataUrl = canvasRef.current.toDataURL('image/jpeg', 0.75);
    onSaveImage(dataUrl);
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-3">
      <div className="bg-white rounded-2xl max-w-2xl w-full p-4 space-y-3 shadow-2xl">
        <div className="flex items-center justify-between">
          <h3 className="font-bold text-slate-900 text-base">Bảng viết tay / Vẽ hình Toán học</h3>
          <button type="button" onClick={onClose} className="p-1 text-slate-400 hover:text-slate-700"><X className="w-5 h-5" /></button>
        </div>
        <p className="text-xs text-slate-500">Dùng ngón tay hoặc bút cảm ứng viết biểu thức, vẽ hình học vào khung trắng bên dưới:</p>
        <div className="border-2 border-slate-300 rounded-xl overflow-hidden touch-none">
          <canvas
            ref={canvasRef}
            width={760}
            height={380}
            onMouseDown={startDraw}
            onMouseMove={moveDraw}
            onMouseUp={endDraw}
            onMouseLeave={endDraw}
            onTouchStart={startDraw}
            onTouchMove={moveDraw}
            onTouchEnd={endDraw}
            className="w-full h-64 bg-white cursor-crosshair block"
          />
        </div>
        <div className="flex items-center justify-between gap-2">
          <button type
