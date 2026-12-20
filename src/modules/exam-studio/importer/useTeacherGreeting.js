import {useEffect,useRef,useState} from 'react';

const message='Chào mừng thầy cô đến với EduTest AI! Kính chúc thầy cô một ngày làm việc vui vẻ, tràn đầy năng lượng và có những giờ dạy thật hiệu quả.';
const key='edutest_teacher_greeting';

export function useTeacherGreeting(teacher,chooseVoice){
  const [enabled,setEnabled]=useState(()=>{
    try{return (localStorage.getItem(key)??localStorage.getItem('edutest_voice_enabled'))!=='false';}
    catch{return true;}
  });
  const played=useRef(false);
  const active=useRef(null);
  const synth=window.speechSynthesis;
  function stop(){
    if(active.current){
      active.current=null;
      synth?.cancel();
    }
  }
  function play(){
    if(!synth||played.current||typeof SpeechSynthesisUtterance==='undefined')return;
    const speech=new SpeechSynthesisUtterance(message);
    speech.lang='vi-VN';
    speech.rate=.95;
    const voice=chooseVoice();
    if(voice)speech.voice=voice;
    active.current=speech;
    played.current=true;
    speech.onend=speech.onerror=()=>{if(active.current===speech)active.current=null;};
    try{synth.speak(speech);}catch{active.current=null;}
  }
  useEffect(()=>{
    if(!teacher||!enabled){stop();return;}
    if(!synth||played.current)return;
    const interact=e=>{
      if(e.target?.closest?.('[data-greeting]'))return;
      play();
      cleanup();
    };
    function cleanup(){
      window.removeEventListener('click',interact);
      window.removeEventListener('keydown',interact);
    }
    if(window.navigator?.userActivation?.isActive)play();
    else{
      window.addEventListener('click',interact);
      window.addEventListener('keydown',interact);
    }
    return cleanup;
  },[teacher,enabled,synth]);
  function toggle(){
    try{localStorage.setItem(key,String(!enabled));}catch{/* Keep the in-memory choice. */}
    setEnabled(!enabled);
    if(enabled)stop();
    else {played.current=false;play();}
  }
  return {enabled,toggle,label:enabled?'Tắt giọng chào mừng':'Bật giọng chào mừng'};
}
