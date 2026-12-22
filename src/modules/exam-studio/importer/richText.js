// Hỗ trợ phím tắt định dạng văn bản (Ctrl+B, Ctrl+I, Ctrl+U) giống Microsoft Word
// và lọc HTML an toàn chống chèn mã độc (XSS) khi hiển thị.

const ALLOWED_TAGS = new Set(['b', 'i', 'u', 'strong', 'em', 'sup', 'sub', 'br']);

export function hasInlineFormatting(text) {
  return /<\/?(?:b|i|u|strong|em|sup|sub)\b[^>]*>/i.test(String(text || ''));
}

// Sanitize chặt: escape toàn bộ ký tự HTML trước, chỉ mở lại đúng thẻ định dạng an toàn không thuộc tính.
export function sanitizeFormattedHtml(raw) {
  const str = String(raw ?? '');
  if (!str) return '';
  const escaped = str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

  return escaped.replace(/&lt;(\/?)([a-zA-Z]+)(\s*\/?)&gt;/g, (match, slash, tagName, selfClose) => {
    const lower = tagName.toLowerCase();
    if (!ALLOWED_TAGS.has(lower)) return match;
    if (lower === 'br') return '<br />';
    if (selfClose && !slash) return match;
    return `<${slash}${lower}>`;
  });
}

// Bật hoặc tắt thẻ định dạng (<b>, <i>, <u>) cho vùng văn bản đang chọn.
export function toggleInlineFormat(value, selectionStart, selectionEnd, tag) {
  const s = String(value ?? '');
  const a = Math.max(0, Math.min(s.length, Number(selectionStart) || 0));
  const b = Math.max(a, Math.min(s.length, Number(selectionEnd) || 0));
  const safeTag = String(tag || '').toLowerCase();
  if (!['b', 'i', 'u'].includes(safeTag) || b <= a) return null;

  const openTag = `<${safeTag}>`;
  const closeTag = `</${safeTag}>`;
  const selected = s.slice(a, b);
  const before = s.slice(0, a);
  const after = s.slice(b);

  // Trường hợp 1: chính đoạn đang chọn được bọc <tag>...</tag> -> gỡ bỏ định dạng
  const wrappedRe = new RegExp(`^<${safeTag}>([\\s\\S]*)</${safeTag}>$`, 'i');
  const innerMatch = selected.match(wrappedRe);
  if (innerMatch) {
    const unwrapped = innerMatch[1];
    return {
      value: before + unwrapped + after,
      selectionStart: a,
      selectionEnd: a + unwrapped.length,
    };
  }

  // Trường hợp 2: ngay trước và sau vùng chọn là <tag> và </tag> -> gỡ bỏ định dạng
  if (before.toLowerCase().endsWith(openTag) && after.toLowerCase().startsWith(closeTag)) {
    const nextBefore = before.slice(0, before.length - openTag.length);
    const nextAfter = after.slice(closeTag.length);
    return {
      value: nextBefore + selected + nextAfter,
      selectionStart: nextBefore.length,
      selectionEnd: nextBefore.length + selected.length,
    };
  }

  // Trường hợp 3: vùng chọn nằm hoàn toàn bên trong một cặp <tag>...</tag> -> gỡ cặp bọc ngoài
  const lastOpenIdx = before.toLowerCase().lastIndexOf(openTag);
  const lastCloseBefore = before.toLowerCase().lastIndexOf(closeTag);
  const nextCloseIdx = after.toLowerCase().indexOf(closeTag);
  const nextOpenAfter = after.toLowerCase().indexOf(openTag);
  if (
    lastOpenIdx !== -1 &&
    lastOpenIdx > lastCloseBefore &&
    nextCloseIdx !== -1 &&
    (nextOpenAfter === -1 || nextCloseIdx < nextOpenAfter)
  ) {
    const prefixInside = before.slice(lastOpenIdx + openTag.length);
    const suffixInside = after.slice(0, nextCloseIdx);
    const leftPart = before.slice(0, lastOpenIdx) + (prefixInside ? `${openTag}${prefixInside}${closeTag}` : '');
    const rightPart = (suffixInside ? `${openTag}${suffixInside}${closeTag}` : '') + after.slice(nextCloseIdx + closeTag.length);
    return {
      value: leftPart + selected + rightPart,
      selectionStart: leftPart.length,
      selectionEnd: leftPart.length + selected.length,
    };
  }

  // Mặc định: bật định dạng cho vùng đang chọn, giữ vùng chọn trên đúng nội dung chữ để bấm lại sẽ tắt
  const nextValue = before + openTag + selected + closeTag + after;
  return {
    value: nextValue,
    selectionStart: a + openTag.length,
    selectionEnd: a + openTag.length + selected.length,
  };
}

// Gắn vào onKeyDown của <textarea> hoặc <input> soạn nội dung / đáp án / lời giải.
export function handleFormatKeyDown(e, currentValue, onChangeValue) {
  if (!(e.ctrlKey || e.metaKey) || e.altKey) return false;
  const key = String(e.key || '').toLowerCase();
  if (key !== 'b' && key !== 'i' && key !== 'u') return false;

  // Chặn phím tắt mặc định của trình duyệt (Bookmark / View Source / Italic) khi đang soạn thảo
  e.preventDefault();
  e.stopPropagation();

  const el = e.currentTarget;
  if (!el || typeof el.selectionStart !== 'number' || typeof el.selectionEnd !== 'number') return true;
  const res = toggleInlineFormat(currentValue ?? el.value ?? '', el.selectionStart, el.selectionEnd, key);
  if (!res) return true;

  onChangeValue(res.value);
  const restore = () => {
    try {
      if (document.activeElement === el || el.focus) {
        el.focus();
        el.setSelectionRange(res.selectionStart, res.selectionEnd);
      }
    } catch (_) { /* ignore */ }
  };
  if (typeof requestAnimationFrame === 'function') requestAnimationFrame(restore);
  else setTimeout(restore, 0);
  return true;
}
