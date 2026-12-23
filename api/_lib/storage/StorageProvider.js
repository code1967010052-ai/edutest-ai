// Giao diện trừu tượng trung lập với nhà cung cấp lưu trữ (GoogleDriveProvider hiện tại, R2Provider trong tương lai).
// Không phụ thuộc trực tiếp vào Google Drive hay Cloudflare R2 để giữ nguyên cấu trúc dữ liệu đề thi khi đổi hạ tầng.

import { problem } from '../drive.js';

export const STORAGE_ROOT_NAME = 'EDUTEST-AI-STORAGE';

export const STORAGE_CATEGORIES = Object.freeze([
  'images',
  'cropped',
  'sources',
  'audio',
  'submissions',
  'backups',
]);

// Giới hạn payload an toàn dưới mức trần 4,5 MB của Vercel Serverless Function:
// - Nhị phân trực tiếp: tối đa 3 MB (cộng header multipart vẫn < 3,1 MB).
// - Nguồn mã hóa Base64: tối đa 2 MB dữ liệu gốc (~2,67 MB chuỗi Base64).
// - Tệp lớn hơn bắt buộc sử dụng Resumable Upload (từng mảnh 1 MB, tối đa 50 MB).
export const DIRECT_BINARY_UPLOAD_MAX_BYTES = 3 * 1024 * 1024;
export const DIRECT_BASE64_SOURCE_MAX_BYTES = 2 * 1024 * 1024;
export const DIRECT_BASE64_STRING_MAX_LENGTH = Math.ceil((DIRECT_BASE64_SOURCE_MAX_BYTES * 4) / 3) + 128;

const SAFE_ID_RE = /^[A-Za-z0-9_-]{1,128}$/;

export function validateCategory(category) {
  const value = String(category || '').trim();
  if (!STORAGE_CATEGORIES.includes(value)) {
    throw problem(400, `Danh mục lưu trữ không hợp lệ: ${value || '(trống)'}.`);
  }
  return value;
}

export function validateWorkspaceId(workspaceId) {
  const value = String(workspaceId || '').trim();
  if (!SAFE_ID_RE.test(value)) {
    throw problem(400, 'Mã đơn vị (workspaceId) không hợp lệ.');
  }
  return value;
}

export function validateOwnerId(ownerId) {
  const value = String(ownerId || '').trim();
  if (!SAFE_ID_RE.test(value)) {
    throw problem(400, 'Mã chủ sở hữu (ownerId) không hợp lệ.');
  }
  return value;
}

export function sanitizeStorageFileName(fileName, fallback = 'file.bin') {
  const base = String(fileName || '')
    .replace(/^.*[\\/]/, '')
    .replace(/[^\w.() -]/g, '_')
    .replace(/^\.+/, '')
    .trim()
    .slice(0, 150);
  return base || fallback;
}

// Đường dẫn logic thống nhất theo đơn vị & chủ sở hữu (tương thích cả cây thư mục Drive lẫn Object Key trên Cloudflare R2)
export function buildScopedStorageKey({ workspaceId, ownerId, category, fileName }) {
  const ws = validateWorkspaceId(workspaceId);
  const owner = validateOwnerId(ownerId);
  const cat = validateCategory(category);
  const safeName = sanitizeStorageFileName(fileName);
  return `${STORAGE_ROOT_NAME}/${cat}/${ws}/${owner}/${safeName}`;
}

export function formatStorageBytes(bytes) {
  if (bytes === null || bytes === undefined || !Number.isFinite(Number(bytes))) {
    return 'Không xác định';
  }
  const n = Math.max(0, Number(bytes));
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  let idx = 0;
  let val = n;
  while (val >= 1024 && idx < units.length - 1) {
    val /= 1024;
    idx += 1;
  }
  return `${val.toFixed(idx >= 3 ? 2 : idx >= 1 ? 1 : 0)} ${units[idx]}`;
}

