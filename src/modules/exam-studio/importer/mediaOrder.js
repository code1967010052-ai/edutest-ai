// Sắp xếp thống nhất danh sách hình ảnh trích xuất từ đề gốc (PDF & DOCX) trong Exam Studio:
// 1. Ưu tiên vị trí xuất hiện thực tế trong tài liệu: Số trang ↑ -> Hàng từ trên xuống dưới ↑ -> Cột từ trái sang phải ↑.
// 2. Nếu không có tọa độ/vị trí, dùng thứ tự xuất hiện đáng tin cậy hoặc sắp xếp tự nhiên theo số trong tên ảnh (image1.png, image2.png ... image19.png).
// 3. Ảnh cắt thủ công (Crop) luôn xếp cuối danh sách kèm nhãn nhận biết.
// 4. Giữ nguyên 100% ID, dữ liệu ảnh và không gộp/xóa các ảnh trùng nội dung nhưng có ID/vị trí khác nhau.

export function isManualCropMedia(asset) {
  if (!asset) return false;
  if (asset.isManualCrop) return true;
  const src = String(asset.source || '');
  if (src === 'pdf_manual_crop' || src === 'docx_manual_crop' || src === 'manual_crop') return true;
  return String(asset.id || '').startsWith('med_crop');
}

export function isManualUploadMedia(asset) {
  return Boolean(asset && asset.source === 'upload');
}

// So sánh chuỗi theo số tự nhiên: image1.png < image2.png < image3.png < image10.png < image19.png
export function compareNaturalText(a, b) {
  const sa = String(a ?? '').trim();
  const sb = String(b ?? '').trim();
  if (sa === sb) return 0;
  const partsA = sa.match(/\d+|\D+/g) || [];
  const partsB = sb.match(/\d+|\D+/g) || [];
  const len = Math.min(partsA.length, partsB.length);

  for (let i = 0; i < len; i++) {
    const ca = partsA[i];
    const cb = partsB[i];
    if (ca === cb) continue;
    const isNumA = /^\d+$/.test(ca);
    const isNumB = /^\d+$/.test(cb);
    if (isNumA && isNumB) {
      if (ca.length <= 15 && cb.length <= 15) {
        const diff = Number(ca) - Number(cb);
        if (diff !== 0) return diff;
      } else {
        const diff = BigInt(ca) - BigInt(cb);
        if (diff !== 0n) return diff < 0n ? -1 : 1;
      }
      // Cùng giá trị số (VD: "01" vs "1"): chuỗi ngắn hơn xếp trước
      if (ca.length !== cb.length) return ca.length - cb.length;
      continue;
    }
    const lowA = ca.toLowerCase();
    const lowB = cb.toLowerCase();
    if (lowA !== lowB) return lowA < lowB ? -1 : 1;
  }
  return partsA.length - partsB.length;
}

