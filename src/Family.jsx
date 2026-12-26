import { useState } from 'react';
import { saveRiseupToken, removeRiseupToken } from './data';
import { dateFmt } from './calc';

export default function Family({ family, api, myEmail, demo }) {
  const [email, setEmail] = useState('');
  const [owner, setOwner] = useState('');
  const [msg, setMsg] = useState('');
  const emails = family.memberEmails || [];
  const owners = family.owners || [];

  const addEmail = async (e) => {
    e.preventDefault();
    const v = email.trim().toLowerCase();
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v)) return setMsg('כתובת המייל לא תקינה.');
    if (emails.includes(v)) return setMsg('החשבון הזה כבר במשפחה.');
    await api.updateFamily({ memberEmails: [...emails, v] });
    setEmail('');
    setMsg(`נוסף. כש-${v} ייכנס עם Google, הוא יראה את אותם נתונים.`);
  };
  const addOwner = async (e) => {
    e.preventDefault();
    const v = owner.trim();
    if (!v || owners.includes(v)) return;
    await api.updateFamily({ owners: [...owners, v] });
    setOwner('');
  };

  return (
    <section className="family">
      <RiseupPanel family={family} api={api} myEmail={myEmail} demo={demo} />
      <div className="panel">
        <h2>שם המשפחה</h2>
        <input defaultValue={family.name} onBlur={(e) => e.target.value.trim() && api.updateFamily({ name: e.target.value.trim() })} />
      </div>

      <div className="panel">
        <h2>חשבונות Google במשפחה</h2>
        <p className="muted">כל מי שברשימה רואה ועורך את אותן קופות והוצאות.</p>
        <ul className="chips">
          {emails.map((m) => (
            <li key={m}>
              {m}{m === myEmail && ' (את/ה)'}
              {m !== myEmail && (
                <button className="icon-btn" aria-label={`הסרת ${m}`}
                  onClick={() => confirm(`להסיר את ${m} מהמשפחה?`) && api.updateFamily({ memberEmails: emails.filter((x) => x !== m) })}>✕</button>
              )}
            </li>
          ))}
        </ul>
        <form className="row" onSubmit={addEmail}>
          <input type="email" value={email} onChange={(e) => { setEmail(e.target.value); setMsg(''); }} placeholder="name@gmail.com" />
          <button className="btn primary">הוספה למשפחה</button>
        </form>
        {msg && <p className="hint">{msg}</p>}
        {demo && <p className="hint">במצב הדגמה השינויים לא נשמרים.</p>}
      </div>

      <div className="panel">
        <h2>אצל מי הקופות</h2>
        <p className="muted">השמות שמופיעים בבחירת "אצל מי" ובסינון.</p>
        <ul className="chips">
          {owners.map((o) => (
            <li key={o}>{o}
              {owners.length > 1 && (
                <button className="icon-btn" aria-label={`הסרת ${o}`} onClick={() => api.updateFamily({ owners: owners.filter((x) => x !== o) })}>✕</button>
              )}
            </li>
          ))}
        </ul>
        <form className="row" onSubmit={addOwner}>
          <input value={owner} onChange={(e) => setOwner(e.target.value)} placeholder="שם" />
          <button className="btn ghost">הוספה</button>
        </form>
      </div>
    </section>
  );
}

// חיבור RiseUp של המשפחה: כל משפחה עם טוקן משלה. בלי טוקן — רק הוצאות ידניות.
function RiseupPanel({ family, api, myEmail, demo }) {
  const [token, setToken] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');
  const [sure, setSure] = useState(false);
  const [replace, setReplace] = useState(false);
  const connected = !!family.riseupConnected;

  const connect = async (e) => {
    e.preventDefault();
    if (demo) return setErr('במצב הדגמה אי אפשר לחבר RiseUp.');
    setBusy(true); setErr(''); setMsg('');
    try {
      await saveRiseupToken(family.id, token);
      await api.updateFamily({ riseupConnected: true, riseupBy: myEmail || '', riseupAt: new Date().toISOString() });
      setToken(''); setReplace(false); setMsg('מחובר. ההוצאות מ-RiseUp יופיעו בלשונית הוצאות.');
    } catch (ex) { setErr(ex.message); }
    setBusy(false);
  };
  const disconnect = async () => {
    if (!sure) return setSure(true);
    setBusy(true); setErr(''); setMsg('');
    try {
      await removeRiseupToken(family.id);
      await api.updateFamily({ riseupConnected: false, riseupBy: '', riseupAt: new Date().toISOString() });
      setMsg('החיבור נותק. ההוצאות הידניות נשארו.');
    } catch (ex) { setErr(ex.message); }
    setSure(false); setBusy(false);
  };

  return (
    <div className="panel riseup-panel">
      <h2>חיבור ל-RiseUp</h2>
      {connected ? (
        <p className="rp-status ok">מחובר{family.riseupBy ? ` · חובר על ידי ${family.riseupBy}` : ''}{family.riseupAt ? ` · ${dateFmt(family.riseupAt.slice(0, 10))}` : ''}</p>
      ) : (
        <p className="rp-status">לא מחובר. בלי חיבור משתמשים בהוצאות ידניות בלבד.</p>
      )}
      <p className="muted">רק בני המשפחה ברשימה למטה רואים את ההוצאות מה-RiseUp שמחובר כאן. משתמשים אחרים באתר לא רואים אותן, ולכל משפחה חיבור משלה. הטוקן נשמר מוצפן ואי אפשר לצפות בו אחרי השמירה.</p>

      {(!connected || replace) && (
        <form className="rp-form" onSubmit={connect}>
          <input type="password" autoComplete="off" spellCheck={false} dir="ltr" value={token}
            onChange={(e) => { setToken(e.target.value); setErr(''); }} placeholder="riseup_pat_…" aria-label="טוקן RiseUp" />
          <button className="btn primary" disabled={busy || !token.trim()}>{busy ? 'בודק…' : connected ? 'החלפת טוקן' : 'חיבור'}</button>
          {replace && <button type="button" className="link" onClick={() => setReplace(false)}>ביטול</button>}
          <p className="hint">יוצרים טוקן ב-RiseUp ← input.riseup.co.il/developer/tokens, עם הרשאת budget:read, ומדביקים כאן.</p>
        </form>
      )}
      {connected && !replace && (
        <div className="row rp-actions">
          <button className="btn ghost" onClick={() => setReplace(true)}>החלפת טוקן</button>
          <button className="btn ghost danger" onClick={disconnect} disabled={busy}>{sure ? 'כן, לנתק' : 'ניתוק'}</button>
          {sure && <button className="link" onClick={() => setSure(false)}>ביטול</button>}
        </div>
      )}
      {msg && <p className="hint up">{msg}</p>}
      {err && <p className="err">{err}</p>}
    </div>
  );
}
