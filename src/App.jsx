import { Component, useEffect, useMemo, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut } from 'firebase/auth';
import { auth, googleProvider, firebaseReady } from './firebase';
import { loadOrCreateFamily, useLiveData, useDemoData, loadRiseup } from './data';
import { demoTransactions } from './demoExpenses';
import Expenses from './Expenses';
import Dashboards from './Dashboards';
import Plans, { PlansProvider } from './Plans';
import Insurance, { syncRecurring } from './Insurance';
import { useExpenseData } from './expenseData';
import { buildModel } from './expenseCalc';
import Login from './Login';
import Investments from './Investments';
import FundDetail from './FundDetail';
import FundForm from './FundForm';
import Family from './Family';

// אם משהו נשבר בתצוגה — מציגים מה קרה במקום מסך ריק
class ErrorBoundary extends Component {
  constructor(p) { super(p); this.state = { err: null }; }
  static getDerivedStateFromError(err) { return { err }; }
  render() {
    if (!this.state.err) return this.props.children;
    return (
      <main className="loading stuck">
        <span className="wordmark small">המאזן</span>
        <p className="err">משהו השתבש בתצוגה: {String(this.state.err?.message || this.state.err)}</p>
        <div className="row">
          <button className="btn primary" onClick={() => location.reload()}>טעינה מחדש</button>
          <button className="btn ghost" onClick={() => { this.setState({ err: null }); this.props.onLogout?.(); }}>התנתקות</button>
        </div>
      </main>
    );
  }
}

const withTimeout = (p, ms, msg) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error(msg)), ms))]);

export default function App() {
  return <ErrorBoundary onLogout={() => auth && signOut(auth)}><AppInner /></ErrorBoundary>;
}

function AppInner() {
  const [user, setUser] = useState(undefined);
  const [familyId, setFamilyId] = useState(null);
  const [demo, setDemo] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!firebaseReady) { setUser(null); return; }
    return onAuthStateChanged(auth, async (u) => {
      setUser(u);
      setFamilyId(null);
      if (u) {
        try { setFamilyId(await withTimeout(loadOrCreateFamily(u), 20000, 'החיבור ל-Firebase לא הגיב תוך 20 שניות.')); }
        catch (e) { setError('לא הצלחנו לטעון את המשפחה: ' + (e.code ? `${e.code} — ` : '') + e.message); }
      }
    });
  }, []);

  const google = async () => {
    setBusy(true); setError('');
    try { await signInWithPopup(auth, googleProvider); }
    catch (e) { if (e.code !== 'auth/popup-closed-by-user') setError('הכניסה עם Google נכשלה: ' + e.message); }
    setBusy(false);
  };

  if (demo) return <DemoShell onLogout={() => setDemo(false)} />;
  if (user === undefined) return <Loading stage="בודקים התחברות…" />;
  if (!user) return <Login onGoogle={google} onDemo={() => setDemo(true)} error={error} busy={busy} firebaseReady={firebaseReady} />;
  if (!familyId) return error ? <Login onGoogle={google} onDemo={() => setDemo(true)} error={error} firebaseReady /> : <Loading stage="טוענים את המשפחה…" onLogout={() => signOut(auth)} />;
  return <LiveShell familyId={familyId} user={user} onLogout={() => signOut(auth)} onDemo={() => setDemo(true)} />;
}

// מסך טעינה. אם זה לוקח יותר מדי — מראים איפה זה נתקע ומה אפשר לעשות
function Loading({ stage, onLogout }) {
  const [slow, setSlow] = useState(false);
  useEffect(() => { const t = setTimeout(() => setSlow(true), 10000); return () => clearTimeout(t); }, []);
  return (
    <main className={`loading${slow ? ' stuck' : ''}`}>
      <span className="wordmark small">המאזן</span>
      {slow && (
        <>
          <p className="hint">זה לוקח יותר מהרגיל. שלב: {stage || 'טעינה'}</p>
          <div className="row">
            <button className="btn primary" onClick={() => location.reload()}>טעינה מחדש</button>
            {onLogout && <button className="btn ghost" onClick={onLogout}>התנתקות</button>}
          </div>
        </>
      )}
    </main>
  );
}

function LiveShell({ familyId, user, onLogout, onDemo }) {
  const data = useLiveData(familyId);
  if (data.error) {
    return (
      <main className="loading stuck">
        <span className="wordmark small">המאזן</span>
        <p className="err">לא הצלחנו לטעון את הנתונים: {data.error}</p>
        <div className="row">
          <button className="btn primary" onClick={() => location.reload()}>טעינה מחדש</button>
          <button className="btn ghost" onClick={onLogout}>התנתקות</button>
        </div>
      </main>
    );
  }
  if (!data.family || !data.funds) return <Loading stage={!data.family ? 'טוענים את פרטי המשפחה…' : 'טוענים את החסכונות…'} onLogout={onLogout} />;
  return <Shell {...data} user={user} onLogout={onLogout} onDemo={onDemo} />;
}

