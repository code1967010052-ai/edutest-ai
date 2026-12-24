import { verifiedTeacher } from '../_lib/teacherSession.js';
import { getStorageProvider } from '../_lib/storage/index.js';
import { reserveUpload } from '../_lib/listeningRate.js';
import { CHUNK_SIZE, MAX_BYTES, googleApi, withDriveToken, handlerError, seal, unseal, requestJson, problem } from '../_lib/drive.js';

const formats = new Map(Object.entries({
  pdf:'application/pdf', docx:'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  png:'image/png', jpg:'image/jpeg', jpeg:'image/jpeg', mp3:'audio/mpeg'
}));

export default async function materials(req,res) {
  res.setHeader('Cache-Control','private, no-store');
  try {
    if (req.method !== 'POST') throw problem(405,'POST only');
    const user = await verifiedTeacher(req);
    const {uid,sid} = user;
    if (!sid || !/^[\w-]{1,120}$/.test(uid)) throw problem(403,'Hãy đăng nhập lại.');
    const store = getStorageProvider();
    const scope = {ownerId:uid,workspaceId:'private_'+uid,category:'sources'};
    const {action,name,size,page,session,data,offset,remoteId} = requestJson(req);
    if (action === 'list') {
      const props = {...scope,edutestStorage:'asset-v1'};
      const q = ['trashed=false', ...Object.entries(props).map(([k,v]) =>
        "appProperties has { key='"+k+"' and value='"+v+"' }")].join(' and ');
      const params = new URLSearchParams({q,fields:'nextPageToken,files(id,name,size,sha256Checksum)',orderBy:'createdTime desc',pageSize:'30'});
      if (page) params.set('pageToken',page);
      const result = await withDriveToken(token => googleApi('https://www.googleapis.com/drive/v3/files?'+params,token));
      return res.status(200).json(await result.json());
    }
    if (action === 'start') {
      const mimeType = formats.get(String(name).split('.').pop().toLowerCase());
      if (!mimeType || typeof name !== 'string' || !/^[^\\/\x00-\x1f]{1,145}\.\w+$/.test(name) ||
          !Number.isSafeInteger(size) || size<1 || size>MAX_BYTES) throw problem(400,'Kiểm tra tên, định dạng và dung lượng tệp (tối đa 50 MB).');
      const release = await reserveUpload(user);
      try {
        const {uploadUrl} = await store.startResumableUpload({...scope,fileName:name,size,mimeType});
        return res.status(200).json({session:seal({kind:'material',uid,sid,size,mimeType,url:uploadUrl,ts:Date.now()}),step:CHUNK_SIZE});
      } catch(e) { await release(); throw e; }
    }
    if (!Number.isSafeInteger(offset) || offset<0 || offset%CHUNK_SIZE) throw problem(400,'Vị trí không hợp lệ.');
    if (action === 'write') {
      const s = unseal(session);
      if (s.kind!=='material' || s.uid!==uid || s.sid!==sid || Date.now()-s.ts>2700000) throw problem(403,'Phiên tải không hợp lệ.');
      const chunk = Buffer.from(String(data || ''),'base64');
      if (!chunk.length || chunk.length!==Math.min(CHUNK_SIZE,s.size-offset)) throw problem(400,'Thiếu dữ liệu.');
      const result = await store.uploadResumableChunk({uploadUrl:s.url,chunk,start:offset,totalSize:s.size,mimeType:s.mimeType});
      if (result.done !== (offset+chunk.length===s.size)) throw problem(502,'Drive chưa xác nhận đủ dữ liệu.');
      return res.status(200).json({done:result.done,checksum:result.checksum || ''});
    }
    if (action === 'read') {
      let expected;
      const {body} = await store.readFile({
        remoteId, range:'bytes='+offset+'-'+(offset+CHUNK_SIZE-1),
        authorize(meta) {
          if (Object.keys(scope).some(k=>meta[k]!==scope[k])) throw problem(403,'Không có quyền đọc tệp.');
          if (offset>=meta.size || meta.size>MAX_BYTES) throw problem(400,'Kích thước không hợp lệ.');
          expected = Math.min(meta.size-offset,CHUNK_SIZE);
        }
      });
      if (body.length!==expected) throw problem(502,'Thiếu dữ liệu.');
      return res.status(200).json({data:body.toString('base64')});
    }
    throw problem(400,'Thao tác không hợp lệ.');
  } catch(e) { handlerError(res,e); }
}
