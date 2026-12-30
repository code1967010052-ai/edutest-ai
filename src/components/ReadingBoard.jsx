import React, {useRef,useState} from 'react';
import {readingParts} from '../modules/exam-studio/importer/reading.js';
import {ZoomImage} from '../modules/exam-studio/importer/TrueFalseBoard.jsx';
import {singleBlank} from './ExamShortAnswer.jsx';

export function ReadingSource({reading, Text}) {
  return <div className="reading-source">
    {reading.text && <Text content={reading.text} className="whitespace-pre-wrap"/>}
    {reading.imageUrl && <ZoomImage src={reading.imageUrl} label="ảnh đoạn đọc"/>}
  </div>;
}

export default function ReadingBoard({reading, questions, answers, onAnswer, Text}) {
  const [picked,setPicked] = useState(null);
  const controls = useRef(new Map());
  const active = questions.find(q=>q.id===picked) || questions[0];
  const bySlot = new Map(questions.map(q=>[q.readingSlot,q]));
  const parts = readingParts(reading.text);
  const words = reading.words || [];

  function field(q, labelVisible) {
    const label='Ô '+q.readingSlot;
    const register = node=>{
      if (node) controls.current.set(q.id,node);
      else controls.current.delete(q.id);
    };
    return <span className="reading-answer" key={q.id}>
      {labelVisible && <span className="reading-answer-number" aria-hidden="true">({q.readingSlot})</span>}
      {words.length
        ? <button ref={register} type="button" className="reading-input" aria-label={label+(answers[q.id] ? ': '+answers[q.id] : '')}
            aria-pressed={active?.id===q.id} onClick={()=>setPicked(q.id)}>{answers[q.id] || 'Chọn từ'}</button>
        : <input ref={register} className="reading-input" type="text" aria-label={label} autoComplete="off" spellCheck={false} onFocus={()=>setPicked(q.id)}
            value={answers[q.id] ?? ''} onChange={e=>onAnswer(q.id,e.target.value)}/>}
    </span>;
  }

  const passage = parts.map((part,index)=>{
    if (!part.slot) return part.text;
    const q=bySlot.get(part.slot);
    if (!q) return '('+part.slot+') ___';
    return <button key={index} type="button" className="reading-marker" data-active={active?.id===q.id}
      aria-label={'Đến ô '+part.slot} onClick={()=>{setPicked(q.id);controls.current.get(q.id)?.focus();}}>({part.slot}) ___</button>;
  });
  return <div className="reading-student reading-question-layout">
    <details className="reading-passage-toggle" open>
      <summary className="cursor-pointer font-semibold text-blue-800">Đoạn đọc</summary>
      <div className="reading-source">
        {!!reading.text && <div className="reading-paragraph">{passage}</div>}
        {reading.imageUrl && <ZoomImage src={reading.imageUrl} label="ảnh đoạn đọc"/>}
      </div>
    </details>
    <div className="reading-separate-answers">
      {words.length > 0 && <div className="reading-word-bank" aria-label="Từ cho sẵn">
      <p className="text-sm font-semibold">Chọn từ cho ô ({active?.readingSlot})</p>
      <div className="flex flex-wrap gap-2">
        {words.map(word=><button key={word} type="button" className="reading-input"
          onClick={()=>onAnswer(active.id,word)}>{word}</button>)}
        {!!answers[active.id] && <button type="button" className="reading-input" onClick={()=>onAnswer(active.id,'')}>Xóa từ đã điền</button>}
      </div>
      </div>}
      {questions.map(q=>{
        const prompt=q.prompt==='('+q.readingSlot+')' ? '' : q.prompt;
        const inline=singleBlank(prompt);
        return <div key={q.id} className="reading-field" data-active={q.id===active?.id}>
          {q.imageUrl && <ZoomImage src={q.imageUrl} label={'ảnh gợi ý ô '+q.readingSlot}/>}
          {inline ? <div className="exam-inline-answer">
            {inline[0]}{field(q,!inline[0].trimEnd().endsWith('('+q.readingSlot+')'))}{inline[1]}
          </div> : <>
            {prompt && <Text content={prompt}/>}
            {field(q,true)}
          </>}
        </div>;
      })}
    </div>
  </div>;
}
