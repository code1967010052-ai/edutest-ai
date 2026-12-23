// DOCX Import Engine V2 — giải nén file .docx thuần JS (không cần cài thêm thư viện ngoài),
// trích xuất toàn bộ media gốc (word/media/*), giữ nguyên quan hệ ảnh <-> đoạn văn <-> bảng biểu và thứ tự đọc.

import { compareNaturalText, extractDocxMediaPositions, sortStudioMediaList } from './mediaOrder.js';

// Đọc ZIP Central Directory + giải nén Deflate (method 8) bằng DecompressionStream chuẩn web
async function inflateRawBytes(compressedUint8) {
  if (typeof DecompressionStream !== 'undefined') {
    const ds = new DecompressionStream('deflate-raw');
    const stream = new Blob([compressedUint8]).stream().pipeThrough(ds);
    const ab = await new Response(stream).arrayBuffer();
    return new Uint8Array(ab);
  }
  throw new Error('Trình duyệt không hỗ trợ DecompressionStream để giải nén DOCX.');
}

export async function extractZipEntries(arrayBuffer) {
  const bytes = new Uint8Array(arrayBuffer);
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);

  // Tìm End of Central Directory (0x06054b50) từ cuối file
  let eocdOffset = -1;
  const minPos = Math.max(0, bytes.length - 65558);
  for (let i = bytes.length - 22; i >= minPos; i--) {
    if (view.getUint32(i, true) === 0x06054b50) {
      eocdOffset = i;
      break;
    }
  }
  if (eocdOffset === -1) {
    throw new Error('Tệp DOCX không đúng định dạng ZIP chuẩn.');
  }

  const totalEntries = view.getUint16(eocdOffset + 10, true);
  const cdOffset = view.getUint32(eocdOffset + 16, true);
  const decoder = new TextDecoder('utf-8');
  const entries = new Map();

  let ptr = cdOffset;
  for (let i = 0; i < totalEntries; i++) {
    if (ptr + 46 > bytes.length || view.getUint32(ptr, true) !== 0x02014b50) break;
    const method = view.getUint16(ptr + 10, true);
    const compSize = view.getUint32(ptr + 20, true);
    const nameLen = view.getUint16(ptr + 28, true);
    const extraLen = view.getUint16(ptr + 30, true);
    const commentLen = view.getUint16(ptr + 32, true);
    const localHeaderOffset = view.getUint32(ptr + 42, true);

    const name = decoder.decode(bytes.subarray(ptr + 46, ptr + 46 + nameLen));
    ptr += 46 + nameLen + extraLen + commentLen;

    if (name.endsWith('/')) continue;
    if (localHeaderOffset + 30 > bytes.length || view.getUint32(localHeaderOffset, true) !== 0x04034b50) continue;

    const localNameLen = view.getUint16(localHeaderOffset + 26, true);
    const localExtraLen = view.getUint16(localHeaderOffset + 28, true);
    const dataStart = localHeaderOffset + 30 + localNameLen + localExtraLen;
    const compressed = bytes.subarray(dataStart, dataStart + compSize);

    let content = null;
    if (method === 0) {
      content = compressed;
    } else if (method === 8) {
      content = await inflateRawBytes(compressed);
    }
    if (content) {
      entries.set(name, content);
    }
  }

  return entries;
}

function uint8ToBase64(uint8) {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < uint8.length; i += chunkSize) {
    const slice = uint8.subarray(i, i + chunkSize);
    binary += String.fromCharCode.apply(null, slice);
  }
  return btoa(binary);
}

function guessImageMime(filename) {
  const lower = String(filename || '').toLowerCase();
  if (lower.endsWith('.png')) return 'image/png';
  if (lower.endsWith('.jpg') || lower.endsWith('.jpeg')) return 'image/jpeg';
  if (lower.endsWith('.webp')) return 'image/webp';
  if (lower.endsWith('.gif')) return 'image/gif';
  if (lower.endsWith('.svg')) return 'image/svg+xml';
  return '';
}