// Quét thứ tự đọc thực tế (trang -> hàng trên xuống dưới -> ô/cột trái sang phải) từ cấu trúc trang DOCX
export function extractDocxMediaPositions(pages) {
  const posMap = new Map();
  if (!Array.isArray(pages) || pages.length === 0) return posMap;

  let orderCounter = 0;
  const sortedPages = [...pages].sort((a, b) => (a?.pageNumber || 1) - (b?.pageNumber || 1));

  for (const pg of sortedPages) {
    const pageNumber = Number(pg?.pageNumber) || 1;
    if (Array.isArray(pg?.docxBlocks) && pg.docxBlocks.length > 0) {
      let rowCounter = 0;
      const recordParagraphImages = (p, baseRow, colIdx = 0, totalCols = 1) => {
        const runs = p?.runs || [];
        let subLine = 0;
        let inlineIdx = 0;
        const inlineTotal = Math.max(1, runs.filter((r) => r?.kind === 'image' && r.mediaId).length);
        for (const r of runs) {
          if (r?.kind === 'br') {
            subLine += 1;
            inlineIdx = 0;
          } else if (r?.kind === 'image' && r.mediaId) {
            orderCounter += 1;
            const x = (colIdx + (inlineIdx + 0.5) / inlineTotal) / Math.max(1, totalCols);
            inlineIdx += 1;
            if (!posMap.has(r.mediaId)) {
              posMap.set(r.mediaId, {
                pageNumber,
                row: baseRow + subLine * 0.1,
                x: Number(x.toFixed(4)),
                order: orderCounter,
              });
            }
          }
        }
      };

      for (const blk of pg.docxBlocks) {
        if (!blk) continue;
        if (blk.kind === 'paragraph') {
          rowCounter += 1;
          recordParagraphImages(blk, rowCounter, 0, 1);
        } else if (blk.kind === 'table') {
          for (const row of blk.rows || []) {
            rowCounter += 1;
            const baseRow = rowCounter;
            const totalCols = Math.max(1, row.length);
            row.forEach((cell, cIdx) => {
              (cell?.paragraphs || []).forEach((p, pIdx) => {
                recordParagraphImages(p, baseRow + pIdx * 0.02, cIdx, totalCols);
              });
            });
          }
        }
      }
    } else if (Array.isArray(pg?.mediaIds)) {
      pg.mediaIds.forEach((mid, idx) => {
        if (mid && !posMap.has(mid)) {
          orderCounter += 1;
          posMap.set(mid, {
            pageNumber,
            row: idx + 1,
            x: 0,
            order: orderCounter,
          });
        }
      });
    }
  }
  return posMap;
}

// Fallback khi mở lại đề đã lưu từ Firestore (không còn pages cục bộ): suy thứ tự xuất hiện từ các câu hỏi/phương án
function extractSectionMediaOrder(sections) {
  const orderMap = new Map();
  if (!Array.isArray(sections)) return orderMap;
  let seq = 0;
  const mark = (id) => {
    if (id && !orderMap.has(id)) {
      seq += 1;
      orderMap.set(id, seq);
    }
  };
  for (const sec of sections) {
    for (const task of sec?.tasks || []) {
      if (task?.example?.mediaIds) task.example.mediaIds.forEach(mark);
      for (const q of task?.questions || []) {
        (q?.mediaIds || []).forEach(mark);
        (q?.options || []).forEach((o) => mark(o?.mediaId));
        (q?.pairs || []).forEach((p) => {
          mark(p?.left?.mediaId);
          mark(p?.right?.mediaId);
        });
        if (q?.pair) {
          mark(q.pair.leftMediaId);
          mark(q.pair.rightMediaId);
        }
      }
    }
  }
  return orderMap;
}

