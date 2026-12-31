import React, {useEffect, useRef, useState} from 'react';
import {ArrowLeft, ArrowRight, Bookmark, Check, ListOrdered, Minus, Plus} from 'lucide-react';
import './examView.css';

const zoomKey = 'edu_exam_zoom';
export const clampZoom = value => Math.max(70, Math.min(200, Math.round(value)));

function initialZoom() {
  try {
    return clampZoom(Number(localStorage.getItem(zoomKey)) || 100);
  } catch {
    return 100;
  }
}

export function ExamWorkspace({cards, completed, onFlag, busy, header, status, english, children}) {
  const pane = useRef(null);
  const sheet = useRef(null);
  const nav = useRef(null);
  const adjust = useRef(null);
  const manualScroll = useRef(null);
  const [zoom, setZoom] = useState(initialZoom);
  const [active, setActive] = useState(0);
  const activeIndex = Math.min(active, cards.length - 1);
  const current = cards[activeIndex];
  const questionLabel = english ? 'Question' : 'Câu';
  const listLabel = english ? 'Questions' : 'Câu hỏi';
  const previousLabel = english ? 'Previous question' : 'Câu trước';
  const nextLabel = english ? 'Next question' : 'Câu tiếp theo';

  useEffect(() => {
    const viewport = pane.current;
    const content = sheet.current;
    if (!viewport || !content) return;
    let gesture, suppressClick = false, release;
    const distance = ([a, b]) => Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);

    function changeZoom(next, anchor) {
      const size = clampZoom(next);
      const top = viewport.getBoundingClientRect().top;
      const entry = anchor || [...content.children].find(node => node.getBoundingClientRect().bottom > top);
      const before = entry?.getBoundingClientRect().top;
      content.style.zoom = size + '%';
      if (entry) viewport.scrollTop += entry.getBoundingClientRect().top - before;
      setZoom(size);
    }

    function begin(event) {
      if (event.touches.length !== 2 || window.visualViewport?.scale > 1 || event.target.closest('dialog')) return;
      clearTimeout(release);
      suppressClick = true;
      if (event.cancelable) event.preventDefault();
      gesture = {distance: distance(event.touches) || 1, zoom: parseFloat(content.style.zoom) || 100,
        entry: event.target.closest('.exam-entry')};
    }

    function move(event) {
      if (!gesture || event.touches.length !== 2 || !event.cancelable) return;
      event.preventDefault();
      changeZoom(gesture.zoom * distance(event.touches) / gesture.distance, gesture.entry);
    }

    function end(event) {
      gesture = null;
      if (suppressClick && !event.touches.length) release = setTimeout(() => { suppressClick = false; }, 350);
    }

    function guard(event) {
      if (suppressClick) {
        event.stopPropagation();
        event.preventDefault();
      }
    }

    function allowNewPress() {
      if (!gesture) suppressClick = false;
    }

    function wheel(event) {
      if (!event.ctrlKey || !event.cancelable || event.target.closest('dialog')) return;
      event.preventDefault();
      changeZoom((parseFloat(content.style.zoom) || 100) - Math.sign(event.deltaY) * 10,
        event.target.closest('.exam-entry'));
    }

    const listeners = {touchstart: begin, touchmove: move, touchcancel: end, touchend: end,
      pointerdown: allowNewPress, click: guard, dragstart: guard, drop: guard, wheel};
    for (const [name, handler] of Object.entries(listeners)) {
      viewport.addEventListener(name, handler, {capture: true, passive: false});
    }
    adjust.current = delta => changeZoom(delta === 0 ? 100 : (parseFloat(content.style.zoom) || 100) + delta);
    content.style.zoom = initialZoom() + '%';
    return () => {
      clearTimeout(release);
      adjust.current = null;
      for (const [name, handler] of Object.entries(listeners)) viewport.removeEventListener(name, handler, true);
    };
  }, []);

  useEffect(() => {
    try { localStorage.setItem(zoomKey, String(zoom)); } catch {}
  }, [zoom]);

  function updateActive() {
    const viewport = pane.current;
    if (manualScroll.current === viewport.scrollTop) return;
    manualScroll.current = null;
    const top = viewport.getBoundingClientRect().top + 20;
    const entries = [...sheet.current.querySelectorAll(':scope > .exam-entry')];
    const next = entries.findIndex(entry => entry.getBoundingClientRect().bottom > top);
    setActive(next < 0 ? Math.max(0, entries.length - 1) : next);
  }

  function jump(index) {
    const viewport = pane.current;
    const entry = sheet.current?.querySelectorAll(':scope > .exam-entry')[index];
    if (!entry || !viewport) return;
    const group = entry.previousElementSibling;
    const target = group?.classList.contains('exam-group') ? group : entry;
    viewport.scrollTop += target.getBoundingClientRect().top - viewport.getBoundingClientRect().top - 8;
    manualScroll.current = viewport.scrollTop;
    setActive(index);
  }

  function reviewQuestions() {
    const firstUnfinished = cards.findIndex(card=>!card.answered);
    nav.current?.querySelectorAll('button')[firstUnfinished<0 ? activeIndex : firstUnfinished]?.focus();
  }

  const zoomControls = <div className="exam-tools" aria-label="Thu phóng đề">
    <button type="button" aria-label="Thu nhỏ đề" disabled={zoom <= 70} onClick={() => adjust.current?.(-10)}><Minus size={17}/></button>
    <button type="button" aria-label="Vừa màn hình" title="Vừa màn hình" onClick={() => adjust.current?.(0)}>{zoom}%</button>
    <button type="button" aria-label="Phóng to đề" disabled={zoom >= 200} onClick={() => adjust.current?.(10)}><Plus size={17}/></button>
  </div>;
  return <>
    {header?.(zoomControls)}
    {status}
    <div className="exam-workspace" inert={busy ? '' : undefined}>
    <div className="exam-main">
      <div className="exam-scroll" ref={pane} onScroll={updateActive}>
        <div className="exam-sheet" ref={sheet}>{children}</div>
      </div>
      <aside id="exam-question-list" ref={nav} className="exam-nav" aria-label={listLabel}>
        <div className="exam-nav-heading">
          <strong>{listLabel}</strong>
          <span className="exam-nav-progress"><Check size={15} aria-hidden="true"/>
            <span className="exam-nav-word">{english ? 'Done' : 'Đã làm'}</span> {completed}/{cards.length}
          </span>
          <span className="exam-nav-word">{english ? 'Unfinished' : 'Chưa xong'} {cards.length-completed}</span>
        </div>
        <div className="exam-nav-numbers">
          {cards.map((card, index) => <button key={card.id} type="button"
            onClick={() => jump(index)}
            data-answered={card.answered}
            data-flagged={card.flagged}
            aria-current={index === activeIndex ? 'step' : undefined}
            aria-label={`${questionLabel} ${index + 1}, ${card.answered ? (english ? 'answered' : 'đã làm') : (english ? 'unfinished' : 'chưa xong')}${card.flagged ? (english ? ', flagged' : ', đã đánh dấu xem lại') : ''}`}>
            {index + 1}
            {card.answered && <Check className="exam-answered-icon" size={14} aria-hidden="true"/>}
            {card.flagged && <Bookmark className="exam-flagged-icon" size={13} fill="currentColor" aria-hidden="true"/>}
          </button>)}
        </div>
        {!header && zoomControls}
      </aside>
    </div>
    <footer className="exam-footer" aria-label="Điều hướng bài thi">
      <button type="button" disabled={!current || activeIndex === 0} onClick={() => jump(activeIndex - 1)} aria-label={previousLabel}>
        <ArrowLeft size={20}/><span className="exam-step-label">{previousLabel}</span>
      </button>
      <div className="exam-review-actions">
        <button type="button" className="exam-list-toggle" aria-controls="exam-question-list"
          disabled={!cards.length} onClick={reviewQuestions}>
          <ListOrdered size={20}/><span>{english ? 'Review' : 'Xem lại'}</span>
        </button>
        <button type="button" className="exam-footer-flag" disabled={!current} aria-pressed={Boolean(current?.flagged)}
          onClick={() => onFlag(current.id)} aria-label={current?.flagged ? 'Bỏ đánh dấu xem lại' : 'Đánh dấu xem lại'}>
          <Bookmark size={19} fill={current?.flagged ? 'currentColor' : 'none'}/>
        </button>
      </div>
      <button type="button" className="exam-next" disabled={!current || activeIndex === cards.length - 1}
        onClick={() => jump(activeIndex + 1)} aria-label={nextLabel}>
        <span className="exam-step-label">{nextLabel}</span><ArrowRight size={20}/>
      </button>
    </footer>
    </div>
  </>;
}
