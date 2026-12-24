export async function transfer({call,session,step,file,encode,progress,recover}) {
  let offset=0, failures=0;
  while(offset<file.size) {
    await progress(offset);
    const data=await encode(file.slice(offset,offset+step));
    let result;
    try {
      result=await call({action:'write',session,offset,data});
    } catch(error) {
      while(true) {
        await recover(error,++failures);
        try {
          result=await call({action:'probe',session,offset});
          break;
        } catch(next) { error=next; }
      }
      if(result.done) return result;
      if(!Number.isSafeInteger(result.offset) || result.offset<0 || result.offset>=file.size)
        throw Error('Drive chưa xác nhận vị trí tải.');
      if(result.offset>offset) failures=0;
      offset=result.offset;
      continue;
    }
    if(result.done) return result;
    offset+=step;
    failures=0;
  }
  throw Error('Chưa nhận xác nhận lưu tệp.');
}

export function category(name) {
  const ext=name.split('.').pop().toLowerCase();
  return ({pdf:'PDF',docx:'Word',png:'Ảnh',jpg:'Ảnh',jpeg:'Ảnh',mp3:'Âm thanh'})[ext] || 'Khác';
}
export const fold = value => value.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().replaceAll('đ','d').trim();
