import { useState, useEffect, useMemo } from 'react';
import { Download, CreditCard, TrendingUp, Calendar as CalendarIcon, Search, Filter, AlertTriangle } from 'lucide-react';

interface PaymentItem {
  id: number;
  provider: string;
  reference: string;
  amountCents: number;
  method: string;
  overpaid?: boolean;
  paidAt: string;
  clientName: string;
  clientPublicId: string;
}

interface MonthBucket {
  key: string;
  label: string;
  amountCents: number;
  count: number;
}

interface MoneyDashboardData {
  totals: {
    todayCents: number;
    weekCents: number;
    monthCents: number;
    ethMonthCents?: number;
    totalCents: number;
    count: number;
  };
  providerBreakdown: Record<string, { totalCents: number; count: number }>;
  monthlySeries?: { gregorian: MonthBucket[]; ethiopian: MonthBucket[] };
  dailySeries: Array<{ date: string; amountEtb: number; count: number }>;
  payments: PaymentItem[];
}

const TZ = 'Africa/Addis_Ababa';
const PROVIDERS: Record<string, string> = {
  telebirr: 'Telebirr',
  cbe: 'CBE Mobile',
  cbebirr: 'CBE Birr',
  dashen: 'Dashen Bank',
  abyssinia: 'Bank of Abyssinia',
};

