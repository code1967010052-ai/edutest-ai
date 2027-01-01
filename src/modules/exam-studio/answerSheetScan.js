import {trueFalsePoints} from './importer/scores.js';
import { answerSheetLocations, handwrittenLocations } from './answerSheet.js';
import { canonical, indices } from './importer/choices.js';

const PAGE_MARKERS = [[7, 7], [203, 7], [7, 290], [203, 290]];
const SECTORS = 20;

function gray(data, index) {
  return (data[index] * 3 + data[index + 1] * 6 + data[index + 2]) / 10;
}

export function locateSheetMarkers({ data, width, height }) {
  const dark = new Uint8Array(width * height);
  const shorterSide = Math.min(width, height);
  for (let i = 0; i < dark.length; i++) dark[i] = gray(data, i * 4) < 85;
  const candidates = [];
  for (let i = 0; i < dark.length; i++) {
    if (!dark[i]) continue;
    dark[i] = 0;
    const queue = [i];
    let left = width, right = 0, top = height, bottom = 0;
    for (let j = 0; j < queue.length; j++) {
      const index = queue[j];
      const x = index % width, y = Math.floor(index / width);
      left = Math.min(left, x); right = Math.max(right, x);
      top = Math.min(top, y); bottom = Math.max(bottom, y);
      for (const next of [x > 0 ? index - 1 : -1, x < width - 1 ? index + 1 : -1, index - width, index + width]) {
        if (!dark[next]) continue;
        dark[next] = 0;
        queue.push(next);
      }
    }
    const w = right - left + 1, h = bottom - top + 1;
    if (Math.min(w, h) < Math.max(3, shorterSide * .006) || Math.max(w, h) > shorterSide * .045) continue;
    const fill = queue.length / (w * h);
    if (fill < .54 || w / h < .55 || w / h > 1.8) continue;
    candidates.push({ x: (left + right) / 2, y: (top + bottom) / 2, size: Math.sqrt(queue.length) });
  }
  const result = [[0, 0], [1, 0], [0, 1], [1, 1]].map(([cx, cy]) =>
    candidates.filter(p => (p.x > width / 2) === Boolean(cx) && (p.y > height / 2) === Boolean(cy))
      .sort((a, b) => Math.hypot(a.x / width - cx, a.y / height - cy)
        - Math.hypot(b.x / width - cx, b.y / height - cy))[0]);
  if (result.some(p => !p)) throw new Error('Không tìm thấy đủ bốn dấu vuông. Hãy chụp trọn một trang, đặt phiếu thẳng và đủ sáng.');
  const [tl, tr, bl, br] = result;
  const sizes = result.map(p => p.size);
  if (Math.min(tr.x - tl.x, br.x - bl.x) < width * .35 ||
      Math.min(bl.y - tl.y, br.y - tr.y) < height * .35 ||
      Math.max(...sizes) > Math.min(...sizes) * 2.3) {
    throw new Error('Ảnh phiếu bị nghiêng nhiều hoặc quá xa. Hãy chụp lại từ phía trên.');
  }
  return result;
}

function pageTransform(markers) {
  const rows = PAGE_MARKERS.flatMap(([x, y], i) => {
    const { x: u, y: v } = markers[i];
    return [[x, y, 1, 0, 0, 0, -u*x, -u*y, u], [0, 0, 0, x, y, 1, -v*x, -v*y, v]];
  });
  for (let col = 0; col < 8; col++) {
    let pivot = col;
    for (let i = col + 1; i < 8; i++) if (Math.abs(rows[i][col]) > Math.abs(rows[pivot][col])) pivot = i;
    [rows[col], rows[pivot]] = [rows[pivot], rows[col]];
    const divisor = rows[col][col];
    if (Math.abs(divisor) < 1e-8) throw new Error('Không căn được ảnh phiếu. Hãy chụp lại.');
    rows[col] = rows[col].map(value => value / divisor);
    for (let i = 0; i < 8; i++) {
      if (i === col) continue;
      const factor = rows[i][col];
      rows[i] = rows[i].map((value, j) => value - factor * rows[col][j]);
    }
  }
  const [a, b, c, d, e, f, g, h] = rows.map(row => row[8]);
  return (x, y) => {
    const scale = g*x + h*y + 1;
    return [Math.round((a*x + b*y + c)/scale), Math.round((d*x + e*y + f)/scale)];
  };
}

