import React, { useState, useEffect, useMemo } from 'react';
import {
  LayoutDashboard, Users, BookOpen, PlusCircle, Send, BarChart3,
  Sparkles, Settings, ShieldCheck, LogOut, Menu, X,
  CheckCircle2, Clock, AlertTriangle, FileText, Trash2,
  KeyRound, Building2, UserPlus, Play, Award,
  RefreshCw, Upload, FileUp, Check, Wand2, Eye
} from 'lucide-react';
import {
  collection, doc, getDoc, setDoc, updateDoc,
  onSnapshot, addDoc
} from 'firebase/firestore';
import mammoth from 'mammoth';
import { db, appId, ensureAuth } from './firebase';

// Băm mật khẩu SHA-256
async function sha256(message) {
  const msgBuffer = new TextEncoder().encode(message);
  const hashBuffer = await crypto.subtle.digest('SHA-256', msgBuffer);
  const hashArray = Array.from(new Uint8Array(hashBuffer));
  return hashArray.map(b => b.toString(16).padStart(2, '0')).join('');
}

// Chuyển File sang Base64 để gửi Gemini AI (hỗ trợ PDF, Ảnh)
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

const ADMIN_DOC_REF = () => doc(db, 'artifacts', appId, 'public', 'data', 'system_config', 'admin_credentials');
const WORKSPACES_COL = () => collection(db, 'artifacts', appId, 'public', 'data', 'workspaces');
const CLASSES_COL = () => collection(db, 'artifacts', appId, 'public', 'data', 'classes');
const STUDENTS_COL = () => collection(db, 'artifacts', appId, 'public', 'data', 'students');
const EXAMS_COL = () => collection(db, 'artifacts', appId, 'public', 'data', 'exams');
const ASSIGNMENTS_COL = () => collection(db, 'artifacts', appId, 'public', 'data', 'assignments');
const SUBMISSIONS_COL = () => collection(db, 'artifacts', appId, 'public', 'data', 'submissions');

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

  // Dữ liệu Firestore realtime
  const [workspaces, setWorkspaces] = useState([]);
  const [classes, setClasses] = useState([]);
  const [students, setStudents] = useState([]);
  const [exams, setExams] = useState([]);
  const [assignments, setAssignments] = useState([]);
  const [submissions, setSubmissions] = useState([]);

  // Điều hướng & UI
  const [activeTab, setActiveTab] = useState('dashboard');
  const [selectedWorkspaceId, setSelectedWorkspaceId] = useState('');
  const [sidebarOpen, setSidebarOpen] = useState(false);

  // Cấu hình Admin & Gemini API Key
  const [newAdminUser, setNewAdminUser] = useState('');
  const [newAdminPass, setNewAdminPass] = useState('');
  const [geminiApiKey, setGeminiApiKey] = useState('');
  const [geminiModel, setGeminiModel] = useState('gemini-3-flash-preview');
  const [adminMsg, setAdminMsg] = useState('');

  // State Không gian làm việc
  const [wsName, setWsName] = useState('');
  const [wsType, setWsType] = useState('Trung tâm ngoại ngữ');

  // State Lớp & Học sinh
  const [className, setClassName] = useState('');
  const [classSubject, setClassSubject] = useState('Tiếng Anh');
  const [selectedClassId, setSelectedClassId] = useState('');
  const [bulkStudentsText, setBulkStudentsText] = useState('');

  // State Tạo đề & Nhập đề AI từ Word / PDF / Ảnh / Prompt
  const [examTitle, setExamTitle] = useState('');
  const [examSubject, setExamSubject] = useState('Tiếng Anh');
  const [examDuration, setExamDuration] = useState(45);
  const [examTotalScore, setExamTotalScore] = useState(10);
  const [questions, setQuestions] = useState([]);

  const [createMode, setCreateMode] = useState('ai_file'); // 'ai_file' | 'ai_prompt' | 'manual'
  const [aiPrompt, setAiPrompt] = useState('');
  const [aiNumQuestions, setAiNumQuestions] = useState(10);
  const [uploadedFile, setUploadedFile] = useState(null);
  const [rawPasteText, setRawPasteText] = useState('');
  const [aiProcessing, setAiProcessing] = useState(false);
  const [aiStatusText, setAiStatusText] = useState('');
  const [aiErrorMsg, setAiErrorMsg] = useState('');
  const [aiPreviewList, setAiPreviewList] = useState([]);

  // State Giao bài
  const [assignExamId, setAssignExamId] = useState('');
  const [assignClassId, setAssignClassId] = useState('');
  const [assignMode, setAssignMode] = useState('test');

  // State Học sinh làm bài
  const [takingAssignment, setTakingAssignment] = useState(null);
  const [studentAnswers, setStudentAnswers] = useState({});
  const [flaggedQs, setFlaggedQs] = useState({});
  const [timeLeft, setTimeLeft] = useState(0);
  const [submitModalOpen, setSubmitModalOpen] = useState(false);
  const [receiptCode, setReceiptCode] = useState('');

  // Khởi tạo Auth & đọc cấu hình Admin + Gemini Key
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
          if (d.geminiApiKey) setGeminiApiKey(d.geminiApiKey);
          if (d.geminiModel) setGeminiModel(d.geminiModel);
        }
        setAuthReady(true);

        unsubscribes = [
          onSnapshot(ADMIN_DOC_REF(), snap => {
            if (snap.exists()) {
              const d = snap.data();
              if (d.geminiApiKey !== undefined) setGeminiApiKey(d.geminiApiKey);
              if (d.geminiModel) setGeminiModel(d.geminiModel);
            }
          }),
          onSnapshot(WORKSPACES_COL(), snap => setWorkspaces(snap.docs.map(d => ({ id: d.id, ...d.data() })))),
          onSnapshot(CLASSES_COL(), snap => setClasses(snap.docs.map(d => ({ id: d.id, ...d.data() })))),
          onSnapshot(STUDENTS_COL(), snap => setStudents(snap.docs.map(d => ({ id: d.id, ...d.data() })))),
          onSnapshot(EXAMS_COL(), snap => setExams(snap.docs.map(d => ({ id: d.id, ...d.data() })))),
          onSnapshot(ASSIGNMENTS_COL(), snap => setAssignments(snap.docs.map(d => ({ id: d.id, ...d.data() })))),
          onSnapshot(SUBMISSIONS_COL(), snap => setSubmissions(snap.docs.map(d => ({ id: d.id, ...d.data() }))))
        ];
      } catch (err) {
        console.error(err);
        setInitError('Chưa kết nối được Firebase. Hãy kiểm tra bạn đã bật Firestore Database (Test mode) và Authentication (Anonymous) trên Firebase Console chưa.');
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
    if (!takingAssignment || timeLeft <= 0) return;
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
  }, [takingAssignment, timeLeft]);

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

  // Lưu cấu hình Admin & Gemini API Key
  const handleSaveSystemConfig = async (e) => {
    e.preventDefault();
    setAdminMsg('');
    const updates = {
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
    if (updates.username) {
      setCurrentUser(prev => ({ ...prev, username: updates.username }));
    }
    setNewAdminPass('');
    setAdminMsg('Đã lưu cấu hình Hệ thống & Gemini AI thành công!');
  };

  // Tạo Không gian làm việc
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

  // Tạo Lớp học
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

  // Nhập học sinh hàng loạt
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

  const addQuestion = (type = 'mcq') => {
    const newQ = {
      id: 'q_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6),
      type,
      prompt: '',
      options: type === 'mcq' ? ['', '', '', ''] : [],
      answer: type === 'mcq' ? '0' : '',
      explanation: '',
      points: 1
    };
    setQuestions(recalcScores([...questions, newQ], Number(examTotalScore) || 10));
  };

  // HÀM GỌI GEMINI AI THẬT ĐỂ BÓC TÁCH WORD / PDF / ẢNH / VĂN BẢN HOẶC TẠO ĐỀ MỚI
  const callGeminiExtractOrGenerate = async ({ mode }) => {
    setAiErrorMsg('');
    const activeKey = geminiApiKey.trim() || import.meta.env.VITE_GEMINI_API_KEY || '';
    if (!activeKey) {
      setAiErrorMsg('Chưa có Gemini API Key. Hãy vào mục "Quản trị & API AI" ở menu trái để dán Gemini API Key miễn phí của bạn.');
      return;
    }

    setAiProcessing(true);
    setAiPreviewList([]);

    try {
      const systemInstruction = [
        'Bạn là trợ lý khảo thí giáo dục EduTest AI. Nhiệm vụ của bạn là trích xuất hoặc tạo bộ câu hỏi kiểm tra chuẩn xác và trả về DUY NHẤT một chuỗi JSON hợp lệ (không bọc trong markdown, không thêm lời giải thích ngoài JSON).',
        'Cấu trúc JSON bắt buộc:',
        '{',
        '  "suggestedTitle": "Tên đề gợi ý",',
        '  "questions": [',
        '    {',
        '      "type": "mcq" | "short" | "essay",',
        '      "prompt": "Nội dung câu hỏi đầy đủ (nếu có đoạn văn đọc hiểu chung hãy gộp ngữ cảnh vào đầu câu hoặc giữ nguyên mạch văn)",',
        '      "options": ["Phương án A", "Phương án B", "Phương án C", "Phương án D"],',
        '      "answer": "Với mcq: chỉ số đáp án đúng dạng chuỗi 0, 1, 2, hoặc 3 (nếu đề gốc không có đáp án sẵn, hãy tự giải chính xác để chọn đáp án đúng). Với short: đáp án ngắn chuẩn, nhiều đáp án ngăn cách bởi |. Với essay: gợi ý chấm điểm/rubric.",',
        '      "explanation": "Lời giải thích ngắn gọn vì sao đúng",',
        '      "selected": true',
        '    }',
        '  ]',
        '}',
        'Lưu ý: Với câu trắc nghiệm (mcq), loại bỏ các tiền tố A., B., C., D. ở đầu mỗi chuỗi trong mảng options. Giữ nguyên công thức toán học, ký hiệu hóa học, tiếng Anh hoặc tiếng Việt của đề gốc.'
      ].join('\n');

      const parts = [];

      if (mode === 'file') {
        if (!uploadedFile && !rawPasteText.trim()) {
          setAiErrorMsg('Vui lòng chọn tệp Word (.docx), PDF, Ảnh đề thi hoặc dán nội dung văn bản đề vào ô bên dưới.');
          setAiProcessing(false);
          return;
        }

        if (uploadedFile) {
          const fileName = uploadedFile.name.toLowerCase();
          if (fileName.endsWith('.docx')) {
            setAiStatusText('Đang đọc nội dung tệp Word (.docx)...');
            const arrayBuffer = await uploadedFile.arrayBuffer();
            const result = await mammoth.extractRawText({ arrayBuffer });
            parts.push({
              text: systemInstruction + '\n\nHãy nhận diện toàn bộ câu hỏi, phương án lựa chọn, đáp án (hoặc tự giải đáp án nếu đề chưa đánh dấu) từ nội dung file Word dưới đây:\n\n' + result.value
            });
          } else if (fileName.endsWith('.pdf') || uploadedFile.type.startsWith('image/')) {
            setAiStatusText('Đang tải tệp PDF/Ảnh lên Gemini AI để nhận diện...');
            const base64Data = await fileToBase64(uploadedFile);
            parts.push({ text: systemInstruction + '\n\nHãy đọc toàn bộ tệp đề thi đính kèm, trích xuất chính xác từng câu hỏi, các lựa chọn A/B/C/D và xác định đáp án đúng + lời giải.' });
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
            text: systemInstruction + '\n\nHãy tách toàn bộ câu hỏi, các đáp án A/B/C/D và xác định đáp án đúng từ đoạn văn bản đề thi sau:\n\n' + rawPasteText.trim()
          });
        }
      } else if (mode === 'prompt') {
        if (!aiPrompt.trim()) {
          setAiErrorMsg('Vui lòng nhập chủ đề hoặc ma trận yêu cầu tạo đề.');
          setAiProcessing(false);
          return;
        }
        setAiStatusText(`Gemini AI đang soạn ${aiNumQuestions} câu hỏi theo yêu cầu...`);
        parts.push({
          text: `${systemInstruction}\n\nHãy tạo mới một đề kiểm tra môn ${examSubject} gồm ${aiNumQuestions} câu hỏi theo yêu cầu sau: "${aiPrompt.trim()}". Đảm bảo câu hỏi rõ ràng, chuẩn kiến thức, có đáp án và giải thích chi tiết.`
        });
      }

      const targetModel = geminiModel.trim() || 'gemini-3-flash-preview';
      setAiStatusText(`AI (${targetModel}) đang xử lý dữ liệu và cấu trúc câu hỏi...`);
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
        throw new Error('AI không tìm thấy câu hỏi nào trong tài liệu. Hãy thử tệp rõ nét hơn.');
      }

      if (!examTitle.trim() && parsed.suggestedTitle) {
        setExamTitle(parsed.suggestedTitle);
      }

      const formatted = parsed.questions.map((q, idx) => ({
        id: 'q_ai_' + Date.now() + '_' + idx,
        type: ['mcq', 'short', 'essay'].includes(q.type) ? q.type : 'mcq',
        prompt: q.prompt || '',
        options: q.type === 'mcq' ? (Array.isArray(q.options) && q.options.length >= 2 ? q.options : ['', '', '', '']) : [],
        answer: q.answer !== undefined ? String(q.answer) : (q.type === 'mcq' ? '0' : ''),
        explanation: q.explanation || '',
        selected: true
      }));

      setAiPreviewList(formatted);
    } catch (err) {
      console.error(err);
      setAiErrorMsg('Lỗi xử lý AI: ' + err.message);
    } finally {
      setAiProcessing(false);
      setAiStatusText('');
    }
  };

  // Duyệt và thêm các câu từ AI vào đề chính thức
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

  // Lưu Đề kiểm tra
  const handleSaveExam = async (e) => {
    e.preventDefault();
    if (!examTitle.trim() || questions.length === 0 || !selectedWorkspaceId) return;
    await addDoc(EXAMS_COL(), {
      workspaceId: selectedWorkspaceId,
      title: examTitle.trim(),
      subject: examSubject,
      duration: Number(examDuration) || 45,
      totalScore: Number(examTotalScore) || 10,
      questions,
      createdAt: new Date().toISOString()
    });
    setExamTitle('');
    setQuestions([]);
    setActiveTab('exams');
  };

  // Giao bài kiểm tra
  const handleAssignExam = async (e) => {
    e.preventDefault();
    if (!assignExamId || !assignClassId) return;
    const exam = exams.find(x => x.id === assignExamId);
    const cls = classes.find(x => x.id === assignClassId);
    if (!exam || !cls) return;
    await addDoc(ASSIGNMENTS_COL(), {
      workspaceId: selectedWorkspaceId,
      examId: exam.id,
      examTitle: exam.title,
      subject: exam.subject,
      duration: exam.duration,
      totalScore: exam.totalScore,
      classId: cls.id,
      className: cls.name,
      mode: assignMode,
      createdAt: new Date().toISOString()
    });
    setAssignExamId('');
    setAssignClassId('');
    setActiveTab('dashboard');
  };

  // Học sinh bắt đầu làm bài
  const startTakingExam = (assignment) => {
    const exam = exams.find(e => e.id === assignment.examId);
    if (!exam) return;
    setTakingAssignment({ ...assignment, exam });
    setStudentAnswers({});
    setFlaggedQs({});
    setTimeLeft((assignment.duration || 45) * 60);
    setReceiptCode('');
  };

  // Học sinh nộp bài
  const handleConfirmSubmit = async (autoTimeout = false) => {
    if (!takingAssignment) return;
    const qs = takingAssignment.exam.questions || [];
    let autoScore = 0;
    let hasEssay = false;

    qs.forEach(q => {
      const ans = (studentAnswers[q.id] ?? '').toString().trim();
      if (q.type === 'essay') {
        hasEssay = true;
      } else if (q.type === 'mcq') {
        if (ans === q.answer) autoScore += Number(q.points || 0);
      } else if (q.type === 'short') {
        const validList = (q.answer || '').split('|').map(s => s.trim().toLowerCase());
        if (validList.includes(ans.toLowerCase())) autoScore += Number(q.points || 0);
      }
    });

    const receipt = 'BN-' + Date.now().toString().slice(-6);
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
      autoScore: Number(autoScore.toFixed(2)),
      finalScore: hasEssay ? null : Number(autoScore.toFixed(2)),
      status: hasEssay ? 'pending_grading' : 'graded',
      receiptCode: receipt,
      autoTimeout,
      submittedAt: new Date().toISOString()
    });

    setSubmitModalOpen(false);
    setReceiptCode(receipt);
  };

  const wsClasses = useMemo(() => classes.filter(c => c.workspaceId === selectedWorkspaceId), [classes, selectedWorkspaceId]);
  const wsStudents = useMemo(() => students.filter(s => s.workspaceId === selectedWorkspaceId), [students, selectedWorkspaceId]);
  const wsExams = useMemo(() => exams.filter(e => e.workspaceId === selectedWorkspaceId), [exams, selectedWorkspaceId]);
  const wsSubmissions = useMemo(() => submissions.filter(s => s.workspaceId === selectedWorkspaceId), [submissions, selectedWorkspaceId]);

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
                  Kích hoạt & Vào học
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

  // GIAO DIỆN LÀM BÀI THI CỦA HỌC SINH (ẨN MENU TRÁI, 2 CỘT 75% / 25% STICKY)
  if (currentUser.role === 'student' && takingAssignment) {
    const qs = takingAssignment.exam.questions || [];
    const answeredCount = qs.filter(q => (studentAnswers[q.id] ?? '').toString().trim() !== '').length;
    const mins = Math.floor(timeLeft / 60);
    const secs = timeLeft % 60;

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
              onClick={() => { setTakingAssignment(null); setReceiptCode(''); }}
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
              <div key={q.id} id={`q-card-${idx}`} className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm">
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

                <p className="text-slate-800 font-medium mb-4 whitespace-pre-wrap">{q.prompt}</p>

                {q.type === 'mcq' && (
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
                          <span className="text-slate-800">{opt}</span>
                        </label>
                      );
                    })}
                  </div>
                )}

                {q.type === 'short' && (
                  <input
                    type="text"
                    value={studentAnswers[q.id] || ''}
                    onChange={e => setStudentAnswers(prev => ({ ...prev, [q.id]: e.target.value }))}
                    placeholder="Nhập câu trả lời ngắn..."
                    className="w-full px-3.5 py-2.5 border border-slate-300 rounded-xl focus:ring-2 focus:ring-blue-500 outline-none"
                  />
                )}

                {q.type === 'essay' && (
                  <textarea
                    rows={4}
                    value={studentAnswers[q.id] || ''}
                    onChange={e => setStudentAnswers(prev => ({ ...prev, [q.id]: e.target.value }))}
                    placeholder="Nhập lời giải tự luận chi tiết..."
                    className="w-full px-3.5 py-2.5 border border-slate-300 rounded-xl focus:ring-2 focus:ring-blue-500 outline-none"
                  />
                )}
              </div>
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
                  const hasAns = (studentAnswers[q.id] ?? '').toString().trim() !== '';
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
              Nộp bài
            </button>
          </aside>
        </div>

        {submitModalOpen && (
          <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
            <div className="bg-white rounded-2xl max-w-sm w-full p-6 space-y-4 shadow-xl">
              <h3 className="text-lg font-bold text-slate-900">Xác nhận nộp bài?</h3>
              <p className="text-sm text-slate-600">
                Bạn đã hoàn thành <strong>{answeredCount}/{qs.length}</strong> câu hỏi. Sau khi xác nhận, bài làm sẽ được khóa ngay lập tức.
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
                  Nộp ngay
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
        { id: 'assign', label: 'Giao bài', icon: Send },
        { id: 'results', label: 'Kết quả', icon: BarChart3 },
        { id: 'settings', label: 'Cài đặt đơn vị', icon: Settings },
        { id: 'admin_panel', label: 'Quản trị & API AI', icon: ShieldCheck }
      ];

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
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                onClick={() => { setActiveTab(item.id); setSidebarOpen(false); }}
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
        <header className="bg-white border-b border-slate-200 px-4 lg:px-6 py-3 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <button onClick={() => setSidebarOpen(true)} className="lg:hidden p-2 rounded-lg text-slate-600 hover:bg-slate-100">
              <Menu className="w-5 h-5" />
            </button>

            {currentUser.role !== 'student' && (
              <div className="flex items-center gap-2">
                <Building2 className="w-4 h-4 text-blue-600" />
                <select
                  value={selectedWorkspaceId}
                  onChange={e => setSelectedWorkspaceId(e.target.value)}
                  className="text-sm font-semibold text-slate-800 bg-slate-100 border border-slate-200 rounded-lg px-3 py-1.5 outline-none"
                >
                  {workspaces.length === 0 ? (
                    <option value="">Chưa có trường/trung tâm nào</option>
                  ) : (
                    workspaces.map(w => (
                      <option key={w.id} value={w.id}>{w.name} ({w.type})</option>
                    ))
                  )}
                </select>
              </div>
            )}
          </div>

          <div className="flex items-center gap-3">
            <div className="text-right">
              <div className="text-sm font-bold text-slate-800">{currentUser.name}</div>
              <div className="text-xs text-slate-500">
                {currentUser.role === 'admin' ? `Tài khoản: ${currentUser.username}` : `Mã HS: ${currentUser.studentCode}`}
              </div>
            </div>
            <div className="w-9 h-9 rounded-full bg-blue-600 text-white flex items-center justify-center font-bold text-sm">
              {currentUser.name.charAt(0).toUpperCase()}
            </div>
          </div>
        </header>

        <main className="flex-1 p-4 lg:p-6 space-y-6">
          {/* Cảnh báo nếu chưa gắn Gemini API Key */}
          {currentUser.role !== 'student' && !geminiApiKey && activeTab === 'create_exam' && (
            <div className="bg-amber-50 border border-amber-200 rounded-2xl p-4 flex flex-col md:flex-row items-start md:items-center justify-between gap-3">
              <div className="text-sm text-amber-900">
                <strong>Lưu ý:</strong> Bạn chưa nhập <strong>Gemini API Key</strong> nên tính năng AI đọc file Word/PDF sẽ chưa chạy. Hãy dán API Key miễn phí từ Google AI Studio vào mục Quản trị.
              </div>
              <button
                onClick={() => setActiveTab('admin_panel')}
                className="px-3.5 py-2 bg-amber-600 text-white text-xs font-bold rounded-xl hover:bg-amber-700 shrink-0"
              >
                Nhập Gemini API Key
              </button>
            </div>
          )}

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
                  <div className="text-xs font-medium text-slate-500">Đề kiểm tra</div>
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
                  <button onClick={() => setActiveTab('create_exam')} className="p-4 bg-blue-600 text-white rounded-xl font-semibold text-sm flex items-center gap-2 hover:bg-blue-700 shadow-sm">
                    <Sparkles className="w-5 h-5" /> Tạo đề bằng AI / Word / PDF
                  </button>
                  <button onClick={() => setActiveTab('assign')} className="p-4 bg-white border border-slate-200 text-slate-800 rounded-xl font-semibold text-sm flex items-center gap-2 hover:bg-slate-50">
                    <Send className="w-5 h-5 text-blue-600" /> Giao bài kiểm tra
                  </button>
                  <button onClick={() => setActiveTab('classes')} className="p-4 bg-white border border-slate-200 text-slate-800 rounded-xl font-semibold text-sm flex items-center gap-2 hover:bg-slate-50">
                    <UserPlus className="w-5 h-5 text-emerald-600" /> Tạo lớp & Nhập HS
                  </button>
                  <button onClick={() => setActiveTab('admin_panel')} className="p-4 bg-white border border-slate-200 text-slate-800 rounded-xl font-semibold text-sm flex items-center gap-2 hover:bg-slate-50">
                    <KeyRound className="w-5 h-5 text-amber-600" /> Cấu hình Gemini API & Admin
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* TAB: QUẢN TRỊ & CẤU HÌNH GEMINI AI */}
          {activeTab === 'admin_panel' && (
            <div className="max-w-2xl bg-white rounded-2xl border border-slate-200 p-6 space-y-5">
              <div className="flex items-center gap-3 border-b border-slate-100 pb-4">
                <ShieldCheck className="w-6 h-6 text-blue-600" />
                <div>
                  <h2 className="text-lg font-bold text-slate-900">Quản trị hệ thống & Cấu hình Gemini AI</h2>
                  <p className="text-xs text-slate-500">Quản lý tài khoản Quản trị viên và khóa API trí tuệ nhân tạo</p>
                </div>
              </div>

              <form onSubmit={handleSaveSystemConfig} className="space-y-5">
                <div className="p-4 bg-blue-50/60 border border-blue-200 rounded-xl space-y-3">
                  <div className="flex items-center justify-between">
                    <label className="text-sm font-bold text-blue-900 flex items-center gap-1.5">
                      <Sparkles className="w-4 h-4 text-blue-600" /> Gemini API Key (Dùng để đọc Word/PDF & tạo đề)
                    </label>
                    <a
                      href="https://aistudio.google.com/apikey"
                      target="_blank"
                      rel="noreferrer"
                      className="text-xs text-blue-600 underline font-semibold"
                    >
                      Lấy API Key miễn phí tại Google AI Studio
                    </a>
                  </div>
                  <input
                    type="password"
                    value={geminiApiKey}
                    onChange={e => setGeminiApiKey(e.target.value)}
                    placeholder="Dán mã AIzaSy... của bạn vào đây"
                    className="w-full px-3.5 py-2 bg-white border border-blue-200 rounded-xl outline-none focus:ring-2 focus:ring-blue-500 text-sm font-mono"
                  />
                  <div>
                    <label className="block text-xs font-semibold text-slate-600 mb-1">Mô hình AI ưu tiên</label>
                    <select
                      value={geminiModel}
                      onChange={e => setGeminiModel(e.target.value)}
                      className="w-full px-3 py-2 bg-white border border-blue-200 rounded-xl text-sm outline-none"
                    >
                      <option value="gemini-3-flash-preview">Gemini 3 Flash (Nhanh, đọc Word/PDF/Ảnh chuẩn xác)</option>
                      <option value="gemini-3.1-pro-preview">Gemini 3.1 Pro (Chuyên sâu cho đề khó, Toán/Lý/IELTS)</option>
                      <option value="gemini-3.1-flash-lite-preview">Gemini 3.1 Flash-Lite (Tiết kiệm hạn mức API)</option>
                    </select>
                    <input
                      type="text"
                      value={geminiModel}
                      onChange={e => setGeminiModel(e.target.value)}
                      placeholder="Hoặc tự gõ mã mô hình khác (VD: gemini-3-flash-preview)..."
                      className="mt-2 w-full px-3 py-1.5 bg-white border border-blue-200 rounded-xl text-xs font-mono outline-none"
                    />
                  </div>
                </div>

                <div className="space-y-3 pt-2">
                  <h3 className="text-sm font-bold text-slate-800">Tài khoản Quản trị viên</h3>
                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">Tên đăng nhập Quản trị viên</label>
                    <input
                      type="text"
                      required
                      value={newAdminUser}
                      onChange={e => setNewAdminUser(e.target.value)}
                      className="w-full px-3.5 py-2 border border-slate-300 rounded-xl outline-none focus:ring-2 focus:ring-blue-500"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">Đổi mật khẩu mới (để trống nếu giữ nguyên mật khẩu cũ)</label>
                    <input
                      type="password"
                      value={newAdminPass}
                      onChange={e => setNewAdminPass(e.target.value)}
                      placeholder="Nhập mật khẩu mới nếu muốn đổi..."
                      className="w-full px-3.5 py-2 border border-slate-300 rounded-xl outline-none focus:ring-2 focus:ring-blue-500"
                    />
                  </div>
                </div>

                {adminMsg && <p className="text-sm text-emerald-600 font-semibold">{adminMsg}</p>}
                <button type="submit" className="px-5 py-2.5 bg-blue-600 text-white font-semibold rounded-xl hover:bg-blue-700">
                  Lưu cấu hình hệ thống
                </button>
              </form>
            </div>
          )}

          {/* TAB: TẠO ĐỀ KIỂM TRA (TÍCH HỢP AI WORD / PDF / ẢNH / PROMPT + CHỈNH THỦ CÔNG) */}
          {activeTab === 'create_exam' && (
            <div className="max-w-5xl space-y-6">
              {/* Thông tin chung đề thi */}
              <div className="bg-white rounded-2xl border border-slate-200 p-6 space-y-4">
                <h2 className="text-lg font-bold text-slate-900">1. Thông tin chung đề kiểm tra</h2>
                <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
                  <input
                    type="text"
                    value={examTitle}
                    onChange={e => setExamTitle(e.target.value)}
                    placeholder="Tên đề kiểm tra (AI có thể tự điền)..."
                    className="md:col-span-2 px-3.5 py-2 border border-slate-300 rounded-xl outline-none focus:ring-2 focus:ring-blue-500"
                  />
                  <input
                    type="text"
                    value={examSubject}
                    onChange={e => setExamSubject(e.target.value)}
                    placeholder="Môn học (VD: Tiếng Anh, Toán)"
                    className="px-3.5 py-2 border border-slate-300 rounded-xl outline-none"
                  />
                  <div className="flex gap-2">
                    <input
                      type="number"
                      value={examDuration}
                      onChange={e => setExamDuration(e.target.value)}
                      className="w-1/2 px-3 py-2 border border-slate-300 rounded-xl outline-none"
                      title="Thời gian làm bài (phút)"
                    />
                    <input
                      type="number"
                      value={examTotalScore}
                      onChange={e => {
                        setExamTotalScore(e.target.value);
                        setQuestions(recalcScores(questions, Number(e.target.value) || 10));
                      }}
                      className="w-1/2 px-3 py-2 border border-slate-300 rounded-xl outline-none"
                      title="Tổng thang điểm"
                    />
                  </div>
                </div>
              </div>

              {/* Khu vực Nhập đề bằng AI (Word, PDF, Ảnh, Prompt) */}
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
                      Soạn tay thủ công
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
                          AI tự động tách câu hỏi, phương án A-B-C-D, tự giải tìm đáp án đúng và tạo lời giải chi tiết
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
                        Hoặc dán trực tiếp nội dung đề thi từ Word vào đây (nếu không tải tệp):
                      </label>
                      <textarea
                        rows={4}
                        value={rawPasteText}
                        onChange={e => setRawPasteText(e.target.value)}
                        placeholder={"Ví dụ:\nQuestion 1: She _____ to school every day.\nA. go   B. goes   C. going   D. gone\nĐáp án: B"}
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
                        placeholder="Nhập yêu cầu tạo đề (VD: Đề kiểm tra 15 phút Tiếng Anh lớp 5 Unit 3, gồm trắc nghiệm và viết lại câu)..."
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

                {/* KHUNG XEM TRƯỚC & DUYỆT CÂU HỎI TỪ AI */}
                {aiPreviewList.length > 0 && (
                  <div className="mt-4 p-4 bg-emerald-50/70 border border-emerald-200 rounded-2xl space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <h3 className="font-bold text-emerald-900">
                          AI đã nhận diện {aiPreviewList.length} câu hỏi — Vui lòng kiểm tra trước khi duyệt vào đề
                        </h3>
                        <p className="text-xs text-emerald-700">Bạn có thể bỏ tick câu không muốn lấy hoặc chỉnh sửa trực tiếp sau khi duyệt.</p>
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
                            <div className="flex-1 space-y-1.5">
                              <div className="font-bold text-slate-900">
                                Câu {idx + 1}: {q.prompt}
                              </div>
                              {q.type === 'mcq' && (
                                <div className="grid grid-cols-1 md:grid-cols-2 gap-1.5 pl-2">
                                  {q.options.map((opt, oIdx) => (
                                    <div
                                      key={oIdx}
                                      className={`px-2.5 py-1 rounded-lg text-xs ${String(oIdx) === q.answer ? 'bg-emerald-100 text-emerald-900 font-bold' : 'bg-slate-50 text-slate-700'}`}
                                    >
                                      {String.fromCharCode(65 + oIdx)}. {opt}
                                    </div>
                                  ))}
                                </div>
                              )}
                              {q.type !== 'mcq' && (
                                <div className="text-xs text-emerald-700 font-semibold">Đáp án / Gợi ý: {q.answer}</div>
                              )}
                              {q.explanation && (
                                <div className="text-xs text-slate-500 italic">Giải thích: {q.explanation}</div>
                              )}
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              {/* DANH SÁCH CÂU HỎI CHÍNH THỨC TRONG ĐỀ */}
              <div className="space-y-4">
                <div className="flex items-center justify-between">
                  <h2 className="text-lg font-bold text-slate-900">
                    3. Danh sách câu hỏi chính thức của đề ({questions.length} câu)
                  </h2>
                  <div className="flex flex-wrap gap-2">
                    <button type="button" onClick={() => addQuestion('mcq')} className="px-3 py-1.5 bg-white border border-slate-300 rounded-xl text-xs font-bold hover:bg-slate-50">
                      + Trắc nghiệm
                    </button>
                    <button type="button" onClick={() => addQuestion('short')} className="px-3 py-1.5 bg-white border border-slate-300 rounded-xl text-xs font-bold hover:bg-slate-50">
                      + Trả lời ngắn
                    </button>
                    <button type="button" onClick={() => addQuestion('essay')} className="px-3 py-1.5 bg-white border border-slate-300 rounded-xl text-xs font-bold hover:bg-slate-50">
                      + Tự luận
                    </button>
                  </div>
                </div>

                {questions.map((q, idx) => (
                  <div key={q.id} className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3 shadow-sm">
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-blue-600 text-sm">
                        Câu {idx + 1} ({q.type === 'mcq' ? 'Trắc nghiệm' : q.type === 'short' ? 'Trả lời ngắn' : 'Tự luận'}) — {q.points} điểm
                      </span>
                      <button
                        type="button"
                        onClick={() => setQuestions(recalcScores(questions.filter((_, i) => i !== idx), Number(examTotalScore) || 10))}
                        className="text-red-500 hover:text-red-700"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>

                    <textarea
                      rows={2}
                      value={q.prompt}
                      onChange={e => {
                        const copy = [...questions];
                        copy[idx].prompt = e.target.value;
                        setQuestions(copy);
                      }}
                      placeholder="Nhập nội dung câu hỏi..."
                      className="w-full px-3 py-2 border border-slate-300 rounded-xl text-sm outline-none"
                    />

                    {q.type === 'mcq' && (
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                        {q.options.map((opt, oIdx) => (
                          <div key={oIdx} className="flex items-center gap-2">
                            <input
                              type="radio"
                              name={`ans_${q.id}`}
                              checked={q.answer === String(oIdx)}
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
                              placeholder={`Đáp án ${String.fromCharCode(65 + oIdx)}`}
                              className={`flex-1 px-3 py-1.5 border rounded-lg text-sm outline-none ${q.answer === String(oIdx) ? 'border-emerald-500 bg-emerald-50/40 font-medium' : 'border-slate-200'}`}
                            />
                          </div>
                        ))}
                      </div>
                    )}

                    {q.type !== 'mcq' && (
                      <input
                        type="text"
                        value={q.answer}
                        onChange={e => {
                          const copy = [...questions];
                          copy[idx].answer = e.target.value;
                          setQuestions(copy);
                        }}
                        placeholder={q.type === 'short' ? 'Đáp án đúng (nhiều đáp án ngăn cách bởi dấu |)...' : 'Gợi ý đáp án / Rubric chấm tự luận...'}
                        className="w-full px-3 py-1.5 border border-slate-200 rounded-lg text-sm outline-none"
                      />
                    )}
                  </div>
                ))}

                {questions.length > 0 && (
                  <button
                    type="button"
                    onClick={handleSaveExam}
                    className="px-6 py-3 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-xl shadow-sm"
                  >
                    Lưu đề vào kho ({questions.length} câu — Tổng {examTotalScore} điểm)
                  </button>
                )}
              </div>
            </div>
          )}

          {/* TAB: CÀI ĐẶT KHÔNG GIAN LÀM VIỆC */}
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
                      className="w-full px-3.5 py-2 border border-slate-300 rounded-xl outline-none focus:ring-2 focus:ring-blue-500"
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-slate-700 mb-1">Loại hình</label>
                    <select
                      value={wsType}
                      onChange={e => setWsType(e.target.value)}
                      className="w-full px-3.5 py-2 border border-slate-300 rounded-xl outline-none"
                    >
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
                  <h3 className="font-bold text-slate-800 mb-3">Danh sách đơn vị đã tạo ({workspaces.length})</h3>
                  <div className="space-y-2">
                    {workspaces.map(w => (
                      <div key={w.id} className="p-3 border border-slate-200 rounded-xl flex items-center justify-between">
                        <div>
                          <div className="font-semibold text-slate-900">{w.name}</div>
                          <div className="text-xs text-slate-500">{w.type} • Mã định danh: {w.code}</div>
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
                    placeholder="Tên lớp (VD: Lớp 5B, IELTS Foundation)..."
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
                  <select
                    value={selectedClassId}
                    onChange={e => setSelectedClassId(e.target.value)}
                    required
                    className="w-full px-3.5 py-2 border border-slate-300 rounded-xl outline-none"
                  >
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

          {/* TAB: KHO ĐỀ */}
          {activeTab === 'exams' && (
            <div className="bg-white rounded-2xl border border-slate-200 p-6">
              <div className="flex items-center justify-between mb-4">
                <h2 className="text-lg font-bold text-slate-900">Kho đề kiểm tra ({wsExams.length})</h2>
                <button onClick={() => setActiveTab('create_exam')} className="px-4 py-2 bg-blue-600 text-white text-sm font-semibold rounded-xl">
                  + Tạo đề mới
                </button>
              </div>
              {wsExams.length === 0 ? (
                <p className="text-sm text-slate-500">Chưa có đề kiểm tra nào trong đơn vị này.</p>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {wsExams.map(ex => (
                    <div key={ex.id} className="p-4 border border-slate-200 rounded-xl flex items-center justify-between">
                      <div>
                        <div className="font-bold text-slate-900">{ex.title}</div>
                        <div className="text-xs text-slate-500 mt-1">
                          Môn: {ex.subject} • {ex.questions?.length || 0} câu • {ex.duration} phút • Thang {ex.totalScore}
                        </div>
                      </div>
                      <button
                        onClick={() => { setAssignExamId(ex.id); setActiveTab('assign'); }}
                        className="px-3 py-1.5 bg-blue-50 text-blue-600 text-xs font-bold rounded-lg hover:bg-blue-100"
                      >
                        Giao bài
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* TAB: GIAO BÀI */}
          {activeTab === 'assign' && (
            <div className="max-w-xl bg-white rounded-2xl border border-slate-200 p-6 space-y-4">
              <h2 className="text-lg font-bold text-slate-900">Giao bài kiểm tra cho lớp</h2>
              <form onSubmit={handleAssignExam} className="space-y-4">
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">Chọn đề kiểm tra</label>
                  <select value={assignExamId} onChange={e => setAssignExamId(e.target.value)} required className="w-full px-3.5 py-2 border border-slate-300 rounded-xl outline-none">
                    <option value="">-- Chọn đề --</option>
                    {wsExams.map(ex => <option key={ex.id} value={ex.id}>{ex.title} ({ex.subject})</option>)}
                  </select>
                </div>
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">Chọn lớp nhận bài</label>
                  <select value={assignClassId} onChange={e => setAssignClassId(e.target.value)} required className="w-full px-3.5 py-2 border border-slate-300 rounded-xl outline-none">
                    <option value="">-- Chọn lớp --</option>
                    {wsClasses.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">Chế độ thi</label>
                  <select value={assignMode} onChange={e => setAssignMode(e.target.value)} className="w-full px-3.5 py-2 border border-slate-300 rounded-xl outline-none">
                    <option value="test">Kiểm tra tính giờ</option>
                    <option value="practice">Luyện tập tự do</option>
                  </select>
                </div>
                <button type="submit" className="px-5 py-2.5 bg-blue-600 text-white font-semibold rounded-xl hover:bg-blue-700">
                  Xác nhận giao bài
                </button>
              </form>
            </div>
          )}

          {/* TAB: KẾT QUẢ GIÁO VIÊN */}
          {activeTab === 'results' && (
            <div className="bg-white rounded-2xl border border-slate-200 p-6">
              <h2 className="text-lg font-bold text-slate-900 mb-4">Bảng kết quả bài nộp ({wsSubmissions.length})</h2>
              {wsSubmissions.length === 0 ? (
                <p className="text-sm text-slate-500">Chưa có học sinh nào nộp bài.</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-sm text-left border-collapse">
                    <thead>
                      <tr className="border-b border-slate-200 text-slate-500">
                        <th className="py-2.5 px-3">Mã HS</th>
                        <th className="py-2.5 px-3">Họ tên</th>
                        <th className="py-2.5 px-3">Đề kiểm tra</th>
                        <th className="py-2.5 px-3">Điểm số</th>
                        <th className="py-2.5 px-3">Trạng thái</th>
                      </tr>
                    </thead>
                    <tbody>
                      {wsSubmissions.map(sub => (
                        <tr key={sub.id} className="border-b border-slate-100">
                          <td className="py-2.5 px-3 font-mono text-xs">{sub.studentCode}</td>
                          <td className="py-2.5 px-3 font-semibold">{sub.studentName}</td>
                          <td className="py-2.5 px-3">{sub.examTitle}</td>
                          <td className="py-2.5 px-3 font-bold text-blue-600">
                            {sub.status === 'pending_grading' ? `${sub.autoScore} (Tạm tính)` : sub.finalScore}
                          </td>
                          <td className="py-2.5 px-3">
                            {sub.status === 'pending_grading' ? (
                              <span className="px-2 py-1 bg-amber-100 text-amber-800 rounded text-xs font-semibold">Chờ chấm tự luận</span>
                            ) : (
                              <span className="px-2 py-1 bg-emerald-100 text-emerald-700 rounded text-xs font-semibold">Đã hoàn tất</span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {/* TAB: TRANG CHỦ HỌC SINH */}
          {activeTab === 'student_home' && currentUser.role === 'student' && (
            <div className="space-y-4">
              <h2 className="text-lg font-bold text-slate-900">Bài kiểm tra được giao cho lớp của bạn</h2>
              {assignments.filter(a => a.classId === currentUser.classId).length === 0 ? (
                <div className="bg-white p-6 rounded-2xl border border-slate-200 text-sm text-slate-500">
                  Hiện chưa có bài kiểm tra nào được giao.
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {assignments.filter(a => a.classId === currentUser.classId).map(a => (
                    <div key={a.id} className="bg-white p-5 rounded-2xl border border-slate-200 flex items-center justify-between">
                      <div>
                        <div className="font-bold text-slate-900">{a.examTitle}</div>
                        <div className="text-xs text-slate-500 mt-1">Môn: {a.subject} • Thời gian: {a.duration} phút</div>
                      </div>
                      <button
                        onClick={() => startTakingExam(a)}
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
