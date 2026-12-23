import crypto from 'node:crypto';

const GOOGLE_TOKEN_URL = 'https://oauth2.googleapis.com/token';
const DRIVE_SCOPE = 'https://www.googleapis.com/auth/drive.file';
const MAX_BYTES = 50 * 1024 * 1024;
const CHUNK_SIZE = 1024 * 1024;
const TOKEN_REFRESH_BUFFER_MS = 120 * 1000; // Làm mới sớm 2 phút trước khi Access Token hết hạn
const DEFAULT_TOKEN_TTL_SEC = 3000;

let tokenCache = null; // { keyHash, token, expiresAt }
let inFlightToken = null; // { keyHash, promise }

function tokenCredentialFingerprint() {
  const cid = process.env.GOOGLE_CLIENT_ID || '';
  const ref = process.env.GOOGLE_REFRESH_TOKEN || '';
  return crypto.createHash('sha256').update(`${cid}|${ref}`).digest('hex');
}

function resetAccessTokenCache() {
  tokenCache = null;
  inFlightToken = null;
}

function invalidateAccessToken(failedToken = null) {
  if (!tokenCache) return;
  if (!failedToken || tokenCache.token === failedToken) {
    tokenCache = null;
  }
}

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

// V38: Teacher authentication is handled by firebaseTeacher.js (Firebase ID tokens).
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
async function accessToken(options = {}) {
  const forceRefresh = Boolean(options?.forceRefresh);
  const keyHash = tokenCredentialFingerprint();
  const now = Date.now();

  if (!forceRefresh && tokenCache && tokenCache.keyHash === keyHash && tokenCache.expiresAt > now) {
    return tokenCache.token;
  }

  // Single-flight: nhiều request đồng thời chỉ gọi refresh token duy nhất 1 lần
  if (inFlightToken && inFlightToken.keyHash === keyHash) {
    return inFlightToken.promise;
  }

  const refreshPromise = (async () => {
    const tokenRes = await exchangeGoogleToken({
      grant_type: 'refresh_token',
      refresh_token: must('GOOGLE_REFRESH_TOKEN'),
    });
    const value = tokenRes?.access_token;
    if (typeof value !== 'string' || !value) {
      throw problem(502, 'Google OAuth không trả về access token hợp lệ.');
    }
    const rawExpiresIn = Number(tokenRes.expires_in);
    const ttlSec = Number.isFinite(rawExpiresIn) && rawExpiresIn > 0 ? rawExpiresIn : DEFAULT_TOKEN_TTL_SEC;
    const ttlMs = ttlSec * 1000;
    const usableMs = ttlMs > TOKEN_REFRESH_BUFFER_MS
      ? ttlMs - TOKEN_REFRESH_BUFFER_MS
      : Math.max(5000, Math.floor(ttlMs * 0.75));
    tokenCache = {
      keyHash,
      token: value,
      expiresAt: Date.now() + usableMs,
    };
    return value;
  })();

  inFlightToken = { keyHash, promise: refreshPromise };
  try {
    return await refreshPromise;
  } finally {
    if (inFlightToken?.promise === refreshPromise) {
      inFlightToken = null;
    }
  }
}

async function googleApi(url, access, opts = {}) {
  const { _retried401 = false, ...fetchOpts } = opts;
  const response = await fetch(url, { ...fetchOpts, headers: { authorization: `Bearer ${access}`, ...fetchOpts.headers } });
  if (response.status === 401 && !_retried401 && tokenCache && tokenCache.token === access) {
    // Nếu Access Token trong cache vừa hết hạn hoặc bị thu hồi sớm, tự làm mới đúng 1 lần cho cả Listening & Storage API
    invalidateAccessToken(access);
    const freshToken = await accessToken({ forceRefresh: true });
    return googleApi(url, freshToken, { ...fetchOpts, _retried401: true });
  }
  if (!response.ok) {
    let detail = ''; try { detail = (await response.text()).slice(0, 250); } catch {}
    // Giữ nguyên mã lỗi 403 / 502 tương thích 100% với các API Listening hiện hành, đồng thời gắn upstreamStatus cho nội bộ
    const err = problem(response.status === 403 ? 403 : 502, `Google Drive từ chối (${response.status}): ${detail}`);
    err.upstreamStatus = response.status;
    err.retried401 = _retried401;
    throw err;
  }
  return response;
}

// Chạy thao tác Google Drive với Access Token đã cache; tự làm mới và thử lại tối đa 1 lần khi gặp 401
async function withDriveToken(operation) {
  let token = await accessToken();
  try {
    return await operation(token);
  } catch (err) {
    if ((err?.upstreamStatus === 401 || err?.status === 401) && !err?.retried401) {
      invalidateAccessToken(token);
      token = await accessToken({ forceRefresh: true });
      return await operation(token);
    }
    throw err;
  }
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

export {
  DRIVE_SCOPE,
  MAX_BYTES,
  CHUNK_SIZE,
  problem,
  must,
  admin,
  getOrigin,
  signedState,
  verifyState,
  exchangeGoogleToken,
  accessToken,
  invalidateAccessToken,
  resetAccessTokenCache,
  withDriveToken,
  googleApi,
  requestJson,
  handlerError,
  seal,
  unseal,
};
