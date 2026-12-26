import { useState } from 'react';
import { monthLong, PALETTE, fullAvg } from './expenseCalc';
import { ils, pct, dateFmt } from './calc';
import { uid } from './constants';
import Recurring, { dueInMonth } from './Recurring';
import { Modal, DateInput } from './ui';
import { usePlans, BulkAssign } from './Plans';
import { todayISO } from './constants';
import { setOverride, moveBudget, moveOverrides, carries, monthPlan, DEFAULT_NO_CARRY } from './goals';

export default function Expenses({ exp, model, api, groups, onSaveGroups, recurring, onSaveRecurring, categoryNames, budgets = {}, budgetOverrides = {}, customCategories = [], noCarry = DEFAULT_NO_CARRY, onUpdate }) {
  const [mode, setMode] = useState('month');
  const [sel, setSel] = useState(null);
  const [editing, setEditing] = useState(null); // null | 'new' | עסקה ידנית

  return (
    <section>
      <div className="toolbar">
        <h1 className="page-title">{mode === 'manage' ? 'קטגוריות' : 'הוצאות'}</h1>
        <div className="row">
          <button className="btn ghost" onClick={() => setEditing('new')}>הוספה ידנית</button>
          {!exp.notConnected && <button className="btn ghost" onClick={exp.reload} disabled={exp.loading}>{exp.loading ? 'טוען…' : 'רענון מ-RiseUp'}</button>}
          {mode === 'manage'
            ? <button className="btn primary" onClick={() => setMode('month')}>חזרה להוצאות</button>
            : <button className="btn primary" onClick={() => setMode('manage')}>קטגוריות</button>}
        </div>
      </div>

      <LoadState exp={exp} model={model} />
      {model && mode === 'month' && <MonthView model={model} sel={sel} setSel={setSel} onManage={() => setMode('manage')} onEdit={setEditing}
        recurring={recurring || []} overrides={budgetOverrides} noCarry={noCarry} groups={groups}
        onExpect={(month, key, v) => onUpdate({ budgetOverrides: setOverride(budgetOverrides, month, key, v) })} />}
      {editing && model && (
        <ManualForm initial={editing === 'new' ? null : editing} model={model} customCategories={customCategories} groups={groups} onUpdate={onUpdate}
          defaultDate={sel && sel !== model.months[model.months.length - 1] ? `${sel}-15` : todayISO()}
          onClose={() => setEditing(null)} api={api} />
      )}
      {model && mode === 'manage' && <ManageGroups model={model} groups={groups} onSave={onSaveGroups} names={categoryNames} budgets={budgets} overrides={budgetOverrides} customCategories={customCategories} noCarry={noCarry} onUpdate={onUpdate} />}
      {mode === 'month' && <Recurring items={recurring} onSave={onSaveRecurring} groups={groups}
        categories={model ? [...new Set([...model.categories.map((c) => c.name), ...customCategories])] : customCategories} />}
    </section>
  );
}

export function LoadState({ exp, model }) {
  if (exp.error) return <div className="panel err-panel"><strong>לא הצלחנו לטעון את הנתונים מ-RiseUp.</strong><p>{exp.error}</p></div>;
  if (exp.notConnected) {
    return (
      <div className="panel info-panel">
        <strong>RiseUp לא מחובר למשפחה שלכם</strong>
        <p>אפשר להשתמש בכל האפשרויות עם הוצאות שמוסיפים ידנית. כדי למשוך הוצאות אוטומטית, מחברים טוקן של RiseUp בלשונית "משפחה".</p>
      </div>
    );
  }
  if (!model) return <p className="muted">טוען נתונים מ-RiseUp…</p>;
  return null;
}

/* ---------- month view ---------- */

function MonthPicker({ months, month, onChange, current }) {
  const i = months.indexOf(month);
  const last = months.length - 1;
  const today = new Date();
  return (
    <div className="month-picker">
      <button className="mp-arrow" disabled={i <= 0} onClick={() => onChange(months[i - 1])} aria-label="חודש קודם" title="חודש קודם">
        <Chevron dir="right" />
      </button>
      <div className="mp-label">
        <select value={month} onChange={(e) => onChange(e.target.value)} aria-label="בחירת חודש">
          {[...months].reverse().map((m) => <option key={m} value={m}>{monthLong(m)}</option>)}
        </select>
        <span className="mp-sub">{month === current ? `החודש הנוכחי — נכון ל-${today.getDate()}/${today.getMonth() + 1}` : month > current ? 'חודש עתידי — מה צפוי' : 'חודש מלא'}</span>
      </div>
      <button className="mp-arrow" disabled={i >= last} onClick={() => onChange(months[i + 1])} aria-label="חודש הבא" title="חודש הבא">
        <Chevron dir="left" />
      </button>
    </div>
  );
}

