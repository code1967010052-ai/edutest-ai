// Chuyển đổi tài liệu ImportDocumentV2 (Exam -> Sections -> Tasks -> Questions -> MediaRefs)
// sang danh sách câu hỏi tương thích hoàn toàn với luồng Primary Mode & Trình soạn thảo chính của App.jsx.

import {isBuilder,prepareBuilder,projectBuilder,builderKey} from './builder.js';
import {groupTask,projectMatch} from './matching.js';
import { PRIMARY_TASK_TYPES } from './primaryTaskTypes.js';
import { fitQuestionsWithinFirestoreBudget } from './mediaBudget.js';

function mapImportTypeToAppType(importType) {
  switch (importType) {
    case 'listen_tick_cross':
    case 'single_choice':
    case 'image_choice':
      return 'mcq';
    case 'true_false':
      return 'true_false';
    case 'writing_paragraph':
    case 'speaking':
      return 'essay';
    case 'matching': return 'matching';
    case 'listen_and_number':
    case 'fill_in_blanks':
    case 'look_and_write':
    case 'short_answer':
    case 'needs_review':
    default:
      return 'short';
  }
}

export async function convertImportDocToPrimaryQuestions(importDoc, options = {}) {
  const keepExample = options.keepExample !== false;
  const maxPlays = Number(options.maxPlays) || 0;
  const mediaMap = importDoc?.mediaMap || {};
  const result = [];

  for (const sec of importDoc?.sections || []) {
    for (const task of sec.tasks || []) {
      const taskMeta = PRIMARY_TASK_TYPES[task.taskType] || PRIMARY_TASK_TYPES.needs_review;
      const groupTitle = `${sec.title} — ${task.title} (${taskMeta.shortLabel})`;
      const groupStemParts = [task.instruction, task.passage].filter(Boolean);
      const groupStem = groupStemParts.join('\n\n');

      // Tách rõ Example mẫu (0 điểm, không tính vào tổng câu)
      if (keepExample && task.example?.text) {
        const exMediaUrl = task.example.mediaIds?.[0] ? (mediaMap[task.example.mediaIds[0]]?.dataUrl || '') : '';
        result.push({
          id: task.example.id,
          questionRef: 'Example',
          isExample: true,
          isListening: Boolean(task.isListening),
          taskType: task.taskType,
          type: 'short',
          prompt: task.example.text,
          passage: '',
          imageUrl: exMediaUrl,
          mediaUrl: '',
          maxPlays: 0,
          prefixText: '',
          options: [],
          optionImages: [],
          answer: '',
          acceptedAnswers: [],
          statements: [],
          groupId: task.id,
          groupTitle,
          groupStem,
          correctionText: '',
          explanation: '',
          explanationImageUrl: '',
          points: 0,
        });
      }

      for (const q of (groupTask(task).questions || []).map(prepareBuilder)) {
        const appType = mapImportTypeToAppType(q.type);
        const primaryMediaId = q.mediaIds?.[0] || q.pair?.leftMediaId || '';
        const imageUrl = primaryMediaId ? (mediaMap[primaryMediaId]?.dataUrl || '') : '';

        const promptText = q.prompt || '';

        const tickCross = q.type === 'listen_tick_cross';
        const optionsList = tickCross ? (q.binaryStyle==='words'?['True','False']:['✓','✗']) : appType === 'mcq'
          ? (q.options?.length >= 2
              ? q.options.map((o) => o.text || (q.type === 'image_choice' ? `Hình ${o.label}` : ''))
              : ['A', 'B', 'C'])
          : [];
        const optionImages = tickCross ? ['', ''] : appType === 'mcq'
          ? (q.options?.length >= 2
              ? q.options.map((o) => (o.mediaId ? (mediaMap[o.mediaId]?.dataUrl || '') : ''))
              : ['', '', ''])
          : [];

        const tfExpected = String(q.answer || '').toUpperCase();
        const statements = appType === 'true_false'
          ? [
              {
                id: `tf_${q.id}`,
                text: promptText,
                answer: tfExpected === 'T' || tfExpected === 'F' ? tfExpected : '',
                imageUrl: '',
              },
            ]
          : [];

        result.push({
          id: q.id,
          questionRef: q.questionRef,
          isExample: false,
          ...(tickCross ? { listeningPictureKind: 'tick', fixedOrder: true } : {}),
          ...((tickCross||appType==='true_false')&&q.binaryStyle?{binaryStyle:q.binaryStyle}:{}),
          isListening: tickCross || Boolean(task.isListening),
          missingAudio: Boolean(task.isListening && !task.audioUrl),
          needsReview: Boolean(q.needsReview || q.type === 'needs_review'),
          answerStatus: q.answerStatus || (String(q.answer || '').trim() ? 'matched' : 'missing'),
          primarySubType: q.type,
          taskType: task.taskType,
          pageNumber: q.pageNumber || task.pageNumber || 1,
          type: appType,
          prompt: appType === 'true_false' ? '' : promptText,
          passage: '',
          imageUrl,
          mediaUrl: task.audioUrl || '',
          maxPlays: task.isListening ? maxPlays : 0,
          prefixText: '',
          options: optionsList,
          optionImages,
          answer: q.answer || '',
          acceptedAnswers: Array.isArray(q.acceptedAnswers) ? q.acceptedAnswers : [],
          statements,
          groupId: task.id,
          groupTitle,
          groupStem,
          correctionText: '',
          explanation: '',
          explanationImageUrl: '',
          points: Number((Number(q.points) || 0.25).toFixed(2)),
          ...(isBuilder(q)?{...projectBuilder(q),builderKey:builderKey(q)}:{}),
          ...(appType==='matching'?projectMatch(q,mediaMap):{}),
        });
      }
    }
  }

  // Bảo vệ giới hạn 1 MB Firestore (chỉ nén lại ảnh câu hỏi nếu vượt 850 KB, không lưu trang PDF gốc)
  const budgeted = await fitQuestionsWithinFirestoreBudget(result);
  return {
    questions: budgeted.questions,
    estimatedBytes: budgeted.bytes,
    compressed: budgeted.compressed,
    exceededBudget: budgeted.exceeded,
  };
}
