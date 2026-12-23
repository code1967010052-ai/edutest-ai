// Endpoint quản trị lưu trữ Google Drive hợp nhất (1 Serverless Function duy nhất để tiết kiệm hạn mức 12 Functions của gói Vercel Hobby):
// - GET  /api/storage/admin : Trang HTML kiểm tra kết nối, dung lượng Drive và khởi tạo thư mục (CSP nonce, không lưu khóa vào URL/localStorage/log).
// - POST /api/storage/admin : API quản trị CHỈ chấp nhận LISTENING_ADMIN_KEY xác minh phía server (tạm bỏ nhánh manager === true do Firestore Rules chưa khóa).
//   + action = "status": Kiểm tra biến môi trường (chỉ boolean), tài khoản, dung lượng Drive (about.get) & trạng thái cây thư mục (chỉ đọc).
//   + action = "init" (confirm: true): Khởi tạo idempotent EDUTEST-AI-STORAGE/ và 6 thư mục con.

import crypto from 'node:crypto';
import { admin, handlerError, problem, requestJson } from '../_lib/drive.js';
import { getStorageProvider } from '../_lib/storage/index.js';

const MAX_FAILED_ATTEMPTS_PER_IP = 5;
const FAILED_WINDOW_MS = 10 * 60 * 1000; // Khóa 10 phút sau 5 lần nhập sai mã quản trị trên cùng IP
const MAX_GLOBAL_FAILURES = 20;
const GLOBAL_WINDOW_MS = 5 * 60 * 1000;

const failedByIp = new Map(); // ipHash -> { count, windowStart }
let globalFailures = { count: 0, windowStart: 0 };

export function resetAdminRateLimiter() {
  failedByIp.clear();
  globalFailures = { count: 0, windowStart: 0 };
}

function getClientIpHash(req) {
  const xff = String(req.headers?.['x-forwarded-for'] || '').split(',')[0].trim();
  const realIp = String(req.headers?.['x-real-ip'] || '').trim();
  const remote = String(req.socket?.remoteAddress || '').trim();
  const rawIp = realIp || xff || remote || 'unknown';
  return crypto.createHash('sha256').update(`edutest-admin-ip|${rawIp}`).digest('hex').slice(0, 32);
}

function assertNotRateLimited(ipHash) {
  const now = Date.now();

  // Dọn các bản ghi hết hạn để tránh rò bộ nhớ
  if (failedByIp.size > 200) {
    for (const [k, rec] of failedByIp.entries()) {
      if (now - rec.windowStart >= FAILED_WINDOW_MS) failedByIp.delete(k);
    }
  }

  if (globalFailures.count >= MAX_GLOBAL_FAILURES && now - globalFailures.windowStart < GLOBAL_WINDOW_MS) {
    const retrySec = Math.max(1, Math.ceil((GLOBAL_WINDOW_MS - (now - globalFailures.windowStart)) / 1000));
    const err = problem(429, 'Quá nhiều lần nhập sai mã quản trị. Vui lòng thử lại sau ít phút.');
    err.retryAfter = retrySec;
    throw err;
  }

  const rec = failedByIp.get(ipHash);
  if (rec) {
    if (now - rec.windowStart >= FAILED_WINDOW_MS) {
      failedByIp.delete(ipHash);
    } else if (rec.count >= MAX_FAILED_ATTEMPTS_PER_IP) {
      const retrySec = Math.max(1, Math.ceil((FAILED_WINDOW_MS - (now - rec.windowStart)) / 1000));
      const err = problem(429, 'Nhập sai mã quản trị quá 5 lần. Tạm khóa 10 phút.');
      err.retryAfter = retrySec;
      throw err;
    }
  }
}

function recordFailedAdminKey(ipHash) {
  const now = Date.now();
  const prev = failedByIp.get(ipHash);
  if (!prev || now - prev.windowStart >= FAILED_WINDOW_MS) {
    failedByIp.set(ipHash, { count: 1, windowStart: now });
  } else {
    failedByIp.set(ipHash, { count: prev.count + 1, windowStart: prev.windowStart });
  }

  if (now - globalFailures.windowStart >= GLOBAL_WINDOW_MS) {
    globalFailures = { count: 1, windowStart: now };
  } else {
    globalFailures = { count: globalFailures.count + 1, windowStart: globalFailures.windowStart };
  }
}

