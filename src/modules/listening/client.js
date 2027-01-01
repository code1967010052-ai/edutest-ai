import { ensureAuth } from '../../firebase';

async function request(endpoint, account, body, extra) {
  const token = await (await ensureAuth()).getIdToken(body?.action==='login');
  const response = await fetch('/api/listening/' + endpoint, {
    method: extra ? 'PUT' : 'POST',
    credentials: 'same-origin',
    redirect: 'error',
    headers: {
      authorization: 'Bearer ' + token,
      'x-edutest-account': account || '',
      'content-type': extra ? 'application/octet-stream' : 'application/json',
      ...extra,
    },
    body: extra ? body : JSON.stringify(body),
  });
  const data = await response.json().catch(() => null);
  if (!data) throw new Error('Máy chủ âm thanh chưa sẵn sàng (HTTP ' + response.status + ').');
  if (!response.ok) throw Object.assign(new Error(data.error || 'Không thể kết nối máy chủ.'),{status:response.status});
  return data;
}

export const staffSession = (account, payload) => request('me',account,payload);

export async function uploadListeningFile(account, file, progress) {
  const begin = await request('start',account,{name:file.name,size:file.size,mimeType:file.type});
  if (!Number.isSafeInteger(begin.chunkSize) || begin.chunkSize < 1 || !begin.session) {
    throw new Error('Phiên tải không hợp lệ.');
  }
  let offset = 0;
  while (offset < file.size) {
    const slice = file.slice(offset,offset + begin.chunkSize);
    const part = await request('chunk',account,slice,{
      'x-edutest-upload-session':begin.session,
      'x-edutest-offset':String(offset),
    });
    offset += slice.size;
    if (part.done && offset === file.size && part.mediaUrl) return part.mediaUrl;
    if (part.nextOffset !== offset) throw new Error('Drive chưa xác nhận phần dữ liệu vừa tải.');
    progress(Math.round(offset * 100 / file.size));
  }
  throw new Error('Drive chưa xác nhận hoàn tất file.');
}
