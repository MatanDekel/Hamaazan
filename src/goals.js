import { PALETTE } from './expenseCalc';

/*
  יעדים חודשיים להוצאות.
  budgets:   { 'g:<groupId>': true } לקטגוריה עילית, { 'c:<שם קטגוריה>': true } לקטגוריה — אילו יעדים עוקבים אחריהם.
             (ערך מספרי ישן נחשב גם הוא "פעיל".)
  overrides: { 'yyyy-mm': { '<key>': סכום } } — יעד שנקבע ידנית לחודש מסוים.
  היעד של כל חודש = ממוצע ההוצאה ב-3 החודשים שלפניו, אלא אם נקבע לחודש הזה יעד ידני.
*/

const round10 = (n) => Math.round(n / 10) * 10;
const isOn = (v) => v === true || +v > 0;

export function goalRows(model, budgets = {}, groups = []) {
  const zero = () => model.months.map(() => 0);
  const rows = [];
  Object.entries(budgets).forEach(([key, v]) => {
    if (!isOn(v)) return;
    if (key.startsWith('g:')) {
      const g = groups.find((x) => 'g:' + x.id === key);
      if (!g) return;
      const u = model.list.find((x) => x.key === key);
      rows.push({ key, name: g.name, values: u ? u.values : zero(), color: u?.color || PALETTE[0], isGroup: true });
    } else {
      const name = key.slice(2);
      let values = null, color = null, parent = null, parentKey = null;
      for (const u of model.list) {
        if (u.key === key) { values = u.values; color = u.color; break; }
        const c = (u.cats || []).find((x) => x.name === name);
        if (c) { values = c.values; color = u.color; if (u.group) { parent = u.name; parentKey = u.key; } break; }
      }
      if (!parentKey) {
        const g = groups.find((x) => x.categories.includes(name));
        if (g) { parent = g.name; parentKey = 'g:' + g.id; }
      }
      rows.push({ key, name, values: values || zero(), color: color || PALETTE[3], parent, parentKey });
    }
  });
  const tops = rows.filter((r) => r.isGroup).sort((a, b) => a.name.localeCompare(b.name, 'he'));
  const out = [];
  tops.forEach((t) => {
    out.push(t);
    rows.filter((r) => !r.isGroup && r.parentKey === t.key).forEach((r) => out.push({ ...r, nested: true }));
  });
  rows.filter((r) => !r.isGroup && !out.some((o) => o.key === r.key)).forEach((r) => out.push(r));
  return out;
}

// ממוצע 3 החודשים שלפני month. לחודש עתידי — 3 החודשים המלאים האחרונים.
export function autoGoal(row, months, month) {
  const lastFull = months.length - 2; // האחרון הוא החודש הנוכחי, עוד לא מלא
  let end = months.indexOf(month) - 1;
  if (months.indexOf(month) === -1) end = month > months[months.length - 1] ? lastFull : -1;
  if (end > lastFull) end = lastFull;
  const prev = [];
  for (let i = end; i >= 0 && prev.length < 3; i--) prev.push(row.values[i]);
  if (!prev.length) return null;
  return round10(prev.reduce((a, b) => a + b, 0) / prev.length);
}

// היעדים של חודש מסוים, עם ההוצאה בפועל ומקור היעד
export function goalsForMonth(rows, model, overrides = {}, month, noCarry) {
  const idx = model.months.indexOf(month);
  const manual = overrides[month] || {};
  return rows.map((r) => {
    const hasManual = manual[r.key] != null;
    const goal = hasManual ? +manual[r.key] : autoGoal(r, model.months, month);
    return {
      ...r, goal, source: hasManual ? 'manual' : goal == null ? 'none' : 'auto',
      value: idx >= 0 ? r.values[idx] : 0,
      projected: Math.round(projectRow(r, model, month, noCarry)),
    };
  });
}

export function setOverride(overrides = {}, month, key, amount) {
  const next = { ...overrides, [month]: { ...(overrides[month] || {}) } };
  if (amount == null) delete next[month][key]; else next[month][key] = amount;
  if (!Object.keys(next[month]).length) delete next[month];
  return next;
}

// מעביר מפתחות יעד כששם קטגוריה משתנה או מתמזגת לאחרת
export function moveBudget(budgets = {}, from, to) {
  const next = { ...budgets };
  const a = 'c:' + from, b = 'c:' + to;
  if (next[a] != null) {
    if (next[b] == null) next[b] = next[a];
    delete next[a];
  }
  return next;
}
export function moveOverrides(overrides = {}, from, to) {
  const out = {};
  Object.entries(overrides).forEach(([m, o]) => {
    const n = { ...o };
    if (n['c:' + from] != null) { if (n['c:' + to] == null) n['c:' + to] = n['c:' + from]; delete n['c:' + from]; }
    out[m] = n;
  });
  return out;
}

/*
  צפי: הוצאות שהיו בחודש הקודם באותה קטגוריה צפויות לחזור גם החודש,
  חוץ מקטגוריות משתנות (ברירת מחדל: "אחר", "משתנות").
  - החודש הנוכחי: מה שכבר יצא, או סכום החודש הקודם אם הוא גבוה יותר.
  - חודש עתידי: סכום החודש המלא האחרון; בקטגוריה משתנה — ממוצע 3 החודשים המלאים האחרונים.
  - חודש שעבר: מה שיצא בפועל.
*/
export const DEFAULT_NO_CARRY = ['אחר', 'משתנות', 'הוצאות משתנות'];
export const carries = (name, noCarry = DEFAULT_NO_CARRY) => !noCarry.includes(name);

