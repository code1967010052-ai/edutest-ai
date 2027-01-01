// PDF Import Engine V2 — dùng PDF.js đọc văn bản kèm tọa độ (x, y), giữ thứ tự đọc & cấu trúc dòng,
// render toàn bộ trang để xem đối chiếu, trích xuất ảnh nhúng qua OperatorList & cắt vùng ảnh gốc từ trang render.

import { normalizeBbox } from './primaryTaskTypes.js';

const PDFJS_CDN_SCRIPT = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js';
const PDFJS_CDN_WORKER = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';

export async function ensurePdfJs() {
  if (typeof window === 'undefined') {
    throw new Error('PDF.js cần môi trường trình duyệt để render trang.');
  }
  if (window.pdfjsLib) return window.pdfjsLib;
  return new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = PDFJS_CDN_SCRIPT;
    script.onload = () => {
      if (!window.pdfjsLib) {
        reject(new Error('Không khởi tạo được PDF.js'));
        return;
      }
      window.pdfjsLib.GlobalWorkerOptions.workerSrc = PDFJS_CDN_WORKER;
      resolve(window.pdfjsLib);
    };
    script.onerror = () => reject(new Error('Không tải được thư viện PDF.js.'));
    document.head.appendChild(script);
  });
}

// Nhân 2 ma trận biến đổi 2D affine [a, b, c, d, e, f] của PDF
function multiplyMatrix(m1, m2) {
  return [
    m1[0] * m2[0] + m1[2] * m2[1],
    m1[1] * m2[0] + m1[3] * m2[1],
    m1[0] * m2[2] + m1[2] * m2[3],
    m1[1] * m2[2] + m1[3] * m2[3],
    m1[0] * m2[4] + m1[2] * m2[5] + m1[4],
    m1[1] * m2[4] + m1[3] * m2[5] + m1[5],
  ];
}

