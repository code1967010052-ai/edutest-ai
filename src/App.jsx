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

// V17.1: Hiển thị công thức toán từ nội dung AI ($...$, \\(...\\), \\[...\\]).
// MathJax chỉ dùng ở các khu vực xem đề; không thay đổi chuỗi đáp án lưu trong Firebase.
let eduMathJaxLoadPromise = null;
function ensureEduMathJax() {
  if (typeof window === 'undefined') return Promise.resolve(null);
  if (window.MathJax?.typesetPromise) return Promise.resolve(window.MathJax);
  if (eduMathJaxLoadPromise) return eduMathJaxLoadPromise;
  window.MathJax = {
    tex: {
      inlineMath: [['$', '$'], ['\\(', '\\)']],
      displayMath: [['$$', '$$'], ['\\[', '\\]']],
      processEscapes: true
    },
    options: { skipHtmlTags: ['script', 'noscript', 'style', 'textarea', 'pre', 'code'] },
    startup: { typeset: false }
  };
  eduMathJaxLoadPromise = new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = 'https://cdn.jsdelivr.net/npm/mathjax@3/es5/tex-chtml.js';
    script.async = true;
    script.onload = () => resolve(window.MathJax);
    script.onerror = () => reject(new Error('Không tải được trình hiển thị công thức toán'));
    document.head.appendChild(script);
  }).catch(err => {
    eduMathJaxLoadPromise = null;
    console.warn('EduTest MathJax:', err);
    return null;
  });
  return eduMathJaxLoadPromise;
}

function EduMathText({ content = '', className = '', allowHtml = false }) {
  const elementRef = useRef(null);
  const source = String(content ?? '');
  useEffect(() => {
    let active = true;
    // Không đưa nội dung không có ký hiệu toán qua MathJax.
    if (!/(\\\\|\\\(|\\\[|\\frac|\\sqrt|\\widehat|\$)/.test(source)) return undefined;
    ensureEduMathJax().then(mathJax => {
      if (!active || !mathJax?.typesetPromise || !elementRef.current) return;
      mathJax.typesetPromise([elementRef.current]).catch(err => console.warn('Math typeset:', err));
    });
    return () => {
      active = false;
      if (elementRef.current && window.MathJax?.typesetClear) {
        try { window.MathJax.typesetClear([elementRef.current]); } catch (_) { /* ignore cleanup */ }
      }
    };
  }, [source]);
  return allowHtml
    ? <div ref={elementRef} className={`edutest-math-text ${className}`} dangerouslySetInnerHTML={{ __html: source }} />
    : <div ref={elementRef} className={`edutest-math-text ${className}`}>{source}</div>;
}

// V17.2: Mã tham chiếu nối câu hỏi với lời giải, kể cả khi trang đáp án chép lại nguyên đề.
function normalizeEduQuestionRef(ref) {
  return String(ref || '').normalize('NFKC').toUpperCase()
    .replace(/^(?:CÂU|CAU|QUESTION|BÀI|BAI)\s*/i, '')
    .replace(/\(.*?ĐIỂM.*?\)/gi, '')
    .replace(/\s+/g, '').replace(/[):]/g, '.')
    .replace(/\.+$/g, '').replace(/^\.+/g, '');
}

function stripEduSolutionPrefix(text) {
  return String(text || '').replace(/^\s*(?:LỜI\s*GIẢI|GIẢI\s*CHI\s*TIẾT|HƯỚNG\s*DẪN\s*GIẢI|ĐÁP\s*ÁN|SOLUTION|ANSWER\s*KEY)\s*[:：.\-]?\s*/i, '').trim();
}