function DemoShell({ onLogout }) {
  const data = useDemoData();
  return <Shell {...data} demo user={{ displayName: 'אורח', email: 'noa@example.com' }} onLogout={onLogout} />;
}

function Shell({ family, funds, manual = [], plans = [], api, user, demo, onLogout, onDemo }) {
  const [tab, setTab] = useState('invest');
  const [openId, setOpenId] = useState(null);
  const [adding, setAdding] = useState(false);
  const open = funds.find((f) => f.id === openId);
  const loader = useMemo(() => (demo ? demoLoader : (m, force) => loadRiseup(m, force, family.id)), [demo, family.id]);
  const exp = useExpenseData(loader, tab === 'expenses' || tab === 'dash', `${family.riseupConnected ? 1 : 0}-${family.riseupAt || ''}`);
  const groups = family.expenseGroups;
  // עסקאות ידניות מצטרפות לעסקאות מ-RiseUp; אם RiseUp נכשל, עדיין מציגים את הידניות
  const model = useMemo(() => {
    const base = exp.txs ?? (exp.error ? [] : null);
    if (!base) return null;
    const own = manual.map((x) => ({
      id: 'm:' + x.id, docId: x.id, manual: true, date: x.date, month: x.date.slice(0, 7),
      business: x.business || '', amount: +x.amount || 0, income: !!x.income, category: x.category || 'אחר',
      fixed: false, excluded: false,
    }));
    return buildModel([...base, ...own], groups || [], exp.months, family.categoryNames || {});
  }, [exp.txs, exp.error, manual, groups, exp.months, family.categoryNames]);

  const go = (t) => { setTab(t); setOpenId(null); };

  return (
    <PlansProvider plans={plans} api={api}>
    <div className="app">
      {demo && <div className="demo-banner">אתר הדגמה עם נתונים לדוגמה — שינויים לא נשמרים</div>}
      <header className="top">
        <span className="wordmark small">המאזן</span>
        <nav className="tabs">
          <button className={tab === 'invest' ? 'on' : ''} onClick={() => go('invest')}>חסכונות</button>
          <button className={tab === 'expenses' ? 'on' : ''} onClick={() => go('expenses')}>הוצאות</button>
          <button className={tab === 'dash' ? 'on' : ''} onClick={() => go('dash')}>דשבורדים</button>
          <button className={tab === 'plans' ? 'on' : ''} onClick={() => go('plans')}>תוכניות</button>
          <button className={tab === 'ins' ? 'on' : ''} onClick={() => go('ins')}>ביטוחים</button>
          <button className={tab === 'family' ? 'on' : ''} onClick={() => go('family')}>משפחה</button>
        </nav>
        <div className="me">
          <span className="fam-name">{family.name}</span>
          {!demo && onDemo && <button className="link" onClick={onDemo}>צפייה בהדגמה</button>}
          <button className="link" onClick={onLogout}>{demo ? 'יציאה מההדגמה' : 'התנתקות'}</button>
        </div>
      </header>

      <main className="content">
        {tab === 'invest' && (open
          ? <FundDetail fund={open} family={family} api={api} onBack={() => setOpenId(null)} />
          : <Investments funds={funds} family={family} api={api} onOpen={setOpenId} onAdd={() => setAdding(true)} />)}
        {tab === 'expenses' && <Expenses exp={exp} model={model} api={api} groups={groups || []} onSaveGroups={(g) => api.updateFamily({ expenseGroups: g })}
          categoryNames={family.categoryNames || {}} budgets={family.budgets || {}} budgetOverrides={family.budgetOverrides || {}} customCategories={family.customCategories || []} noCarry={family.noCarry}
          onUpdate={(patch) => api.updateFamily(JSON.parse(JSON.stringify(patch)))}
          recurring={family.recurring || []} onSaveRecurring={(r) => api.updateFamily({ recurring: r })} />}
        {tab === 'dash' && <Dashboards exp={exp} model={model} overrides={family.budgetOverrides || {}} noCarry={family.noCarry} />}
        {tab === 'plans' && <Plans plans={plans} api={api} />}
        {tab === 'ins' && <Insurance items={family.insurance || []} owners={family.owners || []} onSave={(list) => api.updateFamily(JSON.parse(JSON.stringify({ insurance: list, recurring: syncRecurring(list, family.recurring || []) })))} />}
        {tab === 'family' && <Family family={family} api={api} myEmail={user.email?.toLowerCase()} demo={demo} />}
      </main>

      {adding && <FundForm owners={family.owners || []} onClose={() => setAdding(false)} onSave={api.addFund} />}
    </div>
    </PlansProvider>
  );
}

const demoLoader = async (months) => demoTransactions(months);