function rejectKeyInUrl(req) {
  const q = req.query || {};
  const forbiddenKeys = ['key', 'adminKey', 'admin_key', 'token', 'secret'];
  if (forbiddenKeys.some((k) => q[k] !== undefined)) {
    throw problem(400, 'Tuyệt đối không truyền mã quản trị trên URL.');
  }
  const rawUrl = String(req.url || '');
  const qIdx = rawUrl.indexOf('?');
  if (qIdx !== -1) {
    const search = new URLSearchParams(rawUrl.slice(qIdx + 1));
    if (forbiddenKeys.some((k) => search.has(k))) {
      throw problem(400, 'Tuyệt đối không truyền mã quản trị trên URL.');
    }
  }
}

function verifyStrictOwnerAdminKey(req) {
  rejectKeyInUrl(req);
  const ipHash = getClientIpHash(req);
  assertNotRateLimited(ipHash);

  const supplied = req.headers?.['x-edutest-admin-key'];
  if (typeof supplied !== 'string' || supplied.trim().length === 0) {
    throw problem(401, 'Yêu cầu mã quản trị hệ thống (LISTENING_ADMIN_KEY).');
  }

  try {
    admin(req);
  } catch (err) {
    // Chỉ đếm lỗi thử sai khóa (403), không đếm lỗi chưa cấu hình server (503) và tuyệt đối không ghi khóa vào log
    if (err?.status === 403) {
      recordFailedAdminKey(ipHash);
    }
    throw err;
  }

  failedByIp.delete(ipHash);
}

// Kiểm tra trạng thái cấu hình biến môi trường (CHỈ trả boolean true/false, KHÔNG BAO GIỜ trả giá trị hay độ dài)
function inspectServerEnvPresence() {
  const requiredForDrive = ['GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET', 'GOOGLE_REFRESH_TOKEN'];
  const optionalOrCompanion = ['GOOGLE_DRIVE_FOLDER_ID', 'FIREBASE_SERVICE_ACCOUNT_JSON', 'GOOGLE_DRIVE_STORAGE_ROOT_ID'];
  const presence = { LISTENING_ADMIN_KEY: Boolean(process.env.LISTENING_ADMIN_KEY) };
  for (const name of [...requiredForDrive, ...optionalOrCompanion]) {
    presence[name] = Boolean(process.env[name]);
  }
  const missingRequired = requiredForDrive.filter((name) => !presence[name]);
  return {
    vercelEnv: process.env.VERCEL_ENV || 'local',
    readyForDrive: missingRequired.length === 0,
    missingRequired,
    presence,
  };
}

