const text=value=>String(value??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');

export function pinSheet(cards,label){
  const pages=[];
  for(let i=0;i<cards.length;i+=10){
    const rows=cards.slice(i,i+10).map(s=>`<article>
      <header><b>EduTest AI</b><span>${text(label)} · Số ${text(s.number)}</span></header>
      <h2>${text(s.name)}</h2>
      <div>Mã học sinh <b>${text(s.code||'—')}</b></div>
      <footer><strong>PIN <em>${text(s.pin)}</em></strong><small>Em giữ bí mật<br>mã của mình nhé!</small></footer>
    </article>`).join('');
    pages.push('<section>'+rows+'</section>');
  }
  return `<!doctype html><html lang="vi"><head><meta charset="utf-8">
  <title>EduTest AI - Thẻ PIN</title><style>
  @page{size:A4 portrait;margin:12mm}
  *{box-sizing:border-box}
  body{margin:0;color:#102448;font:11pt/1.2 Arial,sans-serif}
  section{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));break-after:page}
  section:last-child{break-after:auto}
  article{overflow-wrap:anywhere;min-height:54mm;border:1px dashed #778297;
    padding:5mm;break-inside:avoid;display:flex;flex-direction:column;justify-content:space-between;gap:1.5mm}
  header,footer{display:flex;justify-content:space-between;align-items:center;gap:3mm}
  header{color:#164e98;font-size:10pt}
  header b,strong{white-space:nowrap}
  span,small{text-align:right}
  h2{font-size:15pt;margin:0;color:#101827}
  footer{border-top:1px solid #ced6e6;padding-top:2mm}
  em{font:700 20pt monospace;letter-spacing:0.6mm;color:#123d81}
  @media screen{body{background:#edf1f8;padding:8px}section{max-width:186mm;margin:0 auto 14px;background:white}}
  @media screen and (max-width:670px){section{grid-template-columns:1fr}}
  </style></head><body>${pages.join('')}</body></html>`;
}