function parseDocxRels(xmlText) {
  const map = new Map();
  if (!xmlText) return map;
  const relRe = /<Relationship\b[^>]*>/gi;
  let m;
  while ((m = relRe.exec(xmlText)) !== null) {
    const tag = m[0];
    const idMatch = tag.match(/\bId="([^"]+)"/i);
    const targetMatch = tag.match(/\bTarget="([^"]+)"/i);
    if (idMatch && targetMatch) {
      const target = targetMatch[1].replace(/^\/+/, '');
      const normalized = target.startsWith('word/') ? target : `word/${target.replace(/^\.\//, '')}`;
      map.set(idMatch[1], normalized);
    }
  }
  return map;
}

function localTag(node) {
  return (node?.localName || node?.nodeName || '').replace(/^.*:/, '');
}

function getAttr(node, ...names) {
  if (!node || typeof node.getAttribute !== 'function') return '';
  for (const name of names) {
    const val = node.getAttribute(name);
    if (val != null && val !== '') return val;
  }
  return '';
}

function isEnabledProp(propNode) {
  if (!propNode) return false;
  const val = getAttr(propNode, 'w:val', 'val').toLowerCase();
  return val !== '0' && val !== 'false' && val !== 'none';
}

function findDirectChild(node, name) {
  for (const child of node?.childNodes || []) {
    if (child.nodeType === 1 && localTag(child) === name) return child;
  }
  return null;
}

// Trích xuất cấu trúc hiển thị trung thực của một đoạn <w:p> (căn lề, định dạng chữ, ảnh đúng vị trí & tỷ lệ, ngắt trang)
function extractVisualParagraph(pNode, rIdToMediaId) {
  const pPr = findDirectChild(pNode, 'pPr');
  const jcNode = pPr ? findDirectChild(pPr, 'jc') : null;
  const rawAlign = getAttr(jcNode, 'w:val', 'val').toLowerCase();
  const align = rawAlign === 'center' ? 'center' : rawAlign === 'right' ? 'right' : rawAlign === 'both' ? 'justify' : 'left';
  const pageBreakBefore = Boolean(pPr && findDirectChild(pPr, 'pageBreakBefore'));
  const hasSectPr = Boolean(pPr && findDirectChild(pPr, 'sectPr'));

  const runs = [];
  let hasExplicitBreak = false;
  let maxImgH = 0;

  const walkRun = (runNode) => {
    const rPr = findDirectChild(runNode, 'rPr');
    const bold = isEnabledProp(rPr && findDirectChild(rPr, 'b'));
    const italic = isEnabledProp(rPr && findDirectChild(rPr, 'i'));
    const underline = isEnabledProp(rPr && findDirectChild(rPr, 'u'));
    const szNode = rPr && findDirectChild(rPr, 'sz');
    const halfPts = Number(getAttr(szNode, 'w:val', 'val'));
    const fontSizePt = Number.isFinite(halfPts) && halfPts > 0 ? Math.max(8, Math.min(28, halfPts / 2)) : null;

    const visit = (node) => {
      if (!node || node.nodeType !== 1) return;
      const tag = localTag(node);
      if (tag === 't') {
        const text = node.textContent || '';
        if (text) runs.push({ kind: 'text', text, bold, italic, underline, fontSizePt });
        return;
      }
      if (tag === 'tab') {
        runs.push({ kind: 'tab' });
        return;
      }
      if (tag === 'lastRenderedPageBreak') {
        runs.push({ kind: 'pageBreak' });
        hasExplicitBreak = true;
        return;
      }
      if (tag === 'br' || tag === 'cr') {
        const brType = getAttr(node, 'w:type', 'type').toLowerCase();
        if (brType === 'page') {
          runs.push({ kind: 'pageBreak' });
          hasExplicitBreak = true;
        } else {
          runs.push({ kind: 'br' });
        }
        return;
      }
      if (tag === 'drawing' || tag === 'pict') {
        let widthPx = 0;
        let heightPx = 0;
        const ext = node.getElementsByTagNameNS?.('*', 'extent')?.[0];
        if (ext) {
          const cx = Number(getAttr(ext, 'cx'));
          const cy = Number(getAttr(ext, 'cy'));
          if (cx > 0) widthPx = Math.round(cx / 9525);
          if (cy > 0) heightPx = Math.round(cy / 9525);
        }
        const blips = [...(node.getElementsByTagNameNS?.('*', 'blip') || [])];
        const imgDatas = [...(node.getElementsByTagNameNS?.('*', 'imagedata') || [])];
        for (const b of blips) {
          const rId = getAttr(b, 'r:embed', 'embed', 'r:link');
          if (rId && rIdToMediaId.has(rId)) {
            const mediaId = rIdToMediaId.get(rId);
            runs.push({ kind: 'image', mediaId, widthPx, heightPx });
            maxImgH = Math.max(maxImgH, heightPx || 90);
          }
        }
        for (const im of imgDatas) {
          const rId = getAttr(im, 'r:id', 'id');
          if (rId && rIdToMediaId.has(rId)) {
            const mediaId = rIdToMediaId.get(rId);
            runs.push({ kind: 'image', mediaId, widthPx, heightPx });
            maxImgH = Math.max(maxImgH, heightPx || 90);
          }
        }
        return;
      }
      for (const ch of node.childNodes || []) visit(ch);
    };

    for (const ch of runNode.childNodes || []) {
      if (ch.nodeType === 1 && localTag(ch) !== 'rPr') visit(ch);
    }
  };

  for (const child of pNode.childNodes || []) {
    if (child.nodeType !== 1) continue;
    const tag = localTag(child);
    if (tag === 'r') {
      walkRun(child);
    } else if (tag === 'hyperlink' || tag === 'ins' || tag === 'smartTag' || tag === 'sdt') {
      for (const sub of child.getElementsByTagNameNS?.('*', 'r') || []) walkRun(sub);
    }
  }

  return {
    kind: 'paragraph',
    align,
    pageBreakBefore,
    hasSectPr,
    hasExplicitBreak,
    maxImgH,
    runs,
  };
}