// חץ SVG ממורכז; בעברית "קודם" מצביע ימינה ו"הבא" שמאלה
function Chevron({ dir, small }) {
  const d = dir === 'right' ? 'M9 5l7 7-7 7' : dir === 'down' ? 'M5 9l7 7 7-7' : 'M15 5l-7 7 7 7';
  return (
    <svg className={small ? 'chev-small' : ''} width={small ? 14 : 20} height={small ? 14 : 20} viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
      <path d={d} />
    </svg>
  );
}

// חודשים קדימה: 12 חודשים אחרי החודש הנוכחי
function futureMonths(current, n = 12) {
  const [y, m] = current.split('-').map(Number);
  return Array.from({ length: n }, (_, i) => {
    const d = new Date(y, m + i, 1);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
  });
}

function MonthView({ model, sel, setSel, onManage, onEdit, recurring, overrides, noCarry, groups = [], onExpect }) {
  const current = model.months[model.months.length - 1];
  const allMonths = [...model.months, ...futureMonths(current)];
  const month = sel && allMonths.includes(sel) ? sel : current; // ברירת מחדל: החודש הנוכחי
  const due = dueInMonth(recurring, month);
  const plan = monthPlan(model, month, overrides, noCarry, due, groups);
  const i = model.months.indexOf(month);
  const isFuture = plan.future;
  const isCurrent = month === current;
  const total = isFuture ? plan.goal : plan.spent;
  const earned = i >= 0 ? model.income[i] : 0;
  const dueTotal = due.reduce((t, d) => t + d.amount, 0);
  const dueLoose = due.filter((d) => !d.category).reduce((t, d) => t + d.amount, 0); // לא משויכות — לא בתוך הצפוי
  const scored = plan.units.filter((x) => x.goal != null && x.spent > 0 || x.goal != null && !isFuture);
  const met = scored.filter((x) => x.spent <= x.goal).length;
  const rows = plan.units.filter((x) => x.spent > 0 || x.goal != null || x.prev > 0)
    .sort((a, b) => (isFuture ? (b.goal || 0) - (a.goal || 0) : b.spent - a.spent || (b.goal || 0) - (a.goal || 0)));
  const [open, setOpen] = useState(null);

  return (
    <>
      <MonthPicker months={allMonths} current={current} month={month} onChange={(m) => { setSel(m); setOpen(null); }} />

      <dl className="month-summary">
        {isFuture ? (
          <>
            <div><dt>צפוי לצאת</dt><dd>{ils(plan.goal)}</dd>{dueTotal > dueLoose && <small className="muted">כולל {ils(dueTotal - dueLoose)} הוצאות עתידיות</small>}</div>
            <div><dt>הוצאות עתידיות ב{monthLong(month)}</dt><dd>{ils(dueTotal)}</dd></div>
            <div><dt>הערכה לכל החודש</dt><dd>{ils(plan.goal + dueLoose)}</dd></div>
          </>
        ) : (
          <>
            <div><dt>{isCurrent ? 'הוצאות עד היום' : `הוצאות ב${monthLong(month)}`}</dt><dd>{ils(plan.spent)}</dd></div>
            <div><dt>{isCurrent ? 'צפוי לצאת בכל החודש' : 'צפוי לצאת (יעד)'}</dt><dd>{ils(isCurrent ? plan.projected : plan.goal)}</dd></div>
            <div><dt>הכנסות</dt><dd>{ils(earned)}</dd></div>
            <div><dt>{earned - plan.spent >= 0 ? 'נשאר' : 'גירעון'}</dt><dd className={earned - plan.spent >= 0 ? 'up' : 'down'}>{ils(Math.abs(earned - plan.spent))}</dd></div>
          </>
        )}
      </dl>
      {!isFuture && scored.length > 0 && (
        <p className={`goals-score ${met === scored.length ? 'up' : 'down'}`}>
          {isCurrent ? `עד כה ${met} מתוך ${scored.length} קטגוריות בתוך הצפוי` : `עמדתם ב-${met} מתוך ${scored.length} קטגוריות`}
        </p>
      )}

      <h2 className="sec">{isFuture ? `צפוי לצאת ב${monthLong(month)}` : `לאן הלך הכסף ב${monthLong(month)}`}</h2>
      <p className="goals-note">
        "צפוי לצאת" הוא גם היעד: מתחיל ממה שיצא בחודש הקודם באותה קטגוריה, ואפשר לעדכן אותו בכל קטגוריה. בקטגוריות משתנות כמו "אחר" אין צפוי אוטומטי. לוחצים על קטגוריה עילית כדי לפתוח אותה.
      </p>
      {!rows.length && <p className="muted">אין הוצאות בחודש הזה.</p>}
      <ul className="month-cats">
        {rows.map((x) => {
          const amount = isFuture ? x.goal || 0 : x.spent;
          const share = total ? amount / total : 0;
          const isOpen = open === x.key;
          return (
            <li key={x.key} className={isOpen ? 'open' : ''}>
              <button className="mc-row" onClick={() => setOpen(isOpen ? null : x.key)} aria-expanded={isOpen}>
                <span className="unit-name"><i style={{ background: x.color }} />{x.name}<Chevron dir={isOpen ? 'down' : 'left'} small /></span>
                <span className="mc-bar"><i style={{ width: `${share * 100}%`, background: x.color }} /></span>
                <span className="num mc-amt">{ils(amount)}</span>
                <span className="num mc-chg muted">{Math.round(share * 100)}%</span>
              </button>
              <GoalPill x={x} mode={isFuture ? 'future' : isCurrent ? 'current' : 'past'} />
              {isOpen && (
                <UnitDetail model={model} x={x} month={month} mode={isFuture ? 'future' : isCurrent ? 'current' : 'past'}
                  total={total} onEdit={onEdit} onExpect={onExpect} />
              )}
            </li>
          );
        })}
      </ul>

      {isFuture ? (
        <>
          <h2 className="sec">הוצאות עתידיות ב{monthLong(month)}</h2>
          {due.length ? (
            <ul className="tx-list future-list">
              {due.map((d) => (
                <li key={d.id + d.due}>
                  <span className="tx-biz"><span>{d.name}{d.source === 'insurance' && <span className="tag">ביטוח</span>}</span><small>{dateFmt(d.due)}{d.category ? ` · בתוך "${d.category}"` : ' · לא משויכת לקטגוריה'}{d.note ? ` · ${d.note}` : ''}</small></span>
                  <span className="num">{ils(d.amount)}</span>
                </li>
              ))}
            </ul>
          ) : <p className="muted">אין הוצאות עתידיות בחודש הזה.</p>}
        </>
      ) : (
        <>
          <ManualList model={model} month={month} onEdit={onEdit} />
          <ExcludedList model={model} month={month} />
        </>
      )}
    </>
  );
}

