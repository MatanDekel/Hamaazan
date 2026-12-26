// שמירה ומחיקה של הטוקן של RiseUp של המשפחה.
// הטוקן נבדק מול RiseUp, מוצפן בשרת (TX_ENC_KEY) ונשמר ב-Firestore; הוא לא חוזר לדפדפן אף פעם.
import { verifyUser, getKey, encrypt, famPath, fsPatch, fsDelete, clearCache, RISEUP_API, riseupError } from './_lib.js';

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'private, no-store');
  try {
    const { idToken, email } = await verifyUser(req);
    const body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : req.body || {};
    const familyId = String(body.family || '');
    if (!familyId) return res.status(400).json({ error: 'חסרה משפחה.' });
    const docUrl = famPath(familyId, 'secret', 'riseup');

    if (req.method === 'DELETE') {
      const r = await fsDelete(docUrl, idToken);
      if (r.status === 403) return res.status(403).json({ error: 'אין לך גישה למשפחה הזו.' });
      await clearCache(familyId, idToken);
      return res.status(200).json({ ok: true });
    }
    if (req.method !== 'POST') return res.status(405).json({ error: 'בקשה לא נתמכת.' });

    const key = getKey();
    if (!key) return res.status(500).json({ error: 'חסר מפתח הצפנה בשרת (TX_ENC_KEY ב-Vercel), ובלעדיו אי אפשר לשמור את הטוקן בבטחה.' });
    const token = String(body.token || '').trim();
    if (token.length < 10) return res.status(400).json({ error: 'הטוקן קצר מדי. העתיקו אותו במלואו מ-RiseUp.' });

    // בדיקה מול RiseUp לפני שמירה
    const d = new Date();
    const m = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    const test = await fetch(`${RISEUP_API}?cashflowMonth=${m}`, { headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' } });
    if (!test.ok) return res.status(400).json({ error: riseupError(test.status) });

    const enc = encrypt(key, token);
    const w = await fsPatch(docUrl, idToken, {
      iv: { stringValue: enc.iv }, tag: { stringValue: enc.tag }, data: { stringValue: enc.data },
      by: { stringValue: email }, at: { timestampValue: new Date().toISOString() },
    });
    if (w.status === 403) return res.status(403).json({ error: 'אין לך גישה למשפחה הזו. אם עדכנתם לאחרונה את כללי האבטחה ב-Firebase, ודאו שפורסמו.' });
    if (!w.ok) return res.status(502).json({ error: `השמירה ב-Firebase נכשלה (${w.status}).` });
    await clearCache(familyId, idToken); // נתונים של חשבון קודם, אם היה
    return res.status(200).json({ ok: true });
  } catch (e) {
    return res.status(e.status || 502).json({ error: e.message });
  }
}