function extractVisualTable(tblNode, rIdToMediaId) {
  const tblPr = findDirectChild(tblNode, 'tblPr');
  const bordersNode = tblPr ? findDirectChild(tblPr, 'tblBorders') : null;
  let hasBorders = true;
  if (bordersNode) {
    const insideH = findDirectChild(bordersNode, 'insideH');
    const topB = findDirectChild(bordersNode, 'top');
    if (
      getAttr(insideH, 'w:val', 'val') === 'none' &&
      getAttr(topB, 'w:val', 'val') === 'none'
    ) {
      hasBorders = false;
    }
  }

  const rows = [];
  let hasExplicitBreak = false;
  for (const tr of tblNode.childNodes || []) {
    if (tr.nodeType !== 1 || localTag(tr) !== 'tr') continue;
    const cells = [];
    for (const tc of tr.childNodes || []) {
      if (tc.nodeType !== 1 || localTag(tc) !== 'tc') continue;
      const tcPr = findDirectChild(tc, 'tcPr');
      const spanNode = tcPr ? findDirectChild(tcPr, 'gridSpan') : null;
      const colspan = Math.max(1, Number(getAttr(spanNode, 'w:val', 'val')) || 1);
      const vMergeNode = tcPr ? findDirectChild(tcPr, 'vMerge') : null;
      const vMergeVal = vMergeNode ? (getAttr(vMergeNode, 'w:val', 'val') || 'continue') : '';
      const paragraphs = [];
      for (const pChild of tc.childNodes || []) {
        if (pChild.nodeType === 1 && localTag(pChild) === 'p') {
          const vp = extractVisualParagraph(pChild, rIdToMediaId);
          if (vp.hasExplicitBreak) hasExplicitBreak = true;
          if (vp.runs.length > 0) paragraphs.push(vp);
        }
      }
      cells.push({ colspan, vMerge: vMergeVal, paragraphs });
    }
    if (cells.length > 0) rows.push(cells);
  }
  return { kind: 'table', hasBorders, hasExplicitBreak, rows };
}

