import { useEffect, useMemo, useState } from 'react';
import { Modal, DateInput } from './ui';
import { ils, dateFmt, toDate } from './calc';
import { todayISO, uid } from './constants';

export const PET = 'ביטוח לחיית מחמד';
export const INS_TYPES = ['ביטוח חיים', 'ביטוח בריאות', 'מחלות קשות', 'סיעודי', 'תאונות אישיות', 'רכב', 'דירה', PET, 'אחר'];
export const INS_COMPANIES = ['הראל', 'מנורה', 'מגדל', 'כלל', 'הפניקס', 'אחר'];
export const PET_COMPANIES = ['חיותא', 'הפניקס', 'פרינדס', 'אחר'];
const companiesFor = (type) => (type === PET ? PET_COMPANIES : INS_COMPANIES);

const monthlyOf = (p) => (p.period === 'year' ? (+p.premium || 0) / 12 : +p.premium || 0);
const daysTo = (s) => Math.round((toDate(s) - toDate(todayISO())) / 86400000);

function statusOf(p) {
  if (p.to && p.to < todayISO()) return { key: 'ended', text: 'הסתיים' };
  if (p.to && daysTo(p.to) <= 60) return { key: 'soon', text: `מסתיים בעוד ${daysTo(p.to)} ימים` };
  if (p.from && p.from > todayISO()) return { key: 'future', text: 'עוד לא התחיל' };
  return { key: 'active', text: 'פעיל' };
}

// ביטוח שמתחדש כל שנה נכנס אוטומטית להוצאות העתידיות, בתאריך הסיום שלו
export function syncRecurring(insList, recurring = []) {
  const keep = recurring.filter((r) => r.source !== 'insurance' || insList.some((p) => p.renews && `ins-${p.id}` === r.id));
  const fromIns = insList.filter((p) => p.renews && p.period === 'year').map((p) => ({
    id: `ins-${p.id}`, source: 'insurance', name: `${p.type} — ${p.company}${p.insured && p.insured !== 'כולנו' ? ` (${p.insured})` : ''}`,
    amount: +p.premium || 0, every: 12, date: p.to || p.from || todayISO(), note: 'חידוש ביטוח',
    category: recurring.find((r) => r.id === `ins-${p.id}`)?.category || '',
  }));
  return [...keep.filter((r) => !fromIns.some((x) => x.id === r.id)), ...fromIns];
}

// אם בטעות נשמרו שני ביטוחים עם אותו מזהה, עריכה של אחד הייתה משנה את שניהם — מפרידים ביניהם
function dedupe(list) {
  const seen = new Set();
  let changed = false;
  const out = list.map((p) => {
    if (!p.id || seen.has(p.id)) { changed = true; const id = uid(); seen.add(id); return { ...p, id }; }
    seen.add(p.id); return p;
  });
  return { out, changed };
}

