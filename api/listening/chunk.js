import { verifiedTeacher } from '../_lib/teacherSession.js';
import { CHUNK_SIZE, problem, handlerError, unseal } from '../_lib/drive.js';
export const config = { api: { bodyParser: false } };
async function readBuffer(req, max) {
  const chunks = []; let length = 0;
  for await (const chunk of req) { length += chunk.length; if (length > max) throw problem(413, 'Chunk vượt 1 MB.'); chunks.push(chunk); }
  return Buffer.concat(chunks);
}
export default async function handler(req,res) {
  try {
    if (req.method !== 'PUT') return res.status(405).json({error:'PUT only'});
    const uploader = await verifiedTeacher(req);
    const session = unseal(req.headers['x-edutest-upload-session']);
    if (session.uid !== uploader.uid || !session.sid || session.sid !== uploader.sid || !session.uploadUrl) throw problem(403, 'Phiên tải không thuộc tài khoản giáo viên này.');
    if (Date.now() - session.ts > 45*60*1000) throw problem(403, 'Phiên tải đã hết hạn.');
    const start = Number(req.headers['x-edutest-offset']);
    const body = await readBuffer(req, CHUNK_SIZE);
    if (!Number.isSafeInteger(start) || start < 0 || start + body.length > session.size || body.length < 1 || (start + body.length < session.size && body.length !== CHUNK_SIZE)) throw problem(400, 'Chunk hoặc vị trí không hợp lệ.');
    const end = start + body.length - 1;
    const upload = await fetch(session.uploadUrl, { method: 'PUT', headers: { 'content-type':session.mimeType, 'content-length':String(body.length), 'content-range':`bytes ${start}-${end}/${session.size}` }, body });
    if (upload.status === 308) return res.status(200).json({done:false, nextOffset:end+1});
    if (!upload.ok) throw problem(502, `Google Drive không nhận chunk (HTTP ${upload.status}).`);
    const result = await upload.json();
    if (!/^[\w-]{8,}$/.test(result.id || '')) throw problem(502,'Google không trả mã file hợp lệ.');
    res.status(200).json({ done:true, id:result.id, name:result.name, mediaUrl:`/api/listening/audio?id=${encodeURIComponent(result.id)}` });
  } catch (error) { handlerError(res,error); }
}