function estimateBlockHeightPx(block) {
  if (!block) return 18;
  if (block.kind === 'paragraph') {
    const textLen = block.runs.reduce((n, r) => n + (r.kind === 'text' ? r.text.length : 0), 0);
    const brCount = block.runs.filter((r) => r.kind === 'br').length;
    const textLines = Math.max(1, Math.ceil(textLen / 76) + brCount);
    return Math.max(20, textLines * 20, (block.maxImgH || 0) + 12);
  }
  if (block.kind === 'table') {
    return block.rows.reduce((sum, row) => {
      const rowH = row.reduce((mx, cell) => {
        const ch = cell.paragraphs.reduce((ps, p) => ps + estimateBlockHeightPx(p), 0);
        return Math.max(mx, ch || 26);
      }, 28);
      return sum + rowH + 8;
    }, 12);
  }
  return 20;
}

// Chia khối DOCX thành từng trang A4 (ưu tiên ngắt trang thật trong Word, dự phòng chia theo chiều cao A4)
function paginateDocxBlocks(visualBlocks) {
  const MAX_A4_PX = 940;
  const pages = [];
  let curBlocks = [];
  let curHeight = 0;

  const flush = () => {
    if (curBlocks.length > 0) {
      pages.push({ pageNumber: pages.length + 1, docxBlocks: curBlocks });
      curBlocks = [];
      curHeight = 0;
    }
  };

  for (const blk of visualBlocks) {
    if (blk.kind === 'paragraph') {
      if (blk.pageBreakBefore) flush();
      if (blk.hasExplicitBreak) {
        let segRuns = [];
        for (const r of blk.runs) {
          if (r.kind === 'pageBreak') {
            if (segRuns.length) curBlocks.push({ ...blk, runs: segRuns });
            segRuns = [];
            flush();
          } else {
            segRuns.push(r);
          }
        }
        if (segRuns.length) {
          const part = { ...blk, runs: segRuns };
          const h = estimateBlockHeightPx(part);
          if (curBlocks.length > 0 && curHeight + h > MAX_A4_PX) flush();
          curBlocks.push(part);
          curHeight += h;
        }
        if (blk.hasSectPr) flush();
        continue;
      }
      if (blk.runs.length === 0) {
        curHeight += 10;
        continue;
      }
      const h = estimateBlockHeightPx(blk);
      if (curBlocks.length > 0 && curHeight + h > MAX_A4_PX) flush();
      curBlocks.push(blk);
      curHeight += h;
      if (blk.hasSectPr) flush();
    } else if (blk.kind === 'table') {
      // Nếu bảng dài hơn 1 trang, tách theo từng hàng <tr> để không bao giờ bị cắt ngang ô
      let rowBuf = [];
      let rowBufH = 0;
      for (const row of blk.rows) {
        const rowBreak = row.some((c) => c.paragraphs.some((p) => p.hasExplicitBreak));
        const rowH = estimateBlockHeightPx({ kind: 'table', rows: [row] });
        if (curBlocks.length > 0 && rowBuf.length === 0 && curHeight + rowH > MAX_A4_PX) {
          flush();
        } else if (rowBuf.length > 0 && curHeight + rowBufH + rowH > MAX_A4_PX) {
          curBlocks.push({ ...blk, rows: rowBuf });
          rowBuf = [];
          rowBufH = 0;
          flush();
        }
        rowBuf.push(row);
        rowBufH += rowH;
        if (rowBreak) {
          curBlocks.push({ ...blk, rows: rowBuf });
          rowBuf = [];
          rowBufH = 0;
          flush();
        }
      }
      if (rowBuf.length > 0) {
        curBlocks.push({ ...blk, rows: rowBuf });
        curHeight += rowBufH;
      }
    }
  }
  flush();
  if (pages.length === 0) {
    pages.push({ pageNumber: 1, docxBlocks: [] });
  }
  return pages;
}

