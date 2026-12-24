// Triển khai StorageProvider trên Google Drive API v3 sử dụng OAuth scope `drive.file` hiện có.
// Nguyên tắc an toàn:
// - Không đổi OAuth scope, không đụng chạm thư mục MP3 cũ (GOOGLE_DRIVE_FOLDER_ID).
// - Không cấp quyền truy cập công khai (anyoneWithLink) cho bất kỳ tệp hay thư mục nào.
// - Upload trực tiếp giới hạn tối đa 3 MB (nhị phân) / 2 MB (nếu truyền Base64) để an toàn dưới trần 4,5 MB của Vercel.
// - Chống tạo thư mục trùng khi nhiều request / Serverless instance chạy song song (khóa phân tán + hậu kiểm canonical theo createdTime, id).
// - Chưa triển khai chức năng xóa tệp tự động trong giai đoạn 2A.1.

import crypto from 'node:crypto';
import {
  CHUNK_SIZE,
  MAX_BYTES,
  googleApi,
  problem,
  withDriveToken,
} from '../drive.js';
import {
  DIRECT_BASE64_SOURCE_MAX_BYTES,
  DIRECT_BASE64_STRING_MAX_LENGTH,
  DIRECT_BINARY_UPLOAD_MAX_BYTES,
  STORAGE_CATEGORIES,
  STORAGE_ROOT_NAME,
  StorageProvider,
  normalizeQuotaReport,
  sanitizeStorageFileName,
  validateCategory,
  validateOwnerId,
  validateWorkspaceId,
} from './StorageProvider.js';

const DRIVE_API_BASE = 'https://www.googleapis.com/drive/v3';
const DRIVE_UPLOAD_BASE = 'https://www.googleapis.com/upload/drive/v3';
const FOLDER_MIME = 'application/vnd.google-apps.folder';
const READ_RANGE_MAX_BYTES = 1024 * 1024; // Giới hạn 1 MiB mỗi chunk Range
const SAFE_DRIVE_ID_RE = /^[a-zA-Z0-9_-]{8,128}$/;

