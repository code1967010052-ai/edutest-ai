// Điểm vào duy nhất chọn nhà cung cấp lưu trữ (hiện tại: GoogleDriveProvider; tương lai: có thể bổ sung R2Provider).

import { problem } from '../drive.js';
import { GoogleDriveProvider } from './GoogleDriveProvider.js';
import {
  STORAGE_CATEGORIES,
  STORAGE_ROOT_NAME,
  StorageProvider,
  buildScopedStorageKey,
  formatStorageBytes,
  normalizeQuotaReport,
} from './StorageProvider.js';

let cachedProvider = null;
let cachedKey = '';

export function getStorageProvider(options = {}) {
  const name = String(options.provider || process.env.STORAGE_PROVIDER || 'gdrive').trim().toLowerCase();
  const rootId = options.rootFolderId || process.env.GOOGLE_DRIVE_STORAGE_ROOT_ID || '';
  const cacheKey = `${name}|${rootId}`;

  if (cachedProvider && cachedKey === cacheKey) {
    return cachedProvider;
  }

  if (name === 'gdrive') {
    cachedProvider = new GoogleDriveProvider({ rootFolderId: rootId });
    cachedKey = cacheKey;
    return cachedProvider;
  }

  throw problem(503, `Nhà cung cấp lưu trữ "${name}" chưa được cài đặt.`);
}

export function resetStorageProvider() {
  cachedProvider = null;
  cachedKey = '';
}

export {
  STORAGE_ROOT_NAME,
  STORAGE_CATEGORIES,
  StorageProvider,
  GoogleDriveProvider,
  buildScopedStorageKey,
  formatStorageBytes,
  normalizeQuotaReport,
};