function renderAdminSetupHtml(req, res) {
  rejectKeyInUrl(req);
  const nonce = crypto.randomBytes(16).toString('base64');
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store, private');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader(
    'Content-Security-Policy',
    `default-src 'none'; script-src 'nonce-${nonce}'; style-src 'unsafe-inline'; connect-src 'self'; base-uri 'none'; form-action 'none'`
  );

  return res.status(200).end(`<!doctype html>
<html lang="vi">
<head>
  <meta charset="utf-8">
  <meta name="robots" content="noindex">
  <title>EduTest AI – Quản trị Lưu trữ Google Drive (Giai đoạn 2A.1)</title>
  <style>
    body { font: 15px/1.6 system-ui, sans-serif; max-width: 820px; margin: 32px auto; padding: 0 20px; color: #0f172a; background: #f8fafc; }
    .card { background: #fff; border: 1px solid #e2e8f0; border-radius: 12px; padding: 20px; margin-bottom: 16px; }
    h1 { font-size: 20px; margin: 0 0 8px; }
    label { display: block; font-weight: 600; margin-bottom: 8px; }
    input { width: 100%; box-sizing: border-box; padding: 10px 12px; border: 1px solid #cbd5e1; border-radius: 8px; margin-top: 6px; }
    button { padding: 10px 16px; border-radius: 8px; border: 1px solid #cbd5e1; background: #fff; font-weight: 600; cursor: pointer; margin: 8px 8px 0 0; }
    button.primary { background: #1d4ed8; border-color: #1d4ed8; color: #fff; }
    button.warn { background: #0f766e; border-color: #0f766e; color: #fff; }
    pre { white-space: pre-wrap; overflow-wrap: anywhere; background: #0f172a; color: #e2e8f0; padding: 14px; border-radius: 8px; font-size: 13px; }
    .note { font-size: 13px; color: #475569; }
  </style>
</head>
<body>
  <div class="card">
    <h1>Quản trị Lưu trữ Google Drive – EduTest AI</h1>
    <p class="note">
      Chỉ dành cho chủ hệ thống xác minh bằng <code>LISTENING_ADMIN_KEY</code> (không lưu khóa trên trình duyệt, URL hay nhật ký).
      Không sửa, di chuyển hay xóa thư mục MP3 cũ.
    </p>
    <label for="adminKey">
      Mã quản trị hệ thống (LISTENING_ADMIN_KEY)
      <input id="adminKey" type="password" autocomplete="off" spellcheck="false" data-lpignore="true" placeholder="Nhập mã quản trị phía server..." />
    </label>
    <div>
      <button id="btnStatus" class="primary" type="button">1. Kiểm tra biến môi trường &amp; dung lượng Drive</button>
      <button id="btnInit" class="warn" type="button">2. Khởi tạo cây thư mục EDUTEST-AI-STORAGE</button>
    </div>
  </div>
  <div class="card">
    <strong>Kết quả từ máy chủ:</strong>
    <pre id="output">Chưa thực hiện.</pre>
  </div>
  <script nonce="${nonce}">
    const out = document.getElementById('output');
    const keyInput = document.getElementById('adminKey');
    if (window.location.search || window.location.hash) {
      window.history.replaceState(null, '', window.location.pathname);
    }
    async function callAdmin(payload) {
      const key = keyInput.value.trim();
      if (!key) { out.textContent = 'Vui lòng nhập mã quản trị hệ thống (LISTENING_ADMIN_KEY).'; return; }
      out.textContent = 'Đang gửi yêu cầu đến máy chủ...';
      const res = await fetch('/api/storage/admin', {
        method: 'POST',
        credentials: 'same-origin',
        cache: 'no-store',
        headers: { 'content-type': 'application/json', 'x-edutest-admin-key': key },
        body: JSON.stringify(payload),
      });
      const json = await res.json().catch(() => ({ error: 'HTTP ' + res.status }));
      if (!res.ok) {
        out.textContent = JSON.stringify(json, null, 2);
        return;
      }
      out.textContent = JSON.stringify(json, null, 2);
    }
    document.getElementById('btnStatus').onclick = () => {
      callAdmin({ action: 'status' }).catch(e => { out.textContent = 'Lỗi kết nối: ' + e.message; });
    };
    document.getElementById('btnInit').onclick = () => {
      if (!confirm('Xác nhận khởi tạo cấu trúc EDUTEST-AI-STORAGE/ (images, cropped, sources, audio, submissions, backups) trên Google Drive? Thao tác idempotent, không ảnh hưởng thư mục MP3 cũ.')) return;
      callAdmin({ action: 'init', confirm: true }).catch(e => { out.textContent = 'Lỗi kết nối: ' + e.message; });
    };
  </script>
</body>
</html>`);
}

export default async function handler(req, res) {
  try {
    if (req.method === 'GET') {
      return renderAdminSetupHtml(req, res);
    }
    if (req.method !== 'POST') {
      return res.status(405).json({ error: 'Method Not Allowed' });
    }
    res.setHeader('Cache-Control', 'no-store, private');

    verifyStrictOwnerAdminKey(req);

    const body = requestJson(req);
    const action = String(body.action || 'status').trim();

    if (action !== 'status' && action !== 'init') {
      throw problem(400, 'Hành động không hợp lệ. Chỉ hỗ trợ "status" hoặc "init".');
    }

    const envReport = inspectServerEnvPresence();
    if (!envReport.readyForDrive) {
      return res.status(503).json({
        connected: false,
        error: `Môi trường (${envReport.vercelEnv}) chưa được cấp đủ biến Google OAuth: ${envReport.missingRequired.join(', ')}. Hãy bật tích chọn môi trường Preview cho các biến này trên Vercel.`,
        environment: envReport,
      });
    }

    const provider = getStorageProvider();

    if (action === 'status') {
      const [quotaReport, storageStructure] = await Promise.all([
        provider.getQuotaInfo(),
        provider.getStorageStructureStatus(),
      ]);
      return res.status(200).json({
        ...quotaReport,
        storageStructure,
        environment: envReport,
        legacyListeningFolderConfigured: envReport.presence.GOOGLE_DRIVE_FOLDER_ID,
        verifiedBy: 'admin-key',
      });
    }

    if (body.confirm !== true) {
      throw problem(400, 'Vui lòng xác nhận (confirm: true) trước khi khởi tạo thư mục EDUTEST-AI-STORAGE.');
    }

    const initialized = await provider.initializeStorageStructure({ confirm: true });
    return res.status(200).json({
      provider: provider.name,
      initialized: true,
      storageStructure: initialized,
      legacyListeningFolderUntouched: true,
      verifiedBy: 'admin-key',
    });
  } catch (error) {
    if (error?.retryAfter) {
      res.setHeader('Retry-After', String(error.retryAfter));
    }
    handlerError(res, error);
  }
}
