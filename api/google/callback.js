import { verifyState, exchangeGoogleToken, handlerError } from '../_lib/drive.js';
export default async function handler(req, res) {
  try {
    if (req.method !== 'GET') return res.status(405).end('GET only');
    const state = verifyState(req.query.state);
    if (!state.redirect || !state.redirect.endsWith('/api/google/callback')) throw new Error('Redirect invalid');
    if (!req.query.code) throw new Error('Google không trả mã OAuth.');
    const tokens = await exchangeGoogleToken({ code: req.query.code, grant_type: 'authorization_code', redirect_uri: state.redirect });
    if (!tokens.refresh_token) throw new Error('Không nhận được refresh token. Hãy thu hồi quyền ứng dụng trên Google Account rồi cấp quyền lại.');
    res.setHeader('Cache-Control', 'no-store, private');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('Content-Security-Policy', "default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'");
    res.status(200).send(`<!doctype html><html lang="vi"><meta charset="utf-8"><meta name="robots" content="noindex"><title>EduTest Google Drive OAuth</title><style>body{font:16px system-ui;max-width:800px;margin:40px auto;padding:20px;line-height:1.6}textarea{width:100%;height:125px}strong{color:#a11}</style><h1>EduTest AI – Đã cấp quyền Google Drive</h1><p><strong>Đây là mã bí mật chỉ hiển thị một lần. Không chụp màn hình, không gửi qua chat, không lưu vào GitHub.</strong></p><p>Trong Vercel → Project Settings → Environment Variables → Preview hoặc Production, tạo biến <code>GOOGLE_REFRESH_TOKEN</code> (Secret), dán giá trị dưới đây rồi đóng tab.</p><textarea readonly>${tokens.refresh_token.replaceAll('&','&amp;').replaceAll('<','&lt;')}</textarea><p>Sau khi lưu biến, triển khai lại Preview để máy chủ nhận được cấu hình.</p></html>`);
  } catch (error) { handlerError(res, error); }
}
