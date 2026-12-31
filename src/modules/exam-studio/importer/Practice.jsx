import React,{useEffect,useRef,useState} from 'react';

let audio;
function playFeedback(correct){
  try{
    const Context=window.AudioContext||window.webkitAudioContext;
    if(!Context)return;
    audio ||= new Context();
    audio.resume().catch(()=>{});
    const tone=audio.createOscillator();
    const volume=audio.createGain();
    const at=audio.currentTime;
    tone.type=correct?'sine':'triangle';
    tone.frequency.setValueAtTime(correct?720:250,at);
    tone.frequency.exponentialRampToValueAtTime(correct?960:175,at+.12);
    volume.gain.setValueAtTime(.14,at);
    volume.gain.exponentialRampToValueAtTime(.001,at+.23);
    tone.connect(volume);
    volume.connect(audio.destination);
    tone.onended=()=>{tone.disconnect();volume.disconnect();};
    tone.start(at);
    tone.stop(at+.23);
  }catch{
    // Written and visual feedback also works without audio.
  }
}

export function PracticeFeedback({items,answers,hasAnswer,evaluate,showAnswer,sound,disabled,formatAnswer}){
  const questions=items.filter(q=>!q.isExample&&q.type!=='essay');
  const first=questions[0];
  const automatic=questions.length===1&&((first.type==='mcq'&&!first.multiple)||
    (first.type==='true_false'&&first.statements?.length===1));
  const ready=questions.length>0&&questions.every(q=>hasAnswer(q)&&
    (q.type!=='error_correction'||!q.correctionText||String(answers[q.id]?.fix||'').trim()));
  const response=JSON.stringify(questions.map(q=>answers[q.id]));
  const previous=useRef(response);
  const [checked,setChecked]=useState(null);
  const details=ready&&(automatic||checked===response)?evaluate(questions,answers).details:null;
  const correct=Boolean(details?.every(q=>q.isCorrect));
  useEffect(()=>{
    if(previous.current===response)return;
    previous.current=response;
    if(automatic&&ready&&sound&&!disabled)playFeedback(correct);
  },[automatic,ready,sound,disabled,correct,response]);
  if(!questions.length)return null;
  return <div className="practice-feedback" data-result={details?(correct?'correct':'incorrect'):undefined}>
    {!automatic&&<button type="button" className="teacher-outline" disabled={!ready||disabled} onClick={()=>{
      setChecked(response);
      if(sound)playFeedback(evaluate(questions,answers).details.every(q=>q.isCorrect));
    }}>Kiểm tra</button>}
    {details&&<div role="status">
      <strong>{correct?'✓ Đúng rồi':questions.length>1?'✗ Còn câu chưa đúng. Em thử lại nhé.':'✗ Chưa đúng. Em thử lại nhé.'}</strong>
      {showAnswer&&!correct&&questions.map((q,i)=>!details[i].isCorrect&&
        <div key={q.id}>{questions.length>1?'Ý '+(i+1)+' · ':''}Đáp án đúng {formatAnswer(q)}</div>)}
    </div>}
  </div>;
}
