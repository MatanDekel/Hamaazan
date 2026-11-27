import { useState } from 'react';
import { monthLong, PALETTE, fullAvg } from './expenseCalc';
import { ils, pct, dateFmt } from './calc';
import { uid } from './constants';
import Recurring, { dueInMonth } from './Recurring';
import { Modal, DateInput } from './ui';
import { usePlans, BulkAssign } from './Plans';
import { todayISO } from './constants';
import { goalRows, goalsForMonth, autoGoal, setOverride, moveBudget, moveOverrides, projectUnit, projectTotal, carries, DEFAULT_NO_CARRY } from './goals';

export default function Expenses({ exp, model, api, groups, onSaveGroups, recurring, onSaveRecurring, categoryNames, budgets = {}, budgetOverrides = {}, customCategories = [], noCarry = DEFAULT_NO_CARRY, onUpdate }) {
  const [mode, setMode] = useState('month');
  const [sel, setSel] = useState(null);
  const [editing, setEditing] = useState(null); // null | 'new' | עסקה ידנית

  return (
    <section>
      <div className="toolbar">
        <h1 className="page-title">{mode === 'manage' ? 'קטגוריות ויעדים' : 'הוצאות'}</h1>
        <div className="row">
          <button className="btn ghost" onClick={() => setEditing('new')}>הוספה ידנית</button>
          <button className="btn ghost" onClick={exp.reload} disabled={exp.loading}>{exp.loading ? 'טוען…' : 'רענון מ-RiseUp'}</button>
          {mode === 'manage'
            ? <button className="btn primary" onClick={() => setMode('month')}>חזרה להוצאות</button>
            : <button className="btn primary" onClick={() => setMode('manage')}>קטגוריות ויעדים</button>}
        </div>
      </div>

      <LoadState exp={exp} model={model} />
      {model && mode === 'month' && <MonthView model={model} sel={sel} setSel={setSel} onManage={() => setMode('manage')} onEdit={setEditing} recurring={recurring || []} goalRows={goalRows(model, budgets, groups)} overrides={budgetOverrides} noCarry={noCarry}
        onSetOverride={(month, key, v) => onUpdate({ budgetOverrides: setOverride(budgetOverrides, month, key, v) })}
        onToggleGoal={(key, on) => { const next = { ...budgets }; if (on) next[key] = true; else delete next[key]; onUpdate({ budgets: next }); }}
        onExpect={(month, key, v) => onUpdate({ budgets: v == null ? budgets : { ...budgets, [key]: true }, budgetOverrides: setOverride(budgetOverrides, month, key, v) })} />}
      {editing && model && (
        <ManualForm initial={editing === 'new' ? null : editing} model={model} customCategories={customCategories} groups={groups} onUpdate={onUpdate}
          defaultDate={sel && sel !== model.months[model.months.length - 1] ? `${sel}-15` : todayISO()}
          onClose={() => setEditing(null)} api={api} />
      )}
      {model && mode === 'manage' && <ManageGroups model={model} groups={groups} onSave={onSaveGroups} names={categoryNames} budgets={budgets} overrides={budgetOverrides} customCategories={customCategories} noCarry={noCarry} onUpdate={onUpdate} />}
      {mode === 'month' && <Recurring items={recurring} onSave={onSaveRecurring} />}
    </section>
  );
}

