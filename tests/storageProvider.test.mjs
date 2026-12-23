// node --experimental-test-module-mocks --test tests/storageProvider.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  CHUNK_SIZE,
  accessToken,
  googleApi,
  resetAccessTokenCache,
  withDriveToken,
} from '../api/_lib/drive.js';
import {
  DIRECT_BASE64_SOURCE_MAX_BYTES,
  DIRECT_BINARY_UPLOAD_MAX_BYTES,
} from '../api/_lib/storage/StorageProvider.js';
import {
  GoogleDriveProvider,
  STORAGE_CATEGORIES,
  STORAGE_ROOT_NAME,
  buildScopedStorageKey,
  resetStorageProvider,
} from '../api/_lib/storage/index.js';
import adminHandler, { resetAdminRateLimiter } from '../api/storage/admin.js';

function createMemoryLockStore() {
  const docs = new Map();
  return {
    doc(path) {
      return path;
    },
    async runTransaction(fn) {
      return fn({
        get: async (path) => ({ data: () => docs.get(path) }),
        set: (path, val) => docs.set(path, val),
      });
    },
    dump: () => docs,
  };
}

function createMockDriveEnv(t, { quotaResponse = null, artificialCreateDelayMs = 0 } = {}) {
  const folders = new Map();
  const files = new Map();
  const resumable = new Map();
  let seq = 0;
  let tokenFetches = 0;
  let postFolderCalls = 0;
  let permissionCalls = 0;

  process.env.GOOGLE_CLIENT_ID = 'mock-client-id';
  process.env.GOOGLE_CLIENT_SECRET = 'mock-client-secret-never-leak';
  process.env.GOOGLE_REFRESH_TOKEN = 'mock-refresh-token-never-leak';
  process.env.GOOGLE_DRIVE_FOLDER_ID = 'legacy_mp3_folder_id_12345';
  process.env.LISTENING_ADMIN_KEY = 'legacy-listening-admin-key-at-least-32-chars';
  process.env.STORAGE_ADMIN_KEY = 'dedicated-storage-admin-key-at-least-32-chars';
  delete process.env.GOOGLE_DRIVE_STORAGE_ROOT_ID;

  resetAccessTokenCache();
  resetStorageProvider();
  resetAdminRateLimiter();

  function matchQuery(item, q) {
    if (item.trashed) return false;
    const nameMatch = q.match(/name = '([^']+)'/);
    if (nameMatch && item.name !== nameMatch[1]) return false;
    const parentMatch = q.match(/'([^']+)' in parents/);
    if (parentMatch) {
      const wantParent = parentMatch[1];
      if (wantParent === 'root') {
        if (item.parents && item.parents.length > 0 && !item.parents.includes('root')) return false;
      } else if (!item.parents?.includes(wantParent)) {
        return false;
      }
    }
    const propMatch = q.match(/key='([^']+)' and value='([^']+)'/);
    if (propMatch) {
      if (item.appProperties?.[propMatch[1]] !== propMatch[2]) return false;
    }
    return true;
  }

  t.mock.method(globalThis, 'fetch', async (url, opts = {}) => {
    const u = String(url);
    if (u.includes('/permissions')) {
      permissionCalls += 1;
      throw new Error('Permissions endpoint must NEVER be called');
    }
    if (u.includes('oauth2.googleapis.com/token')) {
      tokenFetches += 1;
      return Response.json({
        access_token: `mock-access-token-${tokenFetches}`,
        expires_in: 3600,
      });
    }
    if (u.includes('/drive/v3/about')) {
      return Response.json(
        quotaResponse || {
          user: { displayName: 'EduTest Owner', emailAddress: 'owner@example.edu' },
          storageQuota: {
            limit: '5497558138880',
            usage: '10737418240',
            usageInDrive: '8589934592',
            usageInDriveTrash: '1048576',
          },
        }
      );
    }
    if (resumable.has(u) && opts.method === 'PUT') {
      const sess = resumable.get(u);
      const chunkBuf = Buffer.isBuffer(opts.body) ? opts.body : Buffer.from(opts.body);
      sess.received = Buffer.concat([sess.received, chunkBuf]);
      if (sess.received.length < sess.totalSize) {
        return new Response(null, { status: 308 });
      }
      seq += 1;
      const fid = `drv_file_${String(seq).padStart(8, '0')}`;
      const record = {
        id: fid,
        name: sess.meta.name,
        mimeType: sess.meta.mimeType,
        size: sess.received.length,
        parents: sess.meta.parents || [],
        appProperties: sess.meta.appProperties || {},
        trashed: false,
        body: sess.received,
      };
      files.set(fid, record);
      return Response.json({ id: fid, name: record.name, mimeType: record.mimeType, size: String(record.size) });
    }
    if (u.includes('/upload/drive/v3/files') && u.includes('uploadType=resumable')) {
      const meta = JSON.parse(opts.body);
      const totalSize = Number(opts.headers['x-upload-content-length']);
      const location = `https://www.googleapis.com/upload/resumable/session_${++seq}`;
      resumable.set(location, { meta, totalSize, received: Buffer.alloc(0) });
      return new Response(null, { status: 200, headers: { location } });
    }
    if (u.includes('/upload/drive/v3/files') && u.includes('uploadType=multipart')) {
      const ct = opts.headers['content-type'] || '';
      const bMatch = ct.match(/boundary=([^\s;]+)/);
      assert.ok(bMatch);
      const raw = Buffer.isBuffer(opts.body) ? opts.body : Buffer.from(opts.body);
      const delim = `--${bMatch[1]}`;
      const text = raw.toString('latin1');
      const parts = text.split(delim).slice(1, -1);
      const metaRaw = parts[0].split('\r\n\r\n')[1].trim();
      const meta = JSON.parse(Buffer.from(metaRaw, 'latin1').toString('utf8'));
      const dataPartStart = raw.indexOf(Buffer.from('\r\n\r\n'), raw.indexOf(Buffer.from(delim), 10) + 1) + 4;
      const dataPartEnd = raw.lastIndexOf(Buffer.from(`\r\n${delim}--`));
      const bodyBuf = raw.subarray(dataPartStart, dataPartEnd);
      seq += 1;
      const fid = `drv_img_${String(seq).padStart(8, '0')}`;
      const record = {
        id: fid,
        name: meta.name,
        mimeType: meta.mimeType,
        size: bodyBuf.length,
        parents: meta.parents || [],
        appProperties: meta.appProperties || {},
        trashed: false,
        body: Buffer.from(bodyBuf),
      };
      files.set(fid, record);
      return Response.json({
        id: fid,
        name: record.name,
        mimeType: record.mimeType,
        size: String(record.size),
        appProperties: record.appProperties,
      });
    }
    if (u.includes('/drive/v3/files?q=') && (!opts.method || opts.method === 'GET')) {
      const parsed = new URL(u);
      const q = parsed.searchParams.get('q') || '';
      const matched = [...folders.values()].filter((f) => matchQuery(f, q));
      return Response.json({ files: matched });
    }
    if (u.includes('/drive/v3/files') && opts.method === 'POST') {
      if (artificialCreateDelayMs > 0) {
        await new Promise((r) => setTimeout(r, artificialCreateDelayMs));
      }
      postFolderCalls += 1;
      const meta = JSON.parse(opts.body);
      seq += 1;
      const fid = `drv_dir_${String(seq).padStart(8, '0')}`;
      const record = {
        id: fid,
        name: meta.name,
        mimeType: meta.mimeType,
        parents: meta.parents || [],
        appProperties: meta.appProperties || {},
        trashed: false,
        createdTime: new Date(1_700_000_000_000 + seq * 10).toISOString(),
      };
      folders.set(fid, record);
      return Response.json(record);
    }
    const mediaMatch = u.match(/\/drive\/v3\/files\/([^?]+)\?alt=media/);
    if (mediaMatch) {
      const rec = files.get(decodeURIComponent(mediaMatch[1]));
      if (!rec) return new Response('Not Found', { status: 404 });
      if (opts.headers?.Range) {
        const [, a, b] = opts.headers.Range.match(/bytes=(\d+)-(\d+)/);
        return new Response(rec.body.subarray(+a, +b + 1), { status: 206 });
      }
      return new Response(rec.body, { status: 200 });
    }
    const idMatch = u.match(/\/drive\/v3\/files\/([^?]+)\?/);
    if (idMatch) {
      const id = decodeURIComponent(idMatch[1]);
      const rec = files.get(id) || folders.get(id);
      if (!rec) return new Response('Not Found', { status: 404 });
      return Response.json({
        id: rec.id,
        name: rec.name,
        mimeType: rec.mimeType,
        size: rec.size != null ? String(rec.size) : undefined,
        appProperties: rec.appProperties,
        trashed: rec.trashed,
        createdTime: rec.createdTime,
      });
    }
    throw new Error(`Unexpected mock fetch: ${opts.method || 'GET'} ${u}`);
  });

  return {
    folders,
    files,
    getStats: () => ({ tokenFetches, postFolderCalls, permissionCalls }),
  };
}

