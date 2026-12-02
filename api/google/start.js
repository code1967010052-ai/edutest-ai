import crypto from 'node:crypto';
import { DRIVE_SCOPE, admin, getOrigin, handlerError, must, signedState } from '../_lib/drive.js';
export default function handler(req, res) {
  try {
    if (req.method !== 'POST') return res.status(405).json({ error: 'POST only' });
    admin(req);
    const origin = getOrigin(req);
    const redirect = `${origin}/api/google/callback`;
    const state = signedState({ ts: Date.now(), nonce: crypto.randomBytes(16).toString('hex'), redirect });
    const url = new URL('https://accounts.google.com/o/oauth2/v2/auth');
    Object.entries({ client_id: must('GOOGLE_CLIENT_ID'), redirect_uri: redirect, response_type: 'code', scope: DRIVE_SCOPE, access_type: 'offline', prompt: 'consent', state }).forEach(([k,v]) => url.searchParams.set(k,v));
    res.status(200).json({ url: url.toString(), redirect });
  } catch (error) { handlerError(res, error); }
}
