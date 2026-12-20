// DOCX Import Engine V2 — giải nén file .docx thuần JS (không cần cài thêm thư viện ngoài),
// trích xuất toàn bộ media gốc (word/media/*), giữ nguyên quan hệ ảnh <-> đoạn văn <-> bảng biểu và thứ tự đọc.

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
        if (!mediaIds.includes(mid)) mediaIds.push(mid);
      }
      return;
    }
    if (local === 'imagedata') {
      const rId = node.getAttribute('r:id') || node.getAttribute('id');
      if (rId && rIdToMediaId.has(rId)) {
        const mid = rIdToMediaId.get(rId);
        if (!mediaIds.includes(mid)) mediaIds.push(mid);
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

  // 1. Trích xuất toàn bộ ảnh gốc trong word/media/*
  const mediaMap = {};
  const mediaList = [];
  const pathToMediaId = new Map();
  let mediaSeq = 0;

  for (const [entryPath, bytes] of entries.entries()) {
    if (!entryPath.startsWith('word/media/')) continue;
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
  let lineSeq = 0;

  const pushLine = (text, extra = {}) => {
    const splitSubs = String(text || '').split('\n');
    splitSubs.forEach((sub, sIdx) => {
      const cleanPlain = sub.replace(/\t+/g, ' ').replace(/\s+/g, ' ').trim();
      const attachedMedia = sIdx === 0 ? (extra.mediaIds || []) : [];
      if (!cleanPlain && attachedMedia.length === 0) return;
      lineSeq += 1;
      const colTexts = sub.split('\t').map((c) => c.replace(/\s+/g, ' ').trim()).filter(Boolean);
      lines.push({
        id: `ln_docx_${lineSeq}`,
        pageNumber: 1,
        text: colTexts.length > 1 ? colTexts.join('\t') : cleanPlain,
        plainText: cleanPlain,
        columns: colTexts.map((t, ci) => ({
          text: t,
          x: Number((ci / Math.max(1, colTexts.length)).toFixed(3)),
          right: Number(((ci + 1) / Math.max(1, colTexts.length)).toFixed(3)),
          isBold: Boolean(extra.isBold),
        })),
        bbox: { x: 0.05, y: Number(Math.min(0.98, lineSeq * 0.015).toFixed(4)), w: 0.9, h: 0.014 },
        y: Number(Math.min(0.98, lineSeq * 0.015).toFixed(4)),
        x: 0.05,
        fontSize: 12,
        isBold: Boolean(extra.isBold),
        mediaIds: attachedMedia,
        tableId: extra.tableId || '',
        rowCells: extra.rowCells || null,
      });
    });
  };

  let tblSeq = 0;
  for (const child of body.childNodes || []) {
    if (child.nodeType !== 1) continue;
    const local = (child.localName || child.nodeName || '').replace(/^.*:/, '');
    if (local === 'p') {
      const pInfo = extractParagraphContent(child, rIdToMediaId);
      pushLine(pInfo.text, { mediaIds: pInfo.mediaIds, isBold: pInfo.isBold });
    } else if (local === 'tbl') {
      tblSeq += 1;
      const tableId = `tbl_docx_${tblSeq}`;
      const rows = [];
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
            pInfo.mediaIds.forEach((mid) => {
              if (!cellMedia.includes(mid)) cellMedia.push(mid);
            });
          }
          cells.push({
            text: cellTexts.join(' ').replace(/\s+/g, ' ').trim(),
            mediaIds: cellMedia,
          });
        }
        if (cells.some((c) => c.text || c.mediaIds.length > 0)) {
          rows.push(cells);
          const rowText = cells.map((c) => c.text).filter(Boolean).join('\t');
          const rowMedia = cells.flatMap((c) => c.mediaIds);
          pushLine(rowText, { mediaIds: rowMedia, tableId, rowCells: cells });
        }
      }
      tables.push({ id: tableId, rows });
    }
  }

  return {
    sourceType: 'docx',
    fileName: file.name || 'exam.docx',
    pageCount: 1,
    pages: [
      {
        pageNumber: 1,
        width: 595,
        height: 842,
        previewUrl: '',
        aiPreviewDataUrl: '',
        lineCount: lines.length,
        mediaIds: mediaList.map((m) => m.id),
      },
    ],
    lines,
    tables,
    mediaMap,
    mediaList,
  };
}