function callHandler(handler, request) {
  const res = {
    headers: {},
    setHeader(k, v) {
      this.headers[k] = v;
      return this;
    },
    status(n) {
      this.code = n;
      return this;
    },
    json(body) {
      this.body = body;
    },
    end(body) {
      this.body = body;
    },
  };
  return Promise.resolve(handler(request, res)).then(() => res);
}

test('OAuth Access Token cache + googleApi 401 recovery preserves Listening 502/403 compatibility', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: 1_700_000_000_000 });
  process.env.GOOGLE_CLIENT_ID = 'cache-client';
  process.env.GOOGLE_CLIENT_SECRET = 'cache-secret';
  process.env.GOOGLE_REFRESH_TOKEN = 'cache-refresh-1';
  resetAccessTokenCache();

  let oauthCalls = 0;
  let rejectedToken = 'tok_1';
  t.mock.method(globalThis, 'fetch', async (url, opts = {}) => {
    const u = String(url);
    if (u.includes('oauth2.googleapis.com')) {
      oauthCalls += 1;
      return Response.json({ access_token: `tok_${oauthCalls}`, expires_in: 600 });
    }
    if (u.includes('/drive/v3/test-401-recovery')) {
      if (opts.headers?.authorization === `Bearer ${rejectedToken}`) {
        return new Response('Token revoked early', { status: 401 });
      }
      return Response.json({ ok: true });
    }
    if (u.includes('/drive/v3/test-always-401')) {
      return new Response('Invalid grant', { status: 401 });
    }
    if (u.includes('/drive/v3/test-403')) {
      return new Response('Forbidden', { status: 403 });
    }
    throw new Error('unexpected');
  });

  // 10 request đồng thời chỉ gọi refresh token duy nhất 1 lần
  const batch = await Promise.all(Array.from({ length: 10 }, () => accessToken()));
  assert.equal(oauthCalls, 1);
  assert.ok(batch.every((tok) => tok === 'tok_1'));

  // googleApi trực tiếp (như các API Listening đang gọi): nếu tok_1 bị 401 bất ngờ -> tự refresh sang tok_2 đúng 1 lần
  const tok1 = await accessToken();
  const recovered = await googleApi('https://www.googleapis.com/drive/v3/test-401-recovery', tok1);
  assert.equal((await recovered.json()).ok, true);
  assert.equal(oauthCalls, 2);

  // Nếu upstream vẫn trả 401 sau 1 lần retry -> trả đúng status 502 (không trả 401 khiến frontend tưởng giáo viên mất phiên)
  const tok2 = await accessToken();
  await assert.rejects(
    googleApi('https://www.googleapis.com/drive/v3/test-always-401', tok2),
    { status: 502 }
  );
  assert.equal(oauthCalls, 3);

  // 403 vẫn giữ nguyên 403
  const tok3 = await accessToken();
  await assert.rejects(
    googleApi('https://www.googleapis.com/drive/v3/test-403', tok3),
    { status: 403 }
  );
});

