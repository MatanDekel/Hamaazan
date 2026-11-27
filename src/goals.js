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
      let values = null, color = null, parent = null;
      for (const u of model.list) {
        if (u.key === key) { values = u.values; color = u.color; break; }
        const c = (u.cats || []).find((x) => x.name === name);
        if (c) { values = c.values; color = u.color; parent = u.name; break; }
      }
      rows.push({ key, name, goal: +goal, values: values || zero(), color: color || PALETTE[3], parent });
    }
  });
  return rows.sort((a, b) => (b.isGroup ? 1 : 0) - (a.isGroup ? 1 : 0) || b.goal - a.goal);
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
