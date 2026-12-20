import { reserveUpload } from '../_lib/listeningRate.js';
import { verifiedTeacher } from '../_lib/teacherSession.js';
import { accessToken, googleApi, MAX_BYTES, CHUNK_SIZE, requestJson, handlerError, seal, must, problem } from '../_lib/drive.js';
export default async function handler(req, res) {
  try {
    if (req.method !== 'POST') return res.status(405).json({ error: 'POST only' });
    const uploader = await verifiedTeacher(req);
    const { name, size, mimeType } = requestJson(req);
    const length = Number(size);
    if (!Number.isSafeInteger(length) || length < 1 || length > MAX_BYTES) throw problem(400, 'MP3 phải từ 1 byte đến 50 MB.');
    if (!/^[^\\/]{1,150}\.(mp3|m4a|wav|ogg)$/i.test(String(name || ''))) throw problem(400, 'Tên file phải là MP3, M4A, WAV hoặc OGG.');
    if (!['audio/mpeg', 'audio/mp3', 'audio/mp4', 'audio/x-m4a', 'audio/wav', 'audio/x-wav', 'audio/ogg', ''].includes(mimeType || '')) throw problem(400, 'Định dạng âm thanh không được chấp nhận.');
    const contentType = mimeType || 'audio/mpeg';
    const release = await reserveUpload(uploader);
    try {
      const token = await accessToken();
      // drive.file cannot automatically access an existing manually created folder.
      // Fail closed instead of writing elsewhere without the owner's knowledge.
      const folderId = must('GOOGLE_DRIVE_FOLDER_ID');
      await googleApi(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(folderId)}?fields=id,mimeType&supportsAllDrives=false`, token);
      const metadata = { name: name.replace(/[^\w.() -]/g, '_'), mimeType: contentType, parents: [folderId], appProperties: { edutest: 'listening-v34' }, description: 'EduTest AI Listening (v34)' };
      const upstream = await googleApi('https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&fields=id,name,mimeType,size,webViewLink', token, { method: 'POST', headers: { 'content-type':'application/json; charset=utf-8', 'x-upload-content-type': contentType, 'x-upload-content-length': String(length) }, body: JSON.stringify(metadata) });
      const uploadUrl = upstream.headers.get('location');
      if (!uploadUrl || !uploadUrl.startsWith('https://www.googleapis.com/')) throw problem(502, 'Google không trả URL tải lên.');
      res.status(200).json({ session: seal({ uploadUrl, size:length, mimeType:contentType, sid:uploader.sid, uid:uploader.uid, ts:Date.now() }), chunkSize:CHUNK_SIZE });
    } catch (error) {
      await release();
      throw error;
    }
  } catch (error) {
    if (error.retryAfter) res.setHeader('Retry-After', String(error.retryAfter));
    handlerError(res, error);
  }
}