export function LoadState({ exp, model }) {
  if (exp.error) return <div className="panel err-panel"><strong>לא הצלחנו לטעון את הנתונים מ-RiseUp.</strong><p>{exp.error}</p></div>;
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
function Chevron({ dir }) {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
      {dir === 'right' ? <path d="M9 5l7 7-7 7" /> : <path d="M15 5l-7 7 7 7" />}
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

function MonthView({ model, sel, setSel, onManage, onEdit, recurring, goalRows: rows, overrides, noCarry, onSetOverride, onToggleGoal, onExpect }) {
  const goalsFor = (m) => goalsForMonth(rows, model, overrides, m, noCarry);
  const current = model.months[model.months.length - 1];
  const allMonths = [...model.months, ...futureMonths(current)];
  if (sel && sel > current) {
    return (
      <>
        <MonthPicker months={allMonths} current={current} month={sel} onChange={setSel} />
        <FutureMonth model={model} month={sel} recurring={recurring} goals={goalsFor(sel)} noCarry={noCarry} overrides={overrides} onExpect={onExpect} />
      </>
    );
  }
  return <PastMonth model={model} sel={sel} setSel={setSel} onManage={onManage} onEdit={onEdit} allMonths={allMonths} current={current} goalsFor={goalsFor} noCarry={noCarry} onSetOverride={onSetOverride} onToggleGoal={onToggleGoal} />;
}

// חודש עתידי: כל ההוצאות של החודש הקודם (חוץ מקטגוריות משתנות) עם "צפוי לצאת" שאפשר לעדכן — וזה היעד של החודש
function FutureMonth({ model, month, recurring, goals, noCarry, overrides = {}, onExpect }) {
  const { months, list } = model;
  const cur = months.length - 1, lastFull = months.length - 2;
  const prevOf = (m) => { const [y, mm] = m.split('-').map(Number); const d = new Date(y, mm - 2, 1); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`; };
  const prevIdx = months.indexOf(prevOf(month));
  // "בפעם הקודמת": החודש הקודם. אם הוא החודש הנוכחי (עוד לא נגמר) — מה שיצא עד עכשיו, או החודש שלפניו אם יצא בו יותר
  const srcIdx = (values) => {
    if (prevIdx === cur) return (values[cur] || 0) >= (values[lastFull] || 0) ? cur : lastFull;
    return prevIdx >= 0 ? prevIdx : lastFull;
  };
  const manual = overrides[month] || {};
  const due = dueInMonth(recurring, month);
  const dueTotal = due.reduce((t, d) => t + d.amount, 0);

  const sections = list.map((u) => {
    const cats = (u.cats && u.cats.length ? u.cats : [{ name: u.name, values: u.values }])
      .filter((c) => carries(c.name, noCarry))
      .map((c) => {
        const key = 'c:' + c.name;
        const si = srcIdx(c.values);
        const prev = Math.round(c.values[si] || 0);
        const exp = manual[key] != null ? +manual[key] : prev;
        const src = months[si];
        return { name: c.name, key, prev, exp, isManual: manual[key] != null, src: src !== prevOf(month) ? src : null,
          tx: model.tx.filter((t) => t.category === c.name && t.month === src && !t.income) };
      })
      .filter((c) => c.prev > 0 || c.isManual);
    return { u, cats, total: cats.reduce((t, c) => t + c.exp, 0), prevTotal: cats.reduce((t, c) => t + c.prev, 0) };
  }).filter((x) => x.cats.length).sort((a, b) => b.prevTotal - a.prevTotal);
  const expTotal = sections.reduce((t, x) => t + x.total, 0);
  const variableGoals = goals.filter((g) => !g.isGroup && !carries(g.name, noCarry));
  const varTotal = variableGoals.reduce((t, g) => t + (g.goal || 0), 0);

  return (
    <>
      <dl className="month-summary">
        <div><dt>צפוי לצאת</dt><dd>{ils(expTotal + varTotal)}</dd></div>
        <div><dt>הוצאות עתידיות ב{monthLong(month)}</dt><dd>{ils(dueTotal)}</dd></div>
        <div><dt>הערכה לכל החודש</dt><dd>{ils(expTotal + varTotal + dueTotal)}</dd></div>
      </dl>

      <h2 className="sec">צפוי לצאת ב{monthLong(month)}</h2>
      <p className="goals-note">כל ההוצאות מ{monthLong(prevOf(month))}, חוץ מקטגוריות משתנות. "צפוי לצאת" מתחיל מהסכום של הפעם הקודמת; מה שתעדכני כאן הוא היעד של {monthLong(month)}.</p>
      {!sections.length && <p className="muted">אין הוצאות מהחודש הקודם להציג.</p>}
      <ul className="expect-list">
        {sections.map(({ u, cats, total, prevTotal }) => (
          <li key={u.key} className="expect-group">
            <div className="eg-head">
              <span className="unit-name"><i style={{ background: u.color }} />{u.name}</span>
              <span className="num">{ils(total)}{total !== prevTotal && <small className="muted"> · פעם קודמת {ils(prevTotal)}</small>}</span>
            </div>
            <ul>
              {cats.map((c) => <ExpectRow key={c.key} c={c} month={month} onExpect={onExpect} single={cats.length === 1 && c.name === u.name} />)}
            </ul>
          </li>
        ))}
      </ul>

      {variableGoals.length > 0 && (
        <>
          <h2 className="sec">יעדים לקטגוריות משתנות</h2>
          <ul className="expect-list"><li className="expect-group"><ul>
            {variableGoals.map((g) => (
              <ExpectRow key={g.key} month={month} onExpect={onExpect}
                c={{ name: g.name, key: g.key, prev: null, exp: g.goal ?? 0, isManual: g.source === 'manual', tx: [], note: g.source === 'auto' ? 'ממוצע 3 חודשים' : null }} />
            ))}
          </ul></li></ul>
        </>
      )}

      <h2 className="sec">הוצאות עתידיות ב{monthLong(month)}</h2>
      {due.length ? (
        <ul className="tx-list future-list">
          {due.map((d) => (
            <li key={d.id + d.due}>
              <span className="tx-biz"><span>{d.name}{d.source === 'insurance' && <span className="tag">ביטוח</span>}</span><small>{dateFmt(d.due)}{d.note ? ` · ${d.note}` : ''}</small></span>
              <span className="num">{ils(d.amount)}</span>
            </li>
          ))}
        </ul>
      ) : <p className="muted">אין הוצאות עתידיות בחודש הזה.</p>}
    </>
  );
}

function ExpectRow({ c, month, onExpect, single }) {
  const [open, setOpen] = useState(false);
  const [val, setVal] = useState(String(c.exp));
  const [prevExp, setPrevExp] = useState(c.exp);
  if (prevExp !== c.exp) { setPrevExp(c.exp); setVal(String(c.exp)); }
  const commit = () => {
    const v = val === '' ? null : Math.max(0, Math.round(+val));
    if (v == null) { setVal(String(c.exp)); return; }
    if (v !== c.exp || (!c.isManual && v !== c.prev)) onExpect(month, c.key, v);
  };
  return (
    <li className={`expect-row${c.isManual ? ' manual' : ''}`}>
      <div className="er-main">
        <button className="er-name" onClick={() => setOpen(!open)} disabled={!c.tx.length} aria-expanded={open}>
          {single ? 'הוצאות' : c.name}
          {c.tx.length > 0 && <small>{c.tx.length} עסקאות · {open ? 'הסתרה' : 'פירוט'}</small>}
          {c.note && <small>{c.note}</small>}
        </button>
        {c.prev != null && <span className="er-prev"><small>{c.src ? `יצא ב${monthLong(c.src).split(' ')[0]}` : 'יצא בפעם הקודמת'}</small><span className="num">{ils(c.prev)}</span></span>}
        <label className="er-exp">
          <small>{c.isManual ? 'צפוי לצאת · עודכן' : 'צפוי לצאת'}</small>
          <input type="number" min="0" step="10" inputMode="numeric" value={val} onChange={(e) => setVal(e.target.value)}
            onBlur={commit} onKeyDown={(e) => e.key === 'Enter' && e.target.blur()} aria-label={`צפוי לצאת ב${c.name}`} />
        </label>
        {c.isManual && <button className="link er-reset" onClick={() => onExpect(month, c.key, null)} title="חזרה לסכום של הפעם הקודמת">איפוס</button>}
      </div>
      {open && (
        <ul className="tx-list er-tx">
          {c.tx.sort((a, b) => a.date.localeCompare(b.date)).map((t) => (
            <li key={t.id}><span className="tx-biz">{t.business || t.category}<small>{dateFmt(t.date)}</small></span><span className="num">{ils(t.amount)}</span></li>
          ))}
        </ul>
      )}
    </li>
  );
}

function PastMonth({ model, sel, setSel, onManage, onEdit, allMonths, current, goalsFor, noCarry, onSetOverride, onToggleGoal }) {
  const { months, list, total, income } = model;
  const month = sel && months.includes(sel) ? sel : months[months.length - 2];
  const i = months.indexOf(month);
  const [open, setOpen] = useState(null);

  const spent = total[i];
  const earned = income[i];
  const avgSpent = fullAvg(total);
  const isCurrent = i === months.length - 1;
  const goals = goalsFor(month);
  const goalByKey = Object.fromEntries(goals.map((g) => [g.key, g]));
  const projOf = (u) => (isCurrent ? Math.round(projectUnit(u, model, month, noCarry)) : u.values[i]);
  const projectedTotal = isCurrent ? Math.round(projectTotal(model, month, noCarry)) : spent;
  const rows = list.filter((u) => u.values[i] > 0 || goalByKey[u.key] || (isCurrent && projOf(u) > 0))
    .sort((a, b) => projOf(b) - projOf(a));
  const ungrouped = list.filter((u) => !u.group).length;
  const [goalEdit, setGoalEdit] = useState(null);

  return (
    <>
      <MonthPicker months={allMonths} current={current} month={month} onChange={(m) => { setSel(m); setOpen(null); }} />

      <dl className="month-summary">
        <div><dt>הוצאות ב{monthLong(month)}</dt><dd>{ils(spent)}</dd></div>
        <div><dt>הכנסות ב{monthLong(month)}</dt><dd>{ils(earned)}</dd></div>
        <div><dt>{earned - spent >= 0 ? 'נשאר' : 'גירעון'}</dt><dd className={earned - spent >= 0 ? 'up' : 'down'}>{ils(Math.abs(earned - spent))}</dd></div>
        <div>
          <dt>{isCurrent ? 'צפי לסוף החודש' : 'מול הממוצע החודשי'}</dt>
          <dd className={isCurrent ? '' : spent > avgSpent ? 'down' : 'up'}>{isCurrent ? ils(projectedTotal) : pct(avgSpent ? spent / avgSpent - 1 : null, 0)}</dd>
        </div>
      </dl>

      {ungrouped > 0 && (
        <p className="hint">{ungrouped} קטגוריות עוד לא משויכות לקטגוריה עילית. <button className="link" onClick={onManage}>לשיוך</button></p>
      )}

      <MonthGoals goals={goals} month={month} mode={isCurrent ? 'current' : 'past'} onManage={onManage} onSetOverride={onSetOverride} />

      <h2 className="sec">לאן הלך הכסף ב{monthLong(month)}</h2>
      {isCurrent && <p className="goals-note">"צפוי" = מה שכבר יצא, או מה שיצא בחודש שעבר באותה קטגוריה אם הוא יותר — חוץ מקטגוריות משתנות כמו "אחר".</p>}
      {!rows.length && <p className="muted">אין הוצאות בחודש הזה.</p>}
      <ul className="month-cats">
        {rows.map((u) => {
          const v = u.values[i];
          const proj = projOf(u);
          const change = u.avg ? v / u.avg - 1 : null;
          const isOpen = open === u.key;
          const g = goalByKey[u.key];
          return (
            <li key={u.key} className={isOpen ? 'open' : ''}>
              <button className="mc-row" onClick={() => setOpen(isOpen ? null : u.key)} aria-expanded={isOpen}>
                <span className="unit-name"><i style={{ background: u.color }} />{u.name}</span>
                <span className="mc-bar"><i style={{ width: `${(v / Math.max(spent, 1)) * 100}%`, background: u.color }} /></span>
                <span className="num mc-amt">{ils(v)}</span>
                <span className={`num mc-chg${isCurrent && proj > v ? ' proj' : ''} ${isCurrent || change == null || Math.abs(change) <= 0.1 ? 'muted' : change > 0 ? 'down' : 'up'}`}>
                  {isCurrent ? (proj > v ? `צפוי ${ils(proj)}` : `${Math.round((v / Math.max(spent, 1)) * 100)}%`) : `${pct(change, 0)} מהממוצע`}
                </span>
              </button>
              <GoalLine goal={g} goalKey={u.key} name={u.name} month={month} mode={isCurrent ? 'current' : 'past'}
                editing={goalEdit === u.key} onEditing={(on) => setGoalEdit(on ? u.key : null)}
                onToggle={onToggleGoal} onSetOverride={onSetOverride} />
              {isOpen && <MonthUnit model={model} unit={u} i={i} month={month} onEdit={onEdit} goals={goals}
                isCurrent={isCurrent} noCarry={noCarry} goalEdit={goalEdit} setGoalEdit={setGoalEdit} onToggleGoal={onToggleGoal} onSetOverride={onSetOverride} />}
            </li>
          );
        })}
      </ul>
      <ManualList model={model} month={month} onEdit={onEdit} />
      <ExcludedList model={model} month={month} />
    </>
  );
}

/* ---------- יעד בתוך שורת קטגוריה ---------- */

function GoalLine({ goal: g, goalKey, name, month, mode, editing, onEditing, onToggle, onSetOverride, compact }) {
  const [val, setVal] = useState('');
  const open = () => { setVal(g && g.goal != null ? String(g.goal) : ''); onEditing(true); };
  const save = () => {
    if (!g) onToggle(goalKey, true);
    if (val !== '') onSetOverride(month, goalKey, Math.max(0, Math.round(+val)));
    onEditing(false);
  };
  if (editing) {
    return (
      <div className={`mc-goal editing${compact ? ' compact' : ''}`}>
        <span className="muted">יעד ל{name} ב{monthLong(month)}:</span>
        <input type="number" min="0" step="10" inputMode="numeric" value={val} autoFocus placeholder={g ? '' : 'ריק = אוטומטי'}
          onChange={(e) => setVal(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') save(); if (e.key === 'Escape') onEditing(false); }} aria-label={`יעד ל${name}`} />
        <button className="btn primary small" onClick={save}>{g ? 'שמירה' : 'הוספת יעד'}</button>
        {g?.source === 'manual' && <button className="link" onClick={() => { onSetOverride(month, goalKey, null); onEditing(false); }}>חזרה לאוטומטי</button>}
        {g && <button className="link danger-link" onClick={() => { onToggle(goalKey, false); onEditing(false); }}>הסרת היעד</button>}
        <button className="link" onClick={() => onEditing(false)}>ביטול</button>
      </div>
    );
  }
  if (!g) {
    return <div className={`mc-goal${compact ? ' compact' : ''}`}><button className="link add-goal" onClick={open}>+ יעד</button></div>;
  }
  if (g.goal == null) {
    return <div className={`mc-goal${compact ? ' compact' : ''}`}><span className="muted">יעד: אין עדיין 3 חודשים לחישוב</span><button className="link" onClick={open}>קביעה</button></div>;
  }
  const v = mode === 'current' ? g.projected : g.value;
  const over = v > g.goal;
  return (
    <div className={`mc-goal${compact ? ' compact' : ''}`}>
      <span className={`goal-pill ${over ? 'over' : 'ok'}`}>
        יעד {ils(g.goal)}
        {mode === 'current'
          ? (g.value > g.goal ? ` · חריגה של ${ils(g.value - g.goal)} כבר עכשיו`
            : over ? ` · נשארו ${ils(g.goal - g.value)}, צפויה חריגה של ${ils(v - g.goal)}`
            : ` · נשארו ${ils(g.goal - g.value)}`)
          : (over ? ` · חריגה של ${ils(v - g.goal)}` : ' · עמדתם ביעד')}
      </span>
      <span className="goal-meta">
        <span className={`goal-src ${g.source}`}>{g.source === 'manual' ? 'ידני' : 'אוטומטי'}</span>
        <button className="link goal-change" onClick={open}>שינוי</button>
      </span>
    </div>
  );
}

/* ---------- יעדים בחודש ---------- */

function MonthGoals({ goals, month, mode, onManage, onSetOverride }) {
  const [edit, setEdit] = useState(null);
  const [val, setVal] = useState('');
  if (!goals.length) {
    return (
      <p className="hint goals-empty">אפשר לעקוב אחרי יעד חודשי לכל קטגוריה. היעד מתעדכן לבד לפי 3 החודשים הקודמים. <button className="link" onClick={onManage}>לבחירת יעדים</button></p>
    );
  }
  const future = mode === 'future';
  const scored = goals.filter((g) => g.goal != null);
  const met = scored.filter((g) => g.value <= g.goal).length;
  const totalTop = goals.filter((g) => !g.nested && g.goal != null).reduce((t, g) => t + g.goal, 0);
  const save = (g) => { const v = val === '' ? null : Math.max(0, Math.round(+val)); onSetOverride(month, g.key, v); setEdit(null); };

  return (
    <div className="goals">
      <div className="goals-head">
        <h2 className="sec">יעדים ב{monthLong(month)}</h2>
        {future ? <span className="goals-score">סך היעדים: {ils(totalTop)}</span> : scored.length > 0 && (
          <span className={`goals-score ${met === scored.length ? 'up' : 'down'}`}>
            {mode === 'current' ? `עד כה: ${met} מתוך ${scored.length} בתוך היעד` : met === scored.length ? `עמדתם בכל ${scored.length} היעדים` : `עמדתם ב-${met} מתוך ${scored.length} יעדים`}
          </span>
        )}
      </div>
      <p className="goals-note">היעד של כל חודש הוא ממוצע ההוצאה ב-3 החודשים שלפניו. אפשר לשנות יעד לחודש מסוים בלחיצה על "שינוי".</p>
      <ul className="goal-list">
        {goals.map((g) => {
          const v = g.value;
          const has = g.goal != null;
          const projOver = has && mode === 'current' && g.projected > g.goal;
          const ratio = has && g.goal ? v / g.goal : 0;
          const over = has && v > g.goal;
          const near = has && !over && ratio >= 0.85;
          return (
            <li key={g.key} className={`${future ? 'future' : over ? 'over' : near ? 'near' : 'ok'}${g.nested ? ' nested' : ''}`}>
              <div className="goal-top">
                <span className="unit-name">{g.nested ? <span className="sub-mark" aria-hidden="true">↳</span> : <i style={{ background: g.color }} />}{g.name}{g.parent && !g.nested && <small className="muted"> · {g.parent}</small>}</span>
                <span className="num goal-amt">
                  {future ? <>{has ? ils(g.goal) : '—'} <small>צפי {ils(g.projected)}</small></> : <>{ils(v)} <small>{has ? `מתוך ${ils(g.goal)}` : ''}</small></>}
                </span>
              </div>
              {!future && has && <div className="goal-bar"><i style={{ width: `${Math.min(100, ratio * 100)}%` }} /></div>}
              <div className="goal-status">
                {!has ? <span className="muted">אין עדיין 3 חודשים קודמים לחישוב — אפשר לקבוע יעד ידנית</span>
                  : future ? null
                  : over ? <span className="down">חריגה של {ils(v - g.goal)}{mode === 'current' ? ' כבר עכשיו' : ''}</span>
                  : projOver ? <span className="warn-text">נשארו {ils(g.goal - v)} · צפוי {ils(g.projected)}, חריגה של {ils(g.projected - g.goal)}</span>
                  : <span className={near ? 'warn-text' : 'up'}>{mode === 'current' ? `נשארו ${ils(g.goal - v)} עד סוף החודש` : `עמדתם ביעד · נשארו ${ils(g.goal - v)}`}</span>}
                <span className={`goal-src ${g.source}`}>
                  {g.source === 'manual' ? 'יעד שקבעת לחודש הזה' : g.source === 'auto' ? 'אוטומטי · ממוצע 3 חודשים' : ''}
                </span>
                {edit === g.key ? (
                  <span className="goal-edit">
                    <input type="number" min="0" step="10" inputMode="numeric" value={val} autoFocus onChange={(e) => setVal(e.target.value)}
                      onKeyDown={(e) => { if (e.key === 'Enter') save(g); if (e.key === 'Escape') setEdit(null); }} aria-label={`יעד ל${g.name} ב${monthLong(month)}`} />
                    <button className="btn primary small" onClick={() => save(g)}>שמירה</button>
                    {g.source === 'manual' && <button className="link" onClick={() => { onSetOverride(month, g.key, null); setEdit(null); }}>חזרה לאוטומטי</button>}
                    <button className="link" onClick={() => setEdit(null)}>ביטול</button>
                  </span>
                ) : (
                  <button className="link goal-change" onClick={() => { setEdit(g.key); setVal(has ? String(g.goal) : ''); }}>שינוי</button>
                )}
              </div>
            </li>
          );
        })}
      </ul>
    </div>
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

function MonthUnit({ model, unit, i, month, onEdit, goals = [], isCurrent, noCarry, goalEdit, setGoalEdit, onToggleGoal, onSetOverride }) {
  const tx = model.tx.filter((t) => t.unit === unit.key && t.month === month).sort((a, b) => b.amount - a.amount);
  const subs = unit.cats.filter((c) => c.values[i] > 0).sort((a, b) => b.values[i] - a.values[i]);
  return (
    <div className="mc-detail">
      {unit.cats.length > 1 && (
        <ul className="mc-subs">
          {[...unit.cats].filter((c) => c.values[i] > 0 || goals.some((g) => g.key === 'c:' + c.name) || (isCurrent && carries(c.name, noCarry) && c.values[i - 1] > 0))
            .sort((a, b) => b.values[i] - a.values[i]).map((c) => {
            const key = 'c:' + c.name;
            const g = goals.find((x) => x.key === key);
            const proj = isCurrent && carries(c.name, noCarry) ? Math.max(c.values[i], c.values[i - 1] || 0) : c.values[i];
            return (
              <li key={c.name} className="mc-sub">
                <div className="mc-sub-top">
                  <span>{c.name}{!carries(c.name, noCarry) && <small className="muted"> · משתנה</small>}</span>
                  <span className="num">{ils(c.values[i])}{isCurrent && proj > c.values[i] ? <small className="muted"> · צפוי {ils(proj)}</small> : null}</span>
                </div>
                <GoalLine compact goal={g} goalKey={key} name={c.name} month={month} mode={isCurrent ? 'current' : 'past'}
                  editing={goalEdit === key} onEditing={(on) => setGoalEdit(on ? key : null)}
                  onToggle={onToggleGoal} onSetOverride={onSetOverride} />
              </li>
            );
          })}
        </ul>
      )}
      <ul className="tx-list">
        {tx.map((t) => <TxRow key={t.id} t={t} showCat={unit.cats.length > 1} onEdit={onEdit} />)}
      </ul>
    </div>
  );
}

/* ---------- ניהול קטגוריות ויעדים ---------- */

function GoalToggle({ on, amount, manual, onToggle, label }) {
  return (
    <label className={`goal-toggle${on ? ' on' : ''}`}>
      <input type="checkbox" checked={!!on} onChange={(e) => onToggle(e.target.checked)} aria-label={label} />
      <span>
        יעד
        {on && <small>{amount != null ? `החודש ${ils(amount)}${manual ? ' · ידני' : ''}` : 'יחושב כשיהיו נתונים'}</small>}
      </span>
    </label>
  );
}

function ManageGroups({ model, groups, onSave, names, budgets, overrides = {}, customCategories, noCarry = DEFAULT_NO_CARRY, onUpdate }) {
  const toggleVariable = (c, v) => onUpdate({ noCarry: v ? [...new Set([...noCarry, c])] : noCarry.filter((x) => x !== c) });
  const [name, setName] = useState('');
  const [newCat, setNewCat] = useState('');
  const [newCatGroup, setNewCatGroup] = useState('');
  const [delGroup, setDelGroup] = useState(null);
  const [openGroup, setOpenGroup] = useState(null);
  const catAvg = Object.fromEntries(model.list.flatMap((u) => (u.cats || []).map((c) => [c.name, c.avg])));
  const [delCat, setDelCat] = useState(null);
  const [mergeTo, setMergeTo] = useState('');
  const [msg, setMsg] = useState('');

  const groupOf = {};
  groups.forEach((g) => g.categories.forEach((c) => { groupOf[c] = g.id; }));
  const stats = Object.fromEntries(model.categories.map((c) => [c.name, c]));
  const allCats = [...new Set([...model.categories.map((c) => c.name), ...customCategories, ...groups.flatMap((g) => g.categories)])];
  allCats.sort((a, b) => (groupOf[a] ? 1 : 0) - (groupOf[b] ? 1 : 0) || (stats[b]?.total || 0) - (stats[a]?.total || 0) || a.localeCompare(b, 'he'));

  const setBudget = (key, on) => {
    const next = { ...budgets };
    if (on) next[key] = true; else delete next[key];
    onUpdate({ budgets: next });
  };
  // היעד של החודש הנוכחי לכל קטגוריה — ידני אם נקבע, אחרת ממוצע 3 החודשים הקודמים
  const cur = model.months[model.months.length - 1];
  const allKeys = Object.fromEntries([...groups.map((g) => ['g:' + g.id, true]), ...allCats.map((c) => ['c:' + c, true])]);
  const rowsAll = Object.fromEntries(goalRows(model, allKeys, groups).map((r) => [r.key, r]));
  const curGoal = (key) => (overrides[cur]?.[key] != null ? +overrides[cur][key] : rowsAll[key] ? autoGoal(rowsAll[key], model.months, cur) : null);
  const isManual = (key) => overrides[cur]?.[key] != null;
  const on = (key) => budgets[key] === true || +budgets[key] > 0;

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

  const totalGoals = groups.filter((g) => on('g:' + g.id)).reduce((t, g) => t + (curGoal('g:' + g.id) || 0), 0)
    + allCats.filter((c) => !groupOf[c] && on('c:' + c)).reduce((t, c) => t + (curGoal('c:' + c) || 0), 0);

  return (
    <div className="manage">
      <div className="panel">
        <h2>קטגוריות עיליות</h2>
        <p className="muted">קטגוריה עילית מאגדת כמה קטגוריות, למשל "אוכל" שכוללת סופר, מסעדות ומשלוחים. מסמנים "יעד" כדי לעקוב: היעד של כל חודש הוא ממוצע 3 החודשים הקודמים, ואפשר לשנות אותו לחודש מסוים במסך החודש.</p>
        <ul className="group-list">
          {groups.map((g, i) => (
            <li key={g.id}>
              <i style={{ background: PALETTE[i % PALETTE.length] }} />
              <input defaultValue={g.name} onBlur={(e) => renameGroup(g.id, e.target.value)} aria-label="שם הקטגוריה העילית" />
              <GoalToggle on={on('g:' + g.id)} amount={curGoal('g:' + g.id)} manual={isManual('g:' + g.id)} onToggle={(v) => setBudget('g:' + g.id, v)} label={`מעקב יעד ל${g.name}`} />
              {delGroup === g.id ? (
                <span className="inline-confirm">
                  <button className="btn ghost danger small" onClick={() => removeGroup(g)}>כן, למחוק</button>
                  <button className="link" onClick={() => setDelGroup(null)}>ביטול</button>
                </span>
              ) : (
                <button className="link danger-link" onClick={() => setDelGroup(g.id)}>מחיקה</button>
              )}
              <span className="muted group-count">
                {delGroup === g.id ? `${g.categories.length} קטגוריות — הן יחזרו להיות בלי קבוצה` : (
                  <button className="link sub-toggle" onClick={() => setOpenGroup(openGroup === g.id ? null : g.id)} aria-expanded={openGroup === g.id}>
                    {g.categories.length} תתי-קטגוריות{(() => { const n = g.categories.filter((c) => on('c:' + c)).length; return n ? ` · ${n} עם יעד` : ''; })()} · {openGroup === g.id ? 'סגירה' : 'יעדים לתתי-קטגוריות'}
                  </button>
                )}
              </span>
              {openGroup === g.id && (
                <div className="sub-goals">
                  {!g.categories.length && <p className="muted">אין עדיין תתי-קטגוריות. משייכים אותן ברשימת הקטגוריות למטה.</p>}
                  {g.categories.map((c) => (
                    <div key={c} className="sub-goal-row">
                      <span>{c}<small className="muted">{catAvg[c] ? ` · ממוצע ${ils(catAvg[c])} לחודש` : ''}</small></span>
                      <GoalToggle on={on('c:' + c)} amount={curGoal('c:' + c)} manual={isManual('c:' + c)} onToggle={(v) => setBudget('c:' + c, v)} label={`מעקב יעד ל${c}`} />
                    </div>
                  ))}
                  {(() => {
                    const sum = g.categories.filter((c) => on('c:' + c)).reduce((t, c) => t + (curGoal('c:' + c) || 0), 0);
                    const top = on('g:' + g.id) ? curGoal('g:' + g.id) || 0 : 0;
                    if (!sum) return null;
                    return <p className={`hint${top && sum > top ? ' warn-text' : ''}`}>סך יעדי תתי-הקטגוריות: {ils(sum)}{top ? (sum > top ? ` — יותר מהיעד של ${g.name} (${ils(top)})` : ` מתוך ${ils(top)}`) : ''}</p>;
                  })()}
                </div>
              )}
            </li>
          ))}
        </ul>
        <form className="row" onSubmit={addGroup}>
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder="שם, למשל: אוכל" />
          <button className="btn primary">הוספה</button>
        </form>
        {totalGoals > 0 && <p className="hint">סך היעדים לחודש הנוכחי: <strong>{ils(totalGoals)}</strong></p>}
      </div>

      <div className="panel">
        <h2>קטגוריות</h2>
        <p className="muted">משנים שם בלחיצה עליו. מסמנים "יעד" כדי לעקוב אחרי קטגוריה. יעד לתת-קטגוריה הוא בנוסף ליעד של הקטגוריה העילית שלה, למשל "וולט" בתוך "אוכל".</p>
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
                  <GoalToggle on={on('c:' + c)} amount={curGoal('c:' + c)} manual={isManual('c:' + c)} onToggle={(v) => setBudget('c:' + c, v)} label={`מעקב יעד ל${c}`} />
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
