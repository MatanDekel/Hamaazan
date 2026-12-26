// Vercel Serverless Function — מושך עסקאות מ-RiseUp בצד השרת.
// לכל משפחה חיבור משלה: הטוקן נשמר מוצפן ב-Firestore (מלשונית משפחה) ורק חברי המשפחה יכולים להשתמש בו.
// משפחה בלי טוקן — אין חיבור ל-RiseUp, רק הוצאות ידניות.
// חודשים סגורים (לפני החודש הקודם) נשמרים מוצפנים ב-Firestore.
import { verifyUser, getKey, encrypt, decrypt, famPath, fsGet, fsPatch, familyToken, RISEUP_API, riseupError } from './_lib.js';

async function readCache(familyId, month, idToken, key) {
  const { fields } = await fsGet(famPath(familyId, 'cache', month), idToken);
  if (!fields) return null;
  try { return decrypt(key, { iv: fields.iv?.stringValue, tag: fields.tag?.stringValue, data: fields.data?.stringValue }); } catch { return null; }
}
async function writeCache(familyId, month, idToken, key, txs) {
  const enc = encrypt(key, txs);
  await fsPatch(famPath(familyId, 'cache', month), idToken, {
    iv: { stringValue: enc.iv }, tag: { stringValue: enc.tag }, data: { stringValue: enc.data },
    count: { integerValue: String(txs.length) }, savedAt: { timestampValue: new Date().toISOString() },
  }).catch(() => {});
}

// חודש "סגור" = לפני החודש הקודם. החודש הנוכחי והקודם תמיד נמשכים מ-RiseUp.
function isClosed(month) {
  const now = new Date();
  const d = new Date(now.getFullYear(), now.getMonth() - 1, 1);
  const prev = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
  return month < prev;
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'private, no-store');
  try {
    const { idToken, email, verified } = await verifyUser(req);
    const months = String(req.query.months || '').split(',').filter((m) => /^\d{4}-\d{2}$/.test(m)).slice(0, 24);
    if (!months.length) return res.status(400).json({ error: 'חסרים חודשים בבקשה.' });
    const familyId = String(req.query.family || '');
    if (!familyId) return res.status(400).json({ error: 'חסרה משפחה.' });
    const force = req.query.force === '1';
    const key = getKey();

    // הטוקן של המשפחה (רק חבר במשפחה מצליח לקרוא אותו)
    let pat = await familyToken(familyId, idToken, key);
    // תאימות להגדרה הישנה: טוקן במשתנה הסביבה, רק למיילים שמופיעים ב-ALLOWED_EMAILS
    if (!pat && process.env.RISEUP_PAT) {
      const allowed = (process.env.ALLOWED_EMAILS || '').split(',').map((s) => s.trim().toLowerCase()).filter(Boolean);
      if (verified && allowed.includes(email)) pat = process.env.RISEUP_PAT;
    }
    if (!pat) return res.status(200).json({ transactions: [], notConnected: true });
    const canCache = !!key;

    const fetchMonth = async (m) => {
      if (canCache && isClosed(m) && !force) {
        const cached = await readCache(familyId, m, idToken, key);
        if (cached) return { m, txs: cached, from: 'cache' };
      }
      const r = await fetch(`${RISEUP_API}?cashflowMonth=${m}`, {
        headers: { Authorization: `Bearer ${pat}`, Accept: 'application/json' },
      });
      if (!r.ok) throw new Error(riseupError(r.status));
      const j = await r.json();
      const txs = (j.transactions || []).map((t) => ({
        id: t.transactionId,
        date: String(t.transactionDate || '').slice(0, 10),
        month: t.cashflowDate || m,
        business: t.businessName || '',
        amount: Math.abs(Number(t.amount) || 0),
        income: !!t.isIncome,
        category: t.categoryLabel || t.expenseType || 'אחר',
        fixed: t.actualType === 'fixed',
        excluded: !!t.isExcluded,
      }));
      if (canCache && isClosed(m)) await writeCache(familyId, m, idToken, key, txs);
      return { m, txs, from: 'riseup' };
    };

    const out = [];
    const sources = {};
    for (let i = 0; i < months.length; i += 4) {
      const batch = await Promise.all(months.slice(i, i + 4).map(fetchMonth));
      batch.forEach((b) => { out.push(...b.txs); sources[b.m] = b.from; });
    }
    return res.status(200).json({ transactions: out, sources, cache: canCache, fetchedAt: new Date().toISOString() });
  } catch (e) {
    return res.status(e.status || 502).json({ error: e.message });
  }
}
