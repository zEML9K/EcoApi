import React, { useEffect, useState } from 'react';
import { LineChart, Line, XAxis, YAxis, Tooltip, CartesianGrid, ReferenceLine, ResponsiveContainer } from 'recharts';
import API from '../services/api';
import PassportView from './PassportView';

const POLS = ['NO2', 'SO2', 'CO', 'O3'];
const num = (v) => (v === '' ? '' : Number(v));
const row = (pollutant = 'NO2') => ({ pollutant, M: '', F: 1, cleaning: 0, cf: '' });

function Variant7Form() {
  const [stations, setStations] = useState([]);
  const [stationId, setStationId] = useState('');
  const [year, setYear] = useState(2025);
  const [bg, setBg] = useState({});
  const [f, setF] = useState({ H: 30, D: 1.2, w0: 8, T_gas: 120, T_air: 25, A: '', eta: 1 });
  const [subs, setSubs] = useState([row('NO2')]);
  const [state, setState] = useState({ status: 'idle', error: null, fields: [], result: null, passport: null });

  useEffect(() => { API.get('/stations').then((r) => setStations(r.data.data.filter((s) => s.code))).catch(() => {}); }, []);

  // автопідстановка Cф зі станції (P98 годинних значень, мг/м3)
  useEffect(() => {
    if (!stationId) { setBg({}); return; }
    API.get(`/eco/stations/${stationId}/annual`, { params: { year } }).then((r) => {
      const b = {};
      for (const [p, v] of Object.entries(r.data.data.pollutants)) if (v.background) b[p] = v.background.value_mgm3;
      setBg(b);
      setSubs((s) => s.map((x) => ({ ...x, cf: b[x.pollutant] !== undefined ? Number(b[x.pollutant].toPrecision(4)) : x.cf })));
    }).catch(() => setBg({}));
  }, [stationId, year]);

  const setSub = (i, patch) => setSubs((s) => s.map((x, j) => (j === i ? { ...x, ...patch, ...(patch.pollutant && bg[patch.pollutant] !== undefined ? { cf: Number(bg[patch.pollutant].toPrecision(4)) } : {}) } : x)));
  const fieldError = (name) => state.fields.find((x) => x.field === name)?.message;

  const submit = async (e) => {
    e.preventDefault();
    setState({ status: 'loading', error: null, fields: [], result: null, passport: null });
    const body = {
      ...Object.fromEntries(Object.entries(f).filter(([, v]) => v !== '').map(([k, v]) => [k, Number(v)])),
      ...(stationId ? { station_id: stationId, year: Number(year) } : {}),
      substances: subs.map((s) => ({ pollutant: s.pollutant, M: num(s.M), F: num(s.F) || undefined, cleaning: num(s.cleaning), ...(s.cf !== '' ? { cf: num(s.cf) } : {}) }))
    };
    try {
      const r = await API.post('/eco/variant7', body);
      setState({ status: 'success', error: null, fields: [], result: r.data.data, passport: r.data.passport });
    } catch (err) {
      setState({ status: 'error', error: err.response?.data?.error || err.message, fields: err.response?.data?.fields ?? [], result: null, passport: null });
    }
  };

  const inp = (name, label, step = 'any') => (
    <label className={`field ${fieldError(name) ? 'invalid' : ''}`}>{label}
      <input className="input" type="number" step={step} value={f[name]} onChange={(e) => setF({ ...f, [name]: e.target.value })} />
      {fieldError(name) && <span className="field-error">{fieldError(name)}</span>}
    </label>
  );

  return (
    <section className="section">
      <h2 className="section-title">Варіант 7 — розсіювання викидів (ОНД-86)</h2>
      <form onSubmit={submit}>
        <div className="calc-grid">
          <label className="field">Станція (фон Cф)
            <select className="input" value={stationId} onChange={(e) => setStationId(e.target.value)}>
              <option value="">— без станції —</option>
              {stations.map((s) => <option key={s._id} value={s.code}>{s.code}</option>)}
            </select>
          </label>
          <label className="field">Рік ряду
            <input className="input" type="number" value={year} onChange={(e) => setYear(e.target.value)} />
          </label>
          {inp('H', 'H, м')}{inp('D', 'D, м')}{inp('w0', 'w₀, м/с')}
          {inp('T_gas', 'T газів, °C')}{inp('T_air', 'T повітря, °C')}{inp('A', 'A (порожньо = з довідника)')}{inp('eta', 'η')}
        </div>
        {subs.map((s, i) => (
          <div className="calc-row" key={i}>
            <label className="field">Речовина
              <select className="input" value={s.pollutant} onChange={(e) => setSub(i, { pollutant: e.target.value })}>
                {POLS.map((p) => <option key={p}>{p}</option>)}
              </select>
            </label>
            <label className={`field ${fieldError(`substances.${i}.M`) ? 'invalid' : ''}`}>M, г/с
              <input className="input" type="number" step="any" value={s.M} onChange={(e) => setSub(i, { M: e.target.value })} />
              {fieldError(`substances.${i}.M`) && <span className="field-error">{fieldError(`substances.${i}.M`)}</span>}
            </label>
            <label className="field">F<input className="input" type="number" step="any" value={s.F} onChange={(e) => setSub(i, { F: e.target.value })} /></label>
            <label className="field">Ступінь очищення (0–1)<input className="input" type="number" step="any" value={s.cleaning} onChange={(e) => setSub(i, { cleaning: e.target.value })} /></label>
            <label className="field">Cф, мг/м³{bg[s.pollutant] !== undefined ? ' (зі станції)' : ''}
              <input className="input" type="number" step="any" value={s.cf} onChange={(e) => setSub(i, { cf: e.target.value })} />
            </label>
            {subs.length > 1 && <button type="button" className="btn btn-danger" onClick={() => setSubs(subs.filter((_, j) => j !== i))}>×</button>}
          </div>
        ))}
        {fieldError('substances') && <div className="field-error">{fieldError('substances')}</div>}
        <div className="actions">
          <button type="button" className="btn btn-secondary" onClick={() => setSubs([...subs, row('SO2')])}>+ речовина</button>
          <button type="submit" className="btn btn-primary" disabled={state.status === 'loading'}>Розрахувати</button>
        </div>
      </form>

      {state.status === 'loading' && <div className="state-message">Розрахунок...</div>}
      {state.status === 'error' && (
        <div className="state-message state-error banner">
          Помилка: {state.error}
          {state.fields.length > 0 && <ul>{state.fields.map((x) => <li key={x.field + x.message}>{x.field}: {x.message}</li>)}</ul>}
        </div>
      )}
      {state.status === 'success' && (
        <>
          <p className="state-success">Розрахунок виконано</p>
          <div className="table-wrap">
            <table className="data-table">
              <thead><tr><th>Речовина</th><th>V₁, м³/с</th><th>m</th><th>n</th><th>Cm, мг/м³</th><th>Xm, м</th><th>Cm+Cф</th><th>ГДК м.р.</th><th>Висновок</th></tr></thead>
              <tbody>
                {state.result.map((r) => (
                  <tr key={r.pollutant}>
                    <td>{r.pollutant}</td><td>{r.V1.toPrecision(4)}</td><td>{r.m.toPrecision(4)}</td><td>{r.n.toPrecision(4)}</td>
                    <td>{r.Cm_mgm3.toPrecision(4)}</td><td>{r.Xm_m.toFixed(1)}</td><td>{r.Cm_plus_cf_mgm3.toPrecision(4)}</td>
                    <td>{r.gdk_mr_mgm3}</td><td>{r.compliant ? '✅ ≤ ГДК' : '❌ > ГДК'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {state.result.map((r) => (
            <div key={r.pollutant}>
              <h3>C(x) для {r.pollutant} до 10·Xm</h3>
              <div className="chart-box">
                <ResponsiveContainer>
                  <LineChart data={r.profile}>
                    <CartesianGrid strokeDasharray="3 3" />
                    <XAxis dataKey="x" type="number" tickFormatter={(v) => Math.round(v)} label={{ value: 'x, м', position: 'insideBottomRight', offset: -4 }} />
                    <YAxis />
                    <Tooltip formatter={(v) => Number(v).toPrecision(4)} labelFormatter={(v) => `x = ${Math.round(v)} м`} />
                    <Line type="monotone" dataKey="C" name="C(x), мг/м³" dot={false} stroke="#1b5e20" />
                    <ReferenceLine y={r.gdk_mr_mgm3 - r.cf_mgm3} stroke="#d32f2f" strokeDasharray="6 3" label="ГДК м.р. − Cф" />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </div>
          ))}
          <PassportView passport={state.passport} />
        </>
      )}
    </section>
  );
}

export default Variant7Form;
