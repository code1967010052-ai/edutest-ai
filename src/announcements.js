let stopCurrent;
export function stopAnnouncement(){
  stopCurrent?.();
  stopCurrent=null;
}

export function vietnameseVoice(voices){
  const candidates=voices.filter(v=>/^vi([_-]|$)/i.test(v.lang||''));
  const female=/hoài.?my|hoai.?my|female|woman|nữ|linh|mai|thảo|thao|ngọc|ngoc|an.?nhi|google tiếng việt|h[oồ]ng|thi.?minh/i;
  const male=/nam.?minh|\bmale\b|\bman\b|giọng nam|an.?duy/i;
  return candidates.find(v=>female.test(v.name)&&!male.test(v.name))
    ||candidates.find(v=>!male.test(v.name));
}

export function speakAiVoice(text,enabled=true){
  if(!enabled||!text||typeof window==='undefined')return;
  stopAnnouncement();
  const synth=window.speechSynthesis;
  if(!synth||typeof SpeechSynthesisUtterance==='undefined')return;
  let speech;
  let timeout;
  function cleanup(){
    clearTimeout(timeout);
    synth.removeEventListener?.('voiceschanged',play);
  }
  function stop(){
    cleanup();
    if(speech)synth.cancel();
  }
  function play(){
    if(speech||stopCurrent!==stop)return;
    const voice=vietnameseVoice(synth.getVoices());
    if(!voice)return;
    cleanup();
    speech=new SpeechSynthesisUtterance(text);
    speech.voice=voice;
    speech.lang='vi-VN';
    speech.rate=.95;
    speech.pitch=1;
    speech.volume=1;
    speech.onend=speech.onerror=()=>{if(stopCurrent===stop)stopCurrent=null};
    try{synth.speak(speech)}catch{stopAnnouncement()}
  }
  stopCurrent=stop;
  synth.addEventListener?.('voiceschanged',play);
  timeout=setTimeout(cleanup,3500);
  play();
}