function cropSheet(image, project, [left, top, spanX, spanY]) {
  const width = Math.round(spanX * 6), height = Math.round(spanY * 6);
  const data = new Uint8ClampedArray(width * height * 4).fill(255);
  for (let i = 0; i < width * height; i++) {
    const [x, y] = project(left + (i % width) * spanX / width, top + Math.floor(i / width) * spanY / height);
    if (x < 0 || y < 0 || x >= image.width || y >= image.height) continue;
    const start = (y * image.width + x) * 4;
    data.set(image.data.subarray(start, start + 4), i * 4);
  }
  return { data, width, height };
}

function ringEvidence(isInk, { x, y }) {
  // Ignore the printed glyph in the middle and look for a stroke around it.
  let covered = 0;
  const quadrants = [0, 0, 0, 0];
  for (let sector = 0; sector < SECTORS; sector++) {
    const angle = sector * 2 * Math.PI / SECTORS;
    let hit = false;
    for (const offset of [-.065, 0, .065]) {
      for (let r = 2.35; r <= 5.65; r += .18) {
        const dx = Math.cos(angle + offset) * r;
        const dy = Math.sin(angle + offset) * r;
        if (Math.abs(dx) < 2.2 && Math.abs(dy) < 1.85) continue;
        if (isInk(x + dx, y + dy)) { hit = true; break; }
      }
      if (hit) break;
    }
    if (hit) { covered++; quadrants[Math.floor(sector / 5)]++; }
  }
  return { covered, quadrants: quadrants.filter(n => n >= 2).length };
}

export function extractSheetIdentity(image) {
  return cropSheet(image, pageTransform(locateSheetMarkers(image)), [12, 33, 186, 13]);
}

export function scanAnswerSheetPage(image, rows, pageIndex, markers = locateSheetMarkers(image)) {
  const project = pageTransform(markers);
  const isInk = (x, y) => {
    const [px, py] = project(x, y);
    return px >= 0 && py >= 0 && px < image.width && py < image.height &&
      gray(image.data, (py * image.width + px) * 4) < 155;
  };
  const parts = new Map();
  for (const row of answerSheetLocations(rows, pageIndex)) {
    const key = JSON.stringify([row.questionId, row.partId ?? null]);
    if (!parts.has(key)) parts.set(key, { ...row, options: [], selected: [], unclear: false });
    const part = parts.get(key);
    for (const option of row.options) {
      const { covered, quadrants } = ringEvidence(isInk, option);
      part.options.push(option);
      if (covered >= 12 && quadrants >= 3) part.selected.push(option.index);
      else if (covered >= 7 && quadrants >= 2) part.unclear = true;
    }
  }
  return [...parts.values()];
}

export function readAnswerSheetPage(image, rows, index) {
  const markers = locateSheetMarkers(image);
  const project = pageTransform(markers);
  return {
    parts: scanAnswerSheetPage(image, rows, index, markers),
    identity: index === 0 ? cropSheet(image, project, [12, 33, 186, 13]) : null,
    handwriting: handwrittenLocations(rows, index).map(({ box, ...field }) => ({
      ...field, crop: cropSheet(image, project, box),
    })),
  };
}

export function scoreScannedParts(exam, parts) {
  const questions = new Map((exam.questions || []).map(q => [q.id, q]));
  const scored = parts.map(part => {
    const q = questions.get(part.questionId);
    const tf = q.type === 'true_false';
    const answer = tf
      ? ['T', 'F'].indexOf(q.statements.find(item => item.id === part.partId)?.answer)
      : q.answer;
    const expected = tf ? (answer < 0 ? [] : [answer]) : indices(answer);
    const max = Number(q.points || 0) / (tf ? q.statements.length : 1);
    const missingKey = !expected.length || expected.some(index =>
      index < 0 || index >= (tf ? 2 : q.options.length));
    const review = part.unclear || (!q.multiple && part.selected.length > 1);
    const correct = !missingKey && !review && canonical(expected) === canonical(part.selected);
    return { ...part, review, missingKey, correct, max };
  });
  const byQuestion = new Map();
  for (const part of scored) {
    const totals = byQuestion.get(part.questionId) || { points: 0, max: 0, hits:0 };
    if(part.correct)totals.hits++;
    if (part.correct) totals.points += part.max;
    totals.max += part.max;
    byQuestion.set(part.questionId, totals);
  }
  for(const [id,row] of byQuestion){
    const q=questions.get(id);
    if(q.tfProgressive&&q.type==='true_false')row.points=trueFalsePoints(q,row.hits);
  }
  const sum = field => Number([...byQuestion.values()].reduce((n, x) => n + Number(x[field].toFixed(2)), 0).toFixed(2));
  return { scored, points: sum('points'), max: sum('max') };
}
