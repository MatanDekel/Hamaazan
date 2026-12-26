import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { monthsBack } from './expenseCalc';

// טעינת העסקאות משותפת ללשונית ההוצאות וללשונית הדשבורדים
// connectionKey משתנה כשמחברים/מנתקים RiseUp — ואז הנתונים נטענים מחדש
export function useExpenseData(loadTransactions, enabled, connectionKey = '') {
  const [range, setRange] = useState(12);
  const [txs, setTxs] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [notConnected, setNotConnected] = useState(false);
  const loadedFor = useRef('');
  const months = useMemo(() => monthsBack(range), [range]);

  const load = useCallback(async (force) => {
    setLoading(true); setError('');
    try {
      const r = await loadTransactions(months, force);
      setTxs(r);
      setNotConnected(!!r.notConnected);
      loadedFor.current = months.join() + '|' + connectionKey;
    } catch (e) { setError(e.message); }
    setLoading(false);
  }, [months, loadTransactions, connectionKey]);

  useEffect(() => {
    if (enabled && loadedFor.current !== months.join() + '|' + connectionKey) load(false);
  }, [enabled, months, load, connectionKey]);

  return { range, setRange, months, txs, error, loading, notConnected, reload: () => load(true) };
}