function extractParagraphContent(pNode, rIdToMediaId) {
  const textParts = [];
  const mediaIds = [];
  let isBold = false;

  const walk = (node) => {
    if (!node || node.nodeType !== 1) return;
    const local = (node.localName || node.nodeName || '').replace(/^.*:/, '');
    if (local === 't') {
      textParts.push(node.textContent || '');
      return;
    }
    if (local === 'tab') {
      textParts.push('\t');
      return;
    }
    if (local === 'br' || local === 'cr') {
      textParts.push('\n');
      return;
    }
    if (local === 'b') {
      const val = node.getAttribute('w:val') || node.getAttribute('val');
      if (val !== '0' && val !== 'false') isBold = true;
      return;
    }
    if (local === 'blip') {
      const rId = node.getAttribute('r:embed') || node.getAttribute('embed') || node.getAttribute('r:link');
      if (rId && rIdToMediaId.has(rId)) {
        const mid = rIdToMediaId.get(rId);
        mediaIds.push(mid);
      }
      return;
    }
    if (local === 'imagedata') {
      const rId = node.getAttribute('r:id') || node.getAttribute('id');
      if (rId && rIdToMediaId.has(rId)) {
        const mid = rIdToMediaId.get(rId);
        mediaIds.push(mid);
      }
      return;
    }
    for (const child of node.childNodes || []) {
      walk(child);
    }
  };

  walk(pNode);
  const raw = textParts.join('');
  return {
    text: raw.replace(/\r/g, '').trim(),
    mediaIds,
    isBold,
  };
}

