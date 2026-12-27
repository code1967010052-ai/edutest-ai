import {useEffect,useRef,useState} from 'react';
import {speakAiVoice,stopAnnouncement} from '../../../announcements.js';

const key='edutest_teacher_greeting';

export function useTeacherGreeting(role){
  const [enabled,setEnabled]=useState(()=>{
    try{return (localStorage.getItem(key)??localStorage.getItem('edutest_voice_enabled'))!=='false';}
    catch{return true;}
  });
  const played=useRef(false);
  useEffect(()=>{
    if(!['admin','teacher'].includes(role)||!enabled){
      played.current=false;
      return;
    }
    function cleanup(){
      window.removeEventListener('click',play);
      window.removeEventListener('keydown',play);
    }
    function play(event){
      if(played.current||event?.target?.closest?.('[data-greeting]'))return;
      played.current=true;
      cleanup();
      speakAiVoice(role==='admin'?'Xin chào quản trị viên. Chúc bạn một ngày làm việc hiệu quả.':
        'Chào mừng thầy cô. Kính chúc thầy cô một ngày làm việc hiệu quả.');
    }
    if(window.navigator?.userActivation?.isActive)play();
    else{
      window.addEventListener('click',play);
      window.addEventListener('keydown',play);
    }
    return cleanup;
  },[role,enabled]);
  function toggle(){
    try{localStorage.setItem(key,String(!enabled));}catch{}
    if(enabled)stopAnnouncement();
    setEnabled(!enabled);
  }
  return {enabled,toggle,label:enabled?'Tắt giọng chào mừng':'Bật giọng chào mừng'};
}
