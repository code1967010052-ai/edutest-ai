import React,{useEffect,useRef,useState} from 'react';
import {Maximize,Minus,Plus,PanelRight} from 'lucide-react';
import './examView.css';

const key='edu_exam_zoom';
export const clampZoom=n=>Math.max(70,Math.min(200,Math.round(n)));
function initialZoom(){
  try{return clampZoom(Number(localStorage.getItem(key))||100)}catch{return 100}
}

export function ExamTools(){
  const ref=useRef(null);
  const adjust=useRef(null);
  const [zoom,setZoom]=useState(initialZoom);
  const [hidden,hide]=useState(false);
  useEffect(()=>{
    const root=ref.current?.closest('.exam-room');
    if(!root)return;
    const pane=root.querySelector('.exam-scroll');
    const sheet=pane.firstElementChild;
    let start,blocked=false,release;
    const distance=([a,b])=>Math.hypot(a.clientX-b.clientX,a.clientY-b.clientY);
    function change(next,anchor){
      const n=clampZoom(next);
      const card=anchor||[...sheet.querySelectorAll('.exam-card')].find(el=>el.getBoundingClientRect().bottom>pane.getBoundingClientRect().top);
      const top=card?.getBoundingClientRect().top;
      sheet.style.zoom=n+'%';
      if(card)pane.scrollTop+=card.getBoundingClientRect().top-top;
      setZoom(n);
    }
    function begin(e){
      if(e.touches.length!==2||window.visualViewport?.scale>1||e.target.closest('dialog'))return;
      clearTimeout(release);
      blocked=true;
      if(e.cancelable)e.preventDefault();
      start={distance:distance(e.touches)||1,zoom:parseFloat(sheet.style.zoom)||100,card:e.target.closest('.exam-card')};
    }
    function move(e){
      if(!start||e.touches.length!==2||!e.cancelable)return;
      e.preventDefault();
      change(start.zoom*distance(e.touches)/start.distance,start.card);
    }
    function end(e){
      if(!blocked)return;
      start=null;
      if(!e.touches.length)release=setTimeout(()=>{blocked=false},350);
    }
    function guard(e){
      if(blocked){e.stopPropagation();e.preventDefault()}
    }
    function wheel(e){
      if(!e.ctrlKey||!e.cancelable||e.target.closest('dialog'))return;
      e.preventDefault();
      change((parseFloat(sheet.style.zoom)||100)-Math.sign(e.deltaY)*10,e.target.closest('.exam-card'));
    }
    function active(){
      const line=pane.getBoundingClientRect().top+45;
      const cards=sheet.querySelectorAll('.exam-card');
      let idx=0;
      while(idx<cards.length-1&&cards[idx].getBoundingClientRect().bottom<line)idx++;
      const buttons=root.querySelectorAll('.exam-nav button');
      const current=buttons[idx];
      if(!current||current.hasAttribute('aria-current'))return;
      root.querySelector('.exam-nav [aria-current]')?.removeAttribute('aria-current');
      current.setAttribute('aria-current','step');
      const nav=current.parentElement;
      const rect=current.getBoundingClientRect(),area=nav.getBoundingClientRect();
      if(rect.bottom>area.bottom||rect.top<area.top)nav.scrollTop+=rect.top-area.top-10;
    }
    const events={touchstart:begin,touchmove:move,touchcancel:end,touchend:end,click:guard,dragstart:guard,drop:guard,wheel,scroll:active};
    for(const [name,fn] of Object.entries(events))pane.addEventListener(name,fn,{capture:true,passive:false});
    adjust.current=delta=>change(delta===0?100:(parseFloat(sheet.style.zoom)||100)+delta);
    sheet.style.zoom=initialZoom()+'%';
    active();
    return ()=>{
      clearTimeout(release);
      adjust.current=null;
      for(const [name,fn] of Object.entries(events))pane.removeEventListener(name,fn,true);
    };
  },[]);
  useEffect(()=>{try{localStorage.setItem(key,String(zoom))}catch{}},[zoom]);
  const resize=detail=>adjust.current?.(detail);
  return <div className="exam-tools" ref={ref}>
    <button type="button" aria-label="Thu nhỏ đề" disabled={zoom<=70} onClick={()=>resize(-10)}><Minus size={16}/></button>
    <button type="button" aria-label="Vừa màn hình" title="Vừa màn hình" onClick={()=>resize(0)}>{zoom}% <Maximize size={14}/><span>Vừa màn hình</span></button>
    <button type="button" aria-label="Phóng to đề" disabled={zoom>=200} onClick={()=>resize(10)}><Plus size={16}/></button>
    <button type="button" aria-label="Bảng câu hỏi" aria-expanded={!hidden} onClick={()=>{
      ref.current.closest('.exam-room').classList.toggle('nav-hidden',!hidden);hide(!hidden)
    }}><PanelRight size={18}/></button>
  </div>;
}
