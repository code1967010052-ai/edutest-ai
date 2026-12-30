import React, {useState} from 'react';
import {readingParts} from '../modules/exam-studio/importer/reading.js';
import {ZoomImage} from '../modules/exam-studio/importer/TrueFalseBoard.jsx';

export function ReadingSource({reading, Text}) {
  return <div className="reading-source">
    {reading.text && <Text content={reading.text} className="whitespace-pre-wrap"/>}
    {reading.imageUrl && <ZoomImage src={reading.imageUrl} label="ảnh đoạn đọc"/>}
  </div>;
}

export default function ReadingBoard({reading, questions, answers, onAnswer, Text}) {
  const [picked,setPicked] = useState(null);
  const active = questions.find(q=>q.id===picked) || questions[0];
  const bySlot = new Map(questions.map(q=>[q.readingSlot,q]));
  const shown = new Set();
  const parts = readingParts(reading.text);
  const words = reading.words || [];

  function field(q) {
    const label='Ô '+q.readingSlot;
    return <span className="reading-answer" key={q.id}>
      {q.imageUrl && <ZoomImage src={q.imageUrl} label={'ảnh gợi ý ô '+q.readingSlot}/>}
      <span className="reading-answer-number" aria-hidden="true">({q.readingSlot})</span>
      {words.length
        ? <button type="button" className="reading-input" aria-label={label+(answers[q.id] ? ': '+answers[q.id] : '')}
            aria-pressed={active?.id===q.id} onClick={()=>setPicked(q.id)}>{answers[q.id] || 'Chọn từ'}</button>
        : <input className="reading-input" type="text" aria-label={label} autoComplete="off" spellCheck={false}
            value={answers[q.id] ?? ''} onChange={e=>onAnswer(q.id,e.target.value)}/>}
    </span>;
  }

  const passage = parts.map((part,index)=>{
    if (!part.slot) return part.text;
    const q=bySlot.get(part.slot);
    if (!q || shown.has(q.id)) return '('+part.slot+') ___';
    shown.add(q.id);
    return React.cloneElement(field(q),{key:index});
  });
  return <div className="reading-student">
    {words.length > 0 && <div className="reading-word-bank" aria-label="Từ cho sẵn">
      <p className="text-sm font-semibold">Chọn từ cho ô ({active?.readingSlot})</p>
      <div className="flex flex-wrap gap-2">
        {words.map(word=><button key={word} type="button" className="reading-input"
          onClick={()=>onAnswer(active.id,word)}>{word}</button>)}
        {!!answers[active.id] && <button type="button" className="reading-input" onClick={()=>onAnswer(active.id,'')}>Xóa từ đã điền</button>}
      </div>
    </div>}
    <div className="reading-source">
      {!!reading.text && <div className="reading-paragraph">{passage}</div>}
      {reading.imageUrl && <ZoomImage src={reading.imageUrl} label="ảnh đoạn đọc"/>}
    </div>
    {questions.some(q=>!shown.has(q.id)) && <div className="reading-separate-answers">
      {questions.filter(q=>!shown.has(q.id)).map(q=><div key={q.id} className="space-y-1">
        {q.prompt && q.prompt!=='('+q.readingSlot+')' && <Text content={q.prompt}/>}
        {field(q)}
      </div>)}
    </div>}
  </div>;
}