// Chuẩn hóa báo cáo dung lượng: tuyệt đối KHÔNG tự giả định 5 TB nếu API chưa trả limit thực tế
export function normalizeQuotaReport({
  provider,
  connected,
  account = null,
  totalBytes = null,
  usedBytes = null,
  usageInDriveBytes = null,
  trashBytes = null,
  unlimited = false,
  checkedAt = new Date().toISOString(),
}) {
  const hasLimit = !unlimited && Number.isFinite(totalBytes) && totalBytes > 0;
  const hasUsed = Number.isFinite(usedBytes) && usedBytes >= 0;
  const remainingBytes = hasLimit && hasUsed ? Math.max(0, totalBytes - usedBytes) : null;
  const usedPercent = hasLimit && hasUsed ? Number(((usedBytes / totalBytes) * 100).toFixed(2)) : null;

  return {
    provider,
    connected: Boolean(connected),
    account: account
      ? {
          displayName: String(account.displayName || ''),
          emailAddress: String(account.emailAddress || ''),
        }
      : null,
    quota: {
      totalBytes: hasLimit ? totalBytes : null,
      usedBytes: hasUsed ? usedBytes : null,
      usageInDriveBytes: Number.isFinite(usageInDriveBytes) && usageInDriveBytes >= 0 ? usageInDriveBytes : null,
      trashBytes: Number.isFinite(trashBytes) && trashBytes >= 0 ? trashBytes : null,
      remainingBytes,
      usedPercent,
      unlimited: Boolean(unlimited),
      formatted: {
        total: unlimited ? 'Không giới hạn (theo API)' : formatStorageBytes(hasLimit ? totalBytes : null),
        used: formatStorageBytes(hasUsed ? usedBytes : null),
        trash: formatStorageBytes(Number.isFinite(trashBytes) ? trashBytes : null),
        remaining: unlimited ? 'Không giới hạn (theo API)' : formatStorageBytes(remainingBytes),
      },
    },
    checkedAt,
  };
}

function notImplemented(method) {
  throw problem(501, `StorageProvider.${method}() chưa được cài đặt.`);
}

export class StorageProvider {
  constructor(name = 'base') {
    this.name = name;
  }

  /** Kiểm tra kết nối, tài khoản và dung lượng lưu trữ thực tế từ nhà cung cấp. */
  async getQuotaInfo() {
    notImplemented('getQuotaInfo');
  }

  /** Kiểm tra trạng thái cây thư mục gốc và 6 danh mục con (chỉ đọc, không tạo). */
  async getStorageStructureStatus() {
    notImplemented('getStorageStructureStatus');
  }

  /** Khởi tạo cây thư mục lưu trữ một cách idempotent (chỉ chạy khi confirm === true). */
  async initializeStorageStructure(_options) {
    notImplemented('initializeStorageStructure');
  }

  /** Đảm bảo thư mục phân tách theo danh mục và đơn vị (workspaceId). */
  async ensureWorkspaceFolder(_options) {
    notImplemented('ensureWorkspaceFolder');
  }

  /** Tải lên trực tiếp một tệp nhỏ (ảnh, JSON...). */
  async uploadFile(_options) {
    notImplemented('uploadFile');
  }

  /** Khởi tạo phiên tải phân mảnh (resumable upload) cho tệp lớn (PDF, DOCX, MP3). */
  async startResumableUpload(_options) {
    notImplemented('startResumableUpload');
  }

  /** Gửi từng mảnh dữ liệu trong phiên resumable upload. */
  async uploadResumableChunk(_options) {
    notImplemented('uploadResumableChunk');
  }

  /** Đọc nội dung tệp (hỗ trợ đầy đủ hoặc Range). */
  async readFile(_options) {
    notImplemented('readFile');
  }

  /** Đọc metadata của tệp đã lưu. */
  async getMetadata(_options) {
    notImplemented('getMetadata');
  }
}
