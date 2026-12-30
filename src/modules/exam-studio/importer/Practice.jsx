import React,{useMemo,useState} from 'react';
import {indices,selectChoice,describeChoices} from './choices.js';
import {BinaryExamples, TrueFalseBoard} from './TrueFalseBoard.jsx';
import {BuilderBoard} from './Builder.jsx';
import {MatchingBoard} from './MatchingBoard.jsx';
import {StudioTracks} from './StudioAudio.jsx';
import {isBuilder,filled,validBuilder,shuffle} from './builder.js';
import {validMatch,complete,solution} from './matching.js';

function playable(q){
  if(q.isExample)return false;
  if(isBuilder(q))return validBuilder(q);
  if(q.type==='matching')return validMatch(q);
  if(q.type==='true_false')return q.statements?.length&&q.statements.every(st=>['T','F'].includes(st.answer));
  if(q.type==='mcq')return Array.isArray(q.options)&&indices(q.answer).length>0&&indices(q.answer).every(i=>i<q.options.length);
  return ['short','word_bank'].includes(q.type)&&!!String(q.answer??'').trim();
}

const action='rounded-xl px-3 py-2 text-sm font-bold bg-blue-700 text-white disabled:opacity-40';
const secondary='rounded-xl px-3 py-2 text-sm font-bold bg-white text-blue-800 border border-blue-200';

