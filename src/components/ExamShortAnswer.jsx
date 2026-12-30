import React from 'react';
import {ZoomImage} from '../modules/exam-studio/importer/TrueFalseBoard.jsx';

export function singleBlank(text = '') {
  if (!text || /<\/?[a-z][^>]*>|\$|\\(?:\(|\[)/i.test(text)) return null;
  const parts = text.split(/[_＿]{2,}|(?<!\.)\.{4,}(?!\.)|…{2,}/u);
  return parts.length === 2 ? parts : null;
}

export function ExamShortAnswer({question,number,value,onAnswer,Text}) {
  const parts = singleBlank(question.prompt);
  const input = <input type="text" aria-label={'Đáp án câu '+number}
    className="exam-short-input" value={value ?? ''} onChange={e=>onAnswer(e.target.value)}
    placeholder={parts ? undefined : 'Nhập đáp án của bạn...'}/>;
  return <div className={question.imageUrl ? 'exam-short-answer exam-short-with-image' : 'exam-short-answer'}>
    {question.imageUrl && <ZoomImage src={question.imageUrl} label={'minh họa câu '+number}/>}
    <div className="exam-short-content">
      {question.prefixText && <Text content={question.prefixText} className="whitespace-pre-wrap"/>}
      {parts ? <div className="exam-inline-answer">{parts[0]}{input}{parts[1]}</div> : <>
        {question.prompt && <Text content={question.prompt} allowHtml className="whitespace-pre-wrap"/>}
        {input}
      </>}
    </div>
  </div>;
}
