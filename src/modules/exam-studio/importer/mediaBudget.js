// Kiểm soát dung lượng media trước khi lưu vào Firestore (giới hạn cứng 1 MiB / document).
// Nguyên tắc:
// 1. KHÔNG bao giờ lưu ảnh toàn trang PDF (full-page preview) dạng Base64 vào Firestore — chỉ giữ Blob URL trong phiên trình duyệt.
// 2. Chỉ nén và gắn các ảnh câu hỏi / hình minh họa thực sự được tham chiếu.
// 3. Nếu tổng dung lượng ước tính vượt ngưỡng an toàn (850 KB), tự động nén lại ảnh đính kèm và cảnh báo rõ cho giáo viên.

export const FIRESTORE_SAFE_DOC_BYTES = 850 * 1024; // chừa đệm an toàn dưới 1,048,576 bytes
export const FIRESTORE_HARD_DOC_BYTES = 1024 * 1024;

export function estimateUtf8Bytes(value) {
  const str = typeof value === 'string' ? value : JSON.stringify(value || '');
  if (typeof TextEncoder !== 'undefined') {
    return new TextEncoder().encode(str).length;
  }
  return str.length * 2;
}

export function formatBytes(bytes) {
  const n = Number(bytes) || 0;
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / (1024 * 1024)).toFixed(2)} MB`;
}

export function estimateImportDocFirestoreBytes(doc) {
  if (!doc) return { bytes: 0, safe: true, mediaBytes: 0, textBytes: 0, percent: 0 };
  const referenced = new Set();
  for (const sec of doc.sections || []) {
    for (const task of sec.tasks || []) {
      (task.mediaIds || []).forEach((id) => referenced.add(id));
      if (task.readingMediaId) referenced.add(task.readingMediaId);
      for (const q of task.questions || []) {
        (q.mediaIds || []).forEach((id) => referenced.add(id));
        (q.options || []).forEach((opt) => {
          if (opt?.mediaId) referenced.add(opt.mediaId);
        });
        if (q.pair?.leftMediaId) referenced.add(q.pair.leftMediaId);
        if (q.pair?.rightMediaId) referenced.add(q.pair.rightMediaId);
      }
    }
  }

  let mediaBytes = 0;
  for (const id of referenced) {
    const asset = doc.mediaMap?.[id];
    if (asset?.dataUrl && !asset.storageUrl) {
      mediaBytes += estimateUtf8Bytes(asset.dataUrl);
    }
  }
  const textBytes = estimateUtf8Bytes({
    title: doc.title,
    sections: doc.sections,
  });
  const totalBytes = mediaBytes + textBytes;
  return {
    bytes: totalBytes,
    mediaBytes,
    textBytes,
    referencedCount: referenced.size,
    safe: totalBytes <= FIRESTORE_SAFE_DOC_BYTES,
    percent: Math.min(100, Math.round((totalBytes / FIRESTORE_SAFE_DOC_BYTES) * 100)),
  };
}

export function compressDataUrlImage(dataUrl, maxWidth = 760, quality = 0.72) {
  if (typeof document === 'undefined' || !dataUrl || !String(dataUrl).startsWith('data:image/')) {
    return Promise.resolve(dataUrl);
  }
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      const ratio = Math.min(1, maxWidth / Math.max(img.width, img.height));
      const w = Math.max(1, Math.round(img.width * ratio));
      const h = Math.max(1, Math.round(img.height * ratio));
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      if (!ctx) return resolve(dataUrl);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, w, h);
      ctx.drawImage(img, 0, 0, w, h);
      try { resolve(canvas.toDataURL(dataUrl.startsWith('data:image/webp;')?'image/webp':'image/jpeg', quality)); }
      catch { resolve(dataUrl); }
    };
    img.onerror = () => resolve(dataUrl);
    img.src = dataUrl;
  });
}

// Tự động nén nhẹ các ảnh câu hỏi khi tổng kích thước vượt ngưỡng an toàn Firestore
// (giữ nguyên 100% ảnh gốc của đề, tuyệt đối không xóa ảnh hay thay bằng emoji/ảnh AI).
export async function fitQuestionsWithinFirestoreBudget(questions) {
  const currentBytes = estimateUtf8Bytes(questions);
  if (currentBytes <= FIRESTORE_SAFE_DOC_BYTES) {
    return { questions, bytes: currentBytes, compressed: false, exceeded: false };
  }

  const levels = [
    { maxWidth: 680, quality: 0.68 },
    { maxWidth: 540, quality: 0.58 },
    { maxWidth: 420, quality: 0.50 },
  ];

  let working = questions;
  for (const lvl of levels) {
    working = await Promise.all(
      working.map(async (q) => {
        const next = { ...q };
        if (next.imageUrl && next.imageUrl.startsWith('data:image/')) {
          next.imageUrl = await compressDataUrlImage(next.imageUrl, lvl.maxWidth, lvl.quality);
        }
        if (Array.isArray(next.optionImages) && next.optionImages.some((u) => u && u.startsWith('data:image/'))) {
          next.optionImages = await Promise.all(
            next.optionImages.map((u) =>
              u && u.startsWith('data:image/') ? compressDataUrlImage(u, Math.min(360, lvl.maxWidth), lvl.quality) : u
            )
          );
        }
        return next;
      })
    );
    const nextBytes = estimateUtf8Bytes(working);
    if (nextBytes <= FIRESTORE_SAFE_DOC_BYTES) {
      return { questions: working, bytes: nextBytes, compressed: true, exceeded: false };
    }
  }

  const finalBytes = estimateUtf8Bytes(working);
  return {
    questions: working,
    bytes: finalBytes,
    compressed: true,
    exceeded: finalBytes > FIRESTORE_SAFE_DOC_BYTES,
  };
}

export function revokePageObjectUrls(pages = []) {
  if (typeof URL === 'undefined' || !URL.revokeObjectURL) return;
  for (const p of pages) {
    if (p?.previewUrl && String(p.previewUrl).startsWith('blob:')) {
      try {
        URL.revokeObjectURL(p.previewUrl);
      } catch (_) { /* ignore */ }
    }
  }
}
