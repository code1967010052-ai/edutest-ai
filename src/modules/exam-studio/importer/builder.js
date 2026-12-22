export const WORD='unscramble_letters', SENTENCE='sentence_builder';
export const isBuilder=q=>q.type===WORD||q.type===SENTENCE;
const segmenter=Intl.Segmenter&&new Intl.Segmenter('vi',{granularity:'grapheme'});
export function letters(text){
  const normalized=text.normalize('NFC');
  if(segmenter)return Array.from(segmenter.segment(normalized),x=>x.segment);
  return normalized.match(/\P{M}\p{M}*|\p{M}+/gu)||[];
}
const words=text=>text.normalize('NFC').trim().split(/\s+/u).filter(Boolean);
const key=text=>text.trim().normalize('NFC').toLowerCase();
export const tile=text=>({id:crypto.randomUUID(),text});
export function shuffle(items){
  const next=[...items];
  for(let i=next.length-1;i>0;i--){
    const j=Math.floor(Math.random()*(i+1));
    [next[i],next[j]]=[next[j],next[i]];
  }
  if(next.length>1&&next[0].text!=null&&next.every((x,i)=>x.text===items[i].text))next.push(next.shift());
  return next;
}

function tokens(type,text,punctuation){
  if(type===WORD)return words(text).flatMap(letters);
  return words(punctuation==='separate'?text.replace(/([.,!?;:…]+)/gu,' $1 '):text);
}

export function generate(type,answer,punctuation='attached',extras=[]){
  const parts=tokens(type,answer,punctuation).map(tile);
  return {parts,extras,punctuation,order:shuffle([...parts,...extras]).map(t=>t.id)};
}

// Changing punctuation should not split teacher-defined phrases into words.
export function repunctuate(builder,punctuation){
  const parts=[];
  for(const t of builder.parts){
    if(punctuation==='attached'){
      if(parts.length&&/^[.,!?;:…]+$/u.test(t.text)){
        const prev=parts.pop();
        parts.push({...prev,text:prev.text+t.text});
      }else parts.push(t);
    }else{
      const chunks=t.text.split(/([.,!?;:…]+)/u).map(x=>x.trim()).filter(Boolean);
      chunks.forEach((text,i)=>parts.push(i?tile(text):{...t,text}));
    }
  }
  return {...builder,parts,punctuation,order:shuffle([...parts,...builder.extras]).map(t=>t.id)};
}

// Phân biệt chuỗi sắp xếp chữ cái ("a / c / t") với chuỗi sắp xếp từ thành câu ("kite / a / It's")
export function parseSlashPieces(rawText) {
  const cleaned = String(rawText || '')
    .normalize('NFC')
    .replace(/\n\s*[_.…\-–—]{3,}\s*$/u, '')
    .replace(/\s*(?:→|->|=>)\s*[_.…\-–—]*\s*$/u, '')
    .replace(/\s+[_.…]{3,}\s*$/u, '')
    .trim();
  if (!cleaned.includes('/')) return [];
  return cleaned
    .split(/\s*\/\s*/u)
    .map((p) => p.trim())
    .filter(Boolean);
}

export function detectSlashBuilderKind(rawText) {
  const pieces = parseSlashPieces(rawText);
  if (pieces.length < 2) return null;
  if (pieces.length >= 3 && pieces.every((x) => /^\p{L}\p{M}*$/u.test(x))) {
    return WORD;
  }
  // Chuỗi sắp xếp từ: có ít nhất 1 từ dài >= 2 ký tự (kể cả viết tắt It's, I'm, Don't, Let's) và không chứa câu quá dài
  const allWordLike = pieces.every(
    (x) => x.length <= 45 && /[\p{L}\p{N}]/u.test(x) && !/^(?:true|false|yes|no|t|f)$/i.test(x)
  );
  const hasMultiCharWord = pieces.some((x) => /[\p{L}\p{N}]{2,}/u.test(x));
  if (allWordLike && hasMultiCharWord) {
    return SENTENCE;
  }
  return null;
}

