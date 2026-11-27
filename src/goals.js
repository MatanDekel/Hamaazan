import { PALETTE } from './expenseCalc';

/*
  יעדים חודשיים להוצאות.
  budgets: { 'g:<groupId>': סכום } לקטגוריה עילית, { 'c:<שם קטגוריה>': סכום } לקטגוריה.
  מחזיר שורה לכל יעד, עם ההוצאה בפועל בכל חודש בטווח.
*/
export function goalRows(model, budgets = {}, groups = []) {
  const zero = () => model.months.map(() => 0);
  const rows = [];
  Object.entries(budgets).forEach(([key, goal]) => {
    if (!(+goal > 0)) return;
    if (key.startsWith('g:')) {
      const g = groups.find((x) => 'g:' + x.id === key);
      if (!g) return;
      const u = model.list.find((x) => x.key === key);
      rows.push({ key, name: g.name, goal: +goal, values: u ? u.values : zero(), color: u?.color || PALETTE[0], isGroup: true });
    } else {
      const name = key.slice(2);
      let values = null, color = null, parent = null, parentKey = null;
      for (const u of model.list) {
        if (u.key === key) { values = u.values; color = u.color; break; }
        const c = (u.cats || []).find((x) => x.name === name);
        if (c) { values = c.values; color = u.color; if (u.group) { parent = u.name; parentKey = u.key; } break; }
      }
      // תת-קטגוריה בלי עסקאות בטווח: מוצאים את הקטגוריה העילית לפי השיוך
      if (!parentKey) {
        const g = groups.find((x) => x.categories.includes(name));
        if (g) { parent = g.name; parentKey = 'g:' + g.id; }
      }
      rows.push({ key, name, goal: +goal, values: values || zero(), color: color || PALETTE[3], parent, parentKey });
    }
  });
  // סדר: קטגוריה עילית ומיד אחריה היעדים של תתי-הקטגוריות שלה
  const tops = rows.filter((r) => r.isGroup).sort((a, b) => b.goal - a.goal);
  const subsOf = (k) => rows.filter((r) => !r.isGroup && r.parentKey === k).sort((a, b) => b.goal - a.goal);
  const out = [];
  tops.forEach((t) => { out.push(t); subsOf(t.key).forEach((r) => out.push({ ...r, nested: true })); });
  rows.filter((r) => !r.isGroup && !out.some((o) => o.key === r.key)).sort((a, b) => b.goal - a.goal).forEach((r) => out.push(r));
  return out;
}

// מעביר מפתחות יעד כששם קטגוריה משתנה או כשקטגוריה מתמזגת לאחרת
export function moveBudget(budgets = {}, from, to) {
  const next = { ...budgets };
  const a = 'c:' + from, b = 'c:' + to;
  if (next[a] != null) {
    if (next[b] == null) next[b] = next[a];
    delete next[a];
  }
  return next;
}