function applyMatrixToPoint(m, x, y) {
  return [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
}

// Tái tạo danh sách dòng văn bản theo tọa độ (x, y) từ PDF.js textContent.items.
// Export hàm thuần để có thể kiểm thử đơn vị độc lập.
export function reconstructPdfLines(textItems, pageWidth, pageHeight, pageNumber) {
  const safeW = Math.max(1, Number(pageWidth) || 595);
  const safeH = Math.max(1, Number(pageHeight) || 842);

  const runs = [];
  for (const item of textItems || []) {
    const rawStr = String(item?.str || '').replace(/\u00a0/g, ' ');
    if (!rawStr.trim() || !Array.isArray(item?.transform)) continue;
    const [a, b, c, d, tx, ty] = item.transform;
    const fontSize = Math.max(6, Math.round(Math.hypot(a || 0, b || 0) || Math.hypot(c || 0, d || 0) || Math.abs(item.height || 10)));
    const x = Number(tx) || 0;
    // PDF gốc có tọa độ y tính từ đáy trang lên -> đổi sang top-down
    const topY = safeH - (Number(ty) || 0) - fontSize * 0.85;
    const width = Math.abs(Number(item.width) || rawStr.length * fontSize * 0.48);
    const height = Math.max(fontSize, Math.abs(Number(item.height) || fontSize));
    const fontName = String(item.fontName || '');
    const isBold = /bold|black|heavy|demi|semibold/i.test(fontName);
    runs.push({
      str: rawStr,
      x,
      y: topY,
      right: x + width,
      width,
      height,
      fontSize,
      isBold,
    });
  }

  // Sắp xếp theo y (trên xuống dưới), sau đó x (trái sang phải)
  runs.sort((r1, r2) => {
    const dy = r1.y - r2.y;
    if (Math.abs(dy) > 3) return dy;
    return r1.x - r2.x;
  });

  // Gom các text run nằm trên cùng một dòng hình học
  const groupedRows = [];
  for (const run of runs) {
    const yTol = Math.max(4.5, run.fontSize * 0.48);
    let targetRow = null;
    for (let i = groupedRows.length - 1; i >= Math.max(0, groupedRows.length - 6); i--) {
      if (Math.abs(groupedRows[i].y - run.y) <= yTol) {
        targetRow = groupedRows[i];
        break;
      }
    }
    if (!targetRow) {
      targetRow = {
        y: run.y,
        minY: run.y,
        maxBottom: run.y + run.height,
        minX: run.x,
        maxRight: run.right,
        fontSize: run.fontSize,
        runs: [run],
      };
      groupedRows.push(targetRow);
    } else {
      targetRow.runs.push(run);
      targetRow.minY = Math.min(targetRow.minY, run.y);
      targetRow.maxBottom = Math.max(targetRow.maxBottom, run.y + run.height);
      targetRow.minX = Math.min(targetRow.minX, run.x);
      targetRow.maxRight = Math.max(targetRow.maxRight, run.right);
      targetRow.fontSize = Math.max(targetRow.fontSize, run.fontSize);
    }
  }

  groupedRows.sort((a, b) => a.minY - b.minY);

  // Chuyển từng dòng thành cấu trúc có cột (columns) để giữ được bảng nối / 2 cột / A-B-C ngang hàng
  return groupedRows.map((row, idx) => {
    row.runs.sort((a, b) => a.x - b.x);
    const columns = [];
    let curCol = null;

    for (const r of row.runs) {
      if (!curCol) {
        curCol = {
          text: r.str,
          x: r.x,
          right: r.right,
          isBold: r.isBold,
        };
        columns.push(curCol);
        continue;
      }
      const gap = r.x - curCol.right;
      const colBreakThreshold = Math.max(22, row.fontSize * 2.1);
      if (gap > colBreakThreshold) {
        curCol = {
          text: r.str,
          x: r.x,
          right: r.right,
          isBold: r.isBold,
        };
        columns.push(curCol);
      } else {
        const needsSpace =
          gap > Math.max(1.5, row.fontSize * 0.16) &&
          !/\s$/.test(curCol.text) &&
          !/^\s/.test(r.str);
        curCol.text += (needsSpace ? ' ' : '') + r.str;
        curCol.right = Math.max(curCol.right, r.right);
        curCol.isBold = curCol.isBold || r.isBold;
      }
    }

    const cleanedCols = columns
      .map((c) => ({
        text: c.text.replace(/\s+/g, ' ').trim(),
        x: Number((c.x / safeW).toFixed(4)),
        right: Number((c.right / safeW).toFixed(4)),
        isBold: c.isBold,
      }))
      .filter((c) => c.text.length > 0);

    const text = cleanedCols.map((c) => c.text).join(cleanedCols.length > 1 ? '\t' : '');
    const bbox = normalizeBbox({
      x: row.minX / safeW,
      y: row.minY / safeH,
      w: (row.maxRight - row.minX) / safeW,
      h: (row.maxBottom - row.minY) / safeH,
    });

    return {
      id: `ln_p${pageNumber}_${idx + 1}`,
      pageNumber,
      text,
      plainText: cleanedCols.map((c) => c.text).join(' ').replace(/\s+/g, ' ').trim(),
      columns: cleanedCols,
      bbox,
      y: bbox.y,
      x: bbox.x,
      fontSize: row.fontSize,
      isBold: cleanedCols.length > 0 && cleanedCols.every((c) => c.isBold),
    };
  }).filter((l) => l.plainText.length > 0);
}

// Trích xuất bounding box các ảnh nhúng từ PDF.js OperatorList
export function extractPdfImageBoxesFromOperators(operatorList, OPS, viewportWidth, viewportHeight, pageViewportTransform) {
  if (!operatorList?.fnArray || !OPS) return [];
  const fnArray = operatorList.fnArray;
  const argsArray = operatorList.argsArray || [];
  const imageOps = new Set(
    [
      OPS.paintImageXObject,
      OPS.paintInlineImageXObject,
      OPS.paintImageXObjectRepeat,
      OPS.paintJpegXObject,
    ].filter((v) => v !== undefined)
  );

  let ctm = Array.isArray(pageViewportTransform) && pageViewportTransform.length === 6
    ? [...pageViewportTransform]
    : [1, 0, 0, -1, 0, viewportHeight];
  const stack = [];
  const boxes = [];

  for (let i = 0; i < fnArray.length; i++) {
    const fn = fnArray[i];
    if (fn === OPS.paintFormXObjectBegin) {
      stack.push([...ctm]);
      const matrix=argsArray[i]?.[0];
      if(matrix?.length===6)ctm=multiplyMatrix(ctm,matrix);
    } else if (fn === OPS.save) {
      stack.push([...ctm]);
    } else if (fn === OPS.restore || fn === OPS.paintFormXObjectEnd) {
      if (stack.length > 0) ctm = stack.pop();
    } else if (fn === OPS.transform) {
      const m = argsArray[i];
      if (Array.isArray(m) && m.length === 6) {
        ctm = multiplyMatrix(ctm, m);
      }
    } else if (imageOps.has(fn)) {
      // Trong PDF, ảnh luôn vẽ vào hình vuông đơn vị [0,0]..[1,1] dưới ma trận CTM hiện hành
      const corners = [
        applyMatrixToPoint(ctm, 0, 0),
        applyMatrixToPoint(ctm, 1, 0),
        applyMatrixToPoint(ctm, 0, 1),
        applyMatrixToPoint(ctm, 1, 1),
      ];
      const xs = corners.map((p) => p[0]);
      const ys = corners.map((p) => p[1]);
      const minX = Math.max(0, Math.min(...xs));
      const maxX = Math.min(viewportWidth, Math.max(...xs));
      const minY = Math.max(0, Math.min(...ys));
      const maxY = Math.min(viewportHeight, Math.max(...ys));
      const w = (maxX - minX) / Math.max(1, viewportWidth);
      const h = (maxY - minY) / Math.max(1, viewportHeight);

      // Bỏ icon quá nhỏ (dấu tích, đường kẻ trang trí) và bỏ ảnh nền chiếm toàn trang
      if (w >= 0.04 && h >= 0.03 && !(w > 0.94 && h > 0.94)) {
        boxes.push(
          normalizeBbox({
            x: minX / viewportWidth,
            y: minY / viewportHeight,
            w,
            h,
          })
        );
      }
    }
  }

  // Khử trùng lặp các bbox gần như trùng nhau (ảnh vẽ đè mask)
  const deduped = [];
  for (const box of boxes) {
    const dup = deduped.some((ex) => {
      const ix = Math.max(0, Math.min(ex.x + ex.w, box.x + box.w) - Math.max(ex.x, box.x));
      const iy = Math.max(0, Math.min(ex.y + ex.h, box.y + box.h) - Math.max(ex.y, box.y));
      const inter = ix * iy;
      const minArea = Math.min(ex.w * ex.h, box.w * box.h);
      return minArea > 0 && inter / minArea > 0.72;
    });
    if (!dup) deduped.push(box);
  }

  deduped.sort((a, b) => (Math.abs(a.y - b.y) > 0.04 ? a.y - b.y : a.x - b.x));
  return deduped;
}

// Kiểm tra một vùng canvas có chứa hình ảnh / nét vẽ thực (không phải giấy trắng)
function measureCanvasRegionInk(canvas, bbox) {
  const sx = Math.max(0, Math.floor(bbox.x * canvas.width));
  const sy = Math.max(0, Math.floor(bbox.y * canvas.height));
  const sw = Math.max(1, Math.min(canvas.width - sx, Math.ceil(bbox.w * canvas.width)));
  const sh = Math.max(1, Math.min(canvas.height - sy, Math.ceil(bbox.h * canvas.height)));
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  const data = ctx.getImageData(sx, sy, sw, sh).data;
  let darkPixels = 0;
  let totalSampled = 0;
  let minInkX = sw;
  let maxInkX = 0;
  let minInkY = sh;
  let maxInkY = 0;
  const step = 4;
  for (let y = 0; y < sh; y += step) {
    for (let x = 0; x < sw; x += step) {
      const idx = (y * sw + x) * 4;
      const r = data[idx];
      const g = data[idx + 1];
      const b = data[idx + 2];
      totalSampled += 1;
      if (r < 238 || g < 238 || b < 238) {
        darkPixels += 1;
        if (x < minInkX) minInkX = x;
        if (x > maxInkX) maxInkX = x;
        if (y < minInkY) minInkY = y;
        if (y > maxInkY) maxInkY = y;
      }
    }
  }
  const ratio = totalSampled > 0 ? darkPixels / totalSampled : 0;
  if (ratio < 0.01 || maxInkX <= minInkX || maxInkY <= minInkY) {
    return { hasInk: false, ratio, tightBbox: null };
  }
  const padX = Math.round(canvas.width * 0.008);
  const padY = Math.round(canvas.height * 0.006);
  const tx = Math.max(0, sx + minInkX - padX);
  const ty = Math.max(0, sy + minInkY - padY);
  const tr = Math.min(canvas.width, sx + maxInkX + padX);
  const tb = Math.min(canvas.height, sy + maxInkY + padY);
  return {
    hasInk: true,
    ratio,
    tightBbox: normalizeBbox({
      x: tx / canvas.width,
      y: ty / canvas.height,
      w: (tr - tx) / canvas.width,
      h: (tb - ty) / canvas.height,
    }),
  };
}

// Cắt vùng ảnh từ canvas trang PDF (hoặc từ URL ảnh trang) theo tọa độ chuẩn hóa 0..1
export function cropCanvasRegion(canvas, bbox, maxWidth = 820, quality = 0.8) {
  const norm = normalizeBbox(bbox);
  if (!canvas || !norm) return '';
  const pad = 6;
  const sx = Math.max(0, Math.floor(norm.x * canvas.width) - pad);
  const sy = Math.max(0, Math.floor(norm.y * canvas.height) - pad);
  const sw = Math.min(canvas.width - sx, Math.ceil(norm.w * canvas.width) + pad * 2);
  const sh = Math.min(canvas.height - sy, Math.ceil(norm.h * canvas.height) + pad * 2);
  if (sw < 16 || sh < 16) return '';

  const ratio = sw > maxWidth ? maxWidth / sw : 1;
  const out = document.createElement('canvas');
  out.width = Math.max(1, Math.round(sw * ratio));
  out.height = Math.max(1, Math.round(sh * ratio));
  const ctx = out.getContext('2d');
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, out.width, out.height);
  ctx.drawImage(canvas, sx, sy, sw, sh, 0, 0, out.width, out.height);
  return out.toDataURL('image/jpeg', quality);
}