export function Practice({questions,evaluate,Text,children}){
  const [run,setRun]=useState(null);
  const [counts,setCounts]=useState({});
  const [value,setValue]=useState();
  const [result,setResult]=useState(null);
  const available=useMemo(()=>questions.filter(playable),[questions]);
  if(!available.length)return children;
  function start(game){
    const items=(game?shuffle(available):available).map(q=>isBuilder(q)?
      {...q,builder:{...q.builder,cards:shuffle(q.builder.cards)}}:q);
    setRun({game,items,index:0,stars:0,streak:0,best:0,tries:0});
    setCounts({});setValue(undefined);setResult(null);
  }
  if(!run)return <><div className="flex flex-wrap gap-2 items-center my-3">
    <button type="button" className={secondary} onClick={()=>start(false)}>Luyện tập</button>
    <button type="button" className={action} onClick={()=>start(true)}>Chơi thử thách</button>
    <small className="text-slate-600">{available.length} câu · Không tính vào điểm thi</small>
  </div>{children}</>;
  const {index,items,game,stars,streak,best,tries}=run;
  const q=items[index];
  const tf=q?.type==='true_false';
  const ready=q&&(tf?q.statements.every(st=>value?.[st.id]):isBuilder(q)?filled(q.builder,value):q.type==='matching'?complete(q,value):!!String(value??'').trim());
  function check(){
    const detail=evaluate([q],{[q.id]:value}).details[0];
    setResult(detail);
    const chain=detail.isCorrect?streak+1:0;
    setRun({...run,tries:tries+1,stars:stars+Number(detail.isCorrect),streak:chain,best:Math.max(best,chain)});
  }
  function advance(retry=false){
    setValue(undefined);setResult(null);
    if(!retry)setRun({...run,index:index+1,streak:result?streak:0});
  }
  return <section aria-label="Góc luyện tập" className="my-3 rounded-2xl bg-white border border-blue-200 p-3 space-y-3 text-left text-slate-800 text-sm break-words">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <strong className="text-indigo-800">{game?'Thử thách':'Luyện tập'} · {Math.min(index+1,items.length)}/{items.length}</strong>
      <span>{game?'★ '+stars+' · Chuỗi đúng '+streak:tries+' lượt thử'}</span>
      <button type="button" className={secondary} onClick={()=>setRun(null)}>Đóng</button>
    </div>
    <progress className="w-full accent-blue-600" value={index+Number(!!result)} max={items.length}/>
    {q?<div key={q.id} className="space-y-3">
      {q.groupTitle&&<strong>{q.groupTitle}</strong>}
      {q.studioExampleImage && <img src={q.studioExampleImage} alt="Ảnh ví dụ" className="max-h-32 max-w-full object-contain" />}
      <BinaryExamples items={q.studioBinaryExamples} Text={Text}/>
      {!q.studioBinaryExamples?.length && q.groupExample && <figure className="rounded-lg bg-slate-50 p-2">
        {q.groupExampleImage && <img src={q.groupExampleImage} alt="Hình ví dụ" className="max-h-32 max-w-full object-contain"/>}
        <figcaption>Ví dụ · {q.groupExample}</figcaption>
      </figure>}
      {[q.groupStem,q.passage,q.prefixText,tf?null:q.prompt].map((s,i)=>s?<Text key={i} content={s} className="whitespace-pre-wrap"/>:null)}
      {[tf?null:q.imageUrl,...(q.extraImages||[])].filter(Boolean).map((src,i)=><img key={i} src={src} alt={'Hình '+(i+1)} className="max-w-full max-h-56 object-contain"/>)}
      {!q.studioAudio&&/^https?:\/\/.*\.(mp3|m4a|wav|ogg)(\?|$)/i.test(q.mediaUrl||'')&&
        <audio className="w-full" src={q.mediaUrl} controls preload="none"/>}
      <StudioTracks questions={[q]} index={0} counts={counts} setCounts={setCounts}/>
      {tf&&<TrueFalseBoard q={q} Text={Text} value={value} onChange={setValue} locked={!!result}/>}
      {!tf&&<fieldset disabled={!!result} className="min-w-0" onDropCapture={e=>{if(result){e.preventDefault();e.stopPropagation();}}}>
        {isBuilder(q)?<BuilderBoard q={q} value={value} onChange={setValue}/>:
          q.type==='matching'?<MatchingBoard matching={q.matching} value={value||{}} onChange={setValue} feedback={result?solution(q):null}/>:
          q.type==='mcq'?<div className="grid gap-2">{q.options.map((opt,i)=>
            <button type="button" key={i} className={indices(value).includes(i)?action:secondary} aria-pressed={indices(value).includes(i)} onClick={()=>setValue(selectChoice(value,i,q.multiple))}>
              {String.fromCharCode(65+i)}. {opt&&<Text content={opt} className="inline"/>}
              {q.optionImages?.[i]&&<img src={q.optionImages[i]} alt={'Hình '+(i+1)} className="mx-auto max-h-36"/>}
            </button>)}</div>:
          <input aria-label="Trả lời luyện tập" className="border rounded-lg w-full p-2" value={value??''} onChange={e=>setValue(e.target.value)}/>}
      </fieldset>}
      {result&&<div role="status" className={result.isCorrect?'text-emerald-800':'text-amber-800'}>
        <strong>{result.isCorrect?'Chính xác!':'Chưa đúng'} {q.type==='matching'&&' · '+result.correct+'/'+result.pairCount+' cặp'}</strong>
        {!result.isCorrect&&q.type!=='matching'&&<p>Đáp án đúng · {tf?q.statements.map(st=>st.answer==='T'?'True':'False').join(' · '):q.type==='mcq'?describeChoices(q,q.answer):q.answer}</p>}
        {q.explanation&&<Text content={q.explanation}/>}
      </div>}
      <div className="flex gap-2 flex-wrap">
        {!result&&<button type="button" className={action} disabled={!ready} onClick={check}>Kiểm tra đáp án</button>}
        {result&&!game&&!result.isCorrect&&<button type="button" className={secondary} onClick={()=>advance(true)}>Thử lại</button>}
        <button type="button" className={result?action:secondary} onClick={()=>advance()}>
          {!result?'Bỏ qua':index===items.length-1?'Tổng kết':'Câu tiếp theo'}
        </button>
      </div>
    </div>:<>
      <p role="status" className="text-lg font-bold">Hoàn thành · {stars}/{items.length} câu đúng</p>
      <p>{game?'Chuỗi đúng dài nhất · '+best:tries+' lượt kiểm tra'}</p>
      <button type="button" className={action} onClick={()=>start(game)}>Chơi lại</button>
    </>}
  </section>;
}
