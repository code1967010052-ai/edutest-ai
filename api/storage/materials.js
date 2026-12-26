import { verifiedTeacher } from '../_lib/teacherSession.js';
import { getStorageProvider } from '../_lib/storage/index.js';
import { reserveUpload } from '../_lib/listeningRate.js';
import { CHUNK_SIZE, MAX_BYTES, googleApi, withDriveToken, handlerError, seal, unseal, requestJson, problem } from '../_lib/drive.js';

const STEP = 3 * CHUNK_SIZE;

// Ask Drive for the committed offset after an ambiguous network failure.
async function probe(s) {
  const response=await fetch(s.url,{method:'PUT',redirect:'manual',
    headers:{'Content-Range':'bytes */'+s.size,'Content-Length':'0'}});
  if(response.status===308){
    const range=response.headers.get('range');
    const match=range?.match(/^bytes=0-(\d+)$/i);
    if(range && !match) throw problem(502,'Drive trả vị trí không hợp lệ.');
    const offset=match?Number(match[1])+1:0;
    if(offset>=s.size) throw problem(502,'Đang chờ Drive xác nhận.');
    return {offset,done:false};
  }
  if(response.ok){
    const file=await response.json();
    if(file.id && Number(file.size)===s.size) return {done:true,remoteId:file.id,checksum:file.sha256Checksum || ''};
  }
  if(response.status===404 || response.status===410) throw problem(410,'Phiên đã hết hạn. Làm mới kho để kiểm tra trước khi tải lại.');
  throw problem(502,'Chưa xác định được tiến độ trên Drive.');
}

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
    const {action,name,size,page,session,data,offset,remoteId,folderId} = requestJson(req);
    const driveFiles='https://www.googleapis.com/drive/v3/files';
    const matchesScope=meta=>Object.keys(scope).every(key=>meta[key]===scope[key]);
    async function checkFolder(id) {
      if (!id) return;
      if (!/^[\w-]{1,128}$/.test(id)) throw problem(400,'Thư mục không hợp lệ.');
      const result=await withDriveToken(token=>googleApi(driveFiles+'/'+id+'?fields=trashed,appProperties',token));
      const folder=await result.json();
      if(folder.trashed || folder.appProperties?.edutestStorage!=='material-folder-v1' || !matchesScope(folder.appProperties))
        throw problem(403,'Không có quyền dùng thư mục.');
    }
    if(action==='folder') {
      const title=String(name || '').trim();
      if(!title || title.length>80 || /[\x00-\x1f/\\]/.test(title)) throw problem(400,'Tên thư mục cần từ 1 đến 80 ký tự.');
      const parent=await store.ensureWorkspaceFolder(scope);
      const result=await withDriveToken(token=>googleApi(driveFiles+'?fields=id,name',token,{
        method:'POST',headers:{'content-type':'application/json'},
        body:JSON.stringify({name:title,mimeType:'application/vnd.google-apps.folder',parents:[parent.id],
          appProperties:{...scope,edutestStorage:'material-folder-v1'}})
      }));
      return res.status(200).json(await result.json());
    }
    if(action==='trashFolder') {
      if(typeof remoteId!=='string' || !remoteId) throw problem(400,'Thiếu mã thư mục.');
      await checkFolder(remoteId);
      const q=['trashed=false', "appProperties has { key='materialFolder' and value='"+remoteId+"' }",
        ...Object.entries(scope).map(([key,value])=>"appProperties has { key='"+key+"' and value='"+value+"' }")].join(' and ');
      const params=new URLSearchParams({q,fields:'files(id),nextPageToken',pageSize:'1'});
      const result=await withDriveToken(token=>googleApi(driveFiles+'?'+params,token));
      const contents=await result.json();
      if(contents.files?.length || contents.nextPageToken) throw problem(409,'Hãy chuyển các tệp ra ngoài trước khi xóa thư mục.');
      await withDriveToken(token=>googleApi(driveFiles+'/'+encodeURIComponent(remoteId),token,{
        method:'PATCH',headers:{'content-type':'application/json'},body:JSON.stringify({trashed:true})
      }));
      return res.status(200).json({ok:true});
    }
    if(action==='trash'){
      const meta=await store.getMetadata({remoteId});
      if(!matchesScope(meta)) throw problem(403,'Bạn chỉ có thể xóa tệp trong kho của mình.');
      await withDriveToken(token=>googleApi(driveFiles+'/'+encodeURIComponent(meta.remoteId)+'?fields=id,trashed',token,{
        method:'PATCH',headers:{'content-type':'application/json'},
        body:JSON.stringify({trashed:true})
      }));
      return res.status(200).json({ok:true});
    }
    if(action==='move'){
      const meta=await store.getMetadata({remoteId});
      if(!matchesScope(meta)) throw problem(403,'Không có quyền sửa tệp.');
      await checkFolder(folderId);
      await withDriveToken(token=>googleApi(driveFiles+'/'+encodeURIComponent(meta.remoteId)+'?fields=id',token,{
        method:'PATCH',headers:{'content-type':'application/json'},
        body:JSON.stringify({appProperties:{materialFolder:folderId || null}})
      }));
      return res.status(200).json({ok:true});
    }
    if (action === 'list') {
      const props = scope;
      const q = ['trashed=false', "(appProperties has { key='edutestStorage' and value='asset-v1' } or appProperties has { key='edutestStorage' and value='material-folder-v1' })", ...Object.entries(props).map(([k,v]) =>
        "appProperties has { key='"+k+"' and value='"+v+"' }")].join(' and ');
      const params = new URLSearchParams({q,fields:'nextPageToken,files(id,name,size,mimeType,sha256Checksum,appProperties)',orderBy:'createdTime desc',pageSize:'100'});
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
        return res.status(200).json({session:seal({kind:'material',uid,sid,size,mimeType,url:uploadUrl,ts:Date.now()}),step:STEP});
      } catch(e) { await release(); throw e; }
    }
    if (!Number.isSafeInteger(offset) || offset<0) throw problem(400,'Vị trí không hợp lệ.');
    if (action === 'write' || action === 'probe') {
      const s = unseal(session);
      if (s.kind!=='material' || s.uid!==uid || s.sid!==sid || Date.now()-s.ts>2700000) throw problem(403,'Phiên tải không hợp lệ.');
      if(action==='probe') return res.status(200).json(await probe(s));
      const chunk = Buffer.from(String(data || ''),'base64');
      if (!chunk.length || chunk.length!==Math.min(STEP,s.size-offset)) throw problem(400,'Thiếu dữ liệu.');
      const result = await store.uploadResumableChunk({material:true,uploadUrl:s.url,chunk,start:offset,totalSize:s.size,mimeType:s.mimeType});
      if (result.done !== (offset+chunk.length===s.size)) throw problem(502,'Drive chưa xác nhận đủ dữ liệu.');
      return res.status(200).json({done:result.done,remoteId:result.remoteId,checksum:result.checksum || ''});
    }
    if (action === 'read') {
      let expected;
      const {body} = await store.readFile({
        remoteId, material:true, range:'bytes='+offset+'-'+(offset+STEP-1),
        authorize(meta) {
          if (Object.keys(scope).some(k=>meta[k]!==scope[k])) throw problem(403,'Không có quyền đọc tệp.');
          if (offset>=meta.size || meta.size>MAX_BYTES) throw problem(400,'Kích thước không hợp lệ.');
          expected = Math.min(meta.size-offset,STEP);
        }
      });
      if (body.length!==expected) throw problem(502,'Thiếu dữ liệu.');
      return res.status(200).json({data:body.toString('base64')});
    }
    throw problem(400,'Thao tác không hợp lệ.');
  } catch(e) { handlerError(res,e); }
}