export function cropImageUrlRegion(imageUrl, bbox, maxWidth = 820, quality = 0.82, mime='image/jpeg') {
  return new Promise((resolve) => {
    const norm = normalizeBbox(bbox);
    if (!imageUrl || !norm || typeof document === 'undefined') {
      resolve('');
      return;
    }
    const img = new Image();
    img.onload = () => {
      const sx = Math.max(0, Math.floor(norm.x * img.naturalWidth));
      const sy = Math.max(0, Math.floor(norm.y * img.naturalHeight));
      const sw = Math.min(img.naturalWidth - sx, Math.ceil(norm.w * img.naturalWidth));
      const sh = Math.min(img.naturalHeight - sy, Math.ceil(norm.h * img.naturalHeight));
      if (sw < 14 || sh < 14) {
        resolve('');
        return;
      }
      const ratio = sw > maxWidth ? maxWidth / sw : 1;
      const out = document.createElement('canvas');
      out.width = Math.max(1, Math.round(sw * ratio));
      out.height = Math.max(1, Math.round(sh * ratio));
      const ctx = out.getContext('2d');
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, out.width, out.height);
      ctx.drawImage(img, sx, sy, sw, sh, 0, 0, out.width, out.height);
      resolve(out.toDataURL(mime, quality));
    };
    img.onerror = () => resolve('');
    img.src = imageUrl;
  });
}

