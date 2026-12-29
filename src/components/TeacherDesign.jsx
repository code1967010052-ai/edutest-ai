import React from 'react';
import { ArrowRight, Check, ChevronRight } from 'lucide-react';
import './teacherDesign.css';

export function TeacherArt({ name, className = '', eager = false }) {
  return <img className={'teacher-art ' + className} src={`/teacher-art/${name}.webp`}
    alt="" decoding="async" loading={eager ? 'eager' : 'lazy'} draggable={false} />;
}

export function TeacherBrand() {
  return <div className="teacher-brand">
    <TeacherArt name="mascot" eager />
    <span>EduTest <b>AI</b></span>
  </div>;
}

export function TeacherHeading({ children, subtitle, action }) {
  return <div className="teacher-page-header">
    <div><h1>{children}</h1>{subtitle && <p>{subtitle}</p>}</div>
    {action}
  </div>;
}

export function TeacherQuickAction({ children, picture, onClick, primary }) {
  return <button type="button" className={'teacher-quick-action' + (primary ? ' is-primary' : '')} onClick={onClick}>
    <span>{children}<ChevronRight aria-hidden="true" size={26} /></span>
    <TeacherArt name={picture} eager />
  </button>;
}

export function ExamSteps({ current = 1 }) {
  const steps = ['Nhập tài liệu', 'Exam Studio', 'Thiết lập', 'Xuất bản'];
  return <ol className="teacher-exam-steps" aria-label="Các bước tạo đề">
    {steps.map((step, index) => <li key={step} aria-current={current === index + 1 ? 'step' : undefined}
      className={current > index + 1 ? 'is-done' : undefined}>
      <span aria-hidden="true">{current > index + 1 ? <Check size={17} /> : index + 1}</span>
      {step}
    </li>)}
  </ol>;
}

export function CreateModes({ modes, selected, onSelect }) {
  return <div className="teacher-create-modes" role="group" aria-label="Phương thức tạo đề">
    {modes.map(({ id, title, icon: Icon }) => <button key={id} type="button" aria-pressed={id === selected}
      onClick={() => onSelect(id)}>
      <span className="teacher-mode-icon"><Icon size={23} aria-hidden="true" /></span>
      <span>{title}</span>
      {id === selected && <span className="teacher-mode-check"><Check size={13} aria-hidden="true" /></span>}
    </button>)}
  </div>;
}

export function TeacherArrow() {
  return <ArrowRight size={18} aria-hidden="true" />;
}