export function prepareBuilder(q){
  if(q.builder||((q.isExample||q.manualType)&&!isBuilder(q)))return q;
  const raw=String(q.scrambledLetters||q.prompt||'').trim().normalize('NFC');
  const pieces=parseSlashPieces(raw);
  const detectedKind=detectSlashBuilderKind(raw);
  const detectedLetters=detectedKind===WORD;
  const detectedSentence=detectedKind===SENTENCE;

  // Sửa lỗi: nếu có chuỗi từ phân tách bằng "/" (VD: "kite / a / It's") mà đang bị gán nhầm WORD hoặc needs_review -> chuyển sang SENTENCE
  if(detectedSentence&&!q.manualType&&(q.type===WORD||(pieces.length>=3&&['needs_review','look_and_write','short_answer'].includes(q.type)))){
    q={...q,type:SENTENCE,scrambledLetters:'',needsReview:false,reviewReason:''};
  } else if(detectedLetters&&['needs_review','look_and_write','short_answer'].includes(q.type)){
    q={...q,type:WORD,needsReview:false,reviewReason:''};
  }
  if(!isBuilder(q))return q;

  const answer=String(q.answer??'');
  const builder=generate(q.type,answer);

  if(q.type===SENTENCE&&pieces.length>=2){
    if(!answer){
      // Giữ nguyên từng từ/cụm viết tắt (It's, I'm, Don't, Let's) và đúng thứ tự trong đề gốc, KHÔNG tự tạo đáp án
      builder.parts=pieces.map((text,i)=>({id:q.id+'-tile-'+i,text}));
      builder.order=builder.parts.map(t=>t.id);
      const isRawPrompt=raw===String(q.prompt||'').trim().normalize('NFC')||parseSlashPieces(q.prompt).length>=2;
      return {...q,answer,builder,scrambledLetters:'',prompt:isRawPrompt?'Sắp xếp từ thành câu.':q.prompt};
    }
    // Khi đã có đáp án: giữ thứ tự thẻ ban đầu theo tài liệu gốc nếu khớp bộ từ
    const pool=[...builder.parts];
    const order=pieces.map(text=>{
      const index=pool.findIndex(t=>key(t.text)===key(text));
      return index<0?null:pool.splice(index,1)[0].id;
    });
    if(!pool.length&&order.every(Boolean))builder.order=order;
    const isRawPrompt=raw===String(q.prompt||'').trim().normalize('NFC')||parseSlashPieces(q.prompt).length>=2;
    return {...q,answer,builder,scrambledLetters:'',prompt:isRawPrompt?'Sắp xếp từ thành câu.':q.prompt};
  }

  const source=q.type===WORD&&(detectedLetters||q.scrambledLetters)
    ? (detectedLetters?pieces:letters(raw.replace(/[\s/-]/gu,''))):[];
  if(source.length&&answer){
    const pool=[...builder.parts];
    const order=source.map(text=>{
      const index=pool.findIndex(t=>key(t.text)===key(text));
      return index<0?null:pool.splice(index,1)[0].id;
    });
    if(!pool.length&&order.every(Boolean))builder.order=order;
  }
  if(source.length&&!answer){
    builder.parts=source.map((text,i)=>({id:q.id+'-tile-'+i,text}));
    builder.order=builder.parts.map(t=>t.id);
  }
  return {...q,answer,builder,prompt:source.length&&raw===q.prompt?.trim().normalize('NFC')?'Sắp xếp chữ cái thành từ.':q.prompt};
}

export function projectBuilder(q){
  const {parts,extras,order,punctuation}=q.builder;
  const all=new Map([...parts,...extras].map(t=>[t.id,t]));
  const cards=order.map(id=>all.get(id)).filter(Boolean);
  const groups=q.type===WORD&&q.answer?.trim()?words(q.answer).map(w=>letters(w).length):[parts.length];
  return {type:q.type,prompt:q.prompt||'',builder:{cards,groups,punctuation}};
}
export const size=b=>b.groups.reduce((a,n)=>a+n,0);
export function filled(b,ids){
  return Array.isArray(ids)&&ids.length===size(b)&&ids.length>0&&new Set(ids).size===ids.length&&ids.every(id=>b.cards.some(t=>t.id===id));
}
export function assembled(q,ids){
  if(!Array.isArray(ids))return '';
  const text=ids.map(id=>q.builder.cards.find(t=>t.id===id)?.text||'');
  if(q.type===SENTENCE){
    const line=text.join(' ');
    return q.builder.punctuation==='separate'?line.replace(/\s+([.,!?;:…]+)/gu,'$1'):line;
  }
  return q.builder.groups.map(n=>text.splice(0,n).join('')).join(' ').trim();
}
export function correctBuilder(q,ids){
  return !!q.answer?.trim()&&filled(q.builder,ids)&&key(assembled(q,ids))===key(words(q.answer).join(' '));
}
export function builderKey(q){
  if(q.type!==WORD)return q.builder.parts.map(t=>t.id);
  const pool=[...q.builder.parts];
  return tokens(WORD,q.answer||'').map(text=>{
    const i=pool.findIndex(t=>key(t.text)===key(text));
    return i<0?'':pool.splice(i,1)[0].id;
  });
}
export function validBuilder(q){
  const {cards}=q.builder;
  const ordered=q.builderKey;
  return (q.type!==WORD||cards.length===ordered.length)&&cards.every(t=>t.text.trim()&&(q.type!==WORD||letters(t.text).length===1))&&
    new Set(cards.map(t=>t.id)).size===cards.length&&correctBuilder(q,ordered);
}
export function place(ids,id,index){
  const next=ids.filter(x=>x!==id);
  next.splice(index,0,id);
  return next;
}