function escapeDriveQueryValue(val) {
  return String(val || '').replace(/\\/g, '\\\\').replace(/'/g, "\\'");
}

function parseOptionalInt(raw) {
  if (raw === null || raw === undefined || raw === '') return null;
  const n = Number(raw);
  return Number.isFinite(n) && n >= 0 ? n : null;
}

function compareCanonicalFolders(a, b) {
  const ta = Date.parse(a?.createdTime || '') || 0;
  const tb = Date.parse(b?.createdTime || '') || 0;
  if (ta !== tb) return ta - tb;
  return String(a?.id || '').localeCompare(String(b?.id || ''));
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

// Tạo bộ khóa phân tán nhẹ giữa các Serverless instance dựa trên đối tượng lockStore tương thích Firestore Transaction
// Chỉ lưu { leaseId, expiresAt } (không chứa bất kỳ khóa bí mật, email hay ID nhạy cảm nào)
export function createLeaseLockRunner(lockStore, { leaseTtlMs = 20000, retryDelayMs = 180, maxWaitMs = 6000 } = {}) {
  return async function withLeaseLock(lockKey, work) {
    if (!lockStore) return work();
    const lockDocId = crypto.createHash('sha256').update(`edutest-storage-lock|${lockKey}`).digest('hex').slice(0, 32);
    const ref = lockStore.doc(`edutest_storage_locks/${lockDocId}`);
    const leaseId = crypto.randomUUID();
    const deadline = Date.now() + maxWaitMs;
    let acquired = false;

    while (Date.now() < deadline) {
      acquired = await lockStore.runTransaction(async (tx) => {
        const snap = await tx.get(ref);
        const cur = typeof snap?.data === 'function' ? snap.data() : null;
        const now = Date.now();
        if (cur?.leaseId && cur.leaseId !== leaseId && Number(cur.expiresAt) > now) {
          return false;
        }
        tx.set(ref, { leaseId, expiresAt: now + leaseTtlMs });
        return true;
      });
      if (acquired) break;
      await sleep(retryDelayMs);
    }

    try {
      return await work();
    } finally {
      if (acquired) {
        try {
          await lockStore.runTransaction(async (tx) => {
            const snap = await tx.get(ref);
            const cur = typeof snap?.data === 'function' ? snap.data() : null;
            if (cur?.leaseId === leaseId) {
              tx.set(ref, { leaseId: '', expiresAt: 0 });
            }
          });
        } catch {
          // Bỏ qua lỗi giải phóng khóa; khóa sẽ tự hết hạn sau leaseTtlMs
        }
      }
    }
  };
}

export class GoogleDriveProvider extends StorageProvider {
  constructor(options = {}) {
    super('gdrive');
    this.rootFolderName = options.rootFolderName || STORAGE_ROOT_NAME;
    this.configuredRootId = options.rootFolderId || process.env.GOOGLE_DRIVE_STORAGE_ROOT_ID || '';
    this.lockRunner = typeof options.lockRunner === 'function'
      ? options.lockRunner
      : options.lockStore
      ? createLeaseLockRunner(options.lockStore, options.lockOptions)
      : null;
    this.folderCache = new Map();
    this.inFlightFolder = new Map();
  }

  clearFolderCache() {
    this.folderCache.clear();
    this.inFlightFolder.clear();
  }

  async _withCrossInstanceLock(lockKey, fn) {
    if (this.lockRunner) {
      return this.lockRunner(lockKey, fn);
    }
    // Tự động tận dụng Firestore Admin SDK làm khóa phân tán nếu biến FIREBASE_SERVICE_ACCOUNT_JSON đã cấu hình trên Vercel
    if (process.env.FIREBASE_SERVICE_ACCOUNT_JSON) {
      try {
        const { firebaseServices } = await import('../firebaseTeacher.js');
        const { db } = firebaseServices();
        this.lockRunner = createLeaseLockRunner(db);
        return await this.lockRunner(lockKey, fn);
      } catch {
        // Nếu môi trường thử nghiệm không kết nối Firestore, vẫn được bảo vệ bởi cơ chế hậu kiểm canonical trên Drive
      }
    }
    return fn();
  }

  async _listMatchingFolders({ name, parentId = 'root', appPropertyKey, appPropertyValue }) {
    const clauses = [
      `mimeType = '${FOLDER_MIME}'`,
      'trashed = false',
      `name = '${escapeDriveQueryValue(name)}'`,
    ];
    if (parentId) {
      clauses.push(`'${escapeDriveQueryValue(parentId)}' in parents`);
    }
    if (appPropertyKey && appPropertyValue) {
      clauses.push(
        `appProperties has { key='${escapeDriveQueryValue(appPropertyKey)}' and value='${escapeDriveQueryValue(appPropertyValue)}' }`
      );
    }

    const q = clauses.join(' and ');
    const url = `${DRIVE_API_BASE}/files?q=${encodeURIComponent(q)}&fields=files(id,name,parents,appProperties,createdTime)&orderBy=createdTime%20asc&pageSize=10&supportsAllDrives=false`;

    const res = await withDriveToken((token) => googleApi(url, token));
    const json = await res.json();
    const files = Array.isArray(json?.files) ? [...json.files] : [];
    files.sort(compareCanonicalFolders);
    return files;
  }

  async _findFolder(criteria) {
    const matches = await this._listMatchingFolders(criteria);
    return matches[0] || null;
  }

  async _verifyExistingFolderById(folderId) {
    if (!SAFE_DRIVE_ID_RE.test(String(folderId || ''))) return null;
    try {
      const url = `${DRIVE_API_BASE}/files/${encodeURIComponent(folderId)}?fields=id,name,mimeType,trashed,appProperties,createdTime&supportsAllDrives=false`;
      const res = await withDriveToken((token) => googleApi(url, token));
      const meta = await res.json();
      if (meta?.trashed || meta?.mimeType !== FOLDER_MIME) return null;
      return meta;
    } catch (err) {
      if (err?.upstreamStatus === 404 || err?.upstreamStatus === 403 || err?.status === 404 || err?.status === 403) {
        return null;
      }
      throw err;
    }
  }

  async _createFolder({ name, parentId = null, appProperties = {} }) {
    const body = {
      name,
      mimeType: FOLDER_MIME,
      appProperties,
      ...(parentId ? { parents: [parentId] } : {}),
    };
    const url = `${DRIVE_API_BASE}/files?fields=id,name,parents,appProperties,createdTime&supportsAllDrives=false`;
    const res = await withDriveToken((token) =>
      googleApi(url, token, {
        method: 'POST',
        headers: { 'content-type': 'application/json; charset=utf-8' },
        body: JSON.stringify(body),
      })
    );
    return res.json();
  }

  // Tìm hoặc tạo thư mục an toàn cho cả đồng thời trong 1 process (single-flight) VÀ đồng thời giữa nhiều Serverless instances
  async _findOrCreateFolder(cacheKey, listFn, creator) {
    if (this.folderCache.has(cacheKey)) {
      return { folder: this.folderCache.get(cacheKey), created: false, duplicateCount: 0 };
    }
    if (this.inFlightFolder.has(cacheKey)) {
      return this.inFlightFolder.get(cacheKey);
    }

    const work = this._withCrossInstanceLock(cacheKey, async () => {
      if (this.folderCache.has(cacheKey)) {
        return { folder: this.folderCache.get(cacheKey), created: false, duplicateCount: 0 };
      }
      const existingList = await listFn();
      if (existingList.length > 0 && existingList[0]?.id) {
        const canonical = existingList[0];
        this.folderCache.set(cacheKey, canonical);
        return {
          folder: canonical,
          created: false,
          duplicateCount: existingList.length > 1 ? existingList.length : 0,
        };
      }

      const createdFolder = await creator();
      if (!createdFolder?.id) {
        throw problem(502, 'Google Drive không trả về mã thư mục hợp lệ.');
      }

      // Hậu kiểm canonical ngay sau khi tạo: nếu một Serverless instance khác cũng vừa tạo song song,
      // mọi instance luôn hội tụ về đúng 1 thư mục sớm nhất theo (createdTime, id)
      const postList = await listFn();
      const canonical = postList.length > 0 && postList[0]?.id ? postList[0] : createdFolder;
      this.folderCache.set(cacheKey, canonical);
      return {
        folder: canonical,
        created: canonical.id === createdFolder.id,
        duplicateCount: postList.length > 1 ? postList.length : 0,
      };
    });

    this.inFlightFolder.set(cacheKey, work);
    try {
      return await work;
    } finally {
      if (this.inFlightFolder.get(cacheKey) === work) {
        this.inFlightFolder.delete(cacheKey);
      }
    }
  }

  async _listRootFoldersReadOnly() {
    if (this.configuredRootId) {
      const verified = await this._verifyExistingFolderById(this.configuredRootId);
      if (verified) return [verified];
    }
    return this._listMatchingFolders({
      name: this.rootFolderName,
      parentId: 'root',
      appPropertyKey: 'edutestStorage',
      appPropertyValue: 'root-v1',
    });
  }

  async _findRootFolderReadOnly() {
    const list = await this._listRootFoldersReadOnly();
    return list[0] || null;
  }

  /**
   * Kiểm tra kết nối, tài khoản Google Drive và dung lượng thực tế bằng `about.get`.
   * Không tự giả định 5 TB nếu API không trả trường `storageQuota.limit`.
   */
  async getQuotaInfo() {
    const url = `${DRIVE_API_BASE}/about?fields=user(displayName,emailAddress),storageQuota(limit,usage,usageInDrive,usageInDriveTrash)`;
    const res = await withDriveToken((token) => googleApi(url, token));
    const data = await res.json();
    const quota = data?.storageQuota || {};
    const totalBytes = parseOptionalInt(quota.limit);
    const usedBytes = parseOptionalInt(quota.usage);
    const usageInDriveBytes = parseOptionalInt(quota.usageInDrive);
    const trashBytes = parseOptionalInt(quota.usageInDriveTrash);
    const unlimited = totalBytes === null && usedBytes !== null;

    return normalizeQuotaReport({
      provider: this.name,
      connected: true,
      account: {
        displayName: data?.user?.displayName || '',
        emailAddress: data?.user?.emailAddress || '',
      },
      totalBytes,
      usedBytes,
      usageInDriveBytes,
      trashBytes,
      unlimited,
    });
  }

  /**
   * Kiểm tra trạng thái cây thư mục EDUTEST-AI-STORAGE/ và 6 thư mục con (CHỈ ĐỌC — không tạo mới).
   */
  async getStorageStructureStatus() {
    const rootList = await this._listRootFoldersReadOnly();
    const root = rootList[0] || null;
    const categories = {};
    let readyCount = 0;

    for (const cat of STORAGE_CATEGORIES) {
      if (!root?.id) {
        categories[cat] = { name: cat, id: null, exists: false };
        continue;
      }
      const subList = await this._listMatchingFolders({
        name: cat,
        parentId: root.id,
        appPropertyKey: 'edutestStorage',
        appPropertyValue: 'category-v1',
      });
      const sub = subList[0] || null;
      const exists = Boolean(sub?.id);
      if (exists) readyCount += 1;
      categories[cat] = {
        name: cat,
        id: sub?.id || null,
        exists,
        ...(subList.length > 1 ? { duplicateCount: subList.length } : {}),
      };
    }

    return {
      rootName: this.rootFolderName,
      rootId: root?.id || null,
      rootExists: Boolean(root?.id),
      ...(rootList.length > 1 ? { rootDuplicateCount: rootList.length } : {}),
      categories,
      readyCategories: readyCount,
      totalCategories: STORAGE_CATEGORIES.length,
      allReady: Boolean(root?.id) && readyCount === STORAGE_CATEGORIES.length,
    };
  }

  /**
   * Khởi tạo idempotent EDUTEST-AI-STORAGE/ và 6 thư mục con.
   * Chỉ chạy khi Admin gửi xác nhận rõ ràng (`confirm === true`).
   * Sử dụng khóa tổng thể `init:${rootFolderName}` để hai Serverless instance chạy song song không tạo trùng cây thư mục.
   */
  async initializeStorageStructure({ confirm = false } = {}) {
    if (confirm !== true) {
      throw problem(400, 'Cần xác nhận rõ ràng từ quản trị viên (confirm: true) trước khi khởi tạo thư mục lưu trữ.');
    }

    return this._withCrossInstanceLock(`init-tree:${this.rootFolderName}`, async () => {
      const rootResult = await this._findOrCreateFolder(
        `root:${this.rootFolderName}`,
        () => this._listRootFoldersReadOnly(),
        () =>
          this._createFolder({
            name: this.rootFolderName,
            parentId: null,
            appProperties: {
              edutestStorage: 'root-v1',
              managedBy: 'edutest-ai',
            },
          })
      );

      const rootId = rootResult.folder.id;
      const categories = {};

      for (const cat of STORAGE_CATEGORIES) {
        const catResult = await this._findOrCreateFolder(
          `cat:${rootId}:${cat}`,
          () =>
            this._listMatchingFolders({
              name: cat,
              parentId: rootId,
              appPropertyKey: 'edutestStorage',
              appPropertyValue: 'category-v1',
            }),
          () =>
            this._createFolder({
              name: cat,
              parentId: rootId,
              appProperties: {
                edutestStorage: 'category-v1',
                category: cat,
              },
            })
        );
        categories[cat] = {
          name: cat,
          id: catResult.folder.id,
          exists: true,
          created: catResult.created,
          ...(catResult.duplicateCount > 1 ? { duplicateCount: catResult.duplicateCount } : {}),
        };
      }

      return {
        rootName: this.rootFolderName,
        rootId,
        rootCreated: rootResult.created,
        ...(rootResult.duplicateCount > 1 ? { rootDuplicateCount: rootResult.duplicateCount } : {}),
        categories,
        allReady: true,
      };
    });
  }

  /**
   * Đảm bảo thư mục riêng cho từng đơn vị: EDUTEST-AI-STORAGE/{category}/ws_{workspaceId}
   */
  async ensureWorkspaceFolder({ category, workspaceId }) {
    const cat = validateCategory(category);
    const ws = validateWorkspaceId(workspaceId);

    const root = await this._findRootFolderReadOnly();
    if (!root?.id) {
      throw problem(503, `Chưa khởi tạo thư mục lưu trữ ${this.rootFolderName}. Quản trị viên cần chạy khởi tạo trước.`);
    }

    const catFolder = await this._findFolder({
      name: cat,
      parentId: root.id,
      appPropertyKey: 'edutestStorage',
      appPropertyValue: 'category-v1',
    });
    if (!catFolder?.id) {
      throw problem(503, `Thiếu thư mục danh mục "${cat}" trong ${this.rootFolderName}. Quản trị viên cần chạy khởi tạo lại.`);
    }

    const wsFolderName = `ws_${ws}`;
    const wsResult = await this._findOrCreateFolder(
      `ws:${catFolder.id}:${ws}`,
      () =>
        this._listMatchingFolders({
          name: wsFolderName,
          parentId: catFolder.id,
          appPropertyKey: 'workspaceId',
          appPropertyValue: ws,
        }),
      () =>
        this._createFolder({
          name: wsFolderName,
          parentId: catFolder.id,
          appProperties: {
            edutestStorage: 'workspace-v1',
            category: cat,
            workspaceId: ws,
          },
        })
    );

    return {
      id: wsResult.folder.id,
      name: wsFolderName,
      category: cat,
      workspaceId: ws,
      created: wsResult.created,
    };
  }

  /**
   * Tải lên trực tiếp tệp nhỏ:
   * - Nhị phân (Buffer / Uint8Array): tối đa 3 MB (DIRECT_BINARY_UPLOAD_MAX_BYTES).
   * - Base64 (encoding === 'base64' hoặc chuỗi data URL): tối đa 2 MB dữ liệu gốc (~2,67 MB chuỗi Base64).
   * Tệp lớn hơn bắt buộc chuyển sang `startResumableUpload()` để không vượt giới hạn 4,5 MB của Vercel.
   */
  async uploadFile({ buffer, base64Data, encoding = 'binary', fileName, mimeType, category, workspaceId, ownerId, sha256 = '' }) {
    const cat = validateCategory(category);
    const ws = validateWorkspaceId(workspaceId);
    const owner = validateOwnerId(ownerId);

    let bodyBuf;
    const isBase64Input =
      encoding === 'base64' ||
      typeof base64Data === 'string' ||
      (typeof buffer === 'string' && encoding !== 'utf8');

    if (isBase64Input) {
      const rawStr = String(base64Data ?? buffer ?? '').trim();
      if (!rawStr) {
        throw problem(400, 'Dữ liệu Base64 trống.');
      }
      const payload = rawStr.startsWith('data:') ? (rawStr.split(',')[1] || '') : rawStr;
      if (payload.length > DIRECT_BASE64_STRING_MAX_LENGTH) {
        throw problem(413, 'Dữ liệu Base64 vượt ngưỡng an toàn 2 MB gốc (~2,67 MB Base64). Hãy dùng tải nhị phân hoặc Resumable Upload.');
      }
      bodyBuf = Buffer.from(payload, 'base64');
      if (bodyBuf.length < 1 || bodyBuf.length > DIRECT_BASE64_SOURCE_MAX_BYTES) {
        throw problem(413, 'Tệp giải mã từ Base64 phải từ 1 byte đến tối đa 2 MB. Tệp lớn hơn cần dùng Resumable Upload.');
      }
    } else {
      bodyBuf = Buffer.isBuffer(buffer) ? buffer : Buffer.from(buffer || []);
      if (bodyBuf.length < 1) {
        throw problem(400, 'Dữ liệu tệp tải lên không được rỗng.');
      }
      if (bodyBuf.length > DIRECT_BINARY_UPLOAD_MAX_BYTES) {
        throw problem(413, 'Tệp nhị phân tải trực tiếp vượt tối đa 3 MB. Hãy sử dụng Resumable Upload.');
      }
    }

    const safeName = sanitizeStorageFileName(fileName);
    const contentType = String(mimeType || 'application/octet-stream').trim();
    const digest = sha256 && /^[a-f0-9]{64}$/i.test(sha256)
      ? sha256.toLowerCase()
      : crypto.createHash('sha256').update(bodyBuf).digest('hex');

    const parent = await this.ensureWorkspaceFolder({ category: cat, workspaceId: ws });

    const metadata = {
      name: safeName,
      mimeType: contentType,
      parents: [parent.id],
      appProperties: {
        edutestStorage: 'asset-v1',
        category: cat,
        workspaceId: ws,
        ownerId: owner,
        sha256: digest,
      },
    };

    const boundary = `edutest_boundary_${crypto.randomBytes(12).toString('hex')}`;
    const preamble = Buffer.from(
      `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(metadata)}\r\n--${boundary}\r\nContent-Type: ${contentType}\r\n\r\n`,
      'utf8'
    );
    const epilogue = Buffer.from(`\r\n--${boundary}--`, 'utf8');
    const multipartBody = Buffer.concat([preamble, bodyBuf, epilogue]);

    const url = `${DRIVE_UPLOAD_BASE}/files?uploadType=multipart&fields=id,name,mimeType,size,appProperties,createdTime&supportsAllDrives=false`;
    const res = await withDriveToken((token) =>
      googleApi(url, token, {
        method: 'POST',
        headers: {
          'content-type': `multipart/related; boundary=${boundary}`,
          'content-length': String(multipartBody.length),
        },
        body: multipartBody,
      })
    );
    const created = await res.json();
    if (!SAFE_DRIVE_ID_RE.test(created?.id || '')) {
      throw problem(502, 'Google Drive không trả về mã tệp hợp lệ sau khi tải lên.');
    }

    return {
      provider: this.name,
      remoteId: created.id,
      name: created.name || safeName,
      mimeType: created.mimeType || contentType,
      size: Number(created.size || bodyBuf.length),
      sha256: digest,
      category: cat,
      workspaceId: ws,
      ownerId: owner,
    };
  }

  /**
   * Khởi tạo phiên resumable upload cho tệp lớn (> 3 MB đến tối đa 50 MB: PDF, DOCX, MP3).
   */
  async startResumableUpload({ fileName, mimeType, size, category, workspaceId, ownerId, sha256 = '' }) {
    const cat = validateCategory(category);
    const ws = validateWorkspaceId(workspaceId);
    const owner = validateOwnerId(ownerId);
    const length = Number(size);
    if (!Number.isSafeInteger(length) || length < 1 || length > MAX_BYTES) {
      throw problem(400, 'Kích thước tệp resumable upload phải từ 1 byte đến 50 MB.');
    }

    const safeName = sanitizeStorageFileName(fileName);
    const contentType = String(mimeType || 'application/octet-stream').trim();
    const parent = await this.ensureWorkspaceFolder({ category: cat, workspaceId: ws });

    const appProperties = {
      edutestStorage: 'asset-v1',
      category: cat,
      workspaceId: ws,
      ownerId: owner,
      ...(sha256 && /^[a-f0-9]{64}$/i.test(sha256) ? { sha256: sha256.toLowerCase() } : {}),
    };
    const metadata = {
      name: safeName,
      mimeType: contentType,
      parents: [parent.id],
      appProperties,
    };

    const url = `${DRIVE_UPLOAD_BASE}/files?uploadType=resumable&fields=id,name,mimeType,size,sha256Checksum,appProperties&supportsAllDrives=false`;
    const res = await withDriveToken((token) =>
      googleApi(url, token, {
        method: 'POST',
        headers: {
          'content-type': 'application/json; charset=utf-8',
          'x-upload-content-type': contentType,
          'x-upload-content-length': String(length),
        },
        body: JSON.stringify(metadata),
      })
    );
    const uploadUrl = res.headers.get('location');
    if (!uploadUrl || !uploadUrl.startsWith('https://www.googleapis.com/')) {
      throw problem(502, 'Google Drive không trả về URL phiên tải phân mảnh.');
    }

    return {
      provider: this.name,
      uploadUrl,
      chunkSize: CHUNK_SIZE,
      size: length,
      mimeType: contentType,
      category: cat,
      workspaceId: ws,
      ownerId: owner,
    };
  }

  /**
   * Gửi một mảnh dữ liệu trong phiên resumable upload đã khởi tạo.
   */
  async uploadResumableChunk({ uploadUrl, chunk, start, totalSize, mimeType, material = false }) {
    const limit = material ? 3 * CHUNK_SIZE : CHUNK_SIZE;
    if (!uploadUrl || !String(uploadUrl).startsWith('https://www.googleapis.com/')) {
      throw problem(400, 'URL phiên tải phân mảnh không hợp lệ.');
    }
    const bodyBuf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk || []);
    const offset = Number(start);
    const length = Number(totalSize);
    if (
      !Number.isSafeInteger(offset) ||
      !Number.isSafeInteger(length) ||
      offset < 0 ||
      bodyBuf.length < 1 ||
      bodyBuf.length > limit ||
      offset + bodyBuf.length > length ||
      (offset + bodyBuf.length < length && bodyBuf.length !== limit)
    ) {
      throw problem(400, 'Mảnh dữ liệu hoặc vị trí offset không hợp lệ.');
    }

    const end = offset + bodyBuf.length - 1;
    const upstream = await fetch(uploadUrl, {
      method: 'PUT',
      headers: {
        'content-type': mimeType || 'application/octet-stream',
        'content-length': String(bodyBuf.length),
        'content-range': `bytes ${offset}-${end}/${length}`,
      },
      body: bodyBuf,
    });

    if (upstream.status === 308) {
      return { done: false, nextOffset: end + 1 };
    }
    if (!upstream.ok) {
      throw problem(502, `Google Drive không nhận mảnh dữ liệu (HTTP ${upstream.status}).`);
    }
    const result = await upstream.json();
    if (!SAFE_DRIVE_ID_RE.test(result?.id || '')) {
      throw problem(502, 'Google Drive không trả về mã tệp hợp lệ sau mảnh cuối.');
    }
    return {
      done: true,
      provider: this.name,
      remoteId: result.id,
      checksum: result.sha256Checksum || '',
      name: result.name || '',
      mimeType: result.mimeType || mimeType || 'application/octet-stream',
      size: Number(result.size || length),
    };
  }

  /**
   * Đọc metadata của tệp do EduTest Storage quản lý (từ chối mọi tệp không mang dấu `asset-v1`).
   */
  async getMetadata({ remoteId }) {
    const id = String(remoteId || '').trim();
    if (!SAFE_DRIVE_ID_RE.test(id)) {
      throw problem(400, 'Mã tệp lưu trữ không hợp lệ.');
    }
    const url = `${DRIVE_API_BASE}/files/${encodeURIComponent(id)}?fields=id,name,mimeType,size,appProperties,trashed,createdTime,modifiedTime&supportsAllDrives=false`;
    const res = await withDriveToken((token) => googleApi(url, token));
    const meta = await res.json();
    if (meta?.trashed || meta?.appProperties?.edutestStorage !== 'asset-v1') {
      throw problem(403, 'Tệp không thuộc vùng lưu trữ hợp lệ của EduTest AI.');
    }
    return {
      provider: this.name,
      remoteId: meta.id,
      name: meta.name || '',
      mimeType: meta.mimeType || 'application/octet-stream',
      size: Number(meta.size || 0),
      category: meta.appProperties?.category || '',
      workspaceId: meta.appProperties?.workspaceId || '',
      ownerId: meta.appProperties?.ownerId || '',
      sha256: meta.appProperties?.sha256 || '',
      createdTime: meta.createdTime || '',
      modifiedTime: meta.modifiedTime || '',
    };
  }

  /**
   * Đọc dữ liệu tệp từ Google Drive (chỉ các tệp `asset-v1`):
   * - Đọc theo Range: tối đa 1 MiB mỗi chunk (206 Partial Content).
   * - Đọc trọn tệp: tối đa 3 MB (DIRECT_BINARY_UPLOAD_MAX_BYTES) để không vượt giới hạn response của Vercel.
   */
  async readFile({ remoteId, range = '', authorize, material = false }) {
    const meta = await this.getMetadata({ remoteId });
    if (authorize) await authorize(meta);
    const totalSize = meta.size;
    if (!Number.isSafeInteger(totalSize) || totalSize < 1) {
      throw problem(404, 'Tệp lưu trữ trống hoặc không tồn tại.');
    }

    const mediaUrl = `${DRIVE_API_BASE}/files/${encodeURIComponent(meta.remoteId)}?alt=media`;

    if (range) {
      const match = /^bytes=(\d+)-(\d*)$/.exec(String(range));
      if (!match) {
        const err = problem(416, 'Range yêu cầu không hợp lệ.');
        err.totalSize = totalSize;
        throw err;
      }
      const start = Number(match[1]);
      if (!Number.isSafeInteger(start) || start >= totalSize) {
        const err = problem(416, 'Range vượt kích thước tệp.');
        err.totalSize = totalSize;
        throw err;
      }
      const requestedEnd = match[2] ? Number(match[2]) : totalSize - 1;
      const end = Math.min(totalSize - 1, requestedEnd, start + (material ? 3 : 1) * READ_RANGE_MAX_BYTES - 1);
      if (end < start) {
        const err = problem(416, 'Range kết thúc nhỏ hơn điểm bắt đầu.');
        err.totalSize = totalSize;
        throw err;
      }
      const expectedLen = end - start + 1;
      const upstream = await withDriveToken((token) =>
        googleApi(mediaUrl, token, { headers: { Range: `bytes=${start}-${end}` } })
      );
      const body = Buffer.from(await upstream.arrayBuffer());
      if (body.length !== expectedLen) {
        throw problem(502, 'Google Drive trả dữ liệu không khớp khoảng Range yêu cầu.');
      }
      return {
        status: 206,
        contentType: meta.mimeType,
        contentLength: expectedLen,
        contentRange: `bytes ${start}-${end}/${totalSize}`,
        totalSize,
        meta,
        body,
      };
    }

    if (totalSize > DIRECT_BINARY_UPLOAD_MAX_BYTES) {
      throw problem(413, 'Tệp vượt quá 3 MB, cần đọc theo Range.');
    }

    const upstream = await withDriveToken((token) => googleApi(mediaUrl, token));
    const body = Buffer.from(await upstream.arrayBuffer());
    return {
      status: 200,
      contentType: meta.mimeType,
      contentLength: body.length,
      contentRange: null,
      totalSize,
      meta,
      body,
    };
  }
}