// Gom các ảnh có tọa độ 2D trên cùng 1 trang thành từng hàng ngang (trên -> dưới), trong mỗi hàng xếp trái -> phải
function sortPageItems2D(entries) {
  if (entries.length <= 1) return entries;
  const withCoords = entries.map((e) => {
    const b = e.bbox;
    const h = Number.isFinite(b.h) && b.h > 0 ? b.h : 0.04;
    const w = Number.isFinite(b.w) && b.w > 0 ? b.w : 0.04;
    const y = Number(b.y) || 0;
    const x = Number(b.x) || 0;
    return {
      ...e,
      top: y,
      bottom: y + h,
      h,
      centerY: y + h * 0.5,
      x,
      centerX: x + w * 0.5,
    };
  });

  withCoords.sort((a, b) => (a.centerY !== b.centerY ? a.centerY - b.centerY : a.x - b.x));

  const rows = [];
  for (const item of withCoords) {
    let targetRow = null;
    for (let r = rows.length - 1; r >= 0; r--) {
      const candidate = rows[r];
      const avgCenterY = candidate.sumCenterY / candidate.items.length;
      const avgH = candidate.sumH / candidate.items.length;
      const minH = Math.min(item.h, avgH);
      const tol = Math.max(0.035, minH * 0.55);
      const overlap = Math.min(item.bottom, candidate.maxBottom) - Math.max(item.top, candidate.minTop);
      if (Math.abs(item.centerY - avgCenterY) <= tol || (minH > 0 && overlap >= minH * 0.42)) {
        targetRow = candidate;
        break;
      }
    }
    if (targetRow) {
      targetRow.items.push(item);
      targetRow.sumCenterY += item.centerY;
      targetRow.sumH += item.h;
      targetRow.minTop = Math.min(targetRow.minTop, item.top);
      targetRow.maxBottom = Math.max(targetRow.maxBottom, item.bottom);
    } else {
      rows.push({
        items: [item],
        sumCenterY: item.centerY,
        sumH: item.h,
        minTop: item.top,
        maxBottom: item.bottom,
      });
    }
  }

  rows.sort((a, b) => a.sumCenterY / a.items.length - b.sumCenterY / b.items.length);

  const ordered = [];
  for (const row of rows) {
    row.items.sort((a, b) => {
      if (Math.abs(a.x - b.x) > 0.004) return a.x - b.x;
      if (Math.abs(a.centerX - b.centerX) > 0.004) return a.centerX - b.centerX;
      const byName = compareNaturalText(a.asset.name, b.asset.name);
      return byName !== 0 ? byName : a.initialIndex - b.initialIndex;
    });
    ordered.push(...row.items);
  }
  return ordered;
}

function parseCropTimestamp(asset, fallbackIdx) {
  if (Number.isFinite(asset?.createdAt)) return asset.createdAt;
  const m = String(asset?.id || '').match(/_(\d{10,})$/);
  return m ? Number(m[1]) : fallbackIdx;
}

/**
 * Trả về mảng hình ảnh đã sắp xếp đồng bộ cho Kho ảnh, Câu hỏi, Phương án A/B/C/D và Nối cặp.
 * - Nhóm 0 (Ảnh gốc trích xuất từ PDF/DOCX): theo trang -> trên xuống dưới -> trái sang phải -> tên số tự nhiên.
 * - Nhóm 1 (Ảnh Crop thủ công): luôn đưa xuống cuối danh sách theo thứ tự cắt.
 * - Nhóm 2 (Ảnh tải ngoài từ máy tính, nếu includeUploads=true): cuối cùng.
 */