function catProjection(name, values, months, month, noCarry) {
  const cur = months.length - 1, lastFull = months.length - 2;
  const idx = months.indexOf(month);
  const carry = carries(name, noCarry);
  if (idx === cur) {
    const spent = values[cur] || 0, prev = values[cur - 1] || 0;
    return carry ? Math.max(spent, prev) : spent;
  }
  if (idx === -1 && month > months[cur]) {
    if (carry) return values[lastFull] || 0;
    const p = []; for (let i = lastFull; i >= 0 && p.length < 3; i--) p.push(values[i] || 0);
    return p.length ? p.reduce((a, b) => a + b, 0) / p.length : 0;
  }
  return idx >= 0 ? values[idx] || 0 : 0;
}

// צפי לקטגוריה עילית (סכום תתי-הקטגוריות) או לקטגוריה
export function projectUnit(unit, model, month, noCarry) {
  const cats = unit.cats && unit.cats.length ? unit.cats : [{ name: unit.name, values: unit.values }];
  return cats.reduce((t, c) => t + catProjection(c.name, c.values, model.months, month, noCarry), 0);
}

export function projectRow(row, model, month, noCarry) {
  if (row.isGroup) {
    const u = model.list.find((x) => x.key === row.key);
    return u ? projectUnit(u, model, month, noCarry) : 0;
  }
  return catProjection(row.name, row.values, model.months, month, noCarry);
}

export function projectTotal(model, month, noCarry) {
  return model.list.reduce((t, u) => t + projectUnit(u, model, month, noCarry), 0);
}

/*
  "צפוי לצאת" = היעד. מספר אחד לכל קטגוריה בכל חודש:
  - אם עדכנת ידנית לחודש הזה — מה שעדכנת;
  - אחרת: כמה שיצא בקטגוריה בחודש שלפניו;
  - בקטגוריות משתנות ("אחר", "משתנות") — אין צפוי אוטומטי, רק אם עדכנת ידנית.
  לחודש עתידי, "החודש שלפניו" הוא החודש הנוכחי — או החודש המלא האחרון אם יצא בו יותר.
  קטגוריה עילית: סכום תתי-הקטגוריות.
*/
export function monthPlan(model, month, overrides = {}, noCarry = DEFAULT_NO_CARRY, dueItems = [], groups = []) {
  const { months } = model;
  const cur = months.length - 1, lastFull = months.length - 2;
  const idx = months.indexOf(month);
  const future = idx === -1 && month > months[cur];
  const manual = overrides[month] || {};
  // הוצאות עתידיות ששויכו לקטגוריה נכנסות לצפוי של אותה קטגוריה בחודש שבו הן יורדות
  const dueBy = {};
  if (future || idx === cur) dueItems.filter((d) => d.category).forEach((d) => { (dueBy[d.category] ||= []).push(d); });
  const prevIndex = (values) => {
    if (future) return (values[cur] || 0) >= (values[lastFull] || 0) ? cur : lastFull;
    return idx > 0 ? idx - 1 : -1;
  };
  // קטגוריה שיש לה הוצאה עתידית אבל אין לה עדיין עסקאות
  const zero = model.months.map(() => 0);
  const known = new Set(model.list.flatMap((u) => (u.cats && u.cats.length ? u.cats.map((c) => c.name) : [u.name])));
  const list = model.list.map((u) => ({ ...u }));
  Object.keys(dueBy).filter((c) => !known.has(c)).forEach((c) => {
    const g = groups.find((x) => x.categories.includes(c));
    const gu = g && list.find((u) => u.key === 'g:' + g.id);
    if (gu) gu.cats = [...(gu.cats || []), { name: c, values: zero }];
    else list.push({ key: 'c:' + c, name: c, values: zero, cats: [{ name: c, values: zero }], color: '#cdb39b' });
  });
  const units = list.map((u) => {
    const raw = u.cats && u.cats.length ? u.cats : [{ name: u.name, values: u.values }];
    const cats = raw.map((c) => {
      const key = 'c:' + c.name;
      const carry = carries(c.name, noCarry);
      const pi = prevIndex(c.values);
      const prev = pi >= 0 ? Math.round(c.values[pi] || 0) : null;
      const isManual = manual[key] != null;
      const base = isManual ? +manual[key] : carry && prev ? prev : null;
      const dues = dueBy[c.name] || [];
      const due = dues.reduce((t, d) => t + (+d.amount || 0), 0);
      const goal = base == null && !due ? null : (base || 0) + due;
      const spent = idx >= 0 ? c.values[idx] || 0 : 0;
      return { name: c.name, key, carry, prev, prevMonth: pi >= 0 ? months[pi] : null, goal, base, due, dues, isManual, spent };
    });
    const withGoal = cats.filter((c) => c.goal != null);
    const goal = withGoal.length ? withGoal.reduce((t, c) => t + c.goal, 0) : null;
    const spent = cats.reduce((t, c) => t + c.spent, 0);
    // צפי לסוף החודש: בכל קטגוריה — מה שכבר יצא, או הצפוי אם הוא יותר
    const projected = cats.reduce((t, c) => t + Math.max(c.spent, c.goal ?? 0), 0);
    return { u, key: u.key, name: u.name, color: u.color, group: u.group, cats, goal, spent, projected,
      prev: cats.reduce((t, c) => t + (c.prev || 0), 0) };
  });
  return {
    units,
    spent: units.reduce((t, x) => t + x.spent, 0),
    goal: units.reduce((t, x) => t + (x.goal || 0), 0),
    projected: units.reduce((t, x) => t + x.projected, 0),
    future, current: idx === cur,
  };
}