// שורת סטטוס מתחת לקטגוריה עילית: יצא מול צפוי
function GoalPill({ x, mode }) {
  if (x.goal == null || mode === 'future') {
    if (mode === 'future' && x.prev) return <div className="mc-goal"><span className="muted">פעם קודמת {ils(x.prev)}</span></div>;
    return null;
  }
  const over = x.spent > x.goal;
  const projOver = mode === 'current' && !over && x.projected > x.goal;
  return (
    <div className="mc-goal">
      <span className={`goal-pill ${over ? 'over' : projOver ? 'near' : 'ok'}`}>
        צפוי {ils(x.goal)}
        {over ? ` · חריגה של ${ils(x.spent - x.goal)}` : mode === 'current' ? ` · נשארו ${ils(x.goal - x.spent)}` : ' · עמדתם ביעד'}
      </span>
    </div>
  );
}

// תוכן קטגוריה עילית פתוחה: תתי-קטגוריות עם צפוי לעדכון, ואז העסקאות
function UnitDetail({ model, x, month, mode, total, onEdit, onExpect }) {
  const i = model.months.indexOf(month);
  const single = x.cats.length === 1 && x.cats[0].name === x.name;
  const cats = [...x.cats].filter((c) => c.spent > 0 || c.goal != null || c.prev > 0)
    .sort((a, b) => (mode === 'future' ? (b.goal || 0) - (a.goal || 0) : b.spent - a.spent || (b.goal || 0) - (a.goal || 0)));
  const tx = i >= 0 ? model.tx.filter((t) => t.unit === x.key && t.month === month).sort((a, b) => b.date.localeCompare(a.date)) : [];
  return (
    <div className="mc-detail">
      <ul className="exp-cats">
        {cats.map((c) => <ExpectRow key={c.key} c={c} single={single} month={month} mode={mode} total={total} model={model} onExpect={onExpect} />)}
      </ul>
      {tx.length > 0 && (
        <>
          <h3 className="tx-head">עסקאות ב{monthLong(month)}</h3>
          <ul className="tx-list">
            {tx.map((t) => <TxRow key={t.id} t={t} showCat={!single} onEdit={onEdit} />)}
          </ul>
        </>
      )}
    </div>
  );
}