test('Payload limits: enforces 3 MB binary cap, 2 MB Base64 cap, and resumable upload for larger files', async (t) => {
  createMockDriveEnv(t);
  const provider = new GoogleDriveProvider();
  await provider.initializeStorageStructure({ confirm: true });

  // 1. Nhị phân đúng 3 MB -> thành công
  const exact3Mb = Buffer.alloc(DIRECT_BINARY_UPLOAD_MAX_BYTES, 7);
  const okBin = await provider.uploadFile({
    buffer: exact3Mb,
    fileName: 'valid-3mb.webp',
    mimeType: 'image/webp',
    category: 'images',
    workspaceId: 'ws_1',
    ownerId: 't_1',
  });
  assert.equal(okBin.size, DIRECT_BINARY_UPLOAD_MAX_BYTES);

  // 2. Nhị phân vượt 3 MB (3 MB + 1 byte) -> từ chối 413 yêu cầu Resumable Upload
  await assert.rejects(
    provider.uploadFile({
      buffer: Buffer.alloc(DIRECT_BINARY_UPLOAD_MAX_BYTES + 1, 7),
      fileName: 'too-big.webp',
      mimeType: 'image/webp',
      category: 'images',
      workspaceId: 'ws_1',
      ownerId: 't_1',
    }),
    { status: 413 }
  );

  // 3. Base64 <= 2 MB dữ liệu gốc -> thành công
  const b64Valid = Buffer.alloc(1024 * 512, 9).toString('base64');
  const okB64 = await provider.uploadFile({
    base64Data: `data:image/png;base64,${b64Valid}`,
    encoding: 'base64',
    fileName: 'cropped.png',
    mimeType: 'image/png',
    category: 'cropped',
    workspaceId: 'ws_1',
    ownerId: 't_1',
  });
  assert.equal(okB64.size, 1024 * 512);

  // 4. Base64 vượt 2 MB dữ liệu gốc -> từ chối 413
  const b64TooBig = Buffer.alloc(DIRECT_BASE64_SOURCE_MAX_BYTES + 16, 9).toString('base64');
  await assert.rejects(
    provider.uploadFile({
      base64Data: b64TooBig,
      encoding: 'base64',
      fileName: 'huge-b64.png',
      mimeType: 'image/png',
      category: 'cropped',
      workspaceId: 'ws_1',
      ownerId: 't_1',
    }),
    { status: 413 }
  );

  // 5. Tệp > 3 MB đọc không có Range -> từ chối 413; đọc có Range 1 MiB -> thành công 206
  const big4Mb = Buffer.alloc(DIRECT_BINARY_UPLOAD_MAX_BYTES + 512 * 1024, 5);
  const sess = await provider.startResumableUpload({
    fileName: 'exam.pdf',
    mimeType: 'application/pdf',
    size: big4Mb.length,
    category: 'sources',
    workspaceId: 'ws_1',
    ownerId: 't_1',
  });
  for (let off = 0; off < big4Mb.length; off += CHUNK_SIZE) {
    const res = await provider.uploadResumableChunk({
      uploadUrl: sess.uploadUrl,
      chunk: big4Mb.subarray(off, off + CHUNK_SIZE),
      start: off,
      totalSize: big4Mb.length,
      mimeType: 'application/pdf',
    });
    if (off + CHUNK_SIZE >= big4Mb.length) {
      assert.equal(res.done, true);
      await assert.rejects(provider.readFile({ remoteId: res.remoteId }), { status: 413 });
      const ranged = await provider.readFile({ remoteId: res.remoteId, range: 'bytes=0-1023' });
      assert.equal(ranged.status, 206);
      assert.equal(ranged.contentLength, 1024);
    }
  }
});