function canvasToBlobUrl(canvas, quality = 0.84) {
  return new Promise((resolve) => {
    if (typeof canvas.toBlob === 'function') {
      canvas.toBlob(
        (blob) => {
          if (blob && typeof URL !== 'undefined' && URL.createObjectURL) {
            resolve(URL.createObjectURL(blob));
          } else {
            resolve(canvas.toDataURL('image/jpeg', quality));
          }
        },
        'image/jpeg',
        quality
      );
    } else {
      resolve(canvas.toDataURL('image/jpeg', quality));
    }
  });
}

// Hàm chính: trích xuất toàn bộ trang PDF, văn bản có tọa độ và hình ảnh gốc
export async function extractPdfDocument(file, options = {}) {
  const maxPages = options.maxPages || 20;
  const renderScale = options.scale || 1.5;
  const onProgress = typeof options.onProgress === 'function' ? options.onProgress : null;

  const pdfjsLib = await ensurePdfJs();
  const arrayBuffer = await file.arrayBuffer();
  const pdf = await pdfjsLib.getDocument({ data: arrayBuffer }).promise;
  const pageCount = Math.min(pdf.numPages, maxPages);

  const pages = [];
  const allLines = [];
  const mediaMap = {};
  const mediaList = [];

  for (let p = 1; p <= pageCount; p++) {
    if (onProgress) onProgress(`Đang đọc & render trang PDF ${p}/${pageCount}...`);
    const page = await pdf.getPage(p);
    const baseViewport = page.getViewport({ scale: 1 });
    const renderViewport = page.getViewport({ scale: renderScale });

    // 1. LUÔN render trang PDF để giữ hình ảnh gốc (không chỉ khi trang rỗng text!)
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(renderViewport.width);
    canvas.height = Math.round(renderViewport.height);
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    await page.render({ canvasContext: ctx, viewport: renderViewport }).promise;

    // Lưu preview trang bằng Blob URL trong RAM -> KHÔNG bao giờ phình Firestore
    const previewUrl = await canvasToBlobUrl(canvas, 0.84);
    // Tạo bản nén nhẹ phục vụ Gemini Vision phân tích bố cục khi giáo viên yêu cầu (không lưu Firestore)
    const aiPreviewDataUrl = cropCanvasRegion(canvas, { x: 0, y: 0, w: 1, h: 1 }, 960, 0.68);

    // 2. Đọc văn bản kèm tọa độ (x, y) và gom dòng chính xác
    let pageLines = [];
    try {
      const tc = await page.getTextContent();
      pageLines = reconstructPdfLines(tc.items, baseViewport.width, baseViewport.height, p);
    } catch (_) {
      pageLines = [];
    }

    // 3. Trích xuất ảnh nhúng theo OperatorList của PDF.js
    const pageMediaIds = [];
    let embeddedBoxes = [];
    try {
      const opList = await page.getOperatorList();
      embeddedBoxes = extractPdfImageBoxesFromOperators(
        opList,
        pdfjsLib.OPS,
        renderViewport.width,
        renderViewport.height,
        renderViewport.transform
      );
    } catch (_) {
      embeddedBoxes = [];
    }

    // A row of labels may have vector drawings instead of image operators.
    // Probe each column separately, excluding labels and the following text.
    const drawn=new Set();
    pageLines.forEach((line,i)=>{
      const cols=line.columns;
      if(cols.length<2 || !cols.every((col,j)=>col.text.trim().replace(/[.)]$/,'').toUpperCase()===String.fromCharCode(65+j)))return;
      const y=line.bbox.y+line.bbox.h+.004;
      const h=Math.min(.24,(pageLines[i+1]?.bbox.y??.96)-y-.005);
      if(h<.035)return;
      const centers=cols.map(c=>(c.x+c.right)/2);
      centers.forEach((cx,j)=>{
        const x=j?(centers[j-1]+cx)/2:Math.max(.02,cx-(centers[1]-cx)/2);
        const right=j+1<cols.length?(centers[j+1]+cx)/2:Math.min(.98,cx+(cx-centers[j-1])/2);
        if(embeddedBoxes.some(b=>b.x+b.w/2>=x&&b.x+b.w/2<right&&b.y+b.h/2>=y&&b.y+b.h/2<y+h))return;
        const box=measureCanvasRegionInk(canvas,{x,y,w:right-x,h}).tightBbox;
        if(box&&box.w>.035&&box.h>.025){embeddedBoxes.push(box);drawn.add(box);}
      });
    });
    embeddedBoxes.forEach((box, idx) => {
      const cropped = cropCanvasRegion(canvas, box, 760, 0.8);
      if (!cropped) return;
      const id = `med_p${p}_emb_${idx + 1}`;
      const asset = {
        id,
        name: `Trang ${p} - Hình ${idx + 1}`,
        source: drawn.has(box)?'pdf_visual_region':'pdf_embedded',
        pageNumber: p,
        bbox: box,
        dataUrl: cropped,
      };
      mediaMap[id] = asset;
      mediaList.push(asset);
      pageMediaIds.push(id);
    });

    // 4. Fallback vùng hình ảnh vector / tranh minh họa nằm giữa các khoảng trống lớn giữa 2 dòng text
    if (embeddedBoxes.length === 0 && pageLines.length > 0) {
      const sortedYs = [
        { top: 0.03, bottom: 0.03 },
        ...pageLines.map((l) => ({ top: l.bbox.y, bottom: l.bbox.y + l.bbox.h })),
        { top: 0.96, bottom: 0.96 },
      ];
      let gapIdx = 0;
      for (let g = 0; g < sortedYs.length - 1; g++) {
        const gapTop = sortedYs[g].bottom + 0.005;
        const gapBottom = sortedYs[g + 1].top - 0.005;
        if (gapBottom - gapTop >= 0.07) {
          const probeBox = { x: 0.04, y: gapTop, w: 0.92, h: gapBottom - gapTop };
          const ink = measureCanvasRegionInk(canvas, probeBox);
          if (ink.hasInk && ink.tightBbox && ink.tightBbox.w >= 0.08 && ink.tightBbox.h >= 0.045) {
            gapIdx += 1;
            const cropped = cropCanvasRegion(canvas, ink.tightBbox, 760, 0.8);
            if (cropped) {
              const id = `med_p${p}_vis_${gapIdx}`;
              const asset = {
                id,
                name: `Trang ${p} - Vùng hình ${gapIdx}`,
                source: 'pdf_visual_region',
                pageNumber: p,
                bbox: ink.tightBbox,
                dataUrl: cropped,
              };
              mediaMap[id] = asset;
              mediaList.push(asset);
              pageMediaIds.push(id);
            }
          }
        }
      }
    }

    // Nếu trang hoàn toàn là scan (không có text), giữ thêm ảnh vùng trang đã cắt gọn để gắn câu hỏi
    if (pageLines.length === 0 && pageMediaIds.length === 0) {
      const cropped = cropCanvasRegion(canvas, { x: 0.02, y: 0.02, w: 0.96, h: 0.96 }, 860, 0.78);
      if (cropped) {
        const id = `med_p${p}_scan_1`;
        const asset = {
          id,
          name: `Trang ${p} (Ảnh scan)`,
          source: 'pdf_scan_page',
          pageNumber: p,
          bbox: { x: 0.02, y: 0.02, w: 0.96, h: 0.96 },
          dataUrl: cropped,
        };
        mediaMap[id] = asset;
        mediaList.push(asset);
        pageMediaIds.push(id);
      }
    }

    pages.push({
      pageNumber: p,
      width: Math.round(baseViewport.width),
      height: Math.round(baseViewport.height),
      renderWidth: canvas.width,
      renderHeight: canvas.height,
      previewUrl,
      aiPreviewDataUrl,
      lineCount: pageLines.length,
      mediaIds: pageMediaIds,
    });

    allLines.push(...pageLines);
  }

  return {
    sourceType: 'pdf',
    fileName: file.name || 'exam.pdf',
    pageCount,
    pages,
    lines: allLines,
    tables: [],
    mediaMap,
    mediaList,
  };
}
