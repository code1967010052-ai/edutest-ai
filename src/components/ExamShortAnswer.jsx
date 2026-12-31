import React from 'react';
import {QuestionImages} from '../modules/exam-studio/importer/TrueFalseBoard.jsx';

export function singleBlank(text = '') {
  if (!text || /<\/?[a-z][^>]*>|\$|\\(?:\(|\[)/i.test(text)) return null;
  const parts = text.split(/[_＿]{2,}|(?<!\.)\.{4,}(?!\.)|…{2,}/u);
  return parts.length === 2 ? parts : null;
}

export function ExamShortAnswer({question,number,value,onAnswer,Text,english}) {
  const parts = singleBlank(question.prompt);
  const images = [question.imageUrl,...(question.extraImages || [])].filter(Boolean);
  const dialogue = parts && images.length ? parts[0].match(/^(.+?\?)\s*[-–—]?\s*(\S[\s\S]*)$/u) : null;
  const input = <input type="text" aria-label={(english ? 'Answer to question ' : 'Đáp án câu ')+number}
    className="exam-short-input" value={value ?? ''} onChange={e=>onAnswer(e.target.value)}
    placeholder={parts ? undefined : 'Nhập đáp án của bạn...'}/>;
  return <div className={images.length ? 'exam-short-answer exam-short-with-image' : 'exam-short-answer'}>
    <QuestionImages images={images}/>
    <div className="exam-short-content">
      {question.prefixText && <Text content={question.prefixText} className="whitespace-pre-wrap"/>}
      {dialogue && <div>{dialogue[1]}</div>}
      {parts ? <div className="exam-inline-answer">{dialogue ? dialogue[2] : parts[0]}{input}{parts[1]}</div> : <>
        {question.prompt && <Text content={question.prompt} allowHtml className="whitespace-pre-wrap"/>}
        {input}
      </>}
    </div>
  </div>;
}
