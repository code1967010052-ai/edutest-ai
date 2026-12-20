export const indices=value=>String(value??'').split(',').filter(x=>/^\d+$/.test(x)).map(Number);
export const canonical=values=>[...new Set(values)].sort((a,b)=>a-b).join(',');
export function selectChoice(value,index,multiple){
  if(!multiple)return String(index);
  const selected=indices(value);
  return canonical(selected.includes(index)?selected.filter(x=>x!==index):[...selected,index]);
}
export function describeChoices(q,value){
  return indices(value).map(i=>String.fromCharCode(65+i)+'. '+(q.options[i]||'')).join(' · ')||'—';
}