export async function extractDocxDocument(file, options = {}) {
  const onProgress = typeof options.onProgress === 'function' ? options.onProgress : null;
  if (onProgress) onProgress('Đang giải nén DOCX & trích xuất ảnh gốc, bảng biểu...');

  const arrayBuffer = await file.arrayBuffer();
  const entries = await extractZipEntries(arrayBuffer);
  const decoder = new TextDecoder('utf-8');

  const relsBytes = entries.get('word/_rels/document.xml.rels');
  const relsMap = parseDocxRels(relsBytes ? decoder.decode(relsBytes) : '');

  // 1. Trích xuất toàn bộ ảnh gốc trong word/media/* (sắp xếp tên tự nhiên image1.png, image2.png... image19.png thay vì thứ tự chuỗi ASCII)
  const mediaMap = {};
  let mediaList = [];
  const pathToMediaId = new Map();
  let mediaSeq = 0;

  const mediaEntries = [...entries.entries()]
    .filter(([entryPath]) => entryPath.startsWith('word/media/'))
    .sort(([pathA], [pathB]) => compareNaturalText(pathA, pathB));

  for (const [entryPath, bytes] of mediaEntries) {
    const mime = guessImageMime(entryPath);
    if (!mime) continue; // bỏ qua định dạng không hiển thị trực tiếp (EMF/WMF sẽ được cảnh báo)
    mediaSeq += 1;
    const id = `med_docx_${mediaSeq}`;
    const baseName = entryPath.split('/').pop() || `image_${mediaSeq}`;
    const dataUrl = `data:${mime};base64,${uint8ToBase64(bytes)}`;
    const asset = {
      id,
      name: baseName,
      source: 'docx_media',
      pageNumber: 1,
      bbox: null,
      dataUrl,
    };
    mediaMap[id] = asset;
    mediaList.push(asset);
    pathToMediaId.set(entryPath, id);
  }

  const rIdToMediaId = new Map();
  for (const [rId, targetPath] of relsMap.entries()) {
    if (pathToMediaId.has(targetPath)) {
      rIdToMediaId.set(rId, pathToMediaId.get(targetPath));
    }
  }

  // 2. Đọc word/document.xml giữ nguyên thứ tự đoạn văn, bảng biểu và ảnh nhúng
  const docBytes = entries.get('word/document.xml');
  if (!docBytes) {
    throw new Error('Không tìm thấy word/document.xml trong tệp DOCX.');
  }
  const xmlText = decoder.decode(docBytes);
  const parser = new DOMParser();
  const xmlDoc = parser.parseFromString(xmlText, 'application/xml');
  const body = xmlDoc.getElementsByTagNameNS('*', 'body')[0] || xmlDoc.documentElement;

  const lines = [];
  const tables = [];
  const visualBlocks = [];
  let lineSeq = 0;

  const pushLine = (text, extra = {}) => {
    const emittedIds = [];
    const splitSubs = String(text || '').split('\n');
    splitSubs.forEach((sub, sIdx) => {
      const cleanPlain = sub.replace(/\t+/g, ' ').replace(/\s+/g, ' ').trim();
      const attachedMedia = sIdx === 0 ? (extra.mediaIds || []) : [];
      if (!cleanPlain && attachedMedia.length === 0) return;
      lineSeq += 1;
      const id = `ln_docx_${lineSeq}`;
      emittedIds.push(id);
      const colTexts = sub.split('\t').map((c) => c.replace(/\s+/g, ' ').trim()).filter(Boolean);
      lines.push({
        id,
        lineIndex: lineSeq - 1,
        pageNumber: 1,
        text: colTexts.length > 1 ? colTexts.join('\t') : cleanPlain,
        plainText: cleanPlain,
        columns: colTexts.map((t, ci) => ({
          text: t,
          x: Number((ci / Math.max(1, colTexts.length)).toFixed(3)),
          right: Number(((ci + 1) / Math.max(1, colTexts.length)).toFixed(3)),
          isBold: Boolean(extra.isBold),
        })),
        bbox: { x: 0.05, y: 0.01, w: 0.9, h: 0.014 },
        y: 0.01,
        x: 0.05,
        fontSize: 12,
        isBold: Boolean(extra.isBold),
        mediaIds: attachedMedia,
        tableId: extra.tableId || '',
        rowCells: extra.rowCells || null,
      });
    });
    return emittedIds;
  };

  let tblSeq = 0;
  for (const child of body.childNodes || []) {
    if (child.nodeType !== 1) continue;
    const local = (child.localName || child.nodeName || '').replace(/^.*:/, '');
    if (local === 'p') {
      const pInfo = extractParagraphContent(child, rIdToMediaId);
      const emittedIds = pushLine(pInfo.text, { mediaIds: pInfo.mediaIds, isBold: pInfo.isBold });
      const vp = extractVisualParagraph(child, rIdToMediaId);
      vp._lineIds = emittedIds;
      visualBlocks.push(vp);
    } else if (local === 'tbl') {
      const vt = extractVisualTable(child, rIdToMediaId);
      tblSeq += 1;
      const tableId = `tbl_docx_${tblSeq}`;
      const rows = [];
      let trVisIdx = 0;
      for (const tr of child.childNodes || []) {
        if (tr.nodeType !== 1) continue;
        const trLocal = (tr.localName || tr.nodeName || '').replace(/^.*:/, '');
        if (trLocal !== 'tr') continue;
        const cells = [];
        for (const tc of tr.childNodes || []) {
          if (tc.nodeType !== 1) continue;
          const tcLocal = (tc.localName || tc.nodeName || '').replace(/^.*:/, '');
          if (tcLocal !== 'tc') continue;
          const cellTexts = [];
          const cellMedia = [];
          for (const pNode of tc.getElementsByTagNameNS('*', 'p')) {
            const pInfo = extractParagraphContent(pNode, rIdToMediaId);
            if (pInfo.text) cellTexts.push(pInfo.text);
            pInfo.mediaIds.forEach((mid) => cellMedia.push(mid));
          }
          cells.push({
            text: cellTexts.join(' ').replace(/\s+/g, ' ').trim(),
            mediaIds: cellMedia,
          });
        }
        const visRow = vt.rows[trVisIdx];
        if (cells.length > 0) trVisIdx += 1;
        if (cells.some((c) => c.text || c.mediaIds.length > 0)) {
          rows.push(cells);
          const rowText = cells.map((c) => c.text).filter(Boolean).join('\t');
          const rowMedia = cells.flatMap((c) => c.mediaIds);
          const emittedIds = pushLine(rowText, { mediaIds: rowMedia, tableId, rowCells: cells });
          if (visRow) visRow._lineIds = emittedIds;
        }
      }
      visualBlocks.push(vt);
      tables.push({ id: tableId, rows });
    }
  }

  const linePageMap = new Map();
  const paginatedPages = paginateDocxBlocks(visualBlocks).map((pg) => {
    const pageMediaIds = [];
    const collect = (blocks) => {
      for (const b of blocks || []) {
        if (b._lineIds) {
          for (const lid of b._lineIds) linePageMap.set(lid, pg.pageNumber);
        }
        if (b.kind === 'paragraph') {
          for (const r of b.runs || []) {
            if (r.kind === 'image' && r.mediaId && !pageMediaIds.includes(r.mediaId)) {
              pageMediaIds.push(r.mediaId);
            }
          }
        } else if (b.kind === 'table') {
          for (const row of b.rows || []) {
            if (row._lineIds) {
              for (const lid of row._lineIds) linePageMap.set(lid, pg.pageNumber);
            }
            for (const cell of row) collect(cell.paragraphs);
          }
        }
      }
    };
    collect(pg.docxBlocks);
    return {
      pageNumber: pg.pageNumber,
      width: 595,
      height: 842,
      previewUrl: '',
      aiPreviewDataUrl: '',
      docxBlocks: pg.docxBlocks,
      lineCount: 0,
      mediaIds: pageMediaIds,
    };
  });

  // Gán pageNumber thật và tọa độ y chuẩn hóa theo từng trang (không bị kẹt 0.98 ở trang dài)
  const pageLineCounts = new Map();
  for (const ln of lines) {
    const pg = linePageMap.get(ln.id) || 1;
    ln.pageNumber = pg;
    pageLineCounts.set(pg, (pageLineCounts.get(pg) || 0) + 1);
  }
  const pageLineCursor = new Map();
  for (const ln of lines) {
    const pg = ln.pageNumber || 1;
    const pos = (pageLineCursor.get(pg) || 0) + 1;
    pageLineCursor.set(pg, pos);
    const total = pageLineCounts.get(pg) || 1;
    const normY = Number(((pos / (total + 1)) * 0.94 + 0.02).toFixed(4));
    const normH = Number(Math.max(0.01, Math.min(0.05, 0.9 / (total + 1))).toFixed(4));
    ln.y = normY;
    ln.bbox = { x: 0.05, y: normY, w: 0.9, h: normH };
  }
  for (const pg of paginatedPages) {
    pg.lineCount = pageLineCounts.get(pg.pageNumber) || 0;
  }

  // Cập nhật pageNumber, thứ tự đọc thực tế (trang -> hàng trên xuống dưới -> ô/cột trái sang phải) và sắp xếp lại mediaList
  const docxPosMap = extractDocxMediaPositions(paginatedPages);
  for (const [mid, pos] of docxPosMap.entries()) {
    if (mediaMap[mid]) {
      mediaMap[mid].pageNumber = pos.pageNumber;
      mediaMap[mid].docOrder = pos.order;
      mediaMap[mid].docPos = pos;
    }
  }
  mediaList = sortStudioMediaList(mediaMap, { pages: paginatedPages });

  return {
    sourceType: 'docx',
    fileName: file.name || 'exam.docx',
    pageCount: paginatedPages.length,
    pages: paginatedPages,
    lines,
    tables,
    mediaMap,
    mediaList,
  };
}
