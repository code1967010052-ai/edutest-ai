// Hiển thị từng trang tài liệu Word (DOCX) dạng trang giấy A4 giữ nguyên văn bản, bảng biểu, căn lề và hình ảnh đúng vị trí.
// Tự động co giãn theo chiều rộng khung khi kéo thanh phân cách, không làm méo ảnh.

import React from 'react';

function renderRuns(runs, mediaMap) {
  return (runs || []).map((r, idx) => {
    if (r.kind === 'br') return <br key={idx} />;
    if (r.kind === 'tab') {
      return <span key={idx} className="inline-block w-6" aria-hidden="true" />;
    }
    if (r.kind === 'image') {
      const asset = mediaMap?.[r.mediaId];
      if (!asset?.dataUrl) return null;
      // Giữ đúng tỷ lệ khung hình ảnh gốc, không vượt quá chiều rộng vùng chứa
      const style = r.widthPx > 0 ? { width: `${Math.min(r.widthPx, 520)}px`, maxWidth: '100%', height: 'auto' } : { maxWidth: '100%', maxHeight: '220px', height: 'auto' };
      return (
        <img
          key={idx}
          src={asset.dataUrl}
          alt={asset.name || 'Hình minh họa'}
          style={style}
          className="inline-block align-middle my-1 rounded object-contain"
        />
      );
    }
    if (r.kind === 'text') {
      const cls = [
        r.bold ? 'font-bold' : '',
        r.italic ? 'italic' : '',
        r.underline ? 'underline' : '',
      ]
        .filter(Boolean)
        .join(' ');
      const style = r.fontSizePt ? { fontSize: `${Math.max(11, Math.min(20, r.fontSizePt * 1.15))}px` } : undefined;
      return (
        <span key={idx} className={cls || undefined} style={style}>
          {r.text}
        </span>
      );
    }
    return null;
  });
}

function ParagraphBlock({ block, mediaMap }) {
  const alignClass =
    block.align === 'center'
      ? 'text-center'
      : block.align === 'right'
      ? 'text-right'
      : block.align === 'justify'
      ? 'text-justify'
      : 'text-left';

  return (
    <p className={`my-1 leading-relaxed text-[13px] text-slate-900 break-words ${alignClass}`}>
      {renderRuns(block.runs, mediaMap)}
    </p>
  );
}

export default function DocxPageSheet({ page, mediaMap }) {
  const blocks = page?.docxBlocks || [];
  return (
    <article
      aria-label={`Trang Word ${page?.pageNumber || 1}`}
      className="docx-page-sheet mx-auto w-full bg-white rounded-xl shadow-md border border-slate-300 px-5 py-6 sm:px-7 sm:py-8 space-y-1.5 text-slate-900"
    >
      {blocks.length === 0 ? (
        <p className="text-xs text-slate-400 text-center py-8">Trang trống</p>
      ) : (
        blocks.map((blk, bIdx) => {
          if (blk.kind === 'paragraph') {
            return <ParagraphBlock key={bIdx} block={blk} mediaMap={mediaMap} />;
          }
          if (blk.kind === 'table') {
            return (
              <div key={bIdx} className="my-2 w-full overflow-x-auto">
                <table
                  className={`w-full border-collapse text-[13px] ${
                    blk.hasBorders ? 'border border-slate-300' : ''
                  }`}
                >
                  <tbody>
                    {(blk.rows || []).map((row, rIdx) => (
                      <tr key={rIdx}>
                        {row.map((cell, cIdx) => (
                          <td
                            key={cIdx}
                            colSpan={cell.colspan || 1}
                            className={`align-top p-1.5 ${
                              blk.hasBorders ? 'border border-slate-300' : 'border border-dashed border-slate-200/70'
                            }`}
                          >
                            {(cell.paragraphs || []).map((p, pIdx) => (
                              <ParagraphBlock key={pIdx} block={p} mediaMap={mediaMap} />
                            ))}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            );
          }
          return null;
        })
      )}
      <div className="pt-3 mt-4 border-t border-slate-100 text-right text-[11px] font-semibold text-slate-400">
        Trang {page?.pageNumber || 1}
      </div>
    </article>
  );
}
