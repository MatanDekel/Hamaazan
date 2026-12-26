// עזרים משותפים לפונקציות השרת. קובץ שמתחיל ב-_ לא הופך לכתובת ב-Vercel.
import { createRemoteJWKSet, jwtVerify } from 'jose';
import crypto from 'node:crypto';

const JWKS = createRemoteJWKSet(
  new URL('https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com'),
);
export const RISEUP_API = 'https://input.riseup.co.il/api/external/transactions';
export const projectId = () => process.env.FIREBASE_PROJECT_ID || process.env.VITE_FIREBASE_PROJECT_ID;

// אימות המשתמש המחובר (Firebase ID token)
export async function verifyUser(req) {
  const idToken = (req.headers.authorization || '').replace(/^Bearer\s+/, '');
  if (!idToken) { const e = new Error('צריך להתחבר.'); e.status = 401; throw e; }
  try {
    const { payload } = await jwtVerify(idToken, JWKS, {
      issuer: `https://securetoken.google.com/${projectId()}`,
      audience: projectId(),
    });
    return { idToken, email: String(payload.email || '').toLowerCase(), verified: !!payload.email_verified };
  } catch {
    const e = new Error('ההתחברות לא אומתה. התנתקו והתחברו מחדש.'); e.status = 401; throw e;
  }
}

// ---- הצפנה: AES-256-GCM, עם מפתח שקיים רק ב-Vercel ----
export function getKey() {
  const raw = process.env.TX_ENC_KEY;
  if (!raw) return null;
  const key = Buffer.from(raw, 'base64');
  return key.length === 32 ? key : null;
}
export function encrypt(key, obj) {
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv('aes-256-gcm', key, iv);
  const data = Buffer.concat([c.update(JSON.stringify(obj), 'utf8'), c.final()]);
  return { iv: iv.toString('base64'), tag: c.getAuthTag().toString('base64'), data: data.toString('base64') };
}
export function decrypt(key, { iv, tag, data }) {
  const d = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(iv, 'base64'));
  d.setAuthTag(Buffer.from(tag, 'base64'));
  return JSON.parse(Buffer.concat([d.update(Buffer.from(data, 'base64')), d.final()]).toString('utf8'));
}

// ---- Firestore דרך REST, עם הטוקן של המשתמש: כללי האבטחה (רק חברי המשפחה) חלים גם כאן ----
const base = () => `https://firestore.googleapis.com/v1/projects/${projectId()}/databases/(default)/documents`;
export const famPath = (familyId, ...parts) => [base(), 'families', encodeURIComponent(familyId), ...parts].join('/');

export async function fsGet(url, idToken) {
  const r = await fetch(url, { headers: { Authorization: `Bearer ${idToken}` } });
  if (r.status === 404) return { status: 404, fields: null };
  if (!r.ok) return { status: r.status, fields: null };
  return { status: 200, fields: (await r.json()).fields || {} };
}
export async function fsPatch(url, idToken, fields) {
  return fetch(url, {
    method: 'PATCH',
    headers: { Authorization: `Bearer ${idToken}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ fields }),
  });
}
export async function fsDelete(url, idToken) {
  return fetch(url, { method: 'DELETE', headers: { Authorization: `Bearer ${idToken}` } });
}
// מחיקת כל החודשים השמורים של המשפחה (למשל כשמחליפים חשבון RiseUp)
export async function clearCache(familyId, idToken) {
  for (let i = 0; i < 10; i++) {
    const r = await fetch(`${famPath(familyId, 'cache')}?pageSize=100`, { headers: { Authorization: `Bearer ${idToken}` } });
    if (!r.ok) return;
    const docs = (await r.json()).documents || [];
    if (!docs.length) return;
    await Promise.all(docs.map((d) => fsDelete(`https://firestore.googleapis.com/v1/${d.name}`, idToken)));
  }
}

// הטוקן של RiseUp של המשפחה, מפוענח. null אם לא חובר.
export async function familyToken(familyId, idToken, key) {
  const { status, fields } = await fsGet(famPath(familyId, 'secret', 'riseup'), idToken);
  if (status === 403) { const e = new Error('אין לך גישה למשפחה הזו.'); e.status = 403; throw e; }
  if (!fields || !key) return null;
  try {
    return decrypt(key, { iv: fields.iv?.stringValue, tag: fields.tag?.stringValue, data: fields.data?.stringValue });
  } catch { return null; }
}

export function riseupError(status) {
  if (status === 401) return 'RiseUp דחה את הטוקן — ייתכן שבוטל או שפג תוקפו. צרו טוקן חדש ועדכנו אותו בלשונית משפחה.';
  if (status === 403) return 'לטוקן של RiseUp חסרה הרשאת budget:read.';
  return `RiseUp החזיר שגיאה ${status}.`;
}
