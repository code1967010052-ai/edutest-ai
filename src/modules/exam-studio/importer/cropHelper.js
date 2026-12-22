// Hỗ trợ cắt vùng ảnh trực tiếp từ đề gốc (cả PDF và DOCX) theo tọa độ chuẩn hóa [0..1]
// Không dùng thư viện ngoài; giữ chất lượng ảnh gốc và kiểm soát dung lượng an toàn cho Firestore.

import { cropImageUrlRegion } from './pdfImporter.js';
import { compressDataUrlImage } from './mediaBudget.js';

function loadImg(src) {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

function clamp01(v) {
  return Math.max(0, Math.min(1, v));
}

function rectIntersect(a, b) {
  const left = Math.max(a.left, b.left);
  const top = Math.max(a.top, b.top);
  const right = Math.min(a.right, b.right);
  const bottom = Math.min(a.bottom, b.bottom);
  if (right <= left || bottom <= top) return null;
  return { left, top, right, bottom, width: right - left, height: bottom - top };
}

// Chuẩn hóa tọa độ con trỏ tương đối theo khung trang (không bị lệch khi cuộn hoặc đổi chiều rộng khung)
export function getNormalizedPagePoint(containerEl, clientX, clientY) {
  const rect = containerEl?.getBoundingClientRect?.();
  if (!rect || rect.width <= 0 || rect.height <= 0) return null;
  return {
    x: clamp01((clientX - rect.left) / rect.width),
    y: clamp01((clientY - rect.top) / rect.height),
  };
}

// Cắt trực tiếp từ ảnh trang PDF đã render độ phân giải gốc
export async function cropPdfRegion(previewUrl, normBbox, maxWidth = 820, quality = 0.82) {
  if (!previewUrl || !normBbox) return '';
  return cropImageUrlRegion(previewUrl, normBbox, maxWidth, quality);
}

// Cắt trực tiếp từ trang DOCX đã render (ưu tiên cắt từ bitmap gốc của <img>, fallback vẽ tổng hợp canvas 2x sạch sẽ)
export async function cropDocxDomRegion(containerEl, normBbox, maxWidth = 820, quality = 0.82) {
  if (!containerEl || !normBbox || typeof document === 'undefined') return '';
  const box = containerEl.getBoundingClientRect();
  if (!box || box.width <= 0 || box.height <= 0) return '';

  const sel = {
    left: box.left + normBbox.x * box.width,
    top: box.top + normBbox.y * box.height,
    right: box.left + (normBbox.x + normBbox.w) * box.width,
    bottom: box.top + (normBbox.y + normBbox.h) * box.height,
    width: normBbox.w * box.width,
    height: normBbox.h * box.height,
  };
  if (sel.width < 6 || sel.height < 6) return '';

  const imgEls = Array.from(containerEl.querySelectorAll('img')).filter((el) => el.getAttribute('src'));
  const hitImgs = imgEls
    .map((el) => {
      const r = el.getBoundingClientRect();
      const inter = rectIntersect(sel, r);
      return inter ? { el, rect: r, inter, area: inter.width * inter.height } : null;
    })
    .filter(Boolean);

  // Trường hợp 1 (phổ biến nhất): Vùng cắt nhắm vào 1 hình ảnh gốc trong DOCX -> cắt trực tiếp từ nguồn độ phân giải cao nhất
  const selArea = sel.width * sel.height;
  if (hitImgs.length === 1 && hitImgs[0].area / selArea >= 0.55) {
    const { el, rect, inter } = hitImgs[0];
    const relBox = {
      x: clamp01((inter.left - rect.left) / Math.max(1, rect.width)),
      y: clamp01((inter.top - rect.top) / Math.max(1, rect.height)),
      w: clamp01(inter.width / Math.max(1, rect.width)),
      h: clamp01(inter.height / Math.max(1, rect.height)),
    };
    const direct = await cropImageUrlRegion(el.src, relBox, maxWidth, quality);
    if (direct) return direct;
  }

  // Trường hợp 2: Vùng cắt gồm nhiều hình hoặc kết hợp văn bản + bảng biểu trong DOCX -> render sạch lên canvas 2x (không dính UI web)
  const scale = Math.min(2.5, Math.max(1.2, maxWidth / Math.max(sel.width, 1)));
  const outW = Math.max(32, Math.min(maxWidth, Math.round(sel.width * scale)));
  const outH = Math.max(32, Math.round((sel.height / Math.max(sel.width, 1)) * outW));
  const actualScale = outW / Math.max(sel.width, 1);

  const canvas = document.createElement('canvas');
  canvas.width = outW;
  canvas.height = outH;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, outW, outH);

  // 2a. Vẽ viền ô bảng (nếu có)
  const cells = Array.from(containerEl.querySelectorAll('td, th'));
  ctx.strokeStyle = '#cbd5e1';
  ctx.lineWidth = Math.max(1, actualScale * 0.75);
  for (const cell of cells) {
    const r = cell.getBoundingClientRect();
    if (!rectIntersect(sel, r)) continue;
    ctx.strokeRect(
      (r.left - sel.left) * actualScale,
      (r.top - sel.top) * actualScale,
      r.width * actualScale,
      r.height * actualScale
    );
  }

  // 2b. Vẽ toàn bộ hình ảnh gốc giao với vùng cắt ở độ phân giải gốc
  for (const hit of hitImgs) {
    const loaded = await loadImg(hit.el.src);
    if (!loaded) continue;
    ctx.drawImage(
      loaded,
      (hit.rect.left - sel.left) * actualScale,
      (hit.rect.top - sel.top) * actualScale,
      hit.rect.width * actualScale,
      hit.rect.height * actualScale
    );
  }

  // 2c. Vẽ văn bản nằm trong vùng cắt
  if (typeof document.createTreeWalker === 'function' && typeof document.createRange === 'function') {
    const walker = document.createTreeWalker(containerEl, 4 /* NodeFilter.SHOW_TEXT */);
    let node;
    while ((node = walker.nextNode())) {
      const txt = node.nodeValue || '';
      if (!txt.trim()) continue;
      const range = document.createRange();
      range.selectNodeContents(node);
      const r = range.getBoundingClientRect();
      if (!r || !r.width || !r.height || !rectIntersect(sel, r)) continue;
      const parent = node.parentElement;
      const cs = parent && typeof window !== 'undefined' && window.getComputedStyle
        ? window.getComputedStyle(parent)
        : null;
      const fontSize = Math.max(9, parseFloat(cs?.fontSize || '13') * actualScale);
      const fontWeight = cs?.fontWeight || '400';
      const fontStyle = cs?.fontStyle === 'italic' ? 'italic ' : '';
      ctx.font = `${fontStyle}${fontWeight} ${fontSize.toFixed(1)}px sans-serif`;
      ctx.fillStyle = cs?.color || '#0f172a';
      ctx.textBaseline = 'top';
      ctx.fillText(
        txt.trim(),
        (r.left - sel.left) * actualScale,
        (r.top - sel.top) * actualScale,
        Math.max(20, r.width * actualScale)
      );
    }
  }

  try {
    return canvas.toDataURL('image/jpeg', quality);
  } catch {
    return '';
  }
}

// Đảm bảo ảnh cắt nằm trong ngưỡng dung lượng an toàn cho Firestore
export async function finalizeCroppedImage(dataUrl) {
  if (!dataUrl) return '';
  if (dataUrl.length <= 160 * 1024) return dataUrl;
  const compressed = await compressDataUrlImage(dataUrl, 760, 0.78);
  return compressed && compressed.length < dataUrl.length ? compressed : dataUrl;
}