test('Cross-instance concurrent folder initialization prevents duplicate folders across separate Serverless instances', async (t) => {
  const env = createMockDriveEnv(t, { artificialCreateDelayMs: 15 });
  const sharedLockStore = createMemoryLockStore();

  // Mô phỏng 3 Serverless instance độc lập (cache RAM riêng biệt) cùng gọi initializeStorageStructure song song
  const instanceA = new GoogleDriveProvider({ lockStore: sharedLockStore });
  const instanceB = new GoogleDriveProvider({ lockStore: sharedLockStore });
  const instanceC = new GoogleDriveProvider({ lockStore: sharedLockStore });

  const [resA, resB, resC] = await Promise.all([
    instanceA.initializeStorageStructure({ confirm: true }),
    instanceB.initializeStorageStructure({ confirm: true }),
    instanceC.initializeStorageStructure({ confirm: true }),
  ]);

  // Chỉ tạo đúng 1 thư mục gốc + 6 thư mục danh mục = 7 thư mục (0 thư mục trùng!)
  assert.equal(env.getStats().postFolderCalls, 1 + STORAGE_CATEGORIES.length);
  assert.equal(resA.rootId, resB.rootId);
  assert.equal(resB.rootId, resC.rootId);
  for (const cat of STORAGE_CATEGORIES) {
    assert.equal(resA.categories[cat].id, resB.categories[cat].id);
    assert.equal(resB.categories[cat].id, resC.categories[cat].id);
  }

  // Kiểm tra lockStore không lưu bất kỳ bí mật hay ID thư mục nào
  const lockSerialized = JSON.stringify([...sharedLockStore.dump().values()]);
  assert.ok(!lockSerialized.includes(resA.rootId));
  assert.ok(!lockSerialized.includes('secret'));

  assert.equal(
    buildScopedStorageKey({ workspaceId: 'ws_1', ownerId: 't_1', category: 'cropped', fileName: '../evil/a.png' }),
    `${STORAGE_ROOT_NAME}/cropped/ws_1/t_1/a.png`
  );
});