function ExpectRow({ c, single, month, mode, total, model, onExpect }) {
  const [val, setVal] = useState(c.goal != null ? String(c.goal) : '');
  const [was, setWas] = useState(c.goal);
  const [showPrev, setShowPrev] = useState(false);
  if (was !== c.goal) { setWas(c.goal); setVal(c.goal != null ? String(c.goal) : ''); }
  const commit = () => {
    if (val === '') { if (c.isManual) onExpect(month, c.key, null); return; }
    const v = Math.max(0, Math.round(+val));
    // מה שנשמר הוא הצפוי בלי ההוצאות העתידיות, שנוספות לבד
    if (v !== c.goal) onExpect(month, c.key, Math.max(0, v - (c.due || 0)));
  };
  const amount = mode === 'future' ? c.goal || 0 : c.spent;
  const over = mode !== 'future' && c.goal != null && c.spent > c.goal;
  const prevTx = mode === 'future' && c.prevMonth ? model.tx.filter((t) => t.category === c.name && t.month === c.prevMonth && !t.income) : [];
  return (
    <li className={`expect-row${c.isManual ? ' manual' : ''}`}>
      <div className="er-main">
        <span className="er-name">
          {single ? 'הוצאות' : c.name}
          {!c.carry && <small className="tag var-tag">משתנה</small>}
          <small>
            {mode !== 'future' && <>{ils(c.spent)} · {total ? Math.round((amount / total) * 100) : 0}%</>}
            {mode === 'future' && total > 0 && c.goal != null && <>{Math.round((amount / total) * 100)}%</>}
            {c.prev != null && <> · {c.prevMonth ? `ב${monthLong(c.prevMonth).split(' ')[0]}` : 'פעם קודמת'} {ils(c.prev)}</>}
          </small>
        </span>
        <label className="er-exp">
          <small className={over ? 'down' : ''}>{c.isManual ? 'צפוי לצאת · עודכן' : 'צפוי לצאת'}{over ? ` · חריגה ${ils(c.spent - c.goal)}` : ''}</small>
          <input type="number" min="0" step="10" inputMode="numeric" value={val} placeholder={c.carry ? '' : 'לא קבוע'}
            onChange={(e) => setVal(e.target.value)} onBlur={commit} onKeyDown={(e) => e.key === 'Enter' && e.target.blur()}
            aria-label={`צפוי לצאת ב${c.name}`} />
        </label>
        {c.isManual && <button className="link er-reset" onClick={() => onExpect(month, c.key, null)} title="חזרה לסכום של החודש הקודם">איפוס</button>}
      </div>
      {c.due > 0 && (
        <p className="er-due">כולל {ils(c.due)} הוצאה עתידית: {c.dues.map((d) => d.name).join(', ')}</p>
      )}
      {mode !== 'future' && c.goal != null && (
        <div className="goal-bar"><i className={over ? 'over' : ''} style={{ width: `${Math.min(100, (c.spent / (c.goal || 1)) * 100)}%` }} /></div>
      )}
      {prevTx.length > 0 && (
        <>
          <button className="link er-toggle" onClick={() => setShowPrev(!showPrev)}>{showPrev ? 'הסתרה' : `${prevTx.length} עסקאות מהפעם הקודמת`}</button>
          {showPrev && (
            <ul className="tx-list er-tx">
              {prevTx.sort((a, b) => a.date.localeCompare(b.date)).map((t) => (
                <li key={t.id}><span className="tx-biz">{t.business || t.category}<small>{dateFmt(t.date)}</small></span><span className="num">{ils(t.amount)}</span></li>
              ))}
            </ul>
          )}
        </>
      )}
    </li>
  );
}

function ManualList({ model, month, onEdit }) {
  const items = model.tx.filter((t) => t.manual && t.month === month).sort((a, b) => b.date.localeCompare(a.date));
  if (!items.length) return null;
  return (
    <>
      <h2 className="sec">שהוספת ידנית ב{monthLong(month)}</h2>
      <ul className="tx-list">
        {items.map((t) => <TxRow key={t.id} t={t} showCat onEdit={onEdit} />)}
      </ul>
    </>
  );
}