const etb = (cents: number) =>
  `ETB ${(cents / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

const csvCell = (v: string | number) => {
  const s = String(v);
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

const card: React.CSSProperties = {
  background: 'var(--card)',
  border: '1px solid var(--line)',
  borderRadius: '12px',
};

export default function MoneyPage() {
  const [data, setData] = useState<MoneyDashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [search, setSearch] = useState('');
  const [providerFilter, setProviderFilter] = useState('all');
  const [useEthiopianDate, setUseEthiopianDate] = useState(false);

  useEffect(() => {
    fetch('/api/admin/money/dashboard')
      .then(r => {
        if (!r.ok) throw new Error(String(r.status));
        return r.json();
      })
      .then(d => setData(d))
      .catch(() => setLoadError(true))
      .finally(() => setLoading(false));
  }, []);

  const formatDate = (dateStr?: string | null) => {
    if (!dateStr) return '—';
    const d = new Date(dateStr);
    if (isNaN(d.getTime())) return '—';
    if (useEthiopianDate) {
      return new Intl.DateTimeFormat('en-u-ca-ethiopic', { timeZone: TZ, day: 'numeric', month: 'short', year: 'numeric' })
        .format(d)
        .replace(/\s*ERA\d+/g, '');
    }
    return d.toLocaleDateString('en-US', { timeZone: TZ, month: 'short', day: 'numeric', year: 'numeric' });
  };

  const handleExportCSV = () => {
    if (!data || !data.payments.length) return;
    const headers = ['Date (Addis)', 'Client ID', 'Client', 'Provider', 'Reference', 'Amount (ETB)', 'Method', 'Overpaid'];
    const rows = data.payments.map(p => [
      p.paidAt ? new Date(p.paidAt).toLocaleDateString('en-CA', { timeZone: TZ }) : '',
      p.clientPublicId,
      p.clientName,
      p.provider,
      p.reference,
      (p.amountCents / 100).toFixed(2),
      p.method,
      p.overpaid ? 'yes' : '',
    ]);
    const csv = [headers, ...rows].map(r => r.map(csvCell).join(',')).join('\r\n');
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = `scheduling_fees_${new Date().toLocaleDateString('en-CA', { timeZone: TZ })}.csv`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const filteredPayments = useMemo(() => {
    const query = search.trim().toLowerCase();
    return (data?.payments || []).filter(p => {
      const matchesProvider = providerFilter === 'all' || p.provider.toLowerCase() === providerFilter;
      const matchesSearch =
        !query ||
        p.clientName.toLowerCase().includes(query) ||
        p.clientPublicId.toLowerCase().includes(query) ||
        p.reference.toLowerCase().includes(query);
      return matchesProvider && matchesSearch;
    });
  }, [data, search, providerFilter]);

  const months = (useEthiopianDate ? data?.monthlySeries?.ethiopian : data?.monthlySeries?.gregorian) || [];
  const recentMonths = months.slice(-12);
  const maxMonth = Math.max(1, ...recentMonths.map(m => m.amountCents));
  const maxDailyEtb = Math.max(1, ...(data?.dailySeries.map(d => d.amountEtb) || [1]));
  const monthCents = useEthiopianDate ? data?.totals.ethMonthCents ?? 0 : data?.totals.monthCents ?? 0;
  const currentMonthLabel = useEthiopianDate
    ? new Intl.DateTimeFormat('en-u-ca-ethiopic', { timeZone: TZ, month: 'long' }).format(new Date())
    : new Date().toLocaleDateString('en-US', { timeZone: TZ, month: 'long' });

  const kpis = [
    { label: 'Today', value: data?.totals.todayCents ?? 0, note: 'Verified fees today' },
    { label: 'Last 7 days', value: data?.totals.weekCents ?? 0, note: 'Rolling week' },
    { label: currentMonthLabel, value: monthCents, note: useEthiopianDate ? 'This Ethiopian month' : 'This month' },
    { label: 'All time', value: data?.totals.totalCents ?? 0, note: `${data?.totals.count ?? 0} scheduling fees` },
  ];

  return (
    <div style={{ padding: '1.5rem', maxWidth: '1050px', margin: '0 auto' }}>
      <header style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '1.5rem', flexWrap: 'wrap', gap: '12px' }}>
        <div>
          <h1 style={{ fontSize: '24px', margin: '0 0 4px', color: 'var(--ink)' }}>Money</h1>
          <p style={{ margin: 0, color: 'var(--mut)', fontSize: '14px', maxWidth: '60ch' }}>
            Scheduling fees collected through the app. Session fees are handled outside the app.
          </p>
        </div>

        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
          <button
            type="button"
            className="btn-admin-secondary"
            aria-pressed={useEthiopianDate}
            onClick={() => setUseEthiopianDate(v => !v)}
          >
            <CalendarIcon className="w-4 h-4" aria-hidden="true" />
            {useEthiopianDate ? 'Ethiopian calendar' : 'Gregorian calendar'}
          </button>
          <button
            type="button"
            className="btn-admin-primary"
            onClick={handleExportCSV}
            disabled={!data || data.payments.length === 0}
          >
            <Download className="w-4 h-4" aria-hidden="true" /> Export CSV
          </button>
        </div>
      </header>

      {loadError && (
        <div role="alert" className="status-banner-warning" style={{ marginBottom: '1.25rem' }}>
          Could not load the payment log. Check your connection and reload the page.
        </div>
      )}

      {/* Totals */}
      <dl style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '12px', margin: '0 0 1.75rem' }}>
        {kpis.map(k => (
          <div key={k.label} style={{ ...card, padding: '1rem 1.25rem' }}>
            <dt style={{ fontSize: '13px', fontWeight: 600, color: 'var(--mut)' }}>{k.label}</dt>
            <dd style={{ margin: '6px 0 0', fontSize: '24px', fontWeight: 700, color: 'var(--ink)', fontVariantNumeric: 'tabular-nums', lineHeight: 1.15 }}>
              {loading ? '…' : etb(k.value)}
            </dd>
            <dd style={{ margin: '4px 0 0', fontSize: '12px', color: 'var(--mut)' }}>{k.note}</dd>
          </div>
        ))}
      </dl>

      {/* Monthly totals */}
      {recentMonths.length > 0 && (
        <section aria-labelledby="money-monthly" style={{ ...card, padding: '1.25rem 1.5rem', marginBottom: '1.25rem' }}>
          <h2 id="money-monthly" style={{ margin: '0 0 1rem', fontSize: '16px', color: 'var(--ink)' }}>
            By {useEthiopianDate ? 'Ethiopian' : 'Gregorian'} month
          </h2>
          <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: '8px' }}>
            {[...recentMonths].reverse().map(m => (
              <li key={m.key} style={{ display: 'grid', gridTemplateColumns: 'minmax(110px, 160px) 1fr auto', alignItems: 'center', gap: '12px', fontSize: '14px' }}>
                <span style={{ color: 'var(--ink)', fontWeight: 600 }}>{m.label}</span>
                <span aria-hidden="true" style={{ height: '10px', background: 'var(--off)', borderRadius: '5px', overflow: 'hidden' }}>
                  <span style={{ display: 'block', height: '100%', width: `${Math.max(2, (m.amountCents / maxMonth) * 100)}%`, background: 'var(--acc)', borderRadius: '5px' }} />
                </span>
                <span style={{ fontVariantNumeric: 'tabular-nums', color: 'var(--ink)', textAlign: 'right' }}>
                  {etb(m.amountCents)} <span style={{ color: 'var(--mut)', fontSize: '12px' }}>· {m.count}</span>
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* Daily chart, last 30 days */}
      {data?.dailySeries && data.dailySeries.length > 0 && (
        <section aria-labelledby="money-daily" style={{ ...card, padding: '1.25rem 1.5rem', marginBottom: '1.75rem' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.75rem', gap: '8px' }}>
            <h2 id="money-daily" style={{ margin: 0, fontSize: '16px', color: 'var(--ink)', display: 'flex', alignItems: 'center', gap: '8px' }}>
              <TrendingUp className="w-5 h-5" aria-hidden="true" style={{ color: 'var(--acc)' }} />
              Daily fees, last 30 days
            </h2>
            <span style={{ fontSize: '12px', color: 'var(--mut)' }}>ETB per day</span>
          </div>

          <div role="list" style={{ display: 'flex', alignItems: 'flex-end', gap: '6px', height: '140px', paddingTop: '12px', overflowX: 'auto' }}>
            {data.dailySeries.map(day => {
              const heightPct = Math.max((day.amountEtb / maxDailyEtb) * 100, 4);
              const label = `${formatDate(`${day.date}T12:00:00+03:00`)}: ETB ${day.amountEtb.toFixed(2)}, ${day.count} ${day.count === 1 ? 'fee' : 'fees'}`;
              return (
                <div
                  role="listitem"
                  key={day.date}
                  title={label}
                  aria-label={label}
                  style={{ flex: 1, minWidth: '20px', display: 'flex', flexDirection: 'column', alignItems: 'center', height: '100%' }}
                >
                  <div style={{ flex: 1, width: '100%', display: 'flex', alignItems: 'flex-end', justifyContent: 'center' }}>
                    <div style={{ width: '70%', height: `${heightPct}%`, background: 'var(--acc)', borderRadius: '4px 4px 0 0' }} />
                  </div>
                  <span aria-hidden="true" style={{ fontSize: '11px', color: 'var(--mut)', marginTop: '4px', whiteSpace: 'nowrap' }}>
                    {day.date.slice(8)}
                  </span>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Provider filter chips */}
      {data?.providerBreakdown && Object.keys(data.providerBreakdown).length > 0 && (
        <section aria-labelledby="money-channels" style={{ marginBottom: '1.25rem' }}>
          <h2 id="money-channels" style={{ fontSize: '15px', fontWeight: 600, color: 'var(--ink)', margin: '0 0 10px' }}>
            Payment channels
          </h2>
          <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
            {Object.entries(data.providerBreakdown).map(([provider, info]) => {
              const key = provider.toLowerCase();
              const active = providerFilter === key;
              return (
                <button
                  type="button"
                  key={provider}
                  aria-pressed={active}
                  onClick={() => setProviderFilter(active ? 'all' : key)}
                  style={{
                    font: 'inherit',
                    background: active ? 'var(--accbg)' : 'var(--card)',
                    border: `1px solid ${active ? 'var(--acc)' : 'var(--line)'}`,
                    color: 'var(--ink)',
                    padding: '8px 14px',
                    borderRadius: '8px',
                    fontSize: '13px',
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '8px',
                  }}
                >
                  <CreditCard className="w-4 h-4" aria-hidden="true" style={{ color: 'var(--acc)' }} />
                  <strong>{PROVIDERS[key] || provider}</strong>
                  <span style={{ fontVariantNumeric: 'tabular-nums' }}>{etb(info.totalCents)}</span>
                  <span style={{ fontSize: '12px', color: 'var(--mut)' }}>({info.count})</span>
                </button>
              );
            })}
          </div>
        </section>
      )}

      {/* Payment log */}
      <section aria-label="Payment log" style={{ ...card, overflow: 'hidden' }}>
        <div style={{ padding: '1rem', borderBottom: '1px solid var(--line)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px' }}>
          <div style={{ position: 'relative', minWidth: 'min(260px, 100%)', flex: 1 }}>
            <Search className="w-4 h-4" aria-hidden="true" style={{ position: 'absolute', left: '12px', top: '50%', transform: 'translateY(-50%)', color: 'var(--mut)', pointerEvents: 'none' }} />
            <input
              type="search"
              aria-label="Search payments by client, ID or reference"
              placeholder="Search by client, ID or reference"
              value={search}
              onChange={e => setSearch(e.target.value)}
              className="admin-input"
              style={{ paddingLeft: '36px' }}
            />
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <Filter className="w-4 h-4" aria-hidden="true" style={{ color: 'var(--mut)' }} />
            <select
              aria-label="Filter by provider"
              value={providerFilter}
              onChange={e => setProviderFilter(e.target.value)}
              className="admin-select"
              style={{ minWidth: '160px' }}
            >
              <option value="all">All providers</option>
              {Object.entries(PROVIDERS).map(([k, v]) => (
                <option key={k} value={k}>{v}</option>
              ))}
            </select>
          </div>
        </div>

        {loading ? (
          <p role="status" style={{ textAlign: 'center', padding: '2rem', color: 'var(--mut)', margin: 0 }}>Loading payments…</p>
        ) : filteredPayments.length === 0 ? (
          <p style={{ padding: '2.5rem', textAlign: 'center', color: 'var(--mut)', margin: 0 }}>
            {data?.payments.length ? 'No payments match your search.' : 'No verified scheduling fees yet. They appear here once a booking is paid.'}
          </p>
        ) : (
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', minWidth: '640px', borderCollapse: 'collapse', textAlign: 'left', fontSize: '14px' }}>
              <thead>
                <tr style={{ background: 'var(--off)', borderBottom: '1px solid var(--line)', color: 'var(--mut)', fontSize: '13px' }}>
                  <th scope="col" style={{ padding: '12px 14px' }}>Date</th>
                  <th scope="col" style={{ padding: '12px 14px' }}>Client</th>
                  <th scope="col" style={{ padding: '12px 14px', textAlign: 'right' }}>Amount</th>
                  <th scope="col" style={{ padding: '12px 14px' }}>Provider</th>
                  <th scope="col" style={{ padding: '12px 14px' }}>Reference</th>
                  <th scope="col" style={{ padding: '12px 14px', textAlign: 'right' }}>Method</th>
                </tr>
              </thead>
              <tbody>
                {filteredPayments.map(p => (
                  <tr key={p.id} style={{ borderBottom: '1px solid var(--line)' }}>
                    <td style={{ padding: '12px 14px', whiteSpace: 'nowrap' }}>{formatDate(p.paidAt)}</td>
                    <td style={{ padding: '12px 14px' }}>
                      <strong>{p.clientName}</strong>
                      <span style={{ display: 'block', fontSize: '12px', color: 'var(--mut)', fontFamily: 'ui-monospace, monospace' }}>
                        {p.clientPublicId}
                      </span>
                    </td>
                    <td style={{ padding: '12px 14px', fontWeight: 700, color: 'var(--ink)', textAlign: 'right', whiteSpace: 'nowrap', fontVariantNumeric: 'tabular-nums' }}>
                      {etb(p.amountCents)}
                      {p.overpaid && (
                        <span style={{ display: 'flex', justifyContent: 'flex-end', alignItems: 'center', gap: '4px', fontSize: '12px', fontWeight: 600, color: 'var(--warning)' }}>
                          <AlertTriangle className="w-3.5 h-3.5" aria-hidden="true" /> Overpaid
                        </span>
                      )}
                    </td>
                    <td style={{ padding: '12px 14px' }}>{PROVIDERS[p.provider.toLowerCase()] || p.provider}</td>
                    <td style={{ padding: '12px 14px' }}>
                      <code style={{ background: 'var(--off)', padding: '2px 6px', borderRadius: '4px', fontSize: '13px', wordBreak: 'break-all' }}>
                        {p.reference}
                      </code>
                    </td>
                    <td style={{ padding: '12px 14px', textAlign: 'right' }}>
                      <span style={{
                        background: p.method === 'auto' ? 'var(--success-bg)' : 'var(--off)',
                        color: p.method === 'auto' ? 'var(--success)' : 'var(--ink)',
                        padding: '3px 8px',
                        borderRadius: '4px',
                        fontSize: '12px',
                        fontWeight: 600,
                      }}>
                        {p.method === 'auto' ? 'Automatic' : p.method === 'manual' ? 'Manual' : p.method}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
