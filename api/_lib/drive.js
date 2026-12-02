import crypto from 'node:crypto';

const GOOGLE_TOKEN_URL = 'https://oauth2.googleapis.com/token';
const DRIVE_SCOPE = 'https://www.googleapis.com/auth/drive.file';
const MAX_BYTES = 50 * 1024 * 1024;
const CHUNK_SIZE = 1024 * 1024;

function problem(status, message) { const err = new Error(message); err.status = status; return err; }
function must(name) { const value = process.env[name]; if (!value) throw problem(503, `Chưa cấu hình ${name} trên Vercel.`); return value; }
function same(a, b) {
  const x = Buffer.from(String(a || '')); const y = Buffer.from(String(b || ''));
  return x.length === y.length && crypto.timingSafeEqual(x, y);
}
function admin(req) {
  const expected = must('LISTENING_ADMIN_KEY');
  if (expected.length < 24) throw problem(503, 'LISTENING_ADMIN_KEY phải có ít nhất 24 ký tự ngẫu nhiên.');
  if (!same(req.headers['x-edutest-admin-key'], expected)) throw problem(403, 'Không có quyền tải âm thanh.');
}

// V35: Authenticate a real, verified Google account on the SERVER. Never trust
// currentUser.role / localStorage / client supplied teacher names as authorization.
// Only explicitly approved Google emails may upload to the owner's shared Drive.
async function teacher(req) {
  const authorization = String(req.headers.authorization || '');
  const idToken = /^Bearer ([A-Za-z0-9._-]{100,6000})$/.exec(authorization)?.[1];
  if (!idToken) throw problem(401, 'Giáo viên cần kết nối tài khoản Google để tải MP3 (không dùng mã quản trị).');
  const allowlist = String(process.env.LISTENING_TEACHER_EMAILS || '').split(/[;,\s]+/)
    .map(v => v.toLowerCase().trim()).filter(Boolean);
  if (!allowlist.length) throw problem(503, 'Quản trị viên chưa cấu hình LISTENING_TEACHER_EMAILS trên Vercel Preview.');
  const endpoint = `https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(idToken)}`;
  const response = await fetch(endpoint, {method:'GET', cache:'no-store'});
  if (!response.ok) throw problem(401, 'Phiên Google đã hết hạn. Hãy xác thực lại.');
  const data = await response.json();
  const email = String(data.email || '').toLowerCase();
  if (data.aud !== must('GOOGLE_CLIENT_ID') ||
      !['accounts.google.com','https://accounts.google.com'].includes(data.iss) ||
      String(data.email_verified) !== 'true' ||
      !email || !allowlist.includes(email) ||
      Number(data.exp || 0) <= Math.floor(Date.now()/1000)) {
    throw problem(403, 'Tài khoản Google này chưa được cấp quyền tải bài nghe trên EduTest AI.');
  }
  return {email, sub:String(data.sub || '')};
}

function getOrigin(req) {
  const host = req.headers.host || '';
  if (!/^[a-zA-Z0-9.-]+(?::\d+)?$/.test(host) || !host.endsWith('.vercel.app') && host !== 'edutest-ai-one.vercel.app' && host !== 'localhost:3000') throw problem(400, 'Host không được phép.');
  return `https://${host}`;
}
function signedState(data) {
  const value = Buffer.from(JSON.stringify(data)).toString('base64url');
  const signature = crypto.createHmac('sha256', must('LISTENING_ADMIN_KEY')).update(value).digest('base64url');
  return `${value}.${signature}`;
}
function verifyState(state) {
  const [value, signature] = String(state || '').split('.');
  if (!value || !signature) throw problem(400, 'OAuth state không hợp lệ.');
  const expected = crypto.createHmac('sha256', must('LISTENING_ADMIN_KEY')).update(value).digest('base64url');
  if (!same(signature, expected)) throw problem(403, 'OAuth state không khớp.');
  let payload;
  try { payload = JSON.parse(Buffer.from(value, 'base64url').toString()); } catch { throw problem(400, 'OAuth state không đọc được.'); }
  if (Math.abs(Date.now() - payload.ts) > 5 * 60 * 1000) throw problem(403, 'OAuth state đã hết hạn.');
  return payload;
}
async function exchangeGoogleToken(params) {
  const res = await fetch(GOOGLE_TOKEN_URL, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ client_id: must('GOOGLE_CLIENT_ID'), client_secret: must('GOOGLE_CLIENT_SECRET'), ...params }) });
  const json = await res.json();
  if (!res.ok) throw problem(502, `Google OAuth lỗi: ${json.error || res.status}. ${json.error_description || ''}`);
  return json;
}
async function accessToken() {
  const token = await exchangeGoogleToken({ grant_type: 'refresh_token', refresh_token: must('GOOGLE_REFRESH_TOKEN') });
  return token.access_token;
}
async function googleApi(url, access, opts = {}) {
  const response = await fetch(url, { ...opts, headers: { authorization: `Bearer ${access}`, ...opts.headers } });
  if (!response.ok) {
    let detail = ''; try { detail = (await response.text()).slice(0, 250); } catch {}
    throw problem(response.status === 403 ? 403 : 502, `Google Drive từ chối (${response.status}): ${detail}`);
  }
  return response;
}
function requestJson(req) {
  if (typeof req.body === 'object' && req.body !== null) return req.body;
  try { return JSON.parse(req.body || '{}'); } catch { throw problem(400, 'JSON không hợp lệ.'); }
}
function handlerError(res, error) {
  const status = error.status || 500;
  console.error('EduTest Drive API:', status, error.message);
  if (!res.headersSent) res.status(status).json({ error: status >= 500 && status !== 503 ? 'Dịch vụ Drive gặp lỗi. Kiểm tra log Vercel.' : error.message });
}
function sessionCryptKey() { return crypto.createHash('sha256').update(`edutest-session-v35|${must('GOOGLE_CLIENT_SECRET')}`).digest(); }
function seal(obj) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', sessionCryptKey(), iv);
  const encrypted = Buffer.concat([cipher.update(JSON.stringify(obj)), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), encrypted]).toString('base64url');
}
function unseal(value) {
  try {
    const raw = Buffer.from(String(value || ''), 'base64url');
    const decipher = crypto.createDecipheriv('aes-256-gcm', sessionCryptKey(), raw.subarray(0, 12));
    decipher.setAuthTag(raw.subarray(12, 28));
    return JSON.parse(Buffer.concat([decipher.update(raw.subarray(28)), decipher.final()]).toString());
  } catch { throw problem(400, 'Phiên tải file không hợp lệ.'); }
}

export { DRIVE_SCOPE, MAX_BYTES, CHUNK_SIZE, problem, must, admin, teacher, getOrigin, signedState, verifyState, exchangeGoogleToken, accessToken, googleApi, requestJson, handlerError, seal, unseal };