function ExcludedList({ model, month }) {
  const [open, setOpen] = useState(false);
  const [bulk, setBulk] = useState(false);
  const [done, setDone] = useState('');
  const items = model.excluded.filter((t) => t.month === month).sort((a, b) => b.date.localeCompare(a.date));
  if (!items.length) return null;
  const out = items.filter((t) => !t.income).reduce((s, t) => s + t.amount, 0);
  const inn = items.filter((t) => t.income).reduce((s, t) => s + t.amount, 0);
  return (
    <div className="excluded">
      <button className="ex-head" onClick={() => { setOpen(!open); setBulk(false); }} aria-expanded={open}>
        <span>
          <strong>מחוץ לתזרים ב{monthLong(month)}</strong>
          <small>{items.length} עסקאות שסימנת ב-RiseUp — לא נספרות בסכומים · לחצו {open ? 'לסגירה' : 'לפירוט'}</small>
        </span>
        <span className="ex-sums">
          {out > 0 && <span className="num">{ils(out)} יצא</span>}
          {inn > 0 && <span className="num up">{ils(inn)} נכנס</span>}
        </span>
      </button>
      {open && !bulk && (
        <>
          <div className="ex-tools">
            <button className="btn ghost" onClick={() => { setBulk(true); setDone(''); }}>שיוך כמה עסקאות לתוכנית</button>
            {done && <span className="hint">{done}</span>}
          </div>
          <ul className="tx-list">{items.map((t) => <TxRow key={t.id} t={t} showCat />)}</ul>
        </>
      )}
      {open && bulk && (
        <BulkAssign txs={items} onDone={(n, name) => { setBulk(false); if (n) setDone(`${n} עסקאות שויכו ל${name}.`); }} />
      )}
    </div>
  );
}

export function TxRow({ t, showCat, onEdit }) {
  const { byTx, openAssign } = usePlans();
  const inPlan = byTx[t.id];
  const info = (
    <span className="tx-biz">
      <span>{t.business || t.category}{t.manual && <span className="tag">ידני</span>}</span>
      <small>{t.date.split('-').reverse().join('/')}{showCat ? ` · ${t.category}` : ''}{t.fixed ? ' · קבועה' : ''}{t.income ? ' · הכנסה' : ''}</small>
    </span>
  );
  return (
    <li className="tx-row">
      {t.manual && onEdit
        ? <button className="tx-edit" onClick={() => onEdit(t)} aria-label={`עריכת ${t.business || t.category}`}>{info}</button>
        : info}
      {openAssign && (
        <button className={`plan-btn${inPlan ? ' on' : ''}`} onClick={() => openAssign(t)}>
          {inPlan ? `${inPlan.plan.name} · ${inPlan.sub}` : 'לתוכנית'}
        </button>
      )}
      <span className={`num${t.income ? ' up' : ''}`}>{ils(t.amount)}</span>
    </li>
  );
}

/* ---------- ניהול קטגוריות ויעדים ---------- */