test('GoogleDriveProvider.getQuotaInfo does NOT assume 5 TB when API omits storageQuota.limit', async (t) => {
  createMockDriveEnv(t, {
    quotaResponse: {
      user: { displayName: 'Workspace Account', emailAddress: 'ws@school.edu' },
      storageQuota: { usage: '2048' },
    },
  });
  const provider = new GoogleDriveProvider();
  const report = await provider.getQuotaInfo();
  assert.equal(report.quota.totalBytes, null);
  assert.equal(report.quota.remainingBytes, null);
  assert.equal(report.quota.unlimited, true);
  assert.ok(!JSON.stringify(report).includes('5 TB'));
});

test('Admin endpoint: dedicated STORAGE_ADMIN_KEY, distinct missing/short/wrong errors, brute-force lockout (429), URL key rejection & Preview env check', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: 1_700_000_000_000 });
  createMockDriveEnv(t);

  // 1. GET /api/storage/admin trả trang HTML quản trị hiển thị rõ STORAGE_ADMIN_KEY (không chứa localStorage/sessionStorage, từ chối ?key= trên URL)
  assert.equal(
    (await callHandler(adminHandler, { method: 'GET', url: '/api/storage/admin?key=leak', query: { key: 'leak' }, headers: {} })).code,
    400
  );
  const htmlRes = await callHandler(adminHandler, { method: 'GET', url: '/api/storage/admin', headers: {} });
  assert.equal(htmlRes.code, 200);
  assert.equal(htmlRes.headers['X-Frame-Options'], 'DENY');
  assert.match(htmlRes.headers['Content-Security-Policy'], /script-src 'nonce-/);
  assert.ok(String(htmlRes.body).includes('STORAGE_ADMIN_KEY'));
  assert.ok(!String(htmlRes.body).includes('LISTENING_ADMIN_KEY'));
  assert.ok(!String(htmlRes.body).includes('localStorage'));
  assert.ok(!String(htmlRes.body).includes('sessionStorage'));

  // 2. PUT/DELETE bị từ chối 405
  assert.equal((await callHandler(adminHandler, { method: 'PUT', headers: {} })).code, 405);

  // 3. Truyền key trên URL của POST bị từ chối 400 ngay lập tức
  assert.equal(
    (
      await callHandler(adminHandler, {
        method: 'POST',
        url: '/api/storage/admin?adminKey=abc',
        headers: { 'x-edutest-admin-key': process.env.STORAGE_ADMIN_KEY },
        body: { action: 'status' },
      })
    ).code,
    400
  );

  // 4. Phân biệt rõ 3 lỗi: (a) thiếu biến STORAGE_ADMIN_KEY -> 503 MISSING_STORAGE_ADMIN_KEY, (b) biến quá ngắn -> 503 SHORT_STORAGE_ADMIN_KEY, (c) thiếu header -> 401
  const savedStorageKey = process.env.STORAGE_ADMIN_KEY;
  delete process.env.STORAGE_ADMIN_KEY;
  const missingVarRes = await callHandler(adminHandler, {
    method: 'POST',
    headers: { 'x-edutest-admin-key': 'any-input-key-with-more-than-24-characters' },
    body: { action: 'status' },
  });
  assert.equal(missingVarRes.code, 503);
  assert.equal(missingVarRes.body.code, 'MISSING_STORAGE_ADMIN_KEY');

  process.env.STORAGE_ADMIN_KEY = 'too-short-12345';
  const shortVarRes = await callHandler(adminHandler, {
    method: 'POST',
    headers: { 'x-edutest-admin-key': 'too-short-12345' },
    body: { action: 'status' },
  });
  assert.equal(shortVarRes.code, 503);
  assert.equal(shortVarRes.body.code, 'SHORT_STORAGE_ADMIN_KEY');

  process.env.STORAGE_ADMIN_KEY = savedStorageKey;

  // Không gửi header x-edutest-admin-key -> 401 MISSING_ADMIN_HEADER
  const noHeaderRes = await callHandler(adminHandler, {
    method: 'POST',
    headers: {
      authorization: 'Bearer ' + 'a'.repeat(200),
      cookie: '__Host-edutest-staff=fake',
      'x-edutest-account': 'admin-root',
    },
    body: { action: 'status', role: 'admin', manager: true },
  });
  assert.equal(noHeaderRes.code, 401);
  assert.equal(noHeaderRes.body.code, 'MISSING_ADMIN_HEADER');

  // 5. Tách biệt hoàn toàn khỏi LISTENING_ADMIN_KEY & giới hạn 5 lần thử sai (403 INVALID_STORAGE_ADMIN_KEY -> lần 6 bị 429)
  const clientHeaders = { 'x-forwarded-for': '203.0.113.10' };
  const wrongWithListeningKey = await callHandler(adminHandler, {
    method: 'POST',
    headers: { ...clientHeaders, 'x-edutest-admin-key': process.env.LISTENING_ADMIN_KEY },
    body: { action: 'status' },
  });
  assert.equal(wrongWithListeningKey.code, 403);
  assert.equal(wrongWithListeningKey.body.code, 'INVALID_STORAGE_ADMIN_KEY');

  for (let i = 1; i < 5; i++) {
    const bad = await callHandler(adminHandler, {
      method: 'POST',
      headers: { ...clientHeaders, 'x-edutest-admin-key': `wrong-admin-key-attempt-${i}-0000000` },
      body: { action: 'status' },
    });
    assert.equal(bad.code, 403);
    assert.equal(bad.body.code, 'INVALID_STORAGE_ADMIN_KEY');
  }
  const locked = await callHandler(adminHandler, {
    method: 'POST',
    headers: { ...clientHeaders, 'x-edutest-admin-key': process.env.STORAGE_ADMIN_KEY },
    body: { action: 'status' },
  });
  assert.equal(locked.code, 429);
  assert.ok(Number(locked.headers['Retry-After']) > 0);

  // Hết thời gian khóa 10 phút -> STORAGE_ADMIN_KEY đúng hoạt động trở lại bình thường
  t.mock.timers.tick(10 * 60 * 1000 + 1000);
  const okStatus = await callHandler(adminHandler, {
    method: 'POST',
    headers: { ...clientHeaders, 'x-edutest-admin-key': process.env.STORAGE_ADMIN_KEY },
    body: { action: 'status' },
  });
  assert.equal(okStatus.code, 200);
  assert.equal(okStatus.body.verifiedBy, 'storage-admin-key');
  assert.equal(okStatus.body.environment.readyForDrive, true);
  assert.equal(okStatus.body.environment.presence.STORAGE_ADMIN_KEY, true);
  const serialized = JSON.stringify(okStatus.body);
  assert.ok(!serialized.includes('mock-client-secret'));
  assert.ok(!serialized.includes('mock-refresh-token'));
  assert.ok(!serialized.includes('mock-access-token'));
  assert.ok(!serialized.includes(process.env.STORAGE_ADMIN_KEY));
  assert.ok(!serialized.includes(process.env.LISTENING_ADMIN_KEY));

  // 6. Kiểm tra chẩn đoán thiếu biến môi trường trên Vercel Preview (chỉ báo tên biến thiếu, không lộ giá trị)
  delete process.env.GOOGLE_REFRESH_TOKEN;
  process.env.VERCEL_ENV = 'preview';
  const missingEnvRes = await callHandler(adminHandler, {
    method: 'POST',
    headers: { ...clientHeaders, 'x-edutest-admin-key': process.env.STORAGE_ADMIN_KEY },
    body: { action: 'status' },
  });
  assert.equal(missingEnvRes.code, 503);
  assert.equal(missingEnvRes.body.code, 'MISSING_DRIVE_ENV');
  assert.deepEqual(missingEnvRes.body.environment.missingRequired, ['GOOGLE_REFRESH_TOKEN']);
  assert.equal(missingEnvRes.body.environment.presence.GOOGLE_REFRESH_TOKEN, false);
  delete process.env.VERCEL_ENV;
});
