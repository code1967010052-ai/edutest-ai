import {numbered} from './studioModel.js';
import { useState, useEffect } from 'react';

async function storeDraft(key, value) {
  const db = await new Promise((resolve, reject) => {
    const req = indexedDB.open('edutest-primary-review', 1);
    req.onupgradeneeded = () => req.result.createObjectStore('drafts');
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction('drafts', value ? 'readwrite' : 'readonly');
      const store = tx.objectStore('drafts');
      const req = value ? store.put(value, key) : store.get(key);
      tx.oncomplete = () => resolve(req.result);
      tx.onabort = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
}

// Blob URLs expire on reload. Store the backing blobs alongside the document.
async function portable(url, reading) {
  if (reading && url instanceof Blob) return URL.createObjectURL(url);
  if (!reading && url?.startsWith('blob:')) return (await fetch(url)).blob();
  return url;
}

export async function rememberStudioSource(scope, examId, doc) {
  if (!doc.pages?.some(page => page.previewUrl || page.docxBlocks?.length)) return;
  const pages = await Promise.all(doc.pages.map(async ({aiPreviewDataUrl, ...page}) => ({
    ...page,
    previewUrl: await portable(page.previewUrl, false)
  })));
  const wordImageIds = new Set(pages.flatMap(page => page.docxBlocks?.length ? page.mediaIds || [] : []));
  const wordImages = Object.fromEntries(Object.entries(doc.mediaMap || {}).filter(([id]) => wordImageIds.has(id)));
  await storeDraft(JSON.stringify(['exam-source', scope, examId, doc.fileName]), {pages, wordImages});
}

export async function recallStudioSource(scope, examId, doc) {
  if (doc.pages?.some(page => page.previewUrl || page.docxBlocks?.length)) return doc;
  const cached = await storeDraft(JSON.stringify(['exam-source', scope, examId, doc.fileName]));
  if (!cached) return doc;
  const pages = await Promise.all(cached.pages.map(async page => ({
    ...page,
    previewUrl: await portable(page.previewUrl, true)
  })));
  return {...doc, pages, mediaMap:{...cached.wordImages, ...doc.mediaMap}};
}

async function transferMedia(doc, reading) {
  const copy = structuredClone(doc);
  if (copy.examAudio?.audioUrl) copy.examAudio.audioUrl = await portable(copy.examAudio.audioUrl, reading);
  for (const page of copy.pages || []) page.previewUrl = await portable(page.previewUrl, reading);
  for (const section of copy.sections) {
    for (const node of [section,...section.tasks,...section.tasks.flatMap(t=>t.questions)]) {
      if(node.audioUrl) node.audioUrl=await portable(node.audioUrl,reading);
      for(const p of node.pairs||[])if(p.pairAudio)p.pairAudio.audioUrl=await portable(p.pairAudio.audioUrl,reading);
    }
  }
  return copy;
}

export async function serializeReviewDraft(source) {
  const portableDoc = await transferMedia(source, false);
  async function encode(value) {
    if (value instanceof Blob) return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = () => reject(reader.error);
      reader.readAsDataURL(value);
    });
    if (Array.isArray(value)) return Promise.all(value.map(encode));
    if (value && typeof value === 'object') {
      const entries = await Promise.all(Object.entries(value).map(async ([key, item]) => [key, await encode(item)]));
      return Object.fromEntries(entries);
    }
    return value;
  }
  return JSON.stringify(await encode(portableDoc));
}

export function useReviewDraft(key) {
  const [history, setHistory] = useState({ past: [], current: null, future: [] });
  const [saved, setSaved] = useState(null);
  const { past, current, future } = history;
  useEffect(() => {
    setHistory({ past: [], current: null, future: [] });
    setSaved(null);
  }, [key]);
  const dirty = !!current && current !== saved;

  useEffect(() => {
    if (!dirty) return;
    const warn = e => { e.preventDefault(); e.returnValue = ''; };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  const reset = (doc, restored = false) => {
    if(doc?.sections)doc=numbered(doc);
    setHistory({ past: [], current: doc, future: [] });
    setSaved(restored ? doc : null);
  };
  return {
    current, dirty, reset, markSaved: () => setSaved(current),
    discard:()=>reset(saved,true),
    leave: () => !dirty || window.confirm('Bản nháp chưa lưu. Tiếp tục rời màn hình?'),
    change: doc => setHistory(h => {
      const next = typeof doc === 'function' ? doc(h.current) : doc;
      if (!h.current || next === h.current) return h;
      return { past: [...h.past.slice(-39), h.current], current: numbered(next), future: [] };
    }),
    undo: past.length ? () => setHistory({
      past: past.slice(0, -1), current: past.at(-1), future: [current, ...future],
    }) : null,
    redo: future.length ? () => setHistory({
      past: [...past, current], current: future[0], future: future.slice(1),
    }) : null,
    async save() {
      try {
        if (await storeDraft(key) && !window.confirm('Ghi thay bản nháp trên trình duyệt này?')) return;
        await storeDraft(key, await transferMedia(current, false));
        setSaved(current);
        return true;
      } catch (e) { window.alert('Không lưu được bản nháp. ' + e.message); }
    },
    async restore() {
      try {
        const doc = await storeDraft(key);
        if (!doc) return window.alert('Chưa có bản nháp trên trình duyệt này.');
        if (dirty && !window.confirm('Thay nội dung chưa lưu bằng bản nháp?')) return;
        const restored = await transferMedia(doc, true);
        reset(restored, true);
        return restored;
      } catch (e) { window.alert('Không mở được bản nháp. ' + e.message); }
    },
  };
}
