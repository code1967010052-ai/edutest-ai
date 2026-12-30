import React from 'react';
import {LockKeyhole} from 'lucide-react';
import {tickCrossColors} from './tickCrossColors.js';
import {MatchingBoard} from './modules/exam-studio/importer/MatchingBoard.jsx';

export default function ListeningPictureBoard({items, answers, setAnswers}) {
  const first = items[0];
  const example = items.some(item => item.studioBinaryExamples?.length)
    ? null : items.find(item => item.groupExample);
  if (first.listeningPictureKind === 'number') {
    const left = items.map((item, imageIndex) => ({id:item.id, text:item.questionRef, imageUrl:item.imageUrl}));
    const right = first.options.map((text,index) => ({text,id:String(index)}));
    const locked = example ? {example:'zero'} : {};
    if (example) {
      left.unshift({id:'example', text:'0', imageUrl:example.groupExampleImage});
      right.unshift({id:'zero',text:'0'});
    }
    const links = {...locked};
    for (const {id} of items) {
      if (answers[id] != null && answers[id] !== '') links[id] = String(answers[id]);
    }
    return <MatchingBoard matching={{left,right}} locked={locked} value={links} onChange={next => {
      setAnswers(previous => {
        const updated = {...previous};
        for (const {id} of items) {
          if (next[id] != null && next[id] !== '') updated[id] = next[id];
          else delete updated[id];
        }
        return updated;
      });
    }}/>;
  }
  const box = 'grid h-11 min-w-11 px-1 place-items-center rounded-lg border-2 font-bold ';
  return <div className="tick-images w-full pb-2">
    <div className="exam-tick-grid">
      {[...(example ? [null] : []), ...items].map((item, imageIndex) => (
        <div key={item?.id || 'example'} className="exam-tick-card" data-sample={!item}>
          <span className="exam-tick-number">{item ? imageIndex + (example ? 0 : 1) : <><LockKeyhole size={13} aria-hidden="true"/> Câu mẫu · Không tính điểm</>}</span>
          {(item?item.imageUrl:example.groupExampleImage)&&<div className="grid h-24 w-full place-items-center">
            {(item ? item.imageUrl : example.groupExampleImage) && <img src={item ? item.imageUrl : example.groupExampleImage} alt={item ? 'Hình '+(imageIndex + (example ? 0 : 1)) : 'Hình mẫu'} className="max-h-24 max-w-full object-contain"/>}
          </div>}
          {item?.prompt&&item.prompt!==item.questionRef+'.'&&<p className="text-center whitespace-pre-wrap">{item.prompt}</p>}
          <div className="exam-tick-actions">
            {(item?.options || first.options).map((label,index) => {
              const selected = item ? String(answers[item.id] ?? '') === String(index) : ['✓','✗'][index]===example.groupExample||label===example.groupExample;
              return <button key={index} type="button" disabled={!item} aria-pressed={selected}
                aria-label={label+' hình '+(item ? imageIndex + (example ? 0 : 1) : 'mẫu')}
                className={box+(label.length>1?'text-sm ':'text-xl ')+tickCrossColors(index===1,selected)}
                onClick={() => setAnswers(previous => ({...previous,[item.id]:String(index)}))}>{label}{label==='✓'?' Đúng':label==='✗'||label==='X'?' Sai':''}</button>;
            })}
          </div>
        </div>
      ))}
    </div>
  </div>;
}
