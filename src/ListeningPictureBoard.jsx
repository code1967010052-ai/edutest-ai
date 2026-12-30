import React from 'react';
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
    <div className="flex w-full flex-wrap gap-3">
      {[...(example ? [null] : []), ...items].map((item, imageIndex) => (
        <div key={item?.id || 'example'} className="flex min-w-0 flex-[1_1_7.5rem] flex-col items-center gap-2 rounded-xl border bg-white p-2">
          {(item?item.imageUrl:example.groupExampleImage)&&<div className="grid h-24 w-full place-items-center">
            {(item ? item.imageUrl : example.groupExampleImage) && <img src={item ? item.imageUrl : example.groupExampleImage} alt={item ? 'Hình '+(imageIndex + (example ? 0 : 1)) : 'Hình mẫu'} className="max-h-24 max-w-full object-contain"/>}
          </div>}
          <span className="text-sm font-semibold">{item ? imageIndex + (example ? 0 : 1) : '0 · Mẫu'}</span>
          {item?.prompt&&item.prompt!==item.questionRef+'.'&&<p className="text-center whitespace-pre-wrap">{item.prompt}</p>}
          <div className="flex gap-2 mt-auto">
            {(item?.options || first.options).map((label,index) => {
              const selected = item ? String(answers[item.id] ?? '') === String(index) : ['✓','✗'][index]===example.groupExample||label===example.groupExample;
              return <button key={index} type="button" disabled={!item} aria-pressed={selected}
                aria-label={label+' hình '+(item ? imageIndex + (example ? 0 : 1) : 'mẫu')}
                className={box+(label.length>1?'text-sm ':'text-xl ')+tickCrossColors(index===1,selected)}
                onClick={() => setAnswers(previous => ({...previous,[item.id]:String(index)}))}>{label}</button>;
            })}
          </div>
        </div>
      ))}
    </div>
  </div>;
}
