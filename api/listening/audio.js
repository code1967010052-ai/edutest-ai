import { accessToken, googleApi, handlerError, problem } from '../_lib/drive.js';
export default async function handler(req,res) {
  try {
    if (req.method !== 'GET' && req.method !== 'HEAD') return res.status(405).end();
    const id = String(req.query.id || '');
    if (!/^[a-zA-Z0-9_-]{8,100}$/.test(id)) throw problem(400,'Mã file không hợp lệ.');
    const access = await accessToken();
    const metadataResponse = await googleApi(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(id)}?fields=id,mimeType,size,appProperties,trashed`, access);
    const meta = await metadataResponse.json();
    if (meta.trashed || meta.appProperties?.edutest !== 'listening-v34' || !/^audio\//.test(meta.mimeType || '')) throw problem(403,'Không được phát file này.');
    const length = Number(meta.size || 0);
    if (!Number.isSafeInteger(length) || length < 1) throw problem(404,'File trống.');
    const range = String(req.headers.range || '');
    let start = 0;
    if (range) {
      const match = /^bytes=(\d+)-(\d*)$/.exec(range);
      if (!match) return res.status(416).setHeader('Content-Range',`bytes */${length}`).end();
      start = Number(match[1]);
    }
    if (!Number.isSafeInteger(start) || start >= length) return res.status(416).setHeader('Content-Range',`bytes */${length}`).end();
    const end = Math.min(length - 1, start + 1024*1024 - 1);
    res.setHeader('Accept-Ranges','bytes');
    res.setHeader('Content-Type',meta.mimeType);
    res.setHeader('Content-Length',String(end-start+1));
    res.setHeader('Cache-Control','private, max-age=60');
    res.setHeader('Content-Range',`bytes ${start}-${end}/${length}`);
    if (req.method === 'HEAD') return res.status(206).end();
    const upstream = await googleApi(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(id)}?alt=media`,access,{headers:{Range:`bytes=${start}-${end}`}});
    // Explicit 1 MiB proxy cap; Google may ignore Range; never return oversized payload.
    const bytes = Buffer.from(await upstream.arrayBuffer());
    if (bytes.length !== end-start+1) throw problem(502,'Google Drive trả dữ liệu không đúng khoảng yêu cầu.');
    res.status(206).end(bytes);
  } catch(e) { handlerError(res,e); }
}
