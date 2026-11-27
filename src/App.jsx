import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  LayoutDashboard, Users, BookOpen, Send,
  Sparkles, Settings, ShieldCheck, LogOut, Menu, X,
  CheckCircle2, Clock, AlertTriangle, Trash2,
  KeyRound, Building2, UserPlus, Play, Award,
  RefreshCw, Upload, FileUp, Check, Wand2,
  Folder, FolderPlus, Search, Edit3, Link2, Copy,
  ChevronRight, ChevronDown, User, Type, ArrowLeft, FileText,
  Plus, Underline
} from 'lucide-react';
import {
  collection, doc, getDoc, setDoc, updateDoc, deleteDoc,
  onSnapshot, addDoc
} from 'firebase/firestore';
import mammoth from 'mammoth';
import { db, appId, ensureAuth } from './firebase';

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

function normalizeAnswer(str) {
  return (str ?? '')
    .toString()
    .trim()
    .toLowerCase()
    .replace(/[.?!]+$/g, '')
    .replace(/\s+/g, ' ');
}

// Tách các cụm từ nằm trong thẻ <u>...</u> để render thành nút bấm trực tiếp cho dạng Tìm & Sửa lỗi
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

const ADMIN_DOC_REF = () => doc(db, 'artifacts', appId, 'public', 'data', 'system_config', 'admin_credentials');
const WORKSPACES_COL = () => collection(db, 'artifacts', appId, 'public', 'data', 'workspaces');
const CLASSES_COL = () => collection(db, 'artifacts', appId, 'public', 'data', 'classes');
const STUDENTS_COL = () => collection(db, 'artifacts', appId, 'public', 'data', 'students');
const FOLDERS_COL = () => collection(db, 'artifacts', appId, 'public', 'data', 'folders');
const EXAMS_COL = () => collection(db, 'artifacts', appId, 'public', 'data', 'exams');
const ASSIGNMENTS_COL = () => collection(db, 'artifacts', appId, 'public', 'data', 'assignments');
const SUBMISSIONS_COL = () => collection(db, 'artifacts', appId, 'public', 'data', 'submissions');

const DEFAULT_FOLDER_ID = 'default_general';

const QUESTION_TYPE_LABELS = {
  mcq: 'Trắc nghiệm (A/B/C/D)',
  error_correction: 'Tìm & Sửa lỗi sai',
  short: 'Điền từ / Trả lời ngắn',
  essay: 'Tự luận mở'
};