export function sortStudioMediaList(mediaMapOrList, doc = null, options = {}) {
  const includeUploads = Boolean(options.includeUploads);
  const rawItems = Array.isArray(mediaMapOrList)
    ? mediaMapOrList
    : Object.values(mediaMapOrList || {});

  const valid = [];
  rawItems.forEach((asset, initialIndex) => {
    if (!asset || !asset.dataUrl) return;
    if (!includeUploads && isManualUploadMedia(asset)) return;
    valid.push({ asset, initialIndex });
  });
  if (valid.length <= 1) return valid.map((v) => v.asset);

  const docxPosMap = extractDocxMediaPositions(doc?.pages);
  const sectionOrderMap = extractSectionMediaOrder(doc?.sections);

  const originalGroup = [];
  const manualCropGroup = [];
  const uploadGroup = [];

  for (const entry of valid) {
    const { asset } = entry;
    if (isManualUploadMedia(asset)) {
      uploadGroup.push(entry);
    } else if (isManualCropMedia(asset)) {
      manualCropGroup.push(entry);
    } else {
      originalGroup.push(entry);
    }
  }

  // Phân nhóm ảnh gốc theo từng trang, sau đó sắp xếp trong từng trang
  const byPage = new Map();
  for (const entry of originalGroup) {
    const { asset } = entry;
    const liveDocxPos = docxPosMap.get(asset.id) || asset.docPos || null;
    const has2DBbox =
      asset.bbox &&
      typeof asset.bbox.x === 'number' &&
      typeof asset.bbox.y === 'number';
    const pageNumber =
      Number(liveDocxPos?.pageNumber || asset.pageNumber) > 0
        ? Number(liveDocxPos?.pageNumber || asset.pageNumber)
        : 1;

    const enriched = {
      ...entry,
      pageNumber,
      has2DBbox,
      bbox: has2DBbox ? asset.bbox : null,
      docPos: liveDocxPos,
      docOrder: Number.isFinite(liveDocxPos?.order)
        ? liveDocxPos.order
        : Number.isFinite(asset.docOrder)
        ? asset.docOrder
        : null,
      sectionOrder: sectionOrderMap.get(asset.id) ?? null,
    };
    if (!byPage.has(pageNumber)) byPage.set(pageNumber, []);
    byPage.get(pageNumber).push(enriched);
  }

  const sortedOriginals = [];
  const sortedPageNums = [...byPage.keys()].sort((a, b) => a - b);

  for (const pNum of sortedPageNums) {
    const pageItems = byPage.get(pNum);
    const items2D = pageItems.filter((x) => x.has2DBbox);
    const itemsFlow = pageItems.filter((x) => !x.has2DBbox);

    const ordered2D = sortPageItems2D(items2D);

    itemsFlow.sort((a, b) => {
      // 1. Có vị trí hàng/cột thực tế từ cấu trúc trang DOCX
      if (a.docPos && b.docPos) {
        if (a.docPos.row !== b.docPos.row) return a.docPos.row - b.docPos.row;
        if (a.docPos.x !== b.docPos.x) return a.docPos.x - b.docPos.x;
      }
      if (a.docOrder != null && b.docOrder != null && a.docOrder !== b.docOrder) {
        return a.docOrder - b.docOrder;
      }
      if (a.docOrder != null && b.docOrder == null) return -1;
      if (a.docOrder == null && b.docOrder != null) return 1;

      // 2. Mở lại đề từ Firestore: ưu tiên thứ tự gắn trong câu hỏi/phương án
      if (a.sectionOrder != null && b.sectionOrder != null && a.sectionOrder !== b.sectionOrder) {
        return a.sectionOrder - b.sectionOrder;
      }
      if (a.sectionOrder != null && b.sectionOrder == null) return -1;
      if (a.sectionOrder == null && b.sectionOrder != null) return 1;

      // 3. Không có dữ liệu vị trí -> sắp xếp số tự nhiên theo tên ảnh (image1.png, image2.png ... image19.png)
      const byName = compareNaturalText(a.asset.name, b.asset.name);
      if (byName !== 0) return byName;

      // 4. Cuối cùng giữ thứ tự trích xuất ổn định
      const byId = compareNaturalText(a.asset.id, b.asset.id);
      return byId !== 0 ? byId : a.initialIndex - b.initialIndex;
    });

    sortedOriginals.push(...ordered2D.map((x) => x.asset), ...itemsFlow.map((x) => x.asset));
  }

  manualCropGroup.sort((a, b) => {
    const ta = parseCropTimestamp(a.asset, a.initialIndex);
    const tb = parseCropTimestamp(b.asset, b.initialIndex);
    if (ta !== tb) return ta - tb;
    return a.initialIndex - b.initialIndex;
  });

  return [
    ...sortedOriginals,
    ...manualCropGroup.map((x) => x.asset),
    ...uploadGroup.map((x) => x.asset),
  ];
}

// Nhãn hiển thị thống nhất trong các ô chọn ảnh (phân biệt rõ ảnh cắt thủ công ở cuối danh sách)
export function formatStudioMediaOptionLabel(asset, index) {
  if (!asset) return '';
  const name = asset.name || `Ảnh ${index + 1}`;
  if (isManualCropMedia(asset)) {
    return `✂ [Ảnh cắt] ${name}`;
  }
  if (isManualUploadMedia(asset)) {
    return `[Tải lên] ${name}`;
  }
  return `Hình ${index + 1} · ${name}`;
}
