import React,{useRef} from 'react';
import {Check,LockKeyhole,ZoomIn,X} from 'lucide-react';
import './trueFalse.css';

export function ImagePreviewDialog({dialog,src,label,onClose}){
  return <dialog className="tf-dialog" ref={dialog} aria-label={label} onClose={onClose}
    onClick={e=>{if(e.target===e.currentTarget)dialog.current.close();}}>
    <div className="tf-dialog-content">
      <div className="tf-dialog-toolbar">
        <button type="button" aria-label="Đóng ảnh" onClick={()=>dialog.current.close()}><X size={18}/> Đóng</button>
      </div>
      {src&&<img src={src} alt={label}/>}
    </div>
  </dialog>;
}

export function ZoomImage({src,label}){
  const dialog=useRef(null);
  return <>
    <button type="button" className="tf-thumb" aria-label={'Phóng to '+label} onClick={()=>dialog.current.showModal()}>
      <img src={src} alt={label}/><ZoomIn size={22}/>
    </button>
    <ImagePreviewDialog dialog={dialog} src={src} label={label}/>
  </>;
}

export function QuestionImages({images,fullPageWidth=false}){
  const sources=images.filter(Boolean);
  if(!sources.length)return null;
  return <div className={fullPageWidth?'exam-question-images exam-pdf-question-images':'exam-question-images'}>
    {sources.map((src,index)=><ZoomImage key={index} src={src} label={(fullPageWidth?'phần đề gốc ':'hình ')+(index+1)}/>)}
  </div>;
}

export function TrueFalseBoard({q,value,onChange,Text,locked=false}){
  const shared=q.imageUrl;
  const extras=q.extraImages || [];
  const single=q.statements.length===1;
  const illustrated=q.statements.length>1&&q.statements.every(st=>st.imageUrl);
  return <div className="tf-board">
    {q.prompt&&!/^T\s+F$/i.test(q.prompt.trim())&&<Text content={q.prompt} className="whitespace-pre-wrap font-medium"/>}
    {!single && <QuestionImages images={[
      (!q.statements.length || (q.statements[0]?.imageUrl && shared!==q.statements[0].imageUrl)) ? shared : null, ...extras
    ]}/>}
    <div className={illustrated ? 'tf-statements tf-cards' : 'tf-statements'}>
    {q.statements.map((st,i)=>{
      const src=st.imageUrl||(!i&&shared);
      const images=single ? [shared,...extras,src!==shared ? src : null].filter(Boolean) : [src].filter(Boolean);
      return <div key={st.id} className="tf-statement">
        {st.text&&st.text!==q.prompt&&<Text content={st.text} className="tf-statement-text whitespace-pre-wrap"/>}
        <div className={'tf-line'+(images.length?' tf-picture':'')}>

          <QuestionImages images={images}/>
          <div className="tf-options" role="group" aria-label={'Nhận định '+(i+1)}>
            {['T','F'].map(option=><button key={option} type="button" disabled={locked} data-choice={option}
              aria-pressed={value?.[st.id]===option} onClick={()=>onChange({...value,[st.id]:option})}>
              {q.binaryStyle!=='tick'&&value?.[st.id]===option&&<Check size={21} aria-hidden="true"/>}
              {q.binaryStyle==='tick'?(option==='T'?'✓':'✗'):(option==='T'?'True':'False')}
            </button>)}
          </div>
        </div>
      </div>;
    })}
    </div>
  </div>;
}

export function BinaryExamples({items, Text}) {
  return items?.map(example => <div key={example.id} className="exam-example rounded-xl border border-blue-200 bg-blue-50 p-3 space-y-2">
    <p className="flex items-center gap-2 text-sm font-bold text-blue-800"><LockKeyhole size={14} aria-hidden="true"/> Câu mẫu · Không tính điểm</p>
    <TrueFalseBoard q={example} Text={Text} locked
      value={Object.fromEntries(example.statements.map(statement=>[statement.id,statement.answer]))} />
  </div>);
}
