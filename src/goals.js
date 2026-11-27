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
export function goalsForMonth(rows, model, overrides = {}, month) {
  const idx = model.months.indexOf(month);
  const manual = overrides[month] || {};
  return rows.map((r) => {
    const hasManual = manual[r.key] != null;
    const goal = hasManual ? +manual[r.key] : autoGoal(r, model.months, month);
    return { ...r, goal, source: hasManual ? 'manual' : goal == null ? 'none' : 'auto', value: idx >= 0 ? r.values[idx] : 0 };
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