export default function Insurance({ items: raw = [], owners = [], onSave }) {
  const { out: items, changed } = useMemo(() => dedupe(raw), [raw]);
  useEffect(() => { if (changed) onSave(items); }, [changed]); // eslint-disable-line react-hooks/exhaustive-deps
  const [editing, setEditing] = useState(null);
  const [who, setWho] = useState('all');
  const [copied, setCopied] = useState('');

  const shown = items.filter((p) => who === 'all' || p.insured === who || p.insured === 'כולנו' || p.type === PET);
  const active = shown.filter((p) => statusOf(p).key !== 'ended');
  const monthly = active.reduce((t, p) => t + monthlyOf(p), 0);
  const byType = [...new Set([...INS_TYPES, ...shown.map((p) => p.type)])]
    .map((t) => ({ t, list: shown.filter((p) => p.type === t).sort((a, b) => statusOf(a).key.localeCompare(statusOf(b).key)) }))
    .filter((g) => g.list.length);

  const save = (p, editingId) => onSave(editingId ? items.map((x) => (x.id === editingId ? { ...p, id: editingId } : x)) : [...items, { ...p, id: uid() }]);
  // onSave מקבל את הרשימה החדשה; הסנכרון להוצאות העתידיות נעשה ב-App
  // מחיקה בשני שלבים בתוך הכרטיס — בלי חלון confirm של הדפדפן, שבטלפון לפעמים חסום ולא מופיע בכלל
  const [confirmId, setConfirmId] = useState(null);
  const [delErr, setDelErr] = useState('');
  const remove = async (p) => {
    setDelErr('');
    try {
      await onSave(items.filter((x) => x.id !== p.id));
      setConfirmId(null); setEditing(null);
    } catch (e) { setDelErr('המחיקה נכשלה: ' + e.message); }
  };
  const copy = async (num) => {
    try { await navigator.clipboard.writeText(num); setCopied(num); setTimeout(() => setCopied(''), 1500); } catch { /* ignore */ }
  };

  return (
    <section>
      <div className="toolbar">
        <h1 className="page-title">ביטוחים</h1>
        <button className="btn primary" onClick={() => setEditing('new')}>הוספת ביטוח</button>
      </div>

      {!items.length ? (
        <div className="empty"><h2>עוד אין כאן ביטוחים</h2><p>הוסיפו את הפוליסות שלכם — סוג, חברה, כיסוי, תשלום ותקופה — ותראו כמה עולים כל הביטוחים יחד.</p>
          <button className="btn primary" onClick={() => setEditing('new')}>הוספת ביטוח</button></div>
      ) : (
        <>
          {owners.length > 1 && (
            <div className="seg ins-filter" aria-label="סינון לפי מבוטח">
              <button className={who === 'all' ? 'on' : ''} onClick={() => setWho('all')}>כולם</button>
              {owners.map((o) => <button key={o} className={who === o ? 'on' : ''} onClick={() => setWho(o)}>{o}</button>)}
            </div>
          )}
          <dl className="month-summary">
            <div><dt>עלות חודשית</dt><dd>{ils(monthly)}</dd></div>
            <div><dt>עלות שנתית</dt><dd>{ils(monthly * 12)}</dd></div>
            <div><dt>פוליסות פעילות</dt><dd>{active.length}</dd></div>
          </dl>

          {byType.map((g) => (
            <div key={g.t} className="ins-group">
              <h2 className="sec">{g.t}</h2>
              <ul className="ins-list">
                {g.list.map((p) => {
                  const st = statusOf(p);
                  return (
                    <li key={p.id} className={`ins-card st-${st.key}`}>
                      <div className="ins-top">
                        <div>
                          <span className="ins-company">{p.company}</span>
                          <span className="ins-cover">{p.coverage || '—'}</span>
                        </div>
                        <div className="ins-price">
                          <strong>{ils(+p.premium || 0)}</strong>
                          <small>{p.period === 'year' ? 'לשנה' : 'לחודש'}</small>
                        </div>
                      </div>
                      <dl className="ins-meta">
                        <div><dt>{p.type === PET ? 'החיה' : 'מבוטח'}</dt><dd>{p.insured || '—'}</dd></div>
                        <div><dt>תקופה</dt><dd><bdi>{p.from ? dateFmt(p.from) : '—'}</bdi> עד <bdi>{p.to ? dateFmt(p.to) : 'ללא תאריך סיום'}</bdi></dd></div>
                        <div><dt>מספר פוליסה</dt><dd>
                          {p.policy ? (
                            <button className="policy" onClick={() => copy(p.policy)} title="העתקה">
                              <span dir="ltr">{p.policy}</span><small>{copied === p.policy ? 'הועתק' : 'העתקה'}</small>
                            </button>
                          ) : '—'}
                        </dd></div>
                      </dl>
                      {p.renews && p.period === 'year' && <p className="ins-renew">מתחדש כל שנה · מופיע בהוצאות העתידיות ב-<bdi>{dateFmt(p.to || p.from)}</bdi></p>}
                      {p.note && <p className="ins-note">{p.note}</p>}
                      {confirmId === p.id && delErr && <p className="err">{delErr}</p>}
                      <div className="ins-foot">
                        <span className={`ins-status ${st.key}`}>{st.text}</span>
                        <span>
                          {confirmId === p.id ? (
                            <>
                              <span className="muted">למחוק?</span>
                              <button className="btn ghost danger small" onClick={() => remove(p)}>כן, למחוק</button>
                              <button className="link" onClick={() => setConfirmId(null)}>ביטול</button>
                            </>
                          ) : (
                            <>
                              <button className="link" onClick={() => setEditing(p)}>עריכה</button>
                              <button className="link danger-link" onClick={() => { setConfirmId(p.id); setDelErr(''); }}>מחיקה</button>
                            </>
                          )}
                        </span>
                      </div>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </>
      )}

      {editing && <InsuranceForm key={editing === 'new' ? 'new' : editing.id} initial={editing === 'new' ? null : editing} owners={owners} onClose={() => setEditing(null)} onSave={(p) => save(p, editing === 'new' ? null : editing.id)} onDelete={editing === 'new' ? null : () => remove(editing)} />}
    </section>
  );
}

function InsuranceForm({ initial, owners, onClose, onSave, onDelete }) {
  const [sure, setSure] = useState(false);
  const [f, setF] = useState(() => initial ? { ...initial } : {
    type: INS_TYPES[0], company: INS_COMPANIES[0], coverage: '', insured: owners[0] || '',
    premium: '', period: 'month', from: todayISO(), to: '', policy: '', note: '',
  });
  const [err, setErr] = useState('');
  const set = (k) => (e) => setF((s) => ({ ...s, [k]: e.target.value }));
  const customType = !INS_TYPES.slice(0, -1).includes(f.type);
  const isPet = f.type === PET;
  const companies = companiesFor(f.type);
  const customCompany = !companies.slice(0, -1).includes(f.company);

  const submit = async (e) => {
    e.preventDefault();
    if (!f.type.trim() || f.type === 'אחר') return setErr('בחרו סוג ביטוח או כתבו אותו.');
    if (!f.company.trim() || f.company === 'אחר') return setErr('בחרו חברת ביטוח או כתבו את שמה.');
    if (!(+f.premium >= 0) || f.premium === '') return setErr('הזינו את סכום התשלום.');
    if (f.from && f.to && f.to < f.from) return setErr('תאריך הסיום לפני תאריך ההתחלה.');
    if (f.renews && f.period === 'year' && !f.to) return setErr('לביטוח שמתחדש כל שנה צריך תאריך סיום — זה תאריך החידוש.');
    try {
      const { id: _ignore, ...fields } = f;
      await onSave({ ...fields, type: f.type.trim(), company: f.company.trim(), premium: +f.premium, coverage: f.coverage.trim(), policy: f.policy.trim(), note: f.note.trim() });
      onClose();
    } catch (ex) { setErr('השמירה נכשלה: ' + ex.message); }
  };

  return (
    <Modal title={initial ? 'עריכת ביטוח' : 'ביטוח חדש'} onClose={onClose}>
      <form className="form" onSubmit={submit}>
        <label>סוג ביטוח
          <select value={customType ? 'אחר' : f.type} onChange={(e) => {
            const type = e.target.value === 'אחר' ? '' : e.target.value;
            setF((s) => {
              const list = companiesFor(type);
              const wasPet = s.type === PET, nowPet = type === PET;
              return {
                ...s, type,
                company: list.includes(s.company) && s.company !== 'אחר' ? s.company : list[0],
                insured: wasPet !== nowPet ? (nowPet ? '' : owners[0] || '') : s.insured,
              };
            });
          }}>
            {INS_TYPES.map((t) => <option key={t}>{t}</option>)}
          </select>
        </label>
        {customType && <label>איזה ביטוח<input value={f.type} onChange={set('type')} placeholder="למשל: ביטוח נסיעות" /></label>}
        <label>חברה
          <select value={customCompany ? 'אחר' : f.company} onChange={(e) => setF((s) => ({ ...s, company: e.target.value === 'אחר' ? '' : e.target.value }))}>
            {companies.map((c) => <option key={c}>{c}</option>)}
          </select>
        </label>
        {customCompany && <label>שם החברה<input value={f.company} onChange={set('company')} /></label>}
        <label className="full">סוג הכיסוי<input value={f.coverage} onChange={set('coverage')} placeholder={isPet ? 'למשל: וטרינר, ניתוחים, תרופות' : 'למשל: ריסק — 1,000,000 ₪ / ניתוחים בחו״ל ותרופות'} /></label>
        {isPet ? (
          <label>שם החיה<input value={f.insured} onChange={set('insured')} placeholder="שם הכלב / החתול" /></label>
        ) : (
          <label>מבוטח
            <select value={f.insured} onChange={set('insured')}>
              {owners.map((o) => <option key={o}>{o}</option>)}
              <option>כולנו</option>
            </select>
          </label>
        )}
        <label>מספר פוליסה<input value={f.policy} onChange={set('policy')} dir="ltr" inputMode="text" autoComplete="off" autoCorrect="off" spellCheck={false} name={`policy-${initial?.id || 'new'}`} /></label>
        <label>תשלום (₪)<input type="number" min="0" step="0.01" value={f.premium} onChange={set('premium')} /></label>
        <label>כל
          <div className="seg">
            <button type="button" className={f.period === 'month' ? 'on' : ''} onClick={() => setF((s) => ({ ...s, period: 'month' }))}>חודש</button>
            <button type="button" className={f.period === 'year' ? 'on' : ''} onClick={() => setF((s) => ({ ...s, period: 'year' }))}>שנה</button>
          </div>
        </label>
        {f.period === 'year' ? (
          <label className="check full">
            <input type="checkbox" checked={!!f.renews} onChange={(e) => setF((s) => ({ ...s, renews: e.target.checked }))} />
            <span>מתחדש כל שנה<small>יתווסף להוצאות העתידיות בלשונית הוצאות, בתאריך הסיום — כדי שתדעו להתכונן לחידוש</small></span>
          </label>
        ) : <span className="full" />}
        <label>מתאריך<DateInput value={f.from} onChange={set('from')} /></label>
        <label>עד תאריך<DateInput value={f.to} onChange={set('to')} /></label>
        <label className="full">הערה<input value={f.note} onChange={set('note')} placeholder="לא חובה — למשל: סוכן, טלפון, מתי לבדוק חידוש" /></label>
        {err && <p className="err full">{err}</p>}
        <div className="form-actions full">
          {onDelete && (sure
            ? <button type="button" className="btn ghost danger" style={{ marginInlineEnd: 'auto' }} onClick={async () => { try { await onDelete(); } catch (ex) { setErr('המחיקה נכשלה: ' + ex.message); } }}>כן, למחוק את הביטוח</button>
            : <button type="button" className="btn ghost danger" style={{ marginInlineEnd: 'auto' }} onClick={() => setSure(true)}>מחיקת הביטוח</button>)}
          <button type="button" className="btn ghost" onClick={onClose}>ביטול</button>
          <button className="btn primary">{initial ? 'שמירה' : 'הוספה'}</button>
        </div>
      </form>
    </Modal>
  );
}