export default function App() {
  const [authReady, setAuthReady] = useState(false);
  const [initError, setInitError] = useState('');
  const [currentUser, setCurrentUser] = useState(null);
  const [loginMode, setLoginMode] = useState('staff');
  const [usernameInput, setUsernameInput] = useState('');
  const [passwordInput, setPasswordInput] = useState('');
  const [loginError, setLoginError] = useState('');
  const [loadingLogin, setLoadingLogin] = useState(false);

  // Kích hoạt lần đầu học sinh
  const [activatingStudent, setActivatingStudent] = useState(null);
  const [newStudentPass, setNewStudentPass] = useState('');

  // Dữ liệu Firestore
  const [workspaces, setWorkspaces] = useState([]);
  const [classes, setClasses] = useState([]);
  const [students, setStudents] = useState([]);
  const [folders, setFolders] = useState([]);
  const [exams, setExams] = useState([]);
  const [assignments, setAssignments] = useState([]);
  const [submissions, setSubmissions] = useState([]);

  // Điều hướng & Giao diện
  const [activeTab, setActiveTab] = useState('dashboard');
  const [selectedWorkspaceId, setSelectedWorkspaceId] = useState('');
  const [sidebarOpen, setSidebarOpen] = useState(false);

  // Cỡ chữ toàn trang
  const [fontScale, setFontScale] = useState(() => Number(localStorage.getItem('edutest_font_scale')) || 105);
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);
  const [profileSubView, setProfileSubView] = useState('main');

  // Bộ chọn trường có tìm kiếm
  const [wsDropdownOpen, setWsDropdownOpen] = useState(false);
  const [wsSearchQuery, setWsSearchQuery] = useState('');

  // Link thi trực tiếp (?exam=...)
  const [pendingExamCode, setPendingExamCode] = useState(() => {
    const params = new URLSearchParams(window.location.search);
    return params.get('exam') || '';
  });

  // Cấu hình Admin & Gemini API Key
  const [adminDisplayName, setAdminDisplayName] = useState('Quản trị viên Hệ thống');
  const [newAdminUser, setNewAdminUser] = useState('');
  const [newAdminPass, setNewAdminPass] = useState('');
  const [geminiApiKey, setGeminiApiKey] = useState('');
  const [geminiModel, setGeminiModel] = useState('gemini-3-flash-preview');
  const [adminMsg, setAdminMsg] = useState('');

  // State Đơn vị / Trường
  const [wsName, setWsName] = useState('');
  const [wsType, setWsType] = useState('Trung tâm ngoại ngữ');

  // State Lớp & Học sinh
  const [className, setClassName] = useState('');
  const [classSubject, setClassSubject] = useState('Tiếng Anh');
  const [selectedClassId, setSelectedClassId] = useState('');
  const [bulkStudentsText, setBulkStudentsText] = useState('');

  // State Kho đề & Cây thư mục
  const [selectedFolderId, setSelectedFolderId] = useState(DEFAULT_FOLDER_ID);
  const [newFolderName, setNewFolderName] = useState('');
  const [creatingFolder, setCreatingFolder] = useState(false);
  const [examSearchQuery, setExamSearchQuery] = useState('');
  const [inspectingExamId, setInspectingExamId] = useState('');

  // State Tạo / Sửa đề
  const [editingExamId, setEditingExamId] = useState('');
  const [examTitle, setExamTitle] = useState('');
  const [examSubject, setExamSubject] = useState('Tiếng Anh');
  const [examFolderId, setExamFolderId] = useState(DEFAULT_FOLDER_ID);
  const [examDuration, setExamDuration] = useState(45);
  const [examTotalScore, setExamTotalScore] = useState(10);
  const [questions, setQuestions] = useState([]);
  const [insertPickerAt, setInsertPickerAt] = useState(null); // Vị trí đang mở thanh chọn loại câu chèn xen giữa
  const promptRefs = useRef({});

  const [createMode, setCreateMode] = useState('ai_file');
  const [aiPrompt, setAiPrompt] = useState('');
  const [aiNumQuestions, setAiNumQuestions] = useState(10);
  const [uploadedFile, setUploadedFile] = useState(null);
  const [rawPasteText, setRawPasteText] = useState('');
  const [aiProcessing, setAiProcessing] = useState(false);
  const [aiStatusText, setAiStatusText] = useState('');
  const [aiErrorMsg, setAiErrorMsg] = useState('');
  const [aiPreviewList, setAiPreviewList] = useState([]);

  // State Giao bài & Quản lý đợt thi
  const [assignExamId, setAssignExamId] = useState('');
  const [assignClassId, setAssignClassId] = useState('');
  const [assignMode, setAssignMode] = useState('test');
  const [selectedAssignmentId, setSelectedAssignmentId] = useState('');
  const [copiedLinkMsg, setCopiedLinkMsg] = useState('');
  const [subSearchQuery, setSubSearchQuery] = useState('');
  const [subStatusFilter, setSubStatusFilter] = useState('all');
  const [gradingSubmission, setGradingSubmission] = useState(null);
  const [manualEssayScores, setManualEssayScores] = useState({});
  const [teacherComment, setTeacherComment] = useState('');

  // State Làm bài / Làm thử
  const [takingAssignment, setTakingAssignment] = useState(null);
  const [isTeacherPreview, setIsTeacherPreview] = useState(false);
  const [previewResultData, setPreviewResultData] = useState(null);
  const [studentAnswers, setStudentAnswers] = useState({});
  const [flaggedQs, setFlaggedQs] = useState({});
  const [timeLeft, setTimeLeft] = useState(0);
  const [submitModalOpen, setSubmitModalOpen] = useState(false);
  const [receiptCode, setReceiptCode] = useState('');

  useEffect(() => {
    document.documentElement.style.fontSize = `${fontScale}%`;
    localStorage.setItem('edutest_font_scale', String(fontScale));
  }, [fontScale]);

  useEffect(() => {
    if (pendingExamCode && !currentUser) {
      setLoginMode('student');
    }
  }, [pendingExamCode, currentUser]);

  useEffect(() => {
    let unsubscribes = [];
    (async () => {
      try {
        await ensureAuth();
        const adminSnap = await getDoc(ADMIN_DOC_REF());
        if (!adminSnap.exists()) {
          const defaultHash = await sha256('CodeHarry10@');
          await setDoc(ADMIN_DOC_REF(), {
            username: 'Admin',
            passwordHash: defaultHash,
            displayName: 'Quản trị viên Hệ thống',
            geminiApiKey: '',
            geminiModel: 'gemini-3-flash-preview',
            updatedAt: new Date().toISOString()
          });
        } else {
          const d = adminSnap.data();
          if (d.displayName) setAdminDisplayName(d.displayName);
          if (d.geminiApiKey) setGeminiApiKey(d.geminiApiKey);
          if (d.geminiModel) setGeminiModel(d.geminiModel);
        }
        setAuthReady(true);

        unsubscribes = [
          onSnapshot(ADMIN_DOC_REF(), snap => {
            if (snap.exists()) {
              const d = snap.data();
              if (d.displayName) setAdminDisplayName(d.displayName);
              if (d.geminiApiKey !== undefined) setGeminiApiKey(d.geminiApiKey);
              if (d.geminiModel) setGeminiModel(d.geminiModel);
            }
          }),
          onSnapshot(WORKSPACES_COL(), snap => setWorkspaces(snap.docs.map(d => ({ id: d.id, ...d.data() })))),
          onSnapshot(CLASSES_COL(), snap => setClasses(snap.docs.map(d => ({ id: d.id, ...d.data() })))),
          onSnapshot(STUDENTS_COL(), snap => setStudents(snap.docs.map(d => ({ id: d.id, ...d.data() })))),
          onSnapshot(FOLDERS_COL(), snap => setFolders(snap.docs.map(d => ({ id: d.id, ...d.data() })))),
          onSnapshot(EXAMS_COL(), snap => setExams(snap.docs.map(d => ({ id: d.id, ...d.data() })))),
          onSnapshot(ASSIGNMENTS_COL(), snap => setAssignments(snap.docs.map(d => ({ id: d.id, ...d.data() })))),
          onSnapshot(SUBMISSIONS_COL(), snap => setSubmissions(snap.docs.map(d => ({ id: d.id, ...d.data() }))))
        ];
      } catch (err) {
        console.error(err);
        setInitError('Chưa kết nối được Firebase. Hãy kiểm tra Firestore Database và Authentication (Anonymous) trên Firebase Console.');
      }
    })();
    return () => unsubscribes.forEach(u => u && u());
  }, []);

  useEffect(() => {
    if (workspaces.length > 0 && !selectedWorkspaceId) {
      setSelectedWorkspaceId(workspaces[0].id);
    }
  }, [workspaces, selectedWorkspaceId]);

  useEffect(() => {
    if (!takingAssignment || timeLeft <= 0 || previewResultData) return;
    const timer = setInterval(() => {
      setTimeLeft(prev => {
        if (prev <= 1) {
          clearInterval(timer);
          handleConfirmSubmit(true);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(timer);
  }, [takingAssignment, timeLeft, previewResultData]);

  // Đăng nhập
  const handleLogin = async (e) => {
    e.preventDefault();
    setLoginError('');
    setLoadingLogin(true);
    try {
      const inputHash = await sha256(passwordInput.trim());
      if (loginMode === 'staff') {
        const adminSnap = await getDoc(ADMIN_DOC_REF());
        if (adminSnap.exists()) {
          const data = adminSnap.data();
          if (data.username === usernameInput.trim() && data.passwordHash === inputHash) {
            setCurrentUser({
              role: 'admin',
              id: 'admin-root',
              name: data.displayName || 'Quản trị viên',
              username: data.username
            });
            setNewAdminUser(data.username);
            setActiveTab('dashboard');
            setLoadingLogin(false);
            return;
          }
        }
        setLoginError('Sai tên đăng nhập hoặc mật khẩu quản lý.');
      } else {
        const code = usernameInput.trim().toUpperCase();
        const found = students.find(s => s.studentCode === code);
        if (!found) {
          setLoginError('Không tìm thấy Mã học sinh này trên hệ thống.');
          setLoadingLogin(false);
          return;
        }
        if (!found.activated) {
          if (found.activationCode === passwordInput.trim()) {
            setActivatingStudent(found);
          } else {
            setLoginError('Mã kích hoạt lần đầu không chính xác.');
          }
        } else {
          if (found.passwordHash === inputHash) {
            setCurrentUser({
              role: 'student',
              id: found.id,
              name: found.fullName,
              studentCode: found.studentCode,
              classId: found.classId,
              workspaceId: found.workspaceId
            });
            setActiveTab('student_home');
          } else {
            setLoginError('Mật khẩu học sinh không đúng.');
          }
        }
      }
    } catch (err) {
      setLoginError('Lỗi xác thực máy chủ: ' + err.message);
    }
    setLoadingLogin(false);
  };

  const handleActivateStudent = async (e) => {
    e.preventDefault();
    if (newStudentPass.trim().length < 6) {
      setLoginError('Mật khẩu mới cần tối thiểu 6 ký tự.');
      return;
    }
    const hash = await sha256(newStudentPass.trim());
    await updateDoc(doc(db, 'artifacts', appId, 'public', 'data', 'students', activatingStudent.id), {
      passwordHash: hash,
      activated: true,
      activationCode: ''
    });
    setCurrentUser({
      role: 'student',
      id: activatingStudent.id,
      name: activatingStudent.fullName,
      studentCode: activatingStudent.studentCode,
      classId: activatingStudent.classId,
      workspaceId: activatingStudent.workspaceId
    });
    setActivatingStudent(null);
    setNewStudentPass('');
    setActiveTab('student_home');
  };

  const handleSaveSystemConfig = async (e) => {
    e.preventDefault();
    setAdminMsg('');
    const updates = {
      displayName: adminDisplayName.trim() || 'Quản trị viên Hệ thống',
      geminiApiKey: geminiApiKey.trim(),
      geminiModel: geminiModel.trim() || 'gemini-3-flash-preview',
      updatedAt: new Date().toISOString()
    };
    if (newAdminUser.trim()) {
      updates.username = newAdminUser.trim();
    }
    if (newAdminPass.trim()) {
      if (newAdminPass.trim().length < 6) {
        setAdminMsg('Lỗi: Mật khẩu mới phải từ 6 ký tự trở lên.');
        return;
      }
      updates.passwordHash = await sha256(newAdminPass.trim());
    }
    await updateDoc(ADMIN_DOC_REF(), updates);
    setCurrentUser(prev => ({
      ...prev,
      name: updates.displayName,
      username: updates.username || prev.username
    }));
    setNewAdminPass('');
    setAdminMsg('Đã lưu thông tin & cấu hình thành công!');
  };

  const handleCreateWorkspace = async (e) => {
    e.preventDefault();
    if (!wsName.trim()) return;
    const ref = await addDoc(WORKSPACES_COL(), {
      name: wsName.trim(),
      type: wsType,
      code: 'WS-' + Math.random().toString(36).substring(2, 7).toUpperCase(),
      createdAt: new Date().toISOString()
    });
    setSelectedWorkspaceId(ref.id);
    setWsName('');
  };

  const handleCreateClass = async (e) => {
    e.preventDefault();
    if (!className.trim() || !selectedWorkspaceId) return;
    const ref = await addDoc(CLASSES_COL(), {
      workspaceId: selectedWorkspaceId,
      name: className.trim(),
      subject: classSubject,
      createdAt: new Date().toISOString()
    });
    setSelectedClassId(ref.id);
    setClassName('');
  };

  const handleBulkAddStudents = async (e) => {
    e.preventDefault();
    if (!bulkStudentsText.trim() || !selectedClassId) return;
    const lines = bulkStudentsText.split('\n').map(l => l.trim()).filter(Boolean);
    for (const line of lines) {
      const sCode = 'HS' + Math.floor(100000 + Math.random() * 900000);
      const actCode = Math.random().toString(36).substring(2, 8).toUpperCase();
      await addDoc(STUDENTS_COL(), {
        workspaceId: selectedWorkspaceId,
        classId: selectedClassId,
        fullName: line,
        studentCode: sCode,
        activationCode: actCode,
        activated: false,
        passwordHash: '',
        createdAt: new Date().toISOString()
      });
    }
    setBulkStudentsText('');
  };

  const handleCreateFolder = async (e) => {
    e.preventDefault();
    if (!newFolderName.trim() || !selectedWorkspaceId) return;
    const ref = await addDoc(FOLDERS_COL(), {
      workspaceId: selectedWorkspaceId,
      name: newFolderName.trim(),
      createdAt: new Date().toISOString()
    });
    setSelectedFolderId(ref.id);
    setNewFolderName('');
    setCreatingFolder(false);
  };

  const handleDeleteFolder = async (folderId) => {
    if (folderId === DEFAULT_FOLDER_ID) return;
    const affectedExams = exams.filter(ex => ex.folderId === folderId);
    for (const ex of affectedExams) {
      await updateDoc(doc(db, 'artifacts', appId, 'public', 'data', 'exams', ex.id), {
        folderId: DEFAULT_FOLDER_ID
      });
    }
    await deleteDoc(doc(db, 'artifacts', appId, 'public', 'data', 'folders', folderId));
    if (selectedFolderId === folderId) setSelectedFolderId(DEFAULT_FOLDER_ID);
  };

  // Chia điểm tự động
  const recalcScores = (qList, total) => {
    if (qList.length === 0) return [];
    const base = Math.floor((total / qList.length) * 100) / 100;
    const remainder = Number((total - base * qList.length).toFixed(2));
    return qList.map((q, idx) => ({
      ...q,
      points: idx === qList.length - 1 ? Number((base + remainder).toFixed(2)) : base
    }));
  };

  // Tạo object câu hỏi mới
  const buildNewQuestion = (type = 'mcq') => ({
    id: 'q_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6),
    type,
    passage: '',
    prompt: '',
    prefixText: '',
    options: type === 'mcq' ? ['', '', '', ''] : [],
    answer: type === 'mcq' ? '0' : '',
    correctionText: '',
    explanation: '',
    points: 1
  });

  // Chèn câu hỏi vào đúng vị trí index (0 = đầu danh sách, questions.length = cuối danh sách)
  const insertQuestionAt = (index, type = 'mcq') => {
    const newQ = buildNewQuestion(type);
    const copy = [...questions];
    copy.splice(index, 0, newQ);
    setQuestions(recalcScores(copy, Number(examTotalScore) || 10));
    setInsertPickerAt(null);
  };

  // Chuyển đổi qua lại giữa các loại câu hỏi ngay trên thẻ câu hỏi
  const handleChangeQuestionType = (idx, newType) => {
    const copy = [...questions];
    const old = copy[idx];
    copy[idx] = {
      ...old,
      type: newType,
      options: newType === 'mcq'
        ? (Array.isArray(old.options) && old.options.length >= 2 ? old.options : ['', '', '', ''])
        : [],
      answer: newType === 'mcq' ? '0' : (old.type === 'mcq' ? '' : old.answer),
      correctionText: newType === 'error_correction' ? (old.correctionText || '') : ''
    };
    setQuestions(copy);
  };

  // Bôi đen từ/cụm từ rồi bấm nút U (hoặc Ctrl+U) để bọc thẻ <u>...</u>
  const applyUnderlineSelection = (idx) => {
    const el = promptRefs.current[idx];
    const currentText = questions[idx]?.prompt || '';
    if (!el) return;
    const start = el.selectionStart;
    const end = el.selectionEnd;
    if (start === end) return;
    const selected = currentText.slice(start, end);
    const updated = currentText.slice(0, start) + `<u>${selected}</u>` + currentText.slice(end);
    const copy = [...questions];
    copy[idx].prompt = updated;
    setQuestions(copy);
    setTimeout(() => {
      el.focus();
      el.setSelectionRange(start, end + 7);
    }, 10);
  };

  // Bỏ toàn bộ thẻ <u>...</u> trong câu hỏi
  const clearUnderlineInPrompt = (idx) => {
    const copy = [...questions];
    copy[idx].prompt = (copy[idx].prompt || '').replace(/<\/?u>/gi, '');
    setQuestions(copy);
  };

  // Gọi Gemini AI bóc tách file Word / PDF / Ảnh / Prompt
  const callGeminiExtractOrGenerate = async ({ mode }) => {
    setAiErrorMsg('');
    const activeKey = geminiApiKey.trim() || import.meta.env.VITE_GEMINI_API_KEY || '';
    if (!activeKey) {
      setAiErrorMsg('Chưa có Gemini API Key. Hãy bấm vào tên tài khoản góc trên bên phải -> Cấu hình Gemini API AI.');
      return;
    }

    setAiProcessing(true);
    setAiPreviewList([]);

    try {
      const systemInstruction = [
        'Bạn là chuyên gia khảo thí giáo dục EduTest AI. Nhiệm vụ của bạn là trích xuất hoặc tạo bộ câu hỏi kiểm tra chuẩn xác và trả về DUY NHẤT một chuỗi JSON hợp lệ (không bọc trong markdown, không thêm lời giải thích ngoài JSON).',
        'Hệ thống hỗ trợ 4 loại câu hỏi ("type"):',
        '1. "mcq": Trắc nghiệm 4 lựa chọn A/B/C/D (kể cả câu phát âm có thẻ <u>...</u> gạch chân, câu ngữ pháp, và câu đọc hiểu điền từ theo đoạn văn). Nếu thuộc đoạn văn đọc hiểu chung, điền đoạn văn vào trường "passage" ở câu đầu tiên của nhóm đó.',
        '2. "error_correction": Tìm và sửa lỗi sai (VD: câu có 3 từ gạch chân <u>is</u>, <u>flower</u>, <u>on</u> và đáp án sửa on thành in). KHÔNG cần viết chữ A, B, C vào câu hỏi; chỉ cần bọc 3 từ/cụm từ xét lỗi trong thẻ <u>...</u>. Đặt chính xác từ/cụm từ gạch chân bị sai (VD: "on") vào trường "answer", và từ sửa đúng (VD: "in") vào trường "correctionText".',
        '3. "short": Điền từ vào đoạn văn (kể cả bài điền từ có hộp từ gợi ý phía trên — hãy gộp cả hộp từ và đoạn văn vào trường "passage" ở câu đầu tiên của nhóm), chia động từ, cho dạng đúng của từ, hoặc viết lại câu có đáp án ngắn. Nếu câu viết lại đã cho sẵn đầu câu gợi ý (VD: "→ There "), đặt phần đầu gợi ý vào "prefixText" và phần học sinh cần viết tiếp vào "answer" (nếu có nhiều đáp án đúng thì ngăn cách bởi dấu |, VD: "playing football | playing soccer").',
        '4. "essay": Tự luận mở.',
        'Cấu trúc JSON bắt buộc:',
        '{',
        '  "suggestedTitle": "Tên đề gợi ý",',
        '  "questions": [',
        '    {',
        '      "type": "mcq" | "error_correction" | "short" | "essay",',
        '      "passage": "Đoạn văn chung (và hộp từ gợi ý nếu có) ở câu đầu nhóm, nếu không có để chuỗi rỗng",',
        '      "prompt": "Nội dung câu hỏi (giữ nguyên thẻ <u>...</u> cho các từ/ký tự gạch chân)",',
        '      "prefixText": "Đầu câu gợi ý sẵn nếu có (VD: -> There )",',
        '      "options": ["Phương án A", "Phương án B", "Phương án C", "Phương án D"],',
        '      "answer": "Với mcq: chuỗi 0, 1, 2, hoặc 3. Với error_correction: chính xác từ gạch chân bị sai. Với short: đáp án đúng.",',
        '      "correctionText": "Từ sửa đúng nếu là error_correction",',
        '      "explanation": "Lời giải thích ngắn gọn",',
        '      "selected": true',
        '    }',
        '  ]',
        '}',
        'Lưu ý: Với câu mcq, loại bỏ tiền tố A., B., C., D. ở đầu mỗi phương án trong mảng options. Nếu tài liệu có kèm Hướng dẫn chấm (HDC / Đáp án) ở cuối file, hãy đối chiếu chính xác đáp án từ HDC đó.'
      ].join('\n');

      const parts = [];

      if (mode === 'file') {
        if (!uploadedFile && !rawPasteText.trim()) {
          setAiErrorMsg('Vui lòng chọn tệp Word (.docx), PDF, Ảnh đề thi hoặc dán nội dung đề vào ô bên dưới.');
          setAiProcessing(false);
          return;
        }

        if (uploadedFile) {
          const fileName = uploadedFile.name.toLowerCase();
          if (fileName.endsWith('.docx')) {
            setAiStatusText('Đang đọc cấu trúc & định dạng gạch chân trong tệp Word...');
            const arrayBuffer = await uploadedFile.arrayBuffer();
            const htmlResult = await mammoth.convertToHtml({ arrayBuffer });
            parts.push({
              text: systemInstruction + '\n\nHãy nhận diện toàn bộ câu hỏi, giữ nguyên thẻ <u>...</u> gạch chân, phân loại đúng dạng bài (mcq, error_correction, short, essay) và đối chiếu đáp án từ nội dung HTML của file Word dưới đây:\n\n' + htmlResult.value
            });
          } else if (fileName.endsWith('.pdf') || uploadedFile.type.startsWith('image/')) {
            setAiStatusText('Đang tải tệp PDF/Ảnh lên Gemini AI...');
            const base64Data = await fileToBase64(uploadedFile);
            parts.push({ text: systemInstruction + '\n\nHãy đọc toàn bộ tệp đề thi đính kèm, trích xuất chính xác từng câu hỏi và đáp án.' });
            parts.push({
              inlineData: {
                mimeType: uploadedFile.type || (fileName.endsWith('.pdf') ? 'application/pdf' : 'image/jpeg'),
                data: base64Data
              }
            });
          } else {
            const textContent = await uploadedFile.text();
            parts.push({
              text: systemInstruction + '\n\nTrích xuất câu hỏi và đáp án từ nội dung sau:\n\n' + textContent
            });
          }
        } else if (rawPasteText.trim()) {
          setAiStatusText('Gemini AI đang phân tích văn bản đề thi...');
          parts.push({
            text: systemInstruction + '\n\nHãy tách toàn bộ câu hỏi và xác định đáp án đúng từ đoạn văn bản đề thi sau:\n\n' + rawPasteText.trim()
          });
        }
      } else if (mode === 'prompt') {
        if (!aiPrompt.trim()) {
          setAiErrorMsg('Vui lòng nhập chủ đề hoặc ma trận yêu cầu tạo đề.');
          setAiProcessing(false);
          return;
        }
        setAiStatusText(`Gemini AI đang soạn ${aiNumQuestions} câu hỏi...`);
        parts.push({
          text: `${systemInstruction}\n\nHãy tạo mới một đề kiểm tra môn ${examSubject} gồm ${aiNumQuestions} câu hỏi theo yêu cầu sau: "${aiPrompt.trim()}".`
        });
      }

      const targetModel = geminiModel.trim() || 'gemini-3-flash-preview';
      setAiStatusText(`AI (${targetModel}) đang cấu trúc câu hỏi...`);
      const response = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(targetModel)}:generateContent?key=${encodeURIComponent(activeKey)}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            contents: [{ parts }],
            generationConfig: {
              temperature: 0.2,
              responseMimeType: 'application/json'
            }
          })
        }
      );

      if (!response.ok) {
        const errData = await response.json().catch(() => ({}));
        throw new Error(errData?.error?.message || `Mã lỗi HTTP ${response.status}`);
      }

      const data = await response.json();
      const rawText = data?.candidates?.[0]?.content?.parts?.[0]?.text || '';
      const cleanJson = rawText.replace(/^```json\s*/i, '').replace(/```\s*$/i, '').trim();
      const parsed = JSON.parse(cleanJson);

      if (!parsed.questions || !Array.isArray(parsed.questions) || parsed.questions.length === 0) {
        throw new Error('AI không tìm thấy câu hỏi nào trong tài liệu.');
      }

      if (!examTitle.trim() && parsed.suggestedTitle) {
        setExamTitle(parsed.suggestedTitle);
      }

      const validTypes = ['mcq', 'error_correction', 'short', 'essay'];
      const formatted = parsed.questions.map((q, idx) => {
        const mappedType = q.type === 'word_bank' ? 'short' : (validTypes.includes(q.type) ? q.type : 'mcq');
        return {
          id: 'q_ai_' + Date.now() + '_' + idx,
          type: mappedType,
          passage: q.passage || '',
          prompt: q.prompt || '',
          prefixText: q.prefixText || '',
          options: mappedType === 'mcq'
            ? (Array.isArray(q.options) && q.options.length >= 2 ? q.options : ['', '', '', ''])
            : [],
          answer: q.answer !== undefined ? String(q.answer) : (mappedType === 'mcq' ? '0' : ''),
          correctionText: q.correctionText || '',
          explanation: q.explanation || '',
          selected: true
        };
      });

      setAiPreviewList(formatted);
    } catch (err) {
      console.error(err);
      setAiErrorMsg('Lỗi xử lý AI: ' + err.message);
    } finally {
      setAiProcessing(false);
      setAiStatusText('');
    }
  };

  const handleApproveAiQuestions = () => {
    const approved = aiPreviewList
      .filter(q => q.selected)
      .map(({ selected, ...rest }) => rest);
    if (approved.length === 0) return;
    const merged = [...questions, ...approved];
    setQuestions(recalcScores(merged, Number(examTotalScore) || 10));
    setAiPreviewList([]);
    setUploadedFile(null);
    setRawPasteText('');
  };

  const openNewExamEditor = () => {
    setEditingExamId('');
    setExamTitle('');
    setExamSubject('Tiếng Anh');
    setExamFolderId(selectedFolderId || DEFAULT_FOLDER_ID);
    setExamDuration(45);
    setExamTotalScore(10);
    setQuestions([]);
    setAiPreviewList([]);
    setInsertPickerAt(null);
    setActiveTab('create_exam');
  };

  const openEditExistingExam = (exam) => {
    setEditingExamId(exam.id);
    setExamTitle(exam.title || '');
    setExamSubject(exam.subject || 'Tiếng Anh');
    setExamFolderId(exam.folderId || DEFAULT_FOLDER_ID);
    setExamDuration(exam.duration || 45);
    setExamTotalScore(exam.totalScore || 10);
    setQuestions((exam.questions || []).map(q => ({
      ...q,
      type: q.type === 'word_bank' ? 'short' : q.type
    })));
    setCreateMode('manual');
    setInsertPickerAt(null);
    setActiveTab('create_exam');
  };

  const handleSaveExam = async (e) => {
    e.preventDefault();
    if (!examTitle.trim() || questions.length === 0 || !selectedWorkspaceId) return;
    const payload = {
      workspaceId: selectedWorkspaceId,
      folderId: examFolderId || DEFAULT_FOLDER_ID,
      title: examTitle.trim(),
      subject: examSubject,
      duration: Number(examDuration) || 45,
      totalScore: Number(examTotalScore) || 10,
      questions,
      updatedAt: new Date().toISOString()
    };

    if (editingExamId) {
      await updateDoc(doc(db, 'artifacts', appId, 'public', 'data', 'exams', editingExamId), payload);
      setInspectingExamId(editingExamId);
    } else {
      const ref = await addDoc(EXAMS_COL(), {
        ...payload,
        createdAt: new Date().toISOString()
      });
      setInspectingExamId(ref.id);
    }
    setEditingExamId('');
    setActiveTab('exams');
  };

  const handleDeleteExam = async (examId) => {
    await deleteDoc(doc(db, 'artifacts', appId, 'public', 'data', 'exams', examId));
    if (inspectingExamId === examId) setInspectingExamId('');
  };

  const handleAssignExam = async (e) => {
    e.preventDefault();
    if (!assignExamId) return;
    const exam = exams.find(x => x.id === assignExamId);
    const cls = classes.find(x => x.id === assignClassId);
    if (!exam) return;
    const shareCode = Math.random().toString(36).substring(2, 8).toLowerCase();
    const ref = await addDoc(ASSIGNMENTS_COL(), {
      workspaceId: selectedWorkspaceId,
      examId: exam.id,
      examTitle: exam.title,
      subject: exam.subject,
      duration: exam.duration,
      totalScore: exam.totalScore,
      classId: cls ? cls.id : 'all_students',
      className: cls ? cls.name : 'Tất cả học sinh có mã',
      mode: assignMode,
      shareCode,
      createdBy: currentUser.name,
      createdAt: new Date().toISOString()
    });
    setSelectedAssignmentId(ref.id);
    setActiveTab('assign_detail');
  };

  // Chấm điểm tự động
  const evaluateSubmission = (qs, answersMap) => {
    let autoScore = 0;
    let hasEssay = false;
    const details = qs.map(q => {
      const rawAns = answersMap[q.id];
      const pts = Number(q.points || 0);
      let isCorrect = false;
      let earned = 0;

      if (q.type === 'essay') {
        hasEssay = true;
      } else if (q.type === 'mcq') {
        if (String(rawAns ?? '') === String(q.answer)) {
          isCorrect = true;
          earned = pts;
          autoScore += pts;
        }
      } else if (q.type === 'error_correction') {
        const obj = typeof rawAns === 'object' && rawAns !== null ? rawAns : {};
        const choiceOk = normalizeAnswer(obj.choice || '') === normalizeAnswer(q.answer || '');
        const validFixes = (q.correctionText || '').split('|').map(normalizeAnswer).filter(Boolean);
        const fixOk = validFixes.length === 0 || validFixes.includes(normalizeAnswer(obj.fix || ''));
        if (choiceOk && fixOk) {
          isCorrect = true;
          earned = pts;
          autoScore += pts;
        }
      } else if (q.type === 'short' || q.type === 'word_bank') {
        const validList = (q.answer || '').split('|').map(normalizeAnswer).filter(Boolean);
        if (validList.includes(normalizeAnswer(rawAns || ''))) {
          isCorrect = true;
          earned = pts;
          autoScore += pts;
        }
      }
      return { questionId: q.id, isCorrect, earned, maxPoints: pts };
    });

    return {
      autoScore: Number(autoScore.toFixed(2)),
      hasEssay,
      details
    };
  };

  const startTakingExam = (assignmentOrExam, previewMode = false) => {
    if (previewMode) {
      setIsTeacherPreview(true);
      setPreviewResultData(null);
      setTakingAssignment({
        id: 'preview_' + assignmentOrExam.id,
        examId: assignmentOrExam.id,
        examTitle: assignmentOrExam.title,
        subject: assignmentOrExam.subject,
        duration: assignmentOrExam.duration,
        totalScore: assignmentOrExam.totalScore,
        exam: assignmentOrExam
      });
    } else {
      const exam = exams.find(e => e.id === assignmentOrExam.examId);
      if (!exam) return;
      setIsTeacherPreview(false);
      setPreviewResultData(null);
      setTakingAssignment({ ...assignmentOrExam, exam });
    }
    setStudentAnswers({});
    setFlaggedQs({});
    setTimeLeft((assignmentOrExam.duration || 45) * 60);
    setReceiptCode('');
  };

  const handleConfirmSubmit = async (autoTimeout = false) => {
    if (!takingAssignment) return;
    const qs = takingAssignment.exam.questions || [];
    const { autoScore, hasEssay, details } = evaluateSubmission(qs, studentAnswers);

    setSubmitModalOpen(false);

    if (isTeacherPreview) {
      setPreviewResultData({ autoScore, hasEssay, details });
      return;
    }

    const receipt = 'BN-' + Date.now().toString().slice(-6);
    const spentSecs = Math.max(1, (takingAssignment.duration || 45) * 60 - timeLeft);

    await addDoc(SUBMISSIONS_COL(), {
      workspaceId: takingAssignment.workspaceId,
      assignmentId: takingAssignment.id,
      examId: takingAssignment.examId,
      examTitle: takingAssignment.examTitle,
      studentId: currentUser.id,
      studentName: currentUser.name,
      studentCode: currentUser.studentCode,
      classId: currentUser.classId,
      answers: studentAnswers,
      autoScore,
      finalScore: hasEssay ? null : autoScore,
      status: hasEssay ? 'pending_grading' : 'graded',
      receiptCode: receipt,
      durationSeconds: spentSecs,
      autoTimeout,
      submittedAt: new Date().toISOString()
    });

    setReceiptCode(receipt);
  };

  const handleSaveManualGrading = async () => {
    if (!gradingSubmission) return;
    const extraScore = Object.values(manualEssayScores).reduce((sum, val) => sum + (Number(val) || 0), 0);
    const totalFinal = Number((Number(gradingSubmission.autoScore || 0) + extraScore).toFixed(2));
    await updateDoc(doc(db, 'artifacts', appId, 'public', 'data', 'submissions', gradingSubmission.id), {
      essayScores: manualEssayScores,
      finalScore: totalFinal,
      teacherComment: teacherComment.trim(),
      status: 'graded',
      gradedAt: new Date().toISOString()
    });
    setGradingSubmission(null);
  };

  const copyShareUrl = (code) => {
    const url = `${window.location.origin}/?exam=${code}`;
    navigator.clipboard?.writeText(url);
    setCopiedLinkMsg(code);
    setTimeout(() => setCopiedLinkMsg(''), 2500);
  };

  const currentWorkspace = useMemo(() => workspaces.find(w => w.id === selectedWorkspaceId), [workspaces, selectedWorkspaceId]);
  const filteredWorkspaces = useMemo(() => {
    const q = wsSearchQuery.trim().toLowerCase();
    if (!q) return workspaces;
    return workspaces.filter(w => w.name.toLowerCase().includes(q) || (w.code || '').toLowerCase().includes(q));
  }, [workspaces, wsSearchQuery]);

  const wsClasses = useMemo(() => classes.filter(c => c.workspaceId === selectedWorkspaceId), [classes, selectedWorkspaceId]);
  const wsStudents = useMemo(() => students.filter(s => s.workspaceId === selectedWorkspaceId), [students, selectedWorkspaceId]);
  const wsFolders = useMemo(() => folders.filter(f => f.workspaceId === selectedWorkspaceId), [folders, selectedWorkspaceId]);
  const wsExams = useMemo(() => exams.filter(e => e.workspaceId === selectedWorkspaceId), [exams, selectedWorkspaceId]);
  const wsAssignments = useMemo(() => assignments.filter(a => a.workspaceId === selectedWorkspaceId), [assignments, selectedWorkspaceId]);
  const wsSubmissions = useMemo(() => submissions.filter(s => s.workspaceId === selectedWorkspaceId), [submissions, selectedWorkspaceId]);

  const folderExams = useMemo(() => {
    return wsExams.filter(ex => {
      const fId = ex.folderId || DEFAULT_FOLDER_ID;
      const matchFolder = fId === selectedFolderId;
      const matchQuery = !examSearchQuery.trim() || ex.title.toLowerCase().includes(examSearchQuery.trim().toLowerCase());
      return matchFolder && matchQuery;
    });
  }, [wsExams, selectedFolderId, examSearchQuery]);

  if (initError) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-100 p-4">
        <div className="max-w-lg w-full bg-white rounded-2xl shadow-lg p-6 border border-red-200">
          <div className="flex items-center gap-3 text-red-600 mb-3">
            <AlertTriangle className="w-7 h-7" />
            <h2 className="text-lg font-bold">Lỗi kết nối Firebase</h2>
          </div>
          <p className="text-sm text-slate-600 leading-relaxed">{initError}</p>
        </div>
      </div>
    );
  }

  if (!authReady) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50">
        <div className="flex items-center gap-3 text-blue-600 font-semibold">
          <RefreshCw className="w-5 h-5 animate-spin" />
          <span>Đang kết nối máy chủ EduTest AI...</span>
        </div>
      </div>
    );
  }

  // MÀN HÌNH ĐĂNG NHẬP
  if (!currentUser) {
    const linkedAssignment = pendingExamCode
      ? assignments.find(a => a.shareCode === pendingExamCode || a.id === pendingExamCode)
      : null;

    return (
      <div className="min-h-screen bg-gradient-to-br from-blue-50 via-white to-slate-100 flex items-center justify-center p-4">
        <div className="max-w-md w-full bg-white rounded-2xl shadow-xl border border-slate-200 overflow-hidden">
          <div className="bg-blue-600 p-6 text-white text-center">
            <div className="inline-flex items-center justify-center w-12 h-12 rounded-xl bg-white/15 mb-3">
              <Sparkles className="w-7 h-7" />
            </div>
            <h1 className="text-2xl font-bold tracking-tight">EduTest AI</h1>
            <p className="text-blue-100 text-sm mt-1">Nền tảng Kiểm tra & Đánh giá Trực tuyến Đa môn</p>
          </div>

          <div className="p-6">
            {linkedAssignment && (
              <div className="mb-4 p-3.5 bg-blue-50 border border-blue-200 rounded-xl text-sm text-blue-900">
                Bạn đang truy cập bài thi: <strong>{linkedAssignment.examTitle}</strong>. Vui lòng đăng nhập bằng Mã học sinh để bắt đầu làm bài.
              </div>
            )}

            {activatingStudent ? (
              <form onSubmit={handleActivateStudent} className="space-y-4">
                <div className="p-3 bg-amber-50 border border-amber-200 rounded-xl text-sm text-amber-800">
                  Xin chào <strong>{activatingStudent.fullName}</strong> ({activatingStudent.studentCode}). Đây là lần đăng nhập đầu tiên, vui lòng đặt mật khẩu mới.
                </div>
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">Mật khẩu mới (tối thiểu 6 ký tự)</label>
                  <input
                    type="password"
                    required
                    value={newStudentPass}
                    onChange={e => setNewStudentPass(e.target.value)}
                    className="w-full px-3.5 py-2.5 border border-slate-300 rounded-xl focus:ring-2 focus:ring-blue-500 outline-none"
                    placeholder="Nhập mật khẩu cá nhân..."
                  />
                </div>
                {loginError && <p className="text-sm text-red-600">{loginError}</p>}
                <button type="submit" className="w-full py-2.5 bg-blue-600 hover:bg-blue-700 text-white font-semibold rounded-xl transition">
                  Kích hoạt & Vào làm bài
                </button>
              </form>
            ) : (
              <>
                <div className="grid grid-cols-2 gap-2 p-1 bg-slate-100 rounded-xl mb-6">
                  <button
                    type="button"
                    onClick={() => { setLoginMode('staff'); setLoginError(''); }}
                    className={`py-2 text-sm font-semibold rounded-lg transition ${loginMode === 'staff' ? 'bg-white text-blue-600 shadow-sm' : 'text-slate-600'}`}
                  >
                    Giáo viên / Quản trị
                  </button>
                  <button
                    type="button"
                    onClick={() => { setLoginMode('student'); setLoginError(''); }}
                    className={`py-2 text-sm font-semibold rounded-lg transition ${loginMode === 'student' ? 'bg-white text-blue-600 shadow-sm' : 'text-slate-600'}`}
                  >
                    Học sinh
                  </button>
                </div>

                <form onSubmit={handleLogin} className="space-y-4">
                  <div>
                    <label className="block text-sm font-medium text-slate-700 mb-1">
                      {loginMode === 'staff' ? 'Tên đăng nhập' : 'Mã học sinh (Không cần Gmail)'}
                    </label>
                    <input
                      type="text"
                      required
                      value={usernameInput}
                      onChange={e => setUsernameInput(e.target.value)}
                      className="w-full px-3.5 py-2.5 border border-slate-300 rounded-xl focus:ring-2 focus:ring-blue-500 outline-none"
                      placeholder={loginMode === 'staff' ? 'Nhập tên đăng nhập...' : 'Ví dụ: HS123456'}
                    />
                  </div>

                  <div>
                    <label className="block text-sm font-medium text-slate-700 mb-1">
                      {loginMode === 'staff' ? 'Mật khẩu' : 'Mật khẩu / Mã kích hoạt lần đầu'}
                    </label>
                    <input
                      type="password"
                      required
                      value={passwordInput}
                      onChange={e => setPasswordInput(e.target.value)}
                      className="w-full px-3.5 py-2.5 border border-slate-300 rounded-xl focus:ring-2 focus:ring-blue-500 outline-none"
                      placeholder="••••••••"
                    />
                  </div>

                  {loginError && (
                    <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-sm text-red-600">
                      {loginError}
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={loadingLogin}
                    className="w-full py-2.5 bg-blue-600 hover:bg-blue-700 text-white font-semibold rounded-xl shadow-sm transition disabled:opacity-50"
                  >
                    {loadingLogin ? 'Đang xác thực...' : 'Đăng nhập'}
                  </button>
                </form>
              </>
            )}
          </div>
        </div>
      </div>
    );
  }

  // MÀN HÌNH CHỜ BẮT ĐẦU THI KHI HỌC SINH MỞ QUA LINK (?exam=...)
  if (currentUser.role === 'student' && pendingExamCode && !takingAssignment) {
    const targetAssignment = assignments.find(a => a.shareCode === pendingExamCode || a.id === pendingExamCode);
    if (targetAssignment) {
      const targetExam = exams.find(e => e.id === targetAssignment.examId);
      const attemptCount = submissions.filter(s => s.assignmentId === targetAssignment.id && s.studentId === currentUser.id).length;

      return (
        <div className="min-h-screen bg-slate-100 flex flex-col items-center justify-center p-4">
          <div className="max-w-lg w-full bg-white rounded-2xl shadow-lg border border-slate-200 p-6 md:p-8 space-y-6">
            <div className="text-center space-y-1.5 border-b border-slate-100 pb-5">
              <h1 className="text-xl md:text-2xl font-bold text-slate-900">{targetAssignment.examTitle}</h1>
              <div className="text-sm text-slate-500">
                Mã đề thi: <strong className="font-mono text-slate-800">{targetAssignment.shareCode || targetAssignment.id.slice(0, 6)}</strong>
              </div>
            </div>

            <div className="space-y-3.5 text-sm">
              <div className="flex items-center justify-between py-1">
                <span className="text-slate-500 flex items-center gap-2"><Clock className="w-4 h-4 text-blue-600" /> Thời gian làm bài</span>
                <strong className="text-slate-900">{targetAssignment.duration} phút</strong>
              </div>
              <div className="flex items-center justify-between py-1">
                <span className="text-slate-500 flex items-center gap-2"><FileText className="w-4 h-4 text-blue-600" /> Số lượng câu hỏi</span>
                <strong className="text-slate-900">{targetExam?.questions?.length || 0} câu</strong>
              </div>
              <div className="flex items-center justify-between py-1">
                <span className="text-slate-500 flex items-center gap-2"><Sparkles className="w-4 h-4 text-blue-600" /> Loại đề</span>
                <strong className="text-slate-900">Hỗn hợp ({targetAssignment.subject})</strong>
              </div>
              <div className="flex items-center justify-between py-1">
                <span className="text-slate-500 flex items-center gap-2"><Users className="w-4 h-4 text-blue-600" /> Số lượt bạn đã làm</span>
                <strong className="text-slate-900">{attemptCount} lượt</strong>
              </div>
            </div>

            <button
              type="button"
              onClick={() => startTakingExam(targetAssignment, false)}
              className="w-full py-3.5 bg-orange-500 hover:bg-orange-600 text-white font-bold text-base rounded-xl shadow-md transition flex items-center justify-center gap-2"
            >
              <span>Bắt đầu thi</span>
              <ChevronRight className="w-5 h-5" />
            </button>

            <div className="text-center">
              <button
                type="button"
                onClick={() => {
                  setPendingExamCode('');
                  window.history.replaceState({}, '', window.location.pathname);
                  setActiveTab('student_results');
                }}
                className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-600 text-xs font-semibold rounded-xl"
              >
                Xem lịch sử làm bài / Về trang chủ
              </button>
            </div>
          </div>
        </div>
      );
    }
  }

  // GIAO DIỆN LÀM BÀI THI (HỌC SINH THI THẬT + GIÁO VIÊN LÀM THỬ)
  if (takingAssignment) {
    const qs = takingAssignment.exam.questions || [];
    const answeredCount = qs.filter(q => {
      const val = studentAnswers[q.id];
      if (q.type === 'error_correction') return val && (val.choice || val.fix);
      return (val ?? '').toString().trim() !== '';
    }).length;
    const mins = Math.floor(timeLeft / 60);
    const secs = timeLeft % 60;

    if (isTeacherPreview && previewResultData) {
      return (
        <div className="min-h-screen bg-slate-100 p-4 md:p-6">
          <div className="max-w-4xl mx-auto bg-white rounded-2xl shadow-lg border border-slate-200 p-6 space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
              <div>
                <span className="px-2.5 py-1 bg-amber-100 text-amber-800 text-xs font-bold rounded-lg">KẾT QUẢ LÀM THỬ ĐỀ</span>
                <h2 className="text-xl font-bold text-slate-900 mt-2">{takingAssignment.examTitle}</h2>
              </div>
              <div className="text-right">
                <div className="text-2xl font-bold text-blue-600">
                  {previewResultData.autoScore} / {takingAssignment.totalScore} điểm
                </div>
                {previewResultData.hasEssay && <div className="text-xs text-amber-600">(Chưa tính các câu tự luận mở)</div>}
              </div>
            </div>

            <div className="space-y-3 max-h-[60vh] overflow-y-auto pr-1">
              {qs.map((q, idx) => {
                const detail = previewResultData.details[idx];
                const userVal = studentAnswers[q.id];
                return (
                  <div key={q.id} className={`p-4 rounded-xl border ${q.type === 'essay' ? 'border-slate-200 bg-slate-50' : detail?.isCorrect ? 'border-emerald-300 bg-emerald-50/50' : 'border-red-300 bg-red-50/40'}`}>
                    <div className="flex items-center justify-between text-xs font-bold mb-1">
                      <span>Câu {idx + 1} ({QUESTION_TYPE_LABELS[q.type] || q.type})</span>
                      <span>{q.type === 'essay' ? 'Tự luận' : `${detail?.earned || 0}/${detail?.maxPoints} điểm`}</span>
                    </div>
                    <div className="text-sm text-slate-800 mb-2" dangerouslySetInnerHTML={{ __html: q.prompt }} />
                    <div className="text-xs space-y-1">
                      <div>
                        <strong>Bạn chọn/nhập:</strong>{' '}
                        {q.type === 'mcq'
                          ? (userVal !== undefined ? `${String.fromCharCode(65 + Number(userVal))}. ${q.options[Number(userVal)] || ''}` : '(Bỏ trống)')
                          : q.type === 'error_correction'
                          ? `${userVal?.choice || '(Chưa chọn từ)'} → ${userVal?.fix || '(Chưa sửa)'}`
                          : (userVal || '(Bỏ trống)')}
                      </div>
                      <div className="text-emerald-700">
                        <strong>Đáp án chuẩn:</strong>{' '}
                        {q.type === 'mcq'
                          ? `${String.fromCharCode(65 + Number(q.answer))}. ${q.options[Number(q.answer)] || ''}`
                          : q.type === 'error_correction'
                          ? `${q.answer} → ${q.correctionText}`
                          : q.answer}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="flex gap-3 justify-end pt-2">
              <button
                type="button"
                onClick={() => startTakingExam(takingAssignment.exam, true)}
                className="px-4 py-2.5 border border-slate-300 rounded-xl font-semibold text-sm hover:bg-slate-50"
              >
                Làm thử lại
              </button>
              <button
                type="button"
                onClick={() => { setTakingAssignment(null); setIsTeacherPreview(false); setPreviewResultData(null); }}
                className="px-5 py-2.5 bg-blue-600 text-white rounded-xl font-semibold text-sm hover:bg-blue-700"
              >
                Hoàn tất & Quay về Chi tiết đề
              </button>
            </div>
          </div>
        </div>
      );
    }

    if (receiptCode) {
      return (
        <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4">
          <div className="max-w-md w-full bg-white rounded-2xl shadow-lg border border-slate-200 p-6 text-center space-y-4">
            <div className="w-14 h-14 rounded-full bg-emerald-100 text-emerald-600 flex items-center justify-center mx-auto">
              <CheckCircle2 className="w-8 h-8" />
            </div>
            <h2 className="text-xl font-bold text-slate-900">Nộp bài thành công!</h2>
            <p className="text-sm text-slate-600">Máy chủ đã ghi nhận đầy đủ bài làm của bạn.</p>
            <div className="p-3 bg-slate-100 rounded-xl text-sm">
              Mã biên nhận: <strong className="font-mono text-blue-600">{receiptCode}</strong>
            </div>
            <button
              onClick={() => {
                setTakingAssignment(null);
                setReceiptCode('');
                setPendingExamCode('');
                window.history.replaceState({}, '', window.location.pathname);
              }}
              className="w-full py-2.5 bg-blue-600 text-white font-semibold rounded-xl hover:bg-blue-700"
            >
              Quay về Trang chủ học sinh
            </button>
          </div>
        </div>
      );
    }

    return (
      <div className="min-h-screen bg-slate-100 flex flex-col">
        {isTeacherPreview && (
          <div className="bg-amber-500 text-white px-4 py-2 text-xs md:text-sm font-bold flex items-center justify-between">
            <span>CHẾ ĐỘ GIÁO VIÊN LÀM THỬ ĐỀ (Không lưu vào bảng điểm lớp)</span>
            <button
              type="button"
              onClick={() => { setTakingAssignment(null); setIsTeacherPreview(false); }}
              className="px-3 py-1 bg-white text-amber-800 rounded-lg text-xs font-bold"
            >
              Thoát làm thử
            </button>
          </div>
        )}

        <header className="sticky top-0 z-30 bg-white border-b border-slate-200 px-4 py-3 flex items-center justify-between shadow-sm">
          <div>
            <h1 className="font-bold text-slate-900 text-base md:text-lg">{takingAssignment.examTitle}</h1>
            <span className="text-xs text-slate-500">Môn: {takingAssignment.subject} • Thí sinh: {currentUser.name}</span>
          </div>
          <div className={`px-3 py-1.5 rounded-lg font-mono font-bold text-sm flex items-center gap-1.5 ${timeLeft < 300 ? 'bg-red-100 text-red-700' : 'bg-blue-50 text-blue-700'}`}>
            <Clock className="w-4 h-4" />
            {String(mins).padStart(2, '0')}:{String(secs).padStart(2, '0')}
          </div>
        </header>

        <div className="flex-1 w-full max-w-[1600px] mx-auto p-3 md:p-5 grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          <div className="lg:col-span-9 space-y-4">
            {qs.map((q, idx) => (
              <React.Fragment key={q.id}>
                {q.passage && (
                  <div className="bg-blue-50/80 border border-blue-200 rounded-2xl p-5 space-y-2 shadow-sm">
                    <div className="text-xs font-bold uppercase tracking-wider text-blue-700">Đoạn văn / Ngữ liệu đọc hiểu</div>
                    <div className="text-slate-800 leading-relaxed whitespace-pre-wrap text-base" dangerouslySetInnerHTML={{ __html: q.passage }} />
                  </div>
                )}

                <div id={`q-card-${idx}`} className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm">
                  <div className="flex items-center justify-between mb-3">
                    <div className="flex items-center gap-2">
                      <span className="px-2.5 py-1 bg-blue-600 text-white text-xs font-bold rounded-lg">Câu {idx + 1}</span>
                      <span className="text-xs text-slate-500">({q.points} điểm)</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setFlaggedQs(prev => ({ ...prev, [q.id]: !prev[q.id] }))}
                      className={`text-xs px-2.5 py-1 rounded-lg border ${flaggedQs[q.id] ? 'bg-amber-50 border-amber-300 text-amber-700 font-semibold' : 'border-slate-200 text-slate-500'}`}
                    >
                      {flaggedQs[q.id] ? 'Đã đánh dấu xem lại' : 'Đánh dấu xem lại'}
                    </button>
                  </div>

                  {/* Dạng 1: Trắc nghiệm A/B/C/D */}
                  {q.type === 'mcq' && (
                    <>
                      <div className="text-slate-800 font-medium mb-4 whitespace-pre-wrap leading-relaxed" dangerouslySetInnerHTML={{ __html: q.prompt }} />
                      <div className="space-y-2">
                        {q.options.map((opt, oIdx) => {
                          const selected = studentAnswers[q.id] === String(oIdx);
                          return (
                            <label
                              key={oIdx}
                              className={`flex items-center gap-3 p-3 rounded-xl border cursor-pointer transition ${selected ? 'border-blue-600 bg-blue-50/70' : 'border-slate-200 hover:bg-slate-50'}`}
                            >
                              <input
                                type="radio"
                                name={q.id}
                                checked={selected}
                                onChange={() => setStudentAnswers(prev => ({ ...prev, [q.id]: String(oIdx) }))}
                                className="w-4 h-4 text-blue-600"
                              />
                              <span className="font-bold text-slate-600">{String.fromCharCode(65 + oIdx)}.</span>
                              <span className="text-slate-800" dangerouslySetInnerHTML={{ __html: opt }} />
                            </label>
                          );
                        })}
                      </div>
                    </>
                  )}

                  {/* Dạng 2: Tìm & Sửa lỗi sai — Chạm trực tiếp vào từ gạch chân (không cần A, B, C) */}
                  {q.type === 'error_correction' && (() => {
                    const segments = parseUnderlineSegments(q.prompt);
                    const cur = studentAnswers[q.id] || {};
                    const hasUnderlines = segments.some(s => s.type === 'underline');
                    return (
                      <div className="space-y-3">
                        <div className="text-xs text-slate-500">
                          Chạm trực tiếp vào <strong>từ gạch chân bị sai</strong> trong câu bên dưới, sau đó gõ từ sửa đúng:
                        </div>
                        <div className="text-slate-900 font-medium text-base leading-loose p-3.5 bg-slate-50 rounded-xl border border-slate-200">
                          {hasUnderlines ? (
                            segments.map((seg, sIdx) => {
                              if (seg.type === 'text') {
                                return <span key={sIdx} dangerouslySetInnerHTML={{ __html: seg.content }} />;
                              }
                              const isPicked = normalizeAnswer(cur.choice || '') === normalizeAnswer(seg.content);
                              return (
                                <button
                                  key={sIdx}
                                  type="button"
                                  onClick={() => setStudentAnswers(prev => ({ ...prev, [q.id]: { ...cur, choice: seg.content } }))}
                                  className={`mx-1 px-2 py-0.5 rounded-lg underline decoration-2 font-bold transition ${
                                    isPicked
                                      ? 'bg-red-600 text-white decoration-white shadow-sm'
                                      : 'bg-amber-100/80 text-blue-800 decoration-blue-600 hover:bg-red-100 hover:text-red-700'
                                  }`}
                                >
                                  {seg.content}
                                </button>
                              );
                            })
                          ) : (
                            <span dangerouslySetInnerHTML={{ __html: q.prompt }} />
                          )}
                        </div>

                        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
                          <div className="px-3 py-2 bg-red-50 border border-red-200 rounded-xl text-xs font-bold text-red-700 shrink-0">
                            Từ sai đã chọn: {cur.choice ? `"${cur.choice}"` : '(Chưa bấm chọn từ gạch chân)'}
                          </div>
                          <input
                            type="text"
                            value={cur.fix || ''}
                            onChange={e => setStudentAnswers(prev => ({ ...prev, [q.id]: { ...cur, fix: e.target.value } }))}
                            placeholder="Gõ từ sửa đúng vào đây..."
                            className="flex-1 px-3.5 py-2 border border-slate-300 rounded-xl focus:ring-2 focus:ring-blue-500 outline-none"
                          />
                        </div>
                      </div>
                    );
                  })()}

                  {/* Dạng 3: Điền từ / Trả lời ngắn / Chia động từ / Viết lại câu */}
                  {(q.type === 'short' || q.type === 'word_bank') && (
                    <>
                      <div className="text-slate-800 font-medium mb-3 whitespace-pre-wrap leading-relaxed" dangerouslySetInnerHTML={{ __html: q.prompt }} />
                      <div className="flex flex-col md:flex-row items-stretch md:items-center gap-2">
                        {q.prefixText && (
                          <span className="px-3 py-2.5 bg-slate-100 border border-slate-200 rounded-xl font-semibold text-slate-800 shrink-0">
                            {q.prefixText}
                          </span>
                        )}
                        <input
                          type="text"
                          value={studentAnswers[q.id] || ''}
                          onChange={e => setStudentAnswers(prev => ({ ...prev, [q.id]: e.target.value }))}
                          placeholder="Nhập đáp án của bạn..."
                          className="flex-1 px-3.5 py-2.5 border border-slate-300 rounded-xl focus:ring-2 focus:ring-blue-500 outline-none"
                        />
                      </div>
                    </>
                  )}

                  {/* Dạng 4: Tự luận mở */}
                  {q.type === 'essay' && (
                    <>
                      <div className="text-slate-800 font-medium mb-3 whitespace-pre-wrap leading-relaxed" dangerouslySetInnerHTML={{ __html: q.prompt }} />
                      <textarea
                        rows={4}
                        value={studentAnswers[q.id] || ''}
                        onChange={e => setStudentAnswers(prev => ({ ...prev, [q.id]: e.target.value }))}
                        placeholder="Nhập lời giải tự luận chi tiết..."
                        className="w-full px-3.5 py-2.5 border border-slate-300 rounded-xl focus:ring-2 focus:ring-blue-500 outline-none"
                      />
                    </>
                  )}
                </div>
              </React.Fragment>
            ))}
          </div>

          <aside className="lg:col-span-3 lg:sticky lg:top-20 bg-white rounded-xl border border-slate-200 p-4 shadow-sm space-y-4">
            <div>
              <div className="flex justify-between text-sm font-semibold text-slate-700 mb-2">
                <span>Danh sách câu hỏi</span>
                <span className="text-blue-600">{answeredCount}/{qs.length}</span>
              </div>
              <div className="grid grid-cols-5 gap-2">
                {qs.map((q, idx) => {
                  const val = studentAnswers[q.id];
                  const hasAns = q.type === 'error_correction'
                    ? Boolean(val && (val.choice || val.fix))
                    : (val ?? '').toString().trim() !== '';
                  const isFlagged = flaggedQs[q.id];
                  return (
                    <button
                      key={q.id}
                      type="button"
                      onClick={() => document.getElementById(`q-card-${idx}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' })}
                      className={`h-9 rounded-lg text-xs font-bold border transition ${
                        isFlagged
                          ? 'bg-amber-100 border-amber-400 text-amber-800'
                          : hasAns
                          ? 'bg-blue-600 border-blue-600 text-white'
                          : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
                      }`}
                    >
                      {idx + 1}
                    </button>
                  );
                })}
              </div>
            </div>

            <button
              type="button"
              onClick={() => setSubmitModalOpen(true)}
              className="w-full py-3 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-xl shadow-sm transition"
            >
              {isTeacherPreview ? 'Chấm thử ngay' : 'Nộp bài'}
            </button>
          </aside>
        </div>

        {submitModalOpen && (
          <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
            <div className="bg-white rounded-2xl max-w-sm w-full p-6 space-y-4 shadow-xl">
              <h3 className="text-lg font-bold text-slate-900">
                {isTeacherPreview ? 'Xác nhận chấm thử?' : 'Xác nhận nộp bài?'}
              </h3>
              <p className="text-sm text-slate-600">
                Bạn đã hoàn thành <strong>{answeredCount}/{qs.length}</strong> câu hỏi.
              </p>
              <div className="flex gap-3">
                <button
                  type="button"
                  onClick={() => setSubmitModalOpen(false)}
                  className="flex-1 py-2.5 border border-slate-300 rounded-xl font-semibold text-slate-700 hover:bg-slate-50"
                >
                  Làm tiếp
                </button>
                <button
                  type="button"
                  onClick={() => handleConfirmSubmit(false)}
                  className="flex-1 py-2.5 bg-blue-600 text-white rounded-xl font-semibold hover:bg-blue-700"
                >
                  {isTeacherPreview ? 'Xem kết quả' : 'Nộp ngay'}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  // GIAO DIỆN QUẢN LÝ CHÍNH
  const navItems = currentUser.role === 'student'
    ? [
        { id: 'student_home', label: 'Bài tập & Kiểm tra', icon: BookOpen },
        { id: 'student_results', label: 'Kết quả học tập', icon: Award }
      ]
    : [
        { id: 'dashboard', label: 'Trang chủ', icon: LayoutDashboard },
        { id: 'classes', label: 'Lớp học', icon: Users },
        { id: 'exams', label: 'Kho đề', icon: BookOpen },
        { id: 'create_exam', label: 'Tạo đề (AI)', icon: Sparkles },
        { id: 'assign', label: 'Giao bài & Kết quả', icon: Send },
        { id: 'settings', label: 'Đơn vị / Trường', icon: Building2 }
      ];

  const inspectedExam = wsExams.find(e => e.id === inspectingExamId);
  const activeAssignment = wsAssignments.find(a => a.id === selectedAssignmentId);

  return (
    <div className="min-h-screen bg-slate-50 flex">
      <aside className={`fixed inset-y-0 left-0 z-40 w-64 bg-blue-900 text-white flex flex-col transition-transform lg:static lg:translate-x-0 ${sidebarOpen ? 'translate-x-0' : '-translate-x-full'}`}>
        <div className="p-5 flex items-center justify-between border-b border-blue-800">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-blue-500 flex items-center justify-center">
              <Sparkles className="w-5 h-5 text-white" />
            </div>
            <span className="font-bold text-lg tracking-tight">EduTest AI</span>
          </div>
          <button onClick={() => setSidebarOpen(false)} className="lg:hidden text-blue-200">
            <X className="w-5 h-5" />
          </button>
        </div>

        <nav className="flex-1 p-3 space-y-1 overflow-y-auto">
          {navItems.map(item => {
            const Icon = item.icon;
            const active = activeTab === item.id || (item.id === 'assign' && activeTab === 'assign_detail');
            return (
              <button
                key={item.id}
                onClick={() => {
                  setActiveTab(item.id);
                  if (item.id === 'exams') setInspectingExamId('');
                  setSidebarOpen(false);
                }}
                className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-medium transition ${
                  active ? 'bg-blue-600 text-white shadow-sm' : 'text-blue-100 hover:bg-blue-800/60'
                }`}
              >
                <Icon className="w-4 h-4" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-blue-800">
          <button
            onClick={() => setCurrentUser(null)}
            className="w-full flex items-center gap-2.5 px-3.5 py-2 rounded-xl text-sm text-blue-200 hover:bg-blue-800 hover:text-white transition"
          >
            <LogOut className="w-4 h-4" />
            <span>Đăng xuất</span>
          </button>
        </div>
      </aside>

      <div className="flex-1 flex flex-col min-w-0">
        <header className="bg-white border-b border-slate-200 px-4 lg:px-6 py-3 flex items-center justify-between gap-4 relative z-20">
          <div className="flex items-center gap-3">
            <button onClick={() => setSidebarOpen(true)} className="lg:hidden p-2 rounded-lg text-slate-600 hover:bg-slate-100">
              <Menu className="w-5 h-5" />
            </button>

            {currentUser.role !== 'student' && (
              <div className="relative">
                <button
                  type="button"
                  onClick={() => { setWsDropdownOpen(!wsDropdownOpen); setWsSearchQuery(''); }}
                  className="flex items-center gap-2 text-sm font-semibold text-slate-800 bg-slate-100 hover:bg-slate-200/70 border border-slate-200 rounded-xl px-3.5 py-2 transition"
                >
                  <Building2 className="w-4 h-4 text-blue-600 shrink-0" />
                  <span className="max-w-[200px] md:max-w-[280px] truncate">
                    {currentWorkspace ? `${currentWorkspace.name} (${currentWorkspace.type})` : 'Chọn Trường / Trung tâm...'}
                  </span>
                  <ChevronDown className="w-4 h-4 text-slate-500" />
                </button>

                {wsDropdownOpen && (
                  <div className="absolute left-0 mt-2 w-80 bg-white rounded-2xl shadow-xl border border-slate-200 p-3 z-50 space-y-2">
                    <div className="relative">
                      <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
                      <input
                        type="text"
                        autoFocus
                        value={wsSearchQuery}
                        onChange={e => setWsSearchQuery(e.target.value)}
                        placeholder="Gõ tên trường hoặc mã đơn vị..."
                        className="w-full pl-9 pr-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-sm outline-none focus:ring-2 focus:ring-blue-500"
                      />
                    </div>
                    <div className="max-h-60 overflow-y-auto divide-y divide-slate-100">
                      {filteredWorkspaces.length === 0 ? (
                        <div className="p-3 text-xs text-slate-500 text-center">Không tìm thấy đơn vị nào</div>
                      ) : (
                        filteredWorkspaces.map(w => (
                          <button
                            key={w.id}
                            type="button"
                            onClick={() => { setSelectedWorkspaceId(w.id); setWsDropdownOpen(false); }}
                            className={`w-full text-left px-3 py-2.5 rounded-xl text-sm flex items-center justify-between hover:bg-blue-50 ${selectedWorkspaceId === w.id ? 'bg-blue-50 text-blue-700 font-bold' : 'text-slate-700'}`}
                          >
                            <div>
                              <div>{w.name}</div>
                              <div className="text-xs text-slate-400">{w.type} • {w.code}</div>
                            </div>
                            {selectedWorkspaceId === w.id && <Check className="w-4 h-4 text-blue-600" />}
                          </button>
                        ))
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => { setWsDropdownOpen(false); setActiveTab('settings'); }}
                      className="w-full py-2 bg-blue-600 text-white text-xs font-bold rounded-xl hover:bg-blue-700"
                    >
                      + Thêm Trường / Trung tâm mới
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Menu Tài khoản & Bánh răng Cài đặt Cỡ chữ */}
          <div className="relative">
            <button
              type="button"
              onClick={() => { setProfileMenuOpen(!profileMenuOpen); setProfileSubView('main'); }}
              className="flex items-center gap-2.5 p-1.5 pr-3 rounded-full hover:bg-slate-100 border border-slate-200 transition"
            >
              <div className="w-9 h-9 rounded-full bg-blue-600 text-white flex items-center justify-center font-bold text-sm">
                {currentUser.name.charAt(0).toUpperCase()}
              </div>
              <div className="hidden sm:block text-left">
                <div className="text-sm font-bold text-slate-800 leading-tight">{currentUser.name}</div>
                <div className="text-xs text-slate-500">Cài đặt & Cỡ chữ</div>
              </div>
              <Settings className="w-4 h-4 text-slate-600" />
            </button>

            {profileMenuOpen && (
              <div className="absolute right-0 mt-2 w-80 bg-white rounded-2xl shadow-2xl border border-slate-200 p-3 z-50">
                {profileSubView === 'main' && (
                  <div className="space-y-1.5">
                    <div className="p-3 bg-slate-50 rounded-xl flex items-center gap-3 mb-2">
                      <div className="w-11 h-11 rounded-full bg-blue-600 text-white flex items-center justify-center font-bold text-lg">
                        {currentUser.name.charAt(0).toUpperCase()}
                      </div>
                      <div>
                        <div className="font-bold text-slate-900">{currentUser.name}</div>
                        <div className="text-xs text-slate-500">
                          {currentUser.role === 'admin' ? `Tài khoản: ${currentUser.username}` : `Mã HS: ${currentUser.studentCode}`}
                        </div>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => setProfileSubView('display')}
                      className="w-full flex items-center justify-between px-3 py-2.5 rounded-xl hover:bg-slate-100 text-sm font-semibold text-slate-800"
                    >
                      <span className="flex items-center gap-2.5">
                        <span className="w-8 h-8 rounded-full bg-blue-100 text-blue-600 flex items-center justify-center"><Type className="w-4 h-4" /></span>
                        Hiển thị & Cỡ chữ ({fontScale}%)
                      </span>
                      <ChevronRight className="w-4 h-4 text-slate-400" />
                    </button>

                    {currentUser.role === 'admin' && (
                      <>
                        <button
                          type="button"
                          onClick={() => { setProfileMenuOpen(false); setActiveTab('admin_panel'); }}
                          className="w-full flex items-center justify-between px-3 py-2.5 rounded-xl hover:bg-slate-100 text-sm font-semibold text-slate-800"
                        >
                          <span className="flex items-center gap-2.5">
                            <span className="w-8 h-8 rounded-full bg-slate-200 text-slate-700 flex items-center justify-center"><User className="w-4 h-4" /></span>
                            Thông tin cá nhân & Mật khẩu
                          </span>
                          <ChevronRight className="w-4 h-4 text-slate-400" />
                        </button>

                        <button
                          type="button"
                          onClick={() => { setProfileMenuOpen(false); setActiveTab('admin_panel'); }}
                          className="w-full flex items-center justify-between px-3 py-2.5 rounded-xl hover:bg-slate-100 text-sm font-semibold text-slate-800"
                        >
                          <span className="flex items-center gap-2.5">
                            <span className="w-8 h-8 rounded-full bg-amber-100 text-amber-700 flex items-center justify-center"><KeyRound className="w-4 h-4" /></span>
                            Cấu hình Gemini API AI
                          </span>
                          <ChevronRight className="w-4 h-4 text-slate-400" />
                        </button>
                      </>
                    )}

                    <div className="border-t border-slate-100 pt-1.5 mt-1.5">
                      <button
                        type="button"
                        onClick={() => { setProfileMenuOpen(false); setCurrentUser(null); }}
                        className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl hover:bg-red-50 text-sm font-semibold text-red-600"
                      >
                        <span className="w-8 h-8 rounded-full bg-red-100 text-red-600 flex items-center justify-center"><LogOut className="w-4 h-4" /></span>
                        Đăng xuất
                      </button>
                    </div>
                  </div>
                )}

                {profileSubView === 'display' && (
                  <div className="space-y-3 p-1">
                    <button
                      type="button"
                      onClick={() => setProfileSubView('main')}
                      className="flex items-center gap-2 text-sm font-bold text-slate-700 hover:text-blue-600"
                    >
                      <ArrowLeft className="w-4 h-4" /> Cỡ chữ toàn trang web
                    </button>
                    <p className="text-xs text-slate-500">
                      Tăng cỡ chữ giúp các thầy cô dễ đọc trên cả máy tính và máy tính bảng.
                    </p>
                    <div className="space-y-2">
                      {[
                        { label: 'Tiêu chuẩn (100%)', val: 100 },
                        { label: 'To rõ dễ đọc (112%)', val: 112 },
                        { label: 'Rất to cho người lớn tuổi (125%)', val: 125 },
                        { label: 'Siêu lớn (138%)', val: 138 }
                      ].map(opt => (
                        <button
                          key={opt.val}
                          type="button"
                          onClick={() => setFontScale(opt.val)}
                          className={`w-full px-3.5 py-2.5 rounded-xl text-left text-sm font-semibold flex items-center justify-between border ${fontScale === opt.val ? 'border-blue-600 bg-blue-50 text-blue-700' : 'border-slate-200 text-slate-700 hover:bg-slate-50'}`}
                        >
                          <span>{opt.label}</span>
                          {fontScale === opt.val && <Check className="w-4 h-4 text-blue-600" />}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        </header>

        <main className="flex-1 p-4 lg:p-6 space-y-6">
          {/* TAB: TRANG CHỦ */}
          {activeTab === 'dashboard' && currentUser.role !== 'student' && (
            <div className="space-y-6">
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="bg-white p-4 rounded-xl border border-slate-200">
                  <div className="text-xs font-medium text-slate-500">Tổng số lớp</div>
                  <div className="text-2xl font-bold text-slate-900 mt-1">{wsClasses.length}</div>
                </div>
                <div className="bg-white p-4 rounded-xl border border-slate-200">
                  <div className="text-xs font-medium text-slate-500">Tổng học sinh</div>
                  <div className="text-2xl font-bold text-slate-900 mt-1">{wsStudents.length}</div>
                </div>
                <div className="bg-white p-4 rounded-xl border border-slate-200">
                  <div className="text-xs font-medium text-slate-500">Đề trong kho</div>
                  <div className="text-2xl font-bold text-slate-900 mt-1">{wsExams.length}</div>
                </div>
                <div className="bg-white p-4 rounded-xl border border-slate-200">
                  <div className="text-xs font-medium text-slate-500">Bài đã nộp</div>
                  <div className="text-2xl font-bold text-blue-600 mt-1">{wsSubmissions.length}</div>
                </div>
              </div>

              <div>
                <h2 className="text-base font-bold text-slate-800 mb-3">Thao tác nhanh</h2>
                <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                  <button onClick={openNewExamEditor} className="p-4 bg-blue-600 text-white rounded-xl font-semibold text-sm flex items-center gap-2 hover:bg-blue-700 shadow-sm">
                    <Sparkles className="w-5 h-5" /> Tạo đề bằng AI / Word
                  </button>
                  <button onClick={() => { setInspectingExamId(''); setActiveTab('exams'); }} className="p-4 bg-white border border-slate-200 text-slate-800 rounded-xl font-semibold text-sm flex items-center gap-2 hover:bg-slate-50">
                    <Folder className="w-5 h-5 text-amber-500" /> Mở Kho đề & Thư mục
                  </button>
                  <button onClick={() => setActiveTab('assign')} className="p-4 bg-white border border-slate-200 text-slate-800 rounded-xl font-semibold text-sm flex items-center gap-2 hover:bg-slate-50">
                    <Send className="w-5 h-5 text-blue-600" /> Giao bài & Xem điểm
                  </button>
                  <button onClick={() => setActiveTab('classes')} className="p-4 bg-white border border-slate-200 text-slate-800 rounded-xl font-semibold text-sm flex items-center gap-2 hover:bg-slate-50">
                    <UserPlus className="w-5 h-5 text-emerald-600" /> Quản lý Lớp & Học sinh
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* TAB: KHO ĐỀ DẠNG CÂY THƯ MỤC */}
          {activeTab === 'exams' && !inspectedExam && (
            <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-sm">
              <div className="p-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <h2 className="text-lg font-bold text-slate-900">Kho đề kiểm tra</h2>
                  <span className="px-2.5 py-0.5 bg-slate-100 text-slate-600 text-xs font-bold rounded-full">{wsExams.length} đề</span>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setCreatingFolder(true)}
                    className="px-3.5 py-2 bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold rounded-xl flex items-center gap-1.5"
                  >
                    <FolderPlus className="w-4 h-4 text-amber-600" /> Tạo thư mục mới
                  </button>
                  <button
                    type="button"
                    onClick={openNewExamEditor}
                    className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold rounded-xl flex items-center gap-1.5"
                  >
                    <Sparkles className="w-4 h-4" /> + Tạo đề mới
                  </button>
                </div>
              </div>

              {creatingFolder && (
                <form onSubmit={handleCreateFolder} className="p-3 bg-amber-50 border-b border-amber-200 flex items-center gap-2">
                  <Folder className="w-5 h-5 text-amber-600 shrink-0" />
                  <input
                    type="text"
                    required
                    autoFocus
                    value={newFolderName}
                    onChange={e => setNewFolderName(e.target.value)}
                    placeholder="Nhập tên thư mục mới (VD: Tiếng Anh 6 - Global Success)..."
                    className="flex-1 px-3 py-1.5 bg-white border border-amber-300 rounded-xl text-sm outline-none"
                  />
                  <button type="submit" className="px-4 py-1.5 bg-amber-600 text-white text-xs font-bold rounded-xl">Lưu thư mục</button>
                  <button type="button" onClick={() => setCreatingFolder(false)} className="px-3 py-1.5 text-xs text-slate-600">Hủy</button>
                </form>
              )}

              <div className="grid grid-cols-1 md:grid-cols-12 min-h-[460px]">
                <div className="md:col-span-4 lg:col-span-3 border-b md:border-b-0 md:border-r border-slate-200 bg-slate-50/70 p-3 space-y-1">
                  <div className="text-xs font-bold uppercase tracking-wider text-slate-400 px-2 py-1">Thư mục lưu trữ</div>

                  <button
                    type="button"
                    onClick={() => setSelectedFolderId(DEFAULT_FOLDER_ID)}
                    className={`w-full flex items-center justify-between px-3 py-2.5 rounded-xl text-sm font-semibold transition ${selectedFolderId === DEFAULT_FOLDER_ID ? 'bg-blue-600 text-white shadow-sm' : 'text-slate-700 hover:bg-slate-200/70'}`}
                  >
                    <span className="flex items-center gap-2 truncate">
                      <Folder className={`w-4 h-4 shrink-0 ${selectedFolderId === DEFAULT_FOLDER_ID ? 'text-white' : 'text-amber-500'}`} />
                      <span className="truncate">Đề chung (Mặc định)</span>
                    </span>
                    <span className={`text-xs px-2 py-0.5 rounded-full ${selectedFolderId === DEFAULT_FOLDER_ID ? 'bg-blue-500 text-white' : 'bg-slate-200 text-slate-600'}`}>
                      {wsExams.filter(e => (e.folderId || DEFAULT_FOLDER_ID) === DEFAULT_FOLDER_ID).length}
                    </span>
                  </button>

                  {wsFolders.map(folder => {
                    const active = selectedFolderId === folder.id;
                    const count = wsExams.filter(e => e.folderId === folder.id).length;
                    return (
                      <div
                        key={folder.id}
                        className={`flex items-center justify-between px-3 py-2.5 rounded-xl text-sm font-semibold transition ${active ? 'bg-blue-600 text-white shadow-sm' : 'text-slate-700 hover:bg-slate-200/70'}`}
                      >
                        <button
                          type="button"
                          onClick={() => setSelectedFolderId(folder.id)}
                          className="flex-1 flex items-center gap-2 text-left truncate"
                        >
                          <Folder className={`w-4 h-4 shrink-0 ${active ? 'text-white' : 'text-amber-500'}`} />
                          <span className="truncate">{folder.name}</span>
                        </button>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <span className={`text-xs px-2 py-0.5 rounded-full ${active ? 'bg-blue-500 text-white' : 'bg-slate-200 text-slate-600'}`}>
                            {count}
                          </span>
                          <button
                            type="button"
                            onClick={() => handleDeleteFolder(folder.id)}
                            title="Xóa thư mục"
                            className={`p-1 rounded hover:bg-red-500 hover:text-white ${active ? 'text-blue-200' : 'text-slate-400'}`}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>

                <div className="md:col-span-8 lg:col-span-9 p-4 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="text-sm font-bold text-slate-700">
                      Thư mục: <span className="text-blue-600">
                        {selectedFolderId === DEFAULT_FOLDER_ID ? 'Đề chung (Mặc định)' : (wsFolders.find(f => f.id === selectedFolderId)?.name || 'Đề chung')}
                      </span>
                    </div>
                    <div className="relative w-full sm:w-64">
                      <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
                      <input
                        type="text"
                        value={examSearchQuery}
                        onChange={e => setExamSearchQuery(e.target.value)}
                        placeholder="Tìm tên đề trong thư mục..."
                        className="w-full pl-9 pr-3 py-1.5 border border-slate-200 rounded-xl text-sm outline-none focus:ring-2 focus:ring-blue-500"
                      />
                    </div>
                  </div>

                  {folderExams.length === 0 ? (
                    <div className="text-center py-16 text-slate-400 space-y-2">
                      <Folder className="w-12 h-12 mx-auto opacity-40" />
                      <p className="text-sm">Chưa có đề kiểm tra nào trong thư mục này.</p>
                    </div>
                  ) : (
                    <div className="divide-y divide-slate-100 border border-slate-200 rounded-2xl overflow-hidden">
                      {folderExams.map(ex => (
                        <div
                          key={ex.id}
                          onClick={() => setInspectingExamId(ex.id)}
                          className="p-4 bg-white hover:bg-blue-50/60 cursor-pointer flex flex-wrap items-center justify-between gap-3 transition"
                        >
                          <div className="flex items-start gap-3">
                            <div className="w-10 h-10 rounded-xl bg-blue-100 text-blue-600 flex items-center justify-center shrink-0 mt-0.5">
                              <FileText className="w-5 h-5" />
                            </div>
                            <div>
                              <div className="font-bold text-slate-900 text-base hover:text-blue-600">{ex.title}</div>
                              <div className="text-xs text-slate-500 mt-1">
                                Môn: {ex.subject} • {ex.questions?.length || 0} câu • {ex.duration} phút • Thang {ex.totalScore} điểm
                              </div>
                            </div>
                          </div>
                          <div className="flex items-center gap-2" onClick={e => e.stopPropagation()}>
                            <button
                              type="button"
                              onClick={() => startTakingExam(ex, true)}
                              className="px-3 py-1.5 bg-amber-50 text-amber-700 border border-amber-200 text-xs font-bold rounded-xl hover:bg-amber-100"
                            >
                              Làm thử đề
                            </button>
                            <button
                              type="button"
                              onClick={() => openEditExistingExam(ex)}
                              className="px-3 py-1.5 bg-slate-100 text-slate-700 text-xs font-bold rounded-xl hover:bg-slate-200"
                            >
                              Sửa đề
                            </button>
                            <button
                              type="button"
                              onClick={() => { setAssignExamId(ex.id); setActiveTab('assign'); }}
                              className="px-3 py-1.5 bg-blue-600 text-white text-xs font-bold rounded-xl hover:bg-blue-700"
                            >
                              Giao bài
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* MÀN HÌNH CHI TIẾT 1 ĐỀ TRONG KHO */}
          {activeTab === 'exams' && inspectedExam && (
            <div className="space-y-4">
              <button
                type="button"
                onClick={() => setInspectingExamId('')}
                className="flex items-center gap-1.5 text-sm font-bold text-slate-600 hover:text-blue-600"
              >
                <ArrowLeft className="w-4 h-4" /> Quay lại Kho đề
              </button>

              <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
                <div className="lg:col-span-4 bg-white rounded-2xl border border-slate-200 p-5 space-y-4 shadow-sm">
                  <div className="border-b border-slate-100 pb-4 space-y-2">
                    <div className="flex items-center gap-2 text-amber-600 text-xs font-bold">
                      <FileText className="w-4 h-4" /> CHI TIẾT ĐỀ KIỂM TRA
                    </div>
                    <h2 className="text-lg font-bold text-slate-900">{inspectedExam.title}</h2>
                    <div className="text-xs text-slate-500 space-y-1 pt-1">
                      <div>• Môn học: <strong>{inspectedExam.subject}</strong></div>
                      <div>• Số lượng: <strong>{inspectedExam.questions?.length || 0} câu hỏi</strong></div>
                      <div>• Thời gian: <strong>{inspectedExam.duration} phút</strong> • Thang <strong>{inspectedExam.totalScore} điểm</strong></div>
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <div className="text-xs font-bold uppercase text-slate-400 px-2">Menu thao tác</div>
                    <button
                      type="button"
                      onClick={() => startTakingExam(inspectedExam, true)}
                      className="w-full flex items-center gap-2.5 px-3.5 py-2.5 bg-amber-50 hover:bg-amber-100 text-amber-800 font-bold text-sm rounded-xl transition"
                    >
                      <Play className="w-4 h-4 text-amber-600" /> Làm thử đề (Kiểm tra trước khi giao)
                    </button>
                    <button
                      type="button"
                      onClick={() => openEditExistingExam(inspectedExam)}
                      className="w-full flex items-center gap-2.5 px-3.5 py-2.5 hover:bg-slate-100 text-slate-800 font-semibold text-sm rounded-xl transition"
                    >
                      <Edit3 className="w-4 h-4 text-blue-600" /> Chỉnh sửa câu hỏi & đáp án
                    </button>
                    <button
                      type="button"
                      onClick={() => { setAssignExamId(inspectedExam.id); setActiveTab('assign'); }}
                      className="w-full flex items-center gap-2.5 px-3.5 py-2.5 bg-blue-600 hover:bg-blue-700 text-white font-bold text-sm rounded-xl transition"
                    >
                      <Send className="w-4 h-4" /> Giao bài & Lấy link gửi học sinh
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteExam(inspectedExam.id)}
                      className="w-full flex items-center gap-2.5 px-3.5 py-2.5 hover:bg-red-50 text-red-600 font-semibold text-sm rounded-xl transition"
                    >
                      <Trash2 className="w-4 h-4" /> Xóa đề này
                    </button>
                  </div>
                </div>

                <div className="lg:col-span-8 bg-white rounded-2xl border border-slate-200 p-6 space-y-4 shadow-sm">
                  <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                    <h3 className="font-bold text-slate-900">Nội dung đề & Đáp án ({inspectedExam.questions?.length || 0} câu)</h3>
                    <button
                      type="button"
                      onClick={() => openEditExistingExam(inspectedExam)}
                      className="text-xs font-bold text-blue-600 hover:underline flex items-center gap-1"
                    >
                      <Edit3 className="w-3.5 h-3.5" /> Mở trình chỉnh sửa
                    </button>
                  </div>

                  <div className="space-y-4 max-h-[70vh] overflow-y-auto pr-1">
                    {(inspectedExam.questions || []).map((q, idx) => (
                      <div key={q.id} className="p-4 bg-slate-50 rounded-xl border border-slate-200 space-y-2 text-sm">
                        <div className="font-bold text-blue-700">
                          Câu {idx + 1} ({q.points} điểm): <span className="text-slate-900 font-medium" dangerouslySetInnerHTML={{ __html: q.prompt }} />
                        </div>
                        {q.type === 'mcq' && (
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 pl-3">
                            {q.options.map((opt, oIdx) => (
                              <div key={oIdx} className={`px-2.5 py-1 rounded-lg text-xs ${String(oIdx) === String(q.answer) ? 'bg-emerald-100 text-emerald-900 font-bold' : 'bg-white text-slate-700'}`}>
                                {String.fromCharCode(65 + oIdx)}. <span dangerouslySetInnerHTML={{ __html: opt }} />
                              </div>
                            ))}
                          </div>
                        )}
                        {q.type === 'error_correction' && (
                          <div className="text-xs text-emerald-700 font-bold pl-3">
                            Đáp án: Từ sai "{q.answer}" → Sửa thành "{q.correctionText}"
                          </div>
                        )}
                        {(q.type === 'word_bank' || q.type === 'short' || q.type === 'essay') && (
                          <div className="text-xs text-emerald-700 font-bold pl-3">
                            Đáp án: {q.prefixText ? `${q.prefixText} ` : ''}{q.answer}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* TAB: TẠO / CHỈNH SỬA ĐỀ KIỂM TRA (CÓ DẤU + CHÈN XEN GIỮA, ĐỔI LOẠI CÂU, NÚT U GẠCH CHÂN) */}
          {activeTab === 'create_exam' && (
            <div className="max-w-5xl space-y-6">
              <div className="bg-white rounded-2xl border border-slate-200 p-6 space-y-4">
                <div className="flex items-center justify-between">
                  <h2 className="text-lg font-bold text-slate-900">
                    {editingExamId ? 'Chỉnh sửa đề kiểm tra' : '1. Thông tin chung & Thư mục lưu đề'}
                  </h2>
                  {editingExamId && (
                    <button
                      type="button"
                      onClick={() => { setEditingExamId(''); setActiveTab('exams'); }}
                      className="text-xs font-bold text-slate-500 hover:text-slate-800"
                    >
                      Hủy chỉnh sửa
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
                  <input
                    type="text"
                    value={examTitle}
                    onChange={e => setExamTitle(e.target.value)}
                    placeholder="Tên đề kiểm tra (AI có thể tự điền)..."
                    className="md:col-span-5 px-3.5 py-2 border border-slate-300 rounded-xl outline-none focus:ring-2 focus:ring-blue-500"
                  />
                  <select
                    value={examFolderId}
                    onChange={e => setExamFolderId(e.target.value)}
                    className="md:col-span-3 px-3 py-2 border border-slate-300 rounded-xl outline-none bg-amber-50/50 font-medium text-sm"
                    title="Chọn thư mục lưu đề"
                  >
                    <option value={DEFAULT_FOLDER_ID}>📁 Đề chung (Mặc định)</option>
                    {wsFolders.map(f => (
                      <option key={f.id} value={f.id}>📁 {f.name}</option>
                    ))}
                  </select>
                  <input
                    type="text"
                    value={examSubject}
                    onChange={e => setExamSubject(e.target.value)}
                    placeholder="Môn học"
                    className="md:col-span-2 px-3 py-2 border border-slate-300 rounded-xl outline-none"
                  />
                  <div className="md:col-span-2 flex gap-1.5">
                    <input
                      type="number"
                      value={examDuration}
                      onChange={e => setExamDuration(e.target.value)}
                      className="w-1/2 px-2.5 py-2 border border-slate-300 rounded-xl outline-none"
                      title="Thời gian (phút)"
                    />
                    <input
                      type="number"
                      value={examTotalScore}
                      onChange={e => {
                        setExamTotalScore(e.target.value);
                        setQuestions(recalcScores(questions, Number(e.target.value) || 10));
                      }}
                      className="w-1/2 px-2.5 py-2 border border-slate-300 rounded-xl outline-none"
                      title="Thang điểm"
                    />
                  </div>
                </div>
              </div>

              {/* Nhập đề bằng AI */}
              <div className="bg-white rounded-2xl border border-slate-200 p-6 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
                  <h2 className="text-lg font-bold text-slate-900 flex items-center gap-2">
                    <Sparkles className="w-5 h-5 text-blue-600" /> 2. Nhập đề tự động bằng Gemini AI
                  </h2>
                  <div className="flex gap-1.5 bg-slate-100 p-1 rounded-xl">
                    <button
                      type="button"
                      onClick={() => setCreateMode('ai_file')}
                      className={`px-3 py-1.5 rounded-lg text-xs font-bold transition ${createMode === 'ai_file' ? 'bg-white text-blue-600 shadow-sm' : 'text-slate-600'}`}
                    >
                      Từ File Word / PDF / Ảnh
                    </button>
                    <button
                      type="button"
                      onClick={() => setCreateMode('ai_prompt')}
                      className={`px-3 py-1.5 rounded-lg text-xs font-bold transition ${createMode === 'ai_prompt' ? 'bg-white text-blue-600 shadow-sm' : 'text-slate-600'}`}
                    >
                      AI tự soạn theo chủ đề
                    </button>
                    <button
                      type="button"
                      onClick={() => setCreateMode('manual')}
                      className={`px-3 py-1.5 rounded-lg text-xs font-bold transition ${createMode === 'manual' ? 'bg-white text-blue-600 shadow-sm' : 'text-slate-600'}`}
                    >
                      Soạn / Sửa thủ công
                    </button>
                  </div>
                </div>

                {createMode === 'ai_file' && (
                  <div className="space-y-4">
                    <div className="border-2 border-dashed border-blue-300 bg-blue-50/40 rounded-2xl p-6 text-center space-y-3">
                      <FileUp className="w-10 h-10 text-blue-600 mx-auto" />
                      <div>
                        <p className="text-sm font-bold text-slate-800">
                          Tải lên đề thi file Word (.docx), PDF hoặc Ảnh chụp đề thi
                        </p>
                        <p className="text-xs text-slate-500 mt-1">
                          Tự động giữ gạch chân phát âm, tách đoạn văn đọc hiểu, tìm & sửa lỗi sai (không A/B/C), chia từ, viết lại câu
                        </p>
                      </div>
                      <label className="inline-flex items-center gap-2 px-4 py-2 bg-white border border-blue-300 text-blue-700 font-semibold text-sm rounded-xl cursor-pointer hover:bg-blue-50 shadow-sm">
                        <Upload className="w-4 h-4" />
                        <span>{uploadedFile ? uploadedFile.name : 'Chọn tệp Word / PDF / Ảnh...'}</span>
                        <input
                          type="file"
                          accept=".docx,.pdf,.txt,image/*"
                          className="hidden"
                          onChange={e => {
                            if (e.target.files?.[0]) {
                              setUploadedFile(e.target.files[0]);
                              setAiErrorMsg('');
                            }
                          }}
                        />
                      </label>
                      {uploadedFile && (
                        <div className="text-xs text-emerald-700 font-semibold">
                          Đã chọn tệp: {uploadedFile.name} ({(uploadedFile.size / 1024).toFixed(1)} KB)
                        </div>
                      )}
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-slate-600 mb-1">
                        Hoặc dán trực tiếp nội dung đề thi vào đây:
                      </label>
                      <textarea
                        rows={3}
                        value={rawPasteText}
                        onChange={e => setRawPasteText(e.target.value)}
                        placeholder="Dán nội dung đề thi..."
                        className="w-full px-3.5 py-2.5 border border-slate-300 rounded-xl text-sm outline-none focus:ring-2 focus:ring-blue-500"
                      />
                    </div>

                    <button
                      type="button"
                      disabled={aiProcessing}
                      onClick={() => callGeminiExtractOrGenerate({ mode: 'file' })}
                      className="px-5 py-2.5 bg-blue-600 hover:bg-blue-700 text-white font-bold text-sm rounded-xl flex items-center gap-2 shadow-sm disabled:opacity-50"
                    >
                      <Wand2 className="w-4 h-4" />
                      {aiProcessing ? aiStatusText : 'Phân tích & Chuyển thành đề online'}
                    </button>
                  </div>
                )}

                {createMode === 'ai_prompt' && (
                  <div className="space-y-3">
                    <div className="flex flex-col md:flex-row gap-3">
                      <input
                        type="text"
                        value={aiPrompt}
                        onChange={e => setAiPrompt(e.target.value)}
                        placeholder="Nhập yêu cầu tạo đề..."
                        className="flex-1 px-3.5 py-2.5 border border-slate-300 rounded-xl text-sm outline-none focus:ring-2 focus:ring-blue-500"
                      />
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-semibold text-slate-600">Số câu:</span>
                        <input
                          type="number"
                          min={1}
                          max={50}
                          value={aiNumQuestions}
                          onChange={e => setAiNumQuestions(Number(e.target.value) || 10)}
                          className="w-20 px-3 py-2.5 border border-slate-300 rounded-xl text-sm outline-none"
                        />
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={aiProcessing}
                      onClick={() => callGeminiExtractOrGenerate({ mode: 'prompt' })}
                      className="px-5 py-2.5 bg-blue-600 hover:bg-blue-700 text-white font-bold text-sm rounded-xl flex items-center gap-2 shadow-sm disabled:opacity-50"
                    >
                      <Sparkles className="w-4 h-4" />
                      {aiProcessing ? aiStatusText : 'AI tạo bộ câu hỏi ngay'}
                    </button>
                  </div>
                )}

                {aiErrorMsg && (
                  <div className="p-3 bg-red-50 border border-red-200 rounded-xl text-sm text-red-700">
                    {aiErrorMsg}
                  </div>
                )}

                {aiPreviewList.length > 0 && (
                  <div className="mt-4 p-4 bg-emerald-50/70 border border-emerald-200 rounded-2xl space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <h3 className="font-bold text-emerald-900">
                          AI đã nhận diện {aiPreviewList.length} câu hỏi
                        </h3>
                        <p className="text-xs text-emerald-700">Bấm duyệt để đưa toàn bộ vào danh sách chỉnh sửa bên dưới.</p>
                      </div>
                      <button
                        type="button"
                        onClick={handleApproveAiQuestions}
                        className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-bold rounded-xl flex items-center gap-1.5 shadow-sm"
                      >
                        <Check className="w-4 h-4" /> Duyệt & Thêm {aiPreviewList.filter(q => q.selected).length} câu vào đề
                      </button>
                    </div>

                    <div className="max-h-96 overflow-y-auto space-y-3 pr-1">
                      {aiPreviewList.map((q, idx) => (
                        <div key={q.id} className="bg-white p-4 rounded-xl border border-emerald-200 space-y-2 text-sm">
                          <div className="flex items-start gap-2.5">
                            <input
                              type="checkbox"
                              checked={q.selected}
                              onChange={() => {
                                const copy = [...aiPreviewList];
                                copy[idx].selected = !copy[idx].selected;
                                setAiPreviewList(copy);
                              }}
                              className="mt-1 w-4 h-4 text-emerald-600"
                            />
                            <div className="flex-1 space-y-1">
                              <div className="text-xs font-bold text-blue-600">[{QUESTION_TYPE_LABELS[q.type] || q.type}]</div>
                              <div className="font-bold text-slate-900" dangerouslySetInnerHTML={{ __html: `Câu ${idx + 1}: ${q.prompt}` }} />
                              <div className="text-xs text-emerald-700 font-semibold">
                                Đáp án: {q.type === 'mcq' ? `${String.fromCharCode(65 + Number(q.answer))}. ${q.options[Number(q.answer)] || ''}` : q.type === 'error_correction' ? `${q.answer} → ${q.correctionText}` : q.answer}
                              </div>
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              {/* DANH SÁCH CÂU HỎI VỚI NÚT + CHÈN XEN GIỮA, CHUYỂN ĐỔI LOẠI CÂU, NÚT GẠCH CHÂN */}
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="text-lg font-bold text-slate-900">
                    3. Danh sách câu hỏi của đề ({questions.length} câu)
                  </h2>
                  <span className="text-xs text-slate-500">
                    Mẹo: Bôi đen từ rồi bấm nút <strong>U (Gạch chân)</strong> hoặc gõ <code>&lt;u&gt;từ&lt;/u&gt;</code>
                  </span>
                </div>

                {/* Nút + chèn ở đầu danh sách */}
                <div className="flex flex-col items-center">
                  <button
                    type="button"
                    onClick={() => setInsertPickerAt(insertPickerAt === 0 ? null : 0)}
                    className="px-3 py-1 bg-white hover:bg-blue-50 border border-dashed border-blue-300 text-blue-600 rounded-full text-xs font-bold flex items-center gap-1 shadow-sm transition"
                  >
                    <Plus className="w-3.5 h-3.5" /> Thêm câu vào đầu đề
                  </button>
                  {insertPickerAt === 0 && (
                    <div className="mt-2 p-2 bg-white border border-blue-200 rounded-2xl shadow-md flex flex-wrap items-center justify-center gap-1.5">
                      {Object.entries(QUESTION_TYPE_LABELS).map(([tKey, tLabel]) => (
                        <button
                          key={tKey}
                          type="button"
                          onClick={() => insertQuestionAt(0, tKey)}
                          className="px-3 py-1.5 bg-blue-50 hover:bg-blue-600 text-blue-700 hover:text-white text-xs font-bold rounded-xl transition"
                        >
                          + {tLabel}
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                {questions.map((q, idx) => (
                  <React.Fragment key={q.id}>
                    <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3 shadow-sm">
                      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-2.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-bold text-blue-600 text-sm">
                            Câu {idx + 1} — {q.points} điểm
                          </span>
                          {/* Hộp chuyển đổi qua lại giữa các loại câu hỏi */}
                          <select
                            value={q.type}
                            onChange={e => handleChangeQuestionType(idx, e.target.value)}
                            className="px-2.5 py-1 bg-slate-100 border border-slate-300 rounded-lg text-xs font-bold text-slate-800 outline-none focus:ring-2 focus:ring-blue-500"
                            title="Chuyển đổi dạng câu hỏi"
                          >
                            {Object.entries(QUESTION_TYPE_LABELS).map(([tKey, tLabel]) => (
                              <option key={tKey} value={tKey}>{tLabel}</option>
                            ))}
                          </select>
                        </div>

                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => applyUnderlineSelection(idx)}
                            title="Bôi đen từ trong ô bên dưới rồi bấm nút này để gạch chân"
                            className="px-2.5 py-1 bg-amber-50 hover:bg-amber-100 border border-amber-300 text-amber-800 rounded-lg text-xs font-bold flex items-center gap-1"
                          >
                            <Underline className="w-3.5 h-3.5" /> Gạch chân từ bôi đen
                          </button>
                          {(q.prompt || '').includes('<u>') && (
                            <button
                              type="button"
                              onClick={() => clearUnderlineInPrompt(idx)}
                              className="px-2 py-1 bg-slate-100 hover:bg-slate-200 text-slate-600 rounded-lg text-xs"
                            >
                              Bỏ gạch chân
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => setQuestions(recalcScores(questions.filter((_, i) => i !== idx), Number(examTotalScore) || 10))}
                            className="p-1.5 text-red-500 hover:bg-red-50 rounded-lg"
                            title="Xóa câu này"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>

                      {q.passage !== undefined && (q.passage || q.type === 'short') && (
                        <div>
                          <label className="block text-xs font-semibold text-slate-500 mb-1">Đoạn văn / Hộp từ gợi ý phía trên câu (nếu có):</label>
                          <textarea
                            rows={q.passage ? 3 : 1}
                            value={q.passage}
                            onChange={e => {
                              const copy = [...questions];
                              copy[idx].passage = e.target.value;
                              setQuestions(copy);
                            }}
                            placeholder="Để trống nếu câu này không có đoạn văn chung..."
                            className="w-full px-3 py-1.5 bg-blue-50/40 border border-blue-200 rounded-xl text-xs outline-none"
                          />
                        </div>
                      )}

                      <div>
                        <textarea
                          ref={el => { promptRefs.current[idx] = el; }}
                          rows={2}
                          value={q.prompt}
                          onChange={e => {
                            const copy = [...questions];
                            copy[idx].prompt = e.target.value;
                            setQuestions(copy);
                          }}
                          onKeyDown={e => {
                            if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'u') {
                              e.preventDefault();
                              applyUnderlineSelection(idx);
                            }
                          }}
                          placeholder="Nhập nội dung câu hỏi (bôi đen từ rồi bấm nút Gạch chân từ bôi đen ở trên)..."
                          className="w-full px-3 py-2 border border-slate-300 rounded-xl text-sm outline-none focus:ring-2 focus:ring-blue-500"
                        />
                        {(q.prompt || '').includes('<u>') && (
                          <div className="mt-1.5 px-3 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-700">
                            <span className="text-slate-400 mr-1.5">Hiển thị thực tế:</span>
                            <span dangerouslySetInnerHTML={{ __html: q.prompt }} />
                          </div>
                        )}
                      </div>

                      {q.type === 'mcq' && (
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                          {q.options.map((opt, oIdx) => (
                            <div key={oIdx} className="flex items-center gap-2">
                              <input
                                type="radio"
                                name={`ans_${q.id}`}
                                checked={String(q.answer) === String(oIdx)}
                                onChange={() => {
                                  const copy = [...questions];
                                  copy[idx].answer = String(oIdx);
                                  setQuestions(copy);
                                }}
                              />
                              <span className="text-xs font-bold text-slate-500">{String.fromCharCode(65 + oIdx)}.</span>
                              <input
                                type="text"
                                value={opt}
                                onChange={e => {
                                  const copy = [...questions];
                                  copy[idx].options[oIdx] = e.target.value;
                                  setQuestions(copy);
                                }}
                                className={`flex-1 px-3 py-1.5 border rounded-lg text-sm outline-none ${String(q.answer) === String(oIdx) ? 'border-emerald-500 bg-emerald-50/40 font-medium' : 'border-slate-200'}`}
                              />
                            </div>
                          ))}
                        </div>
                      )}

                      {q.type === 'error_correction' && (
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                          <input
                            type="text"
                            value={q.answer}
                            onChange={e => {
                              const copy = [...questions];
                              copy[idx].answer = e.target.value;
                              setQuestions(copy);
                            }}
                            placeholder="Từ/cụm từ gạch chân bị sai (VD: on)"
                            className="px-3 py-1.5 border border-red-200 bg-red-50/30 rounded-lg text-sm outline-none"
                          />
                          <input
                            type="text"
                            value={q.correctionText || ''}
                            onChange={e => {
                              const copy = [...questions];
                              copy[idx].correctionText = e.target.value;
                              setQuestions(copy);
                            }}
                            placeholder="Từ sửa đúng (VD: in)"
                            className="px-3 py-1.5 border border-emerald-200 bg-emerald-50/30 rounded-lg text-sm outline-none"
                          />
                        </div>
                      )}

                      {(q.type === 'short' || q.type === 'word_bank' || q.type === 'essay') && (
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                          {q.type !== 'essay' && (
                            <input
                              type="text"
                              value={q.prefixText || ''}
                              onChange={e => {
                                const copy = [...questions];
                                copy[idx].prefixText = e.target.value;
                                setQuestions(copy);
                              }}
                              placeholder="Đầu câu gợi ý sẵn nếu có (VD: -> There )"
                              className="px-3 py-1.5 border border-slate-200 rounded-lg text-sm outline-none"
                            />
                          )}
                          <input
                            type="text"
                            value={q.answer}
                            onChange={e => {
                              const copy = [...questions];
                              copy[idx].answer = e.target.value;
                              setQuestions(copy);
                            }}
                            placeholder="Đáp án đúng (nhiều đáp án ngăn cách bởi dấu |)..."
                            className="flex-1 px-3 py-1.5 border border-slate-200 rounded-lg text-sm outline-none"
                          />
                        </div>
                      )}
                    </div>

                    {/* NÚT DẤU + CHÈN CÂU XEN GIỮA NGAY SAU CÂU NÀY */}
                    <div className="flex flex-col items-center">
                      <button
                        type="button"
                        onClick={() => setInsertPickerAt(insertPickerAt === idx + 1 ? null : idx + 1)}
                        className="px-3 py-1 bg-white hover:bg-blue-50 border border-dashed border-slate-300 hover:border-blue-400 text-slate-500 hover:text-blue-600 rounded-full text-xs font-bold flex items-center gap-1 transition"
                      >
                        <Plus className="w-3.5 h-3.5" /> Chèn câu mới sau Câu {idx + 1}
                      </button>

                      {insertPickerAt === idx + 1 && (
                        <div className="mt-2 p-2.5 bg-white border border-blue-200 rounded-2xl shadow-lg flex flex-wrap items-center justify-center gap-1.5">
                          {Object.entries(QUESTION_TYPE_LABELS).map(([tKey, tLabel]) => (
                            <button
                              key={tKey}
                              type="button"
                              onClick={() => insertQuestionAt(idx + 1, tKey)}
                              className="px-3 py-1.5 bg-blue-50 hover:bg-blue-600 text-blue-700 hover:text-white text-xs font-bold rounded-xl transition"
                            >
                              + {tLabel}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  </React.Fragment>
                ))}

                {questions.length > 0 && (
                  <div className="pt-2">
                    <button
                      type="button"
                      onClick={handleSaveExam}
                      className="px-6 py-3 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-xl shadow-sm"
                    >
                      {editingExamId ? 'Lưu cập nhật đề thi' : `Lưu đề vào kho (${questions.length} câu — ${examTotalScore} điểm)`}
                    </button>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* TAB: GIAO BÀI & QUẢN LÝ KẾT QUẢ TÍCH HỢP */}
          {activeTab === 'assign' && (
            <div className="space-y-6">
              <div className="max-w-2xl bg-white rounded-2xl border border-slate-200 p-6 space-y-4">
                <h2 className="text-lg font-bold text-slate-900">Tạo đợt giao bài & Lấy link gửi học sinh</h2>
                <form onSubmit={handleAssignExam} className="space-y-4">
                  <div>
                    <label className="block text-sm font-medium text-slate-700 mb-1">Chọn đề từ Kho đề</label>
                    <select value={assignExamId} onChange={e => setAssignExamId(e.target.value)} required className="w-full px-3.5 py-2.5 border border-slate-300 rounded-xl outline-none">
                      <option value="">-- Chọn đề kiểm tra --</option>
                      {wsExams.map(ex => <option key={ex.id} value={ex.id}>{ex.title} ({ex.subject})</option>)}
                    </select>
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-slate-700 mb-1">Đối tượng / Lớp nhận bài</label>
                    <select value={assignClassId} onChange={e => setAssignClassId(e.target.value)} className="w-full px-3.5 py-2.5 border border-slate-300 rounded-xl outline-none">
                      <option value="">Tất cả học sinh có Mã HS & Link</option>
                      {wsClasses.map(c => <option key={c.id} value={c.id}>Lớp: {c.name}</option>)}
                    </select>
                  </div>
                  <button type="submit" className="px-5 py-2.5 bg-blue-600 text-white font-bold rounded-xl hover:bg-blue-700 flex items-center gap-2">
                    <Link2 className="w-4 h-4" /> Xuất bản & Tạo link thi ngay
                  </button>
                </form>
              </div>

              <div className="bg-white rounded-2xl border border-slate-200 p-6 space-y-4">
                <h3 className="font-bold text-slate-900">Các đợt bài thi đã xuất bản ({wsAssignments.length})</h3>
                {wsAssignments.length === 0 ? (
                  <p className="text-sm text-slate-500">Chưa có đợt giao bài nào.</p>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {wsAssignments.map(a => {
                      const subCount = wsSubmissions.filter(s => s.assignmentId === a.id).length;
                      return (
                        <div key={a.id} className="p-4 border border-slate-200 rounded-2xl flex flex-col justify-between gap-3 hover:border-blue-400 transition">
                          <div>
                            <div className="font-bold text-slate-900 text-base">{a.examTitle}</div>
                            <div className="text-xs text-slate-500 mt-1">
                              Lớp: {a.className} • {a.duration} phút • Đã nộp: <strong className="text-blue-600">{subCount} bài</strong>
                            </div>
                          </div>
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => copyShareUrl(a.shareCode || a.id)}
                              className="px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold rounded-xl flex items-center gap-1.5"
                            >
                              <Copy className="w-3.5 h-3.5" />
                              {copiedLinkMsg === (a.shareCode || a.id) ? 'Đã copy link!' : 'Copy link thi'}
                            </button>
                            <button
                              type="button"
                              onClick={() => { setSelectedAssignmentId(a.id); setActiveTab('assign_detail'); }}
                              className="flex-1 py-1.5 bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold rounded-xl"
                            >
                              Quản lý & Chấm điểm ({subCount})
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* MÀN HÌNH CHI TIẾT ĐỢT THI & BẢNG ĐIỂM HỌC SINH */}
          {activeTab === 'assign_detail' && activeAssignment && (() => {
            const assignSubs = wsSubmissions.filter(s => s.assignmentId === activeAssignment.id);
            const filteredSubs = assignSubs.filter(s => {
              const matchQ = !subSearchQuery.trim()
                || s.studentName.toLowerCase().includes(subSearchQuery.trim().toLowerCase())
                || (s.studentCode || '').toLowerCase().includes(subSearchQuery.trim().toLowerCase());
              const matchStatus = subStatusFilter === 'all' || s.status === subStatusFilter;
              return matchQ && matchStatus;
            });
            const shareUrl = `${window.location.origin}/?exam=${activeAssignment.shareCode || activeAssignment.id}`;

            return (
              <div className="space-y-4">
                <button
                  type="button"
                  onClick={() => setActiveTab('assign')}
                  className="flex items-center gap-1.5 text-sm font-bold text-slate-600 hover:text-blue-600"
                >
                  <ArrowLeft className="w-4 h-4" /> Danh sách đợt giao bài
                </button>

                <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
                  <div className="lg:col-span-4 bg-white rounded-2xl border border-slate-200 p-5 space-y-4 shadow-sm">
                    <div className="space-y-2 border-b border-slate-100 pb-4">
                      <h2 className="text-lg font-bold text-slate-900">{activeAssignment.examTitle}</h2>
                      <button
                        type="button"
                        onClick={() => copyShareUrl(activeAssignment.shareCode || activeAssignment.id)}
                        className="px-3.5 py-2 bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold rounded-xl flex items-center gap-1.5 shadow-sm"
                      >
                        <Copy className="w-3.5 h-3.5" />
                        {copiedLinkMsg === (activeAssignment.shareCode || activeAssignment.id) ? 'Đã sao chép đường link!' : 'Copy link gửi học sinh'}
                      </button>
                      <div className="p-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-mono text-slate-600 break-all">
                        {shareUrl}
                      </div>
                    </div>

                    <div className="text-xs text-slate-600 space-y-2">
                      <div>• Đối tượng: <strong>{activeAssignment.className}</strong></div>
                      <div>• Người tạo: <strong>{activeAssignment.createdBy || currentUser.name}</strong></div>
                      <div>• Số lượt đã nộp: <strong>{assignSubs.length} bài</strong></div>
                      <div>• Thời gian làm bài: <strong>{activeAssignment.duration} phút</strong></div>
                    </div>

                    <div className="pt-2 border-t border-slate-100">
                      <button
                        type="button"
                        onClick={async () => {
                          await deleteDoc(doc(db, 'artifacts', appId, 'public', 'data', 'assignments', activeAssignment.id));
                          setActiveTab('assign');
                        }}
                        className="w-full flex items-center gap-2 px-3 py-2 text-red-600 hover:bg-red-50 rounded-xl text-xs font-bold"
                      >
                        <Trash2 className="w-4 h-4" /> Xóa đợt giao bài này
                      </button>
                    </div>
                  </div>

                  <div className="lg:col-span-8 bg-white rounded-2xl border border-slate-200 p-5 space-y-4 shadow-sm">
                    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3">
                      <div className="font-bold text-slate-900">
                        Danh sách đã thi ({filteredSubs.length}/{assignSubs.length})
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <div className="relative">
                          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
                          <input
                            type="text"
                            value={subSearchQuery}
                            onChange={e => setSubSearchQuery(e.target.value)}
                            placeholder="Tìm Tên hoặc Mã HS..."
                            className="pl-9 pr-3 py-1.5 border border-slate-200 rounded-xl text-xs outline-none"
                          />
                        </div>
                        <select
                          value={subStatusFilter}
                          onChange={e => setSubStatusFilter(e.target.value)}
                          className="px-3 py-1.5 border border-slate-200 rounded-xl text-xs font-semibold outline-none"
                        >
                          <option value="all">Tất cả trạng thái</option>
                          <option value="pending_grading">Chưa chấm tự luận</option>
                          <option value="graded">Đã chấm xong</option>
                        </select>
                      </div>
                    </div>

                    {filteredSubs.length === 0 ? (
                      <div className="text-center py-14 space-y-3">
                        <p className="text-sm text-slate-500">Chưa có dữ liệu nộp bài. Hãy bấm "Copy link gửi học sinh" để gửi cho lớp.</p>
                        <button
                          type="button"
                          onClick={() => copyShareUrl(activeAssignment.shareCode || activeAssignment.id)}
                          className="px-4 py-2 bg-blue-50 text-blue-700 font-bold text-xs rounded-xl border border-blue-200"
                        >
                          Copy link đề thi
                        </button>
                      </div>
                    ) : (
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        {filteredSubs.map(sub => {
                          const m = Math.floor((sub.durationSeconds || 0) / 60);
                          const s = (sub.durationSeconds || 0) % 60;
                          return (
                            <div key={sub.id} className="p-4 rounded-2xl border border-slate-200 bg-slate-50/40 space-y-3">
                              <div className="flex items-center gap-3">
                                <div className="w-11 h-11 rounded-full bg-slate-200 text-slate-700 font-bold flex items-center justify-center text-base">
                                  {sub.studentName.charAt(0).toUpperCase()}
                                </div>
                                <div>
                                  <div className="font-bold text-slate-900">{sub.studentName}</div>
                                  <div className="text-sm font-bold text-blue-600">
                                    Điểm: {sub.status === 'pending_grading' ? `${sub.autoScore}` : `${sub.finalScore}`}
                                  </div>
                                  {sub.status === 'pending_grading' ? (
                                    <div className="text-xs font-bold text-amber-600">Chưa chấm tự luận</div>
                                  ) : (
                                    <div className="text-xs font-bold text-emerald-600">Đã chấm hoàn tất</div>
                                  )}
                                </div>
                              </div>

                              <div className="text-xs text-slate-600 space-y-1 border-t border-slate-200/70 pt-2.5">
                                <div className="flex justify-between">
                                  <span>Mã học sinh:</span>
                                  <strong className="font-mono">{sub.studentCode}</strong>
                                </div>
                                <div className="flex justify-between">
                                  <span>Thời gian làm bài:</span>
                                  <strong>{m} phút {s} giây</strong>
                                </div>
                                <div className="flex justify-between">
                                  <span>Mã biên nhận:</span>
                                  <strong className="font-mono">{sub.receiptCode}</strong>
                                </div>
                              </div>

                              <button
                                type="button"
                                onClick={() => {
                                  setGradingSubmission(sub);
                                  setManualEssayScores(sub.essayScores || {});
                                  setTeacherComment(sub.teacherComment || '');
                                }}
                                className="w-full py-2 bg-white hover:bg-blue-50 border border-slate-300 text-slate-800 text-xs font-bold rounded-xl flex items-center justify-center gap-1.5"
                              >
                                <Edit3 className="w-3.5 h-3.5 text-blue-600" /> Xem bài làm & Chấm điểm / Nhận xét
                              </button>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            );
          })()}

          {/* MODAL CHẤM TỰ LUẬN & GHI NHẬN XÉT */}
          {gradingSubmission && (() => {
            const targetEx = exams.find(e => e.id === gradingSubmission.examId);
            const qs = targetEx?.questions || [];
            return (
              <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
                <div className="bg-white rounded-2xl max-w-3xl w-full max-h-[90vh] flex flex-col shadow-2xl overflow-hidden">
                  <div className="p-5 border-b border-slate-200 flex items-center justify-between">
                    <div>
                      <h3 className="font-bold text-lg text-slate-900">Bài làm của {gradingSubmission.studentName}</h3>
                      <p className="text-xs text-slate-500">Điểm tự động: <strong>{gradingSubmission.autoScore} điểm</strong></p>
                    </div>
                    <button onClick={() => setGradingSubmission(null)} className="p-2 text-slate-400 hover:text-slate-700"><X className="w-5 h-5" /></button>
                  </div>

                  <div className="flex-1 overflow-y-auto p-5 space-y-4">
                    {qs.map((q, idx) => {
                      const ans = gradingSubmission.answers?.[q.id];
                      return (
                        <div key={q.id} className="p-4 rounded-xl border border-slate-200 space-y-2 text-sm">
                          <div className="font-bold text-slate-900">
                            Câu {idx + 1} ({q.points} điểm): <span className="font-normal" dangerouslySetInnerHTML={{ __html: q.prompt }} />
                          </div>
                          <div className="text-xs bg-slate-50 p-2.5 rounded-lg">
                            <strong>Học sinh trả lời:</strong>{' '}
                            {q.type === 'mcq'
                              ? (ans !== undefined ? `${String.fromCharCode(65 + Number(ans))}. ${q.options[Number(ans)] || ''}` : '(Bỏ trống)')
                              : q.type === 'error_correction'
                              ? `${ans?.choice || '?'} → ${ans?.fix || ''}`
                              : (ans || '(Bỏ trống)')}
                          </div>
                          {q.type === 'essay' && (
                            <div className="flex items-center gap-2 pt-1">
                              <span className="text-xs font-bold text-amber-700">Chấm điểm câu tự luận này (tối đa {q.points}đ):</span>
                              <input
                                type="number"
                                step="0.25"
                                min="0"
                                max={q.points}
                                value={manualEssayScores[q.id] ?? ''}
                                onChange={e => setManualEssayScores(prev => ({ ...prev, [q.id]: e.target.value }))}
                                className="w-24 px-2.5 py-1 border border-amber-300 rounded-lg text-sm font-bold"
                              />
                            </div>
                          )}
                        </div>
                      );
                    })}

                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">Lời phê / Nhận xét của giáo viên:</label>
                      <textarea
                        rows={2}
                        value={teacherComment}
                        onChange={e => setTeacherComment(e.target.value)}
                        placeholder="Nhập lời nhận xét gửi học sinh..."
                        className="w-full px-3.5 py-2 border border-slate-300 rounded-xl text-sm outline-none"
                      />
                    </div>
                  </div>

                  <div className="p-4 border-t border-slate-200 flex justify-end gap-2 bg-slate-50">
                    <button type="button" onClick={() => setGradingSubmission(null)} className="px-4 py-2 border border-slate-300 rounded-xl text-xs font-bold">Đóng</button>
                    <button type="button" onClick={handleSaveManualGrading} className="px-5 py-2 bg-emerald-600 text-white rounded-xl text-xs font-bold hover:bg-emerald-700">
                      Lưu điểm & Hoàn tất chấm
                    </button>
                  </div>
                </div>
              </div>
            );
          })()}

          {/* TAB: QUẢN TRỊ & CẤU HÌNH GEMINI AI */}
          {activeTab === 'admin_panel' && (
            <div className="max-w-2xl bg-white rounded-2xl border border-slate-200 p-6 space-y-5">
              <div className="flex items-center gap-3 border-b border-slate-100 pb-4">
                <ShieldCheck className="w-6 h-6 text-blue-600" />
                <div>
                  <h2 className="text-lg font-bold text-slate-900">Thông tin cá nhân & Cấu hình Gemini AI</h2>
                  <p className="text-xs text-slate-500">Cập nhật tên hiển thị, mật khẩu và khóa API trí tuệ nhân tạo</p>
                </div>
              </div>

              <form onSubmit={handleSaveSystemConfig} className="space-y-5">
                <div className="space-y-3">
                  <h3 className="text-sm font-bold text-slate-800">1. Thông tin cá nhân</h3>
                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">Tên hiển thị của giáo viên / quản trị</label>
                    <input
                      type="text"
                      required
                      value={adminDisplayName}
                      onChange={e => setAdminDisplayName(e.target.value)}
                      className="w-full px-3.5 py-2 border border-slate-300 rounded-xl outline-none focus:ring-2 focus:ring-blue-500"
                    />
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-medium text-slate-600 mb-1">Tên đăng nhập</label>
                      <input
                        type="text"
                        required
                        value={newAdminUser}
                        onChange={e => setNewAdminUser(e.target.value)}
                        className="w-full px-3.5 py-2 border border-slate-300 rounded-xl outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-600 mb-1">Mật khẩu mới (bỏ trống nếu giữ cũ)</label>
                      <input
                        type="password"
                        value={newAdminPass}
                        onChange={e => setNewAdminPass(e.target.value)}
                        placeholder="••••••••"
                        className="w-full px-3.5 py-2 border border-slate-300 rounded-xl outline-none"
                      />
                    </div>
                  </div>
                </div>

                <div className="p-4 bg-blue-50/60 border border-blue-200 rounded-xl space-y-3">
                  <div className="flex items-center justify-between">
                    <label className="text-sm font-bold text-blue-900 flex items-center gap-1.5">
                      <Sparkles className="w-4 h-4 text-blue-600" /> 2. Cấu hình Gemini API Key
                    </label>
                    <a href="https://aistudio.google.com/apikey" target="_blank" rel="noreferrer" className="text-xs text-blue-600 underline font-semibold">
                      Lấy API Key miễn phí
                    </a>
                  </div>
                  <input
                    type="password"
                    value={geminiApiKey}
                    onChange={e => setGeminiApiKey(e.target.value)}
                    placeholder="Dán mã AIzaSy... của bạn vào đây"
                    className="w-full px-3.5 py-2 bg-white border border-blue-200 rounded-xl outline-none text-sm font-mono"
                  />
                  <div>
                    <label className="block text-xs font-semibold text-slate-600 mb-1">Mô hình AI ưu tiên</label>
                    <select
                      value={geminiModel}
                      onChange={e => setGeminiModel(e.target.value)}
                      className="w-full px-3 py-2 bg-white border border-blue-200 rounded-xl text-sm outline-none"
                    >
                      <option value="gemini-3-flash-preview">Gemini 3 Flash (Nhanh, đọc Word/PDF/Ảnh chuẩn xác)</option>
                      <option value="gemini-3.1-pro-preview">Gemini 3.1 Pro (Chuyên sâu cho đề khó)</option>
                      <option value="gemini-3.1-flash-lite-preview">Gemini 3.1 Flash-Lite (Tiết kiệm hạn mức)</option>
                    </select>
                    <input
                      type="text"
                      value={geminiModel}
                      onChange={e => setGeminiModel(e.target.value)}
                      placeholder="Hoặc tự gõ mã mô hình khác..."
                      className="mt-2 w-full px-3 py-1.5 bg-white border border-blue-200 rounded-xl text-xs font-mono outline-none"
                    />
                  </div>
                </div>

                {adminMsg && <p className="text-sm text-emerald-600 font-semibold">{adminMsg}</p>}
                <button type="submit" className="px-5 py-2.5 bg-blue-600 text-white font-semibold rounded-xl hover:bg-blue-700">
                  Lưu thay đổi
                </button>
              </form>
            </div>
          )}

          {/* TAB: ĐƠN VỊ / TRƯỜNG */}
          {activeTab === 'settings' && (
            <div className="max-w-2xl space-y-6">
              <div className="bg-white rounded-2xl border border-slate-200 p-6">
                <h2 className="text-lg font-bold text-slate-900 mb-4">Tạo Trường học / Trung tâm / Lớp độc lập</h2>
                <form onSubmit={handleCreateWorkspace} className="space-y-4">
                  <div>
                    <label className="block text-sm font-medium text-slate-700 mb-1">Tên đơn vị</label>
                    <input
                      type="text"
                      required
                      value={wsName}
                      onChange={e => setWsName(e.target.value)}
                      placeholder="Ví dụ: Trung tâm Anh ngữ Ipro..."
                      className="w-full px-3.5 py-2 border border-slate-300 rounded-xl outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-slate-700 mb-1">Loại hình</label>
                    <select value={wsType} onChange={e => setWsType(e.target.value)} className="w-full px-3.5 py-2 border border-slate-300 rounded-xl outline-none">
                      <option>Trung tâm ngoại ngữ</option>
                      <option>Trường học</option>
                      <option>Trung tâm đào tạo</option>
                      <option>Lớp cá nhân</option>
                    </select>
                  </div>
                  <button type="submit" className="px-5 py-2.5 bg-blue-600 text-white font-semibold rounded-xl hover:bg-blue-700">
                    Tạo đơn vị
                  </button>
                </form>
              </div>

              {workspaces.length > 0 && (
                <div className="bg-white rounded-2xl border border-slate-200 p-6">
                  <h3 className="font-bold text-slate-800 mb-3">Danh sách đơn vị ({workspaces.length})</h3>
                  <div className="space-y-2">
                    {workspaces.map(w => (
                      <div key={w.id} className="p-3 border border-slate-200 rounded-xl flex items-center justify-between">
                        <div>
                          <div className="font-semibold text-slate-900">{w.name}</div>
                          <div className="text-xs text-slate-500">{w.type} • Mã: {w.code}</div>
                        </div>
                        <button
                          onClick={() => setSelectedWorkspaceId(w.id)}
                          className={`px-3 py-1 rounded-lg text-xs font-semibold ${selectedWorkspaceId === w.id ? 'bg-blue-100 text-blue-700' : 'bg-slate-100 text-slate-600'}`}
                        >
                          {selectedWorkspaceId === w.id ? 'Đang chọn' : 'Chuyển sang'}
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* TAB: LỚP HỌC & NHẬP HỌC SINH */}
          {activeTab === 'classes' && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <div className="bg-white rounded-2xl border border-slate-200 p-6 space-y-4">
                <h2 className="text-lg font-bold text-slate-900">1. Tạo lớp học mới</h2>
                <form onSubmit={handleCreateClass} className="space-y-3">
                  <input
                    type="text"
                    required
                    value={className}
                    onChange={e => setClassName(e.target.value)}
                    placeholder="Tên lớp (VD: Lớp 5B, Lớp 6A)..."
                    className="w-full px-3.5 py-2 border border-slate-300 rounded-xl outline-none"
                  />
                  <input
                    type="text"
                    value={classSubject}
                    onChange={e => setClassSubject(e.target.value)}
                    placeholder="Môn học..."
                    className="w-full px-3.5 py-2 border border-slate-300 rounded-xl outline-none"
                  />
                  <button type="submit" disabled={!selectedWorkspaceId} className="px-4 py-2 bg-blue-600 text-white font-semibold rounded-xl disabled:opacity-50">
                    + Tạo lớp
                  </button>
                </form>

                <div className="pt-4 border-t border-slate-100 space-y-2">
                  <h3 className="text-sm font-bold text-slate-700">Danh sách lớp ({wsClasses.length})</h3>
                  {wsClasses.map(c => (
                    <div
                      key={c.id}
                      onClick={() => setSelectedClassId(c.id)}
                      className={`p-3 rounded-xl border cursor-pointer flex justify-between items-center ${selectedClassId === c.id ? 'border-blue-600 bg-blue-50' : 'border-slate-200'}`}
                    >
                      <div>
                        <div className="font-semibold text-slate-900">{c.name}</div>
                        <div className="text-xs text-slate-500">Môn: {c.subject}</div>
                      </div>
                      <span className="text-xs font-semibold text-blue-600">
                        {wsStudents.filter(s => s.classId === c.id).length} HS
                      </span>
                    </div>
                  ))}
                </div>
              </div>

              <div className="bg-white rounded-2xl border border-slate-200 p-6 space-y-4">
                <h2 className="text-lg font-bold text-slate-900">2. Nhập danh sách học sinh (Cấp mã tự động)</h2>
                <form onSubmit={handleBulkAddStudents} className="space-y-3">
                  <select value={selectedClassId} onChange={e => setSelectedClassId(e.target.value)} required className="w-full px-3.5 py-2 border border-slate-300 rounded-xl outline-none">
                    <option value="">-- Chọn lớp để thêm học sinh --</option>
                    {wsClasses.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
                  </select>
                  <textarea
                    rows={4}
                    required
                    value={bulkStudentsText}
                    onChange={e => setBulkStudentsText(e.target.value)}
                    placeholder={"Nhập mỗi học sinh một dòng:\nNguyễn Văn An\nTrần Thị Bình"}
                    className="w-full px-3.5 py-2 border border-slate-300 rounded-xl outline-none"
                  />
                  <button type="submit" className="px-4 py-2 bg-emerald-600 text-white font-semibold rounded-xl">
                    Tạo mã học sinh & Mã kích hoạt
                  </button>
                </form>

                {selectedClassId && (
                  <div className="pt-4 border-t border-slate-100">
                    <h3 className="text-sm font-bold text-slate-700 mb-2">Tài khoản học sinh trong lớp</h3>
                    <div className="max-h-64 overflow-y-auto space-y-2">
                      {wsStudents.filter(s => s.classId === selectedClassId).map(s => (
                        <div key={s.id} className="p-2.5 bg-slate-50 rounded-lg border border-slate-200 flex items-center justify-between text-xs">
                          <div>
                            <div className="font-bold text-slate-800">{s.fullName}</div>
                            <div className="text-slate-500">Mã HS: <strong className="text-blue-600">{s.studentCode}</strong></div>
                          </div>
                          <div>
                            {s.activated ? (
                              <span className="px-2 py-1 bg-emerald-100 text-emerald-700 rounded font-semibold">Đã kích hoạt</span>
                            ) : (
                              <span className="px-2 py-1 bg-amber-100 text-amber-800 rounded font-mono">Mã KH: {s.activationCode}</span>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* TAB: TRANG CHỦ HỌC SINH */}
          {activeTab === 'student_home' && currentUser.role === 'student' && (
            <div className="space-y-4">
              <h2 className="text-lg font-bold text-slate-900">Bài kiểm tra được giao cho lớp của bạn</h2>
              {assignments.filter(a => a.classId === currentUser.classId || a.classId === 'all_students').length === 0 ? (
                <div className="bg-white p-6 rounded-2xl border border-slate-200 text-sm text-slate-500">
                  Hiện chưa có bài kiểm tra nào được giao.
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {assignments.filter(a => a.classId === currentUser.classId || a.classId === 'all_students').map(a => (
                    <div key={a.id} className="bg-white p-5 rounded-2xl border border-slate-200 flex items-center justify-between">
                      <div>
                        <div className="font-bold text-slate-900">{a.examTitle}</div>
                        <div className="text-xs text-slate-500 mt-1">Môn: {a.subject} • Thời gian: {a.duration} phút</div>
                      </div>
                      <button
                        onClick={() => startTakingExam(a, false)}
                        className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold rounded-xl flex items-center gap-1.5"
                      >
                        <Play className="w-4 h-4" /> Làm bài
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* TAB: KẾT QUẢ HỌC SINH */}
          {activeTab === 'student_results' && currentUser.role === 'student' && (
            <div className="bg-white rounded-2xl border border-slate-200 p-6 space-y-4">
              <h2 className="text-lg font-bold text-slate-900">Kết quả bài đã nộp</h2>
              {submissions.filter(s => s.studentId === currentUser.id).length === 0 ? (
                <p className="text-sm text-slate-500">Bạn chưa nộp bài kiểm tra nào.</p>
              ) : (
                <div className="space-y-3">
                  {submissions.filter(s => s.studentId === currentUser.id).map(sub => (
                    <div key={sub.id} className="p-4 border border-slate-200 rounded-xl flex items-center justify-between">
                      <div>
                        <div className="font-bold text-slate-900">{sub.examTitle}</div>
                        <div className="text-xs text-slate-500">Mã biên nhận: {sub.receiptCode}</div>
                        {sub.teacherComment && (
                          <div className="text-xs text-blue-700 mt-1"><strong>Nhận xét của thầy/cô:</strong> {sub.teacherComment}</div>
                        )}
                      </div>
                      <div className="text-right">
                        <div className="text-xl font-bold text-blue-600">
                          {sub.status === 'pending_grading' ? `${sub.autoScore} đ` : `${sub.finalScore} đ`}
                        </div>
                        <div className="text-xs text-amber-600 font-medium">
                          {sub.status === 'pending_grading' ? 'Điểm tạm tính – Chờ chấm' : 'Điểm chính thức'}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </main>
      </div>
    </div>
  );
}
