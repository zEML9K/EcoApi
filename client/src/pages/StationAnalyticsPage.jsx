import React, { useEffect, useState } from 'react';
import { LineChart, Line, XAxis, YAxis, Tooltip, CartesianGrid, ReferenceLine, ResponsiveContainer } from 'recharts';
import API from '../services/api';
import PassportView from '../components/PassportView';

const POLLUTANTS = ['PM2.5', 'PM10', 'NO2', 'SO2', 'O3', 'CO'];
const fmt = (v, d = 2) => (v === null || v === undefined || !Number.isFinite(v) ? '—' : Number(v).toFixed(d));
const errText = (e) => e.response?.data?.error || e.message;

function StationAnalyticsPage() {
  const [stations, setStations] = useState([]);
  const [code, setCode] = useState('');
  const [year, setYear] = useState(2025);
  const [pollutant, setPollutant] = useState('PM10');
  const [annual, setAnnual] = useState(null);
  const [passport, setPassport] = useState(null);
  const [aqi, setAqi] = useState(null);
  const [daily, setDaily] = useState({ data: [], gdk: null });
  const [status, setStatus] = useState({ loading: false, error: null });

  useEffect(() => {
    API.get('/stations').then((r) => {
      const withCode = r.data.data.filter((s) => s.code);
      setStations(withCode);
      if (withCode[0]) setCode(withCode[0].code);
    }).catch((e) => setStatus({ loading: false, error: errText(e) }));
  }, []);

  useEffect(() => {
    if (!code) return;
    let cancelled = false;
    setStatus({ loading: true, error: null });
    Promise.all([
      API.get(`/eco/stations/${code}/annual`, { params: { year } }),
      API.get(`/eco/stations/${code}/aqi`).catch(() => null),
      API.get(`/eco/stations/${code}/stats`, { params: { granularity: 'day', pollutant, year } })
    ]).then(([a, q, d]) => {
      if (cancelled) return;
      setAnnual(a.data.data); setPassport(a.data.passport);
      setAqi(q?.data.data ?? null);
      setDaily({ data: d.data.data.filter((x) => x.complete), gdk: d.data.meta.gdk_sd });
      setStatus({ loading: false, error: null });
    }).catch((e) => { if (!cancelled) setStatus({ loading: false, error: errText(e) }); });
    return () => { cancelled = true; };
  }, [code, year, pollutant]);

  return (
    <section className="section">
      <h2 className="section-title">Аналітика станції</h2>
      <div className="form-row">
        <select className="input" value={code} onChange={(e) => setCode(e.target.value)}>
          {stations.length === 0 && <option value="">Станцій з кодом немає (npm run seed:year)</option>}
          {stations.map((s) => <option key={s._id} value={s.code}>{s.code} — {s.city}</option>)}
        </select>
        <input className="input" type="number" value={year} onChange={(e) => setYear(Number(e.target.value))} />
        <select className="input" value={pollutant} onChange={(e) => setPollutant(e.target.value)}>
          {POLLUTANTS.map((p) => <option key={p}>{p}</option>)}
        </select>
      </div>

      {status.loading && <div className="state-message">Завантаження...</div>}
      {status.error && <div className="state-message state-error banner">Помилка: {status.error}</div>}

      {aqi && (
        <p>
          Поточний індекс № 590 ({new Date(aqi.time).toLocaleString('uk-UA')}):{' '}
          <span className="aqi-badge" style={{ background: aqi.category?.color }}>{aqi.category?.name ?? 'немає даних'}</span>
          {aqi.incomplete && <em> — неповний набір (немає: {aqi.missing.join(', ')})</em>}
          {aqi.dominant?.length > 0 && <span> · визначає: {aqi.dominant.join(', ')}</span>}
        </p>
      )}

      {annual && (
        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Речовина</th><th>Повнота</th><th>Середнє</th><th>Медіана</th><th>Min</th><th>Max</th>
                <th>P90.4 (доб.)</th><th>P98 (доб.)</th><th>Год. &gt; ГДК м.р.</th><th>Діб &gt; ГДК с.д.</th><th>Відкинуто (inv/susp)</th>
              </tr>
            </thead>
            <tbody>
              {POLLUTANTS.map((p) => {
                const r = annual.pollutants[p];
                return (
                  <tr key={p}>
                    <td>{p}{p === 'CO' ? ' (мг/м³)' : ' (мкг/м³)'}</td>
                    <td>{fmt(r.completeness * 100, 1)} % {r.complete ? '' : '⚠ <90 %'}</td>
                    <td>{fmt(r.hourly?.mean)}</td><td>{fmt(r.hourly?.median)}</td>
                    <td>{fmt(r.hourly?.min)}</td><td>{fmt(r.hourly?.max)}</td>
                    <td>{fmt(r.daily?.p90_4)}</td><td>{fmt(r.daily?.p98)}</td>
                    <td>{r.exceed.hours_above_gdk_mr ?? 'немає ГДК'}</td>
                    <td>{r.exceed.days_above_gdk_sd ?? 'немає ГДК'}</td>
                    <td>{r.rejected.invalid} / {r.rejected.suspect}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <p>ІЗА за рік: <strong>{fmt(annual.iza.iza)}</strong> (речовин: {annual.iza.n})</p>
        </div>
      )}

      <h3>Добові середні {pollutant}{daily.gdk != null ? ` та ГДК с.д. = ${daily.gdk}` : ''}</h3>
      <div className="chart-box">
        <ResponsiveContainer>
          <LineChart data={daily.data}>
            <CartesianGrid strokeDasharray="3 3" />
            <XAxis dataKey="date" minTickGap={40} />
            <YAxis />
            <Tooltip />
            <Line type="monotone" dataKey="mean" name="Добове середнє" dot={false} stroke="#2e7d32" />
            {daily.gdk != null && <ReferenceLine y={daily.gdk} stroke="#d32f2f" strokeDasharray="6 3" label="ГДК с.д." />}
          </LineChart>
        </ResponsiveContainer>
      </div>
      <PassportView passport={passport} />
    </section>
  );
}

export default StationAnalyticsPage;