function ManageGroups({ model, groups, onSave, names, budgets, overrides = {}, customCategories, noCarry = DEFAULT_NO_CARRY, onUpdate }) {
  const toggleVariable = (c, v) => onUpdate({ noCarry: v ? [...new Set([...noCarry, c])] : noCarry.filter((x) => x !== c) });
  const [name, setName] = useState('');
  const [newCat, setNewCat] = useState('');
  const [newCatGroup, setNewCatGroup] = useState('');
  const [delGroup, setDelGroup] = useState(null);
  const catAvg = Object.fromEntries(model.list.flatMap((u) => (u.cats || []).map((c) => [c.name, c.avg])));
  const [delCat, setDelCat] = useState(null);
  const [mergeTo, setMergeTo] = useState('');
  const [msg, setMsg] = useState('');

  const groupOf = {};
  groups.forEach((g) => g.categories.forEach((c) => { groupOf[c] = g.id; }));
  const stats = Object.fromEntries(model.categories.map((c) => [c.name, c]));
  const allCats = [...new Set([...model.categories.map((c) => c.name), ...customCategories, ...groups.flatMap((g) => g.categories)])];
  allCats.sort((a, b) => (groupOf[a] ? 1 : 0) - (groupOf[b] ? 1 : 0) || (stats[b]?.total || 0) - (stats[a]?.total || 0) || a.localeCompare(b, 'he'));


  // שינוי שם או מיזוג: מיפוי משמות המקור לשם החדש, ועדכון שיוך, יעדים וקטגוריות שהוספתם
  const renamePatch = (display, next) => {
    const originals = [...(model.origNames[display] || [display])];
    if (!originals.includes(display)) originals.push(display);
    const nextNames = { ...names };
    Object.keys(nextNames).forEach((o) => { if (nextNames[o] === display && !originals.includes(o)) originals.push(o); });
    originals.forEach((o) => { if (o === next) delete nextNames[o]; else nextNames[o] = next; });
    return {
      categoryNames: nextNames,
      expenseGroups: groups.map((g) => ({ ...g, categories: [...new Set(g.categories.map((c) => (c === display ? next : c)))] })),
      budgets: moveBudget(budgets, display, next),
      budgetOverrides: moveOverrides(overrides, display, next),
      noCarry: noCarry.map((x) => (x === display ? next : x)),
      customCategories: [...new Set(customCategories.map((c) => (c === display ? next : c)))],
    };
  };
  const rename = (display, next) => {
    next = next.trim();
    if (!next || next === display) return;
    onUpdate(renamePatch(display, next));
  };

  const addCategory = (e) => {
    e.preventDefault();
    const v = newCat.trim();
    if (!v) return;
    if (allCats.includes(v)) { setMsg(`הקטגוריה "${v}" כבר קיימת.`); return; }
    const patch = { customCategories: [...customCategories, v] };
    if (newCatGroup) patch.expenseGroups = groups.map((g) => (g.id === newCatGroup ? { ...g, categories: [...g.categories, v] } : g));
    onUpdate(patch);
    setNewCat(''); setMsg(`נוספה הקטגוריה "${v}". אפשר לבחור אותה בהוספה ידנית ולקבוע לה יעד.`);
  };

  const deleteCategory = (c) => {
    const hasTx = !!stats[c];
    if (hasTx) {
      if (!mergeTo) { setMsg('בחרו לאיזו קטגוריה להעביר את העסקאות.'); return; }
      onUpdate(renamePatch(c, mergeTo));
      setMsg(`"${c}" נמחקה, והעסקאות שלה עברו ל"${mergeTo}".`);
    } else {
      const nextBudgets = { ...budgets }; delete nextBudgets['c:' + c];
      onUpdate({
        customCategories: customCategories.filter((x) => x !== c),
        expenseGroups: groups.map((g) => ({ ...g, categories: g.categories.filter((x) => x !== c) })),
        budgets: nextBudgets,
      });
      setMsg(`"${c}" נמחקה.`);
    }
    setDelCat(null); setMergeTo('');
  };

  const addGroup = (e) => {
    e.preventDefault();
    const v = name.trim();
    if (!v || groups.some((g) => g.name === v)) return;
    onSave([...groups, { id: uid(), name: v, categories: [] }]);
    setName('');
  };
  const assign = (cat, gid) => onSave(groups.map((g) => ({
    ...g, categories: g.id === gid ? [...g.categories.filter((c) => c !== cat), cat] : g.categories.filter((c) => c !== cat),
  })));
  const renameGroup = (gid, v) => v.trim() && onSave(groups.map((g) => (g.id === gid ? { ...g, name: v.trim() } : g)));
  const removeGroup = (g) => {
    const nextBudgets = { ...budgets }; delete nextBudgets['g:' + g.id];
    onUpdate({ expenseGroups: groups.filter((x) => x.id !== g.id), budgets: nextBudgets });
    setDelGroup(null);
  };


  return (
    <div className="manage">
      <div className="panel">
        <h2>קטגוריות עיליות</h2>
        <p className="muted">קטגוריה עילית מאגדת כמה קטגוריות, למשל "אוכל" שכוללת סופר, מסעדות ומשלוחים.</p>
        <ul className="group-list">
          {groups.map((g, i) => (
            <li key={g.id}>
              <i style={{ background: PALETTE[i % PALETTE.length] }} />
              <input defaultValue={g.name} onBlur={(e) => renameGroup(g.id, e.target.value)} aria-label="שם הקטגוריה העילית" />
              {delGroup === g.id ? (
                <span className="inline-confirm">
                  <button className="btn ghost danger small" onClick={() => removeGroup(g)}>כן, למחוק</button>
                  <button className="link" onClick={() => setDelGroup(null)}>ביטול</button>
                </span>
              ) : (
                <button className="link danger-link" onClick={() => setDelGroup(g.id)}>מחיקה</button>
              )}
              <span className="muted group-count">{g.categories.length} קטגוריות{delGroup === g.id ? ' — הן יחזרו להיות בלי קבוצה' : ''}</span>
            </li>
          ))}
        </ul>
        <form className="row" onSubmit={addGroup}>
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder="שם, למשל: אוכל" />
          <button className="btn primary">הוספה</button>
        </form>
      </div>

      <div className="panel">
        <h2>קטגוריות</h2>
        <p className="muted">משנים שם בלחיצה עליו. "משתנה" = קטגוריה שלא חוזרת כל חודש, כמו "אחר" — אין לה "צפוי לצאת" אוטומטי.</p>
        <form className="add-cat" onSubmit={addCategory}>
          <input value={newCat} onChange={(e) => { setNewCat(e.target.value); setMsg(''); }} placeholder="קטגוריה חדשה, למשל: גן ילדים" aria-label="שם קטגוריה חדשה" />
          <select value={newCatGroup} onChange={(e) => setNewCatGroup(e.target.value)} aria-label="קטגוריה עילית לקטגוריה החדשה">
            <option value="">בלי קבוצה</option>
            {groups.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
          </select>
          <button className="btn primary">הוספת קטגוריה</button>
        </form>
        {msg && <p className="hint">{msg}</p>}
        <ul className="cat-manage">
          {allCats.map((c) => {
            const orig = (model.origNames[c] || []).filter((o) => o !== c);
            const isCustom = customCategories.includes(c) && !stats[c];
            return (
              <li key={c}>
                <div className="cm-name">
                  <input className="cat-name" defaultValue={c} key={c} aria-label={`שם לקטגוריה ${c}`}
                    onBlur={(e) => rename(c, e.target.value)} onKeyDown={(e) => e.key === 'Enter' && e.target.blur()} />
                  <small className="orig">
                    {stats[c] ? `${ils(stats[c].total)} בטווח` : isCustom ? 'נוספה ידנית · עוד אין עסקאות' : 'אין עסקאות בטווח'}
                    {orig.length > 0 && ` · ב-RiseUp: ${orig.join(', ')}`}
                  </small>
                </div>
                <select value={groupOf[c] || ''} onChange={(e) => assign(c, e.target.value)} aria-label={`קטגוריה עילית עבור ${c}`}>
                  <option value="">בלי קבוצה</option>
                  {groups.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
                </select>
                <span className="cm-toggles">
                  <label className="goal-toggle var-toggle" title="קטגוריה משתנה לא נכנסת לצפי לפי החודש שעבר">
                    <input type="checkbox" checked={!carries(c, noCarry)} onChange={(e) => toggleVariable(c, e.target.checked)} />
                    <span>משתנה<small>לא חוזרת כל חודש</small></span>
                  </label>
                </span>
                {delCat === c ? (
                  <div className="cm-delete">
                    {stats[c] ? (
                      <>
                        <span>יש בה עסקאות. להעביר אותן ל:</span>
                        <select value={mergeTo} onChange={(e) => setMergeTo(e.target.value)} aria-label="קטגוריה שאליה יעברו העסקאות">
                          <option value="">בחירה…</option>
                          {allCats.filter((x) => x !== c).map((x) => <option key={x} value={x}>{x}</option>)}
                        </select>
                      </>
                    ) : <span>למחוק את הקטגוריה?</span>}
                    <button className="btn ghost danger small" onClick={() => deleteCategory(c)}>{stats[c] ? 'להעביר ולמחוק' : 'כן, למחוק'}</button>
                    <button className="link" onClick={() => { setDelCat(null); setMergeTo(''); }}>ביטול</button>
                  </div>
                ) : (
                  <button className="link danger-link cm-del-btn" onClick={() => { setDelCat(c); setMergeTo(''); setMsg(''); }}>מחיקה</button>
                )}
              </li>
            );
          })}
        </ul>
        <p className="footnote">מחיקה ושינוי שם קורים רק באתר. ב-RiseUp עצמו שום דבר לא משתנה.</p>
      </div>
    </div>
  );
}

/* ---------- manual transactions ---------- */

function ManualForm({ initial, model, customCategories = [], groups = [], onUpdate, defaultDate, onClose, api }) {
  const [f, setF] = useState(() => initial
    ? { income: initial.income, date: initial.date, amount: initial.amount, business: initial.business, category: initial.category, newCat: '' }
    : { income: false, date: defaultDate, amount: '', business: '', category: '', newCat: '', newGroup: '' });
  const [err, setErr] = useState('');
  const set = (k) => (e) => setF((s) => ({ ...s, [k]: e.target.value }));
  const cats = f.income ? model.incomeList.map((u) => u.name) : [...new Set([...model.categories.map((c) => c.name), ...customCategories])];
  const isNew = f.category === '__new';

  const submit = async (e) => {
    e.preventDefault();
    const category = (isNew ? f.newCat : f.category).trim();
    if (!(+f.amount > 0)) return setErr('הזינו סכום גדול מאפס.');
    if (!f.date) return setErr('בחרו תאריך.');
    if (!category) return setErr('בחרו קטגוריה או כתבו חדשה.');
    const data = { income: f.income, date: f.date, amount: +f.amount, business: f.business.trim(), category };
    try {
      // קטגוריה חדשה: נשמרת ברשימת הקטגוריות, ואם נבחרה קטגוריה עילית — משויכת אליה
      if (isNew && !f.income && onUpdate && !cats.includes(category)) {
        const patch = { customCategories: [...new Set([...customCategories, category])] };
        if (f.newGroup) patch.expenseGroups = groups.map((g) => (g.id === f.newGroup ? { ...g, categories: [...new Set([...g.categories, category])] } : g));
        await onUpdate(patch);
      }
      if (initial) await api.updateExpense(initial.docId, data); else await api.addExpense(data);
      onClose();
    } catch (ex) { setErr('השמירה נכשלה: ' + ex.message); }
  };
  const [sure, setSure] = useState(false);
  const remove = async () => {
    if (!sure) { setSure(true); return; }
    try { await api.deleteExpense(initial.docId); onClose(); } catch (ex) { setErr('המחיקה נכשלה: ' + ex.message); }
  };

  return (
    <Modal title={initial ? 'עריכת עסקה ידנית' : 'הוספה ידנית'} onClose={onClose}>
      <form className="form" onSubmit={submit}>
        <div className="seg full" role="radiogroup" aria-label="סוג">
          <button type="button" className={!f.income ? 'on' : ''} onClick={() => setF((s) => ({ ...s, income: false, category: '' }))}>הוצאה</button>
          <button type="button" className={f.income ? 'on' : ''} onClick={() => setF((s) => ({ ...s, income: true, category: '' }))}>הכנסה</button>
        </div>
        <label>תאריך<DateInput value={f.date} onChange={set('date')} /></label>
        <label>סכום (₪)<input type="number" min="0" step="0.01" value={f.amount} onChange={set('amount')} autoFocus /></label>
        <label className="full">תיאור<input value={f.business} onChange={set('business')} placeholder="למשל: שוק — מזומן" /></label>
        <label className="full">קטגוריה
          <select value={f.category} onChange={set('category')}>
            <option value="">בחירה…</option>
            {f.income ? cats.map((c) => <option key={c} value={c}>{c}</option>) : (
              <>
                {groups.filter((g) => g.categories.some((c) => cats.includes(c))).map((g) => (
                  <optgroup key={g.id} label={g.name}>
                    {g.categories.filter((c) => cats.includes(c)).sort((a, b) => a.localeCompare(b, 'he')).map((c) => <option key={c} value={c}>{c}</option>)}
                  </optgroup>
                ))}
                {(() => {
                  const loose = cats.filter((c) => !groups.some((g) => g.categories.includes(c))).sort((a, b) => a.localeCompare(b, 'he'));
                  return loose.length ? <optgroup label="בלי קטגוריה עילית">{loose.map((c) => <option key={c} value={c}>{c}</option>)}</optgroup> : null;
                })()}
              </>
            )}
            <option value="__new">+ קטגוריה חדשה…</option>
          </select>
        </label>
        {isNew && <label>שם הקטגוריה החדשה<input value={f.newCat} onChange={set('newCat')} autoFocus /></label>}
        {isNew && !f.income && (
          <label>בתוך קטגוריה עילית
            <select value={f.newGroup} onChange={set('newGroup')}>
              <option value="">בלי</option>
              {groups.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
            </select>
          </label>
        )}
        {f.category && f.category !== '__new' && !f.income && (() => {
          const g = groups.find((x) => x.categories.includes(f.category));
          return <p className="hint full">תיכנס ל{g ? `"${g.name}" › ` : ''}"{f.category}"</p>;
        })()}
        <p className="footnote full">העסקה נשמרת באתר בלבד ומצטרפת לנתונים מ-RiseUp בכל הדשבורדים. היא לא נשלחת ל-RiseUp.</p>
        {err && <p className="err full">{err}</p>}
        <div className="form-actions full">
          {initial && <button type="button" className="btn ghost danger" onClick={remove} style={{ marginInlineEnd: 'auto' }}>{sure ? 'כן, למחוק' : 'מחיקה'}</button>}
          <button type="button" className="btn ghost" onClick={onClose}>ביטול</button>
          <button className="btn primary">{initial ? 'שמירה' : 'הוספה'}</button>
        </div>
      </form>
    </Modal>
  );
}
