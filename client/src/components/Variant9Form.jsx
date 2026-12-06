import React, { useEffect, useState } from 'react';
import API from '../services/api';
import PassportView from './PassportView';

const sub = () => ({ name: '', s1: '', s2: '', s3: '', permitted_c: '', gdk: '', gdk_kind: 'value' });

function Variant9Form() {
  const [norms, setNorms] = useState(null);
  const [f, setF] = useState({ Q: 120, t: 8, kkat: 'fishery_1', kr: 'Черкаська', year: 2026, in_settlement: false, stagnant: false, gamma_base: 'lab2011' });
  const [subs, setSubs] = useState([{ ...sub(), name: 'Амоній сольовий (N)', s1: 3.2, s2: 3.8, s3: 3.5, permitted_c: 1.5, gdk: 0.5 }]);
  const [state, setState] = useState({ status: 'idle', error: null, fields: [], data: null, passport: null });

  useEffect(() => { API.get('/eco/norms/v9').then((r) => setNorms(r.data.data)).catch(() => {}); }, []);
  const fieldError = (name) => state.fields.find((x) => x.field === name)?.message;
  const setSub = (i, patch) => setSubs((s) => s.map((x, j) => (j === i ? { ...x, ...patch } : x)));
  const n = (v) => (v === '' ? undefined : Number(v));

  const submit = async (e) => {
    e.preventDefault();
    setState({ status: 'loading', error: null, fields: [], data: null, passport: null });
    const body = {
      Q: n(f.Q), t: n(f.t), kkat: f.kkat, kr: f.kr, year: n(f.year), in_settlement: f.in_settlement, stagnant: f.stagnant, gamma_base: f.gamma_base,
      substances: subs.map((s) => ({
        name: s.name, samples: [n(s.s1), n(s.s2), n(s.s3)],
        permitted_c: s.permitted_c === '' ? null : Number(s.permitted_c),
        gdk: s.gdk_kind === 'value' && s.gdk !== '' ? Number(s.gdk) : null, gdk_kind: s.gdk_kind
      }))
    };
    try {
      const r = await API.post('/eco/variant9', body);
      setState({ status: 'success', error: null, fields: [], data: r.data.data, passport: r.data.passport });
    } catch (err) {
      setState({ status: 'error', error: err.response?.data?.error || err.message, fields: err.response?.data?.fields ?? [], data: null, passport: null });
    }
  };

  const num = (name, label) => (
    <label className={`field ${fieldError(name) ? 'invalid' : ''}`}>{label}
      <input className="input" type="number" step="any" value={f[name]} onChange={(e) => setF({ ...f, [name]: e.target.value })} />
      {fieldError(name) && <span className="field-error">{fieldError(name)}</span>}
    </label>
  );

  return (
    <section className="section">
      <h2 className="section-title">Варіант 9 — збитки від наднормативного скиду (наказ № 389)</h2>
      <form onSubmit={submit}>
        <div className="calc-grid">
          {num('Q', 'Витрата Q, м³/год')}{num('t', 'Тривалість t, год')}{num('year', 'Рік (γ)')}
          <label className="field">Категорія водного об'єкта (Ккат)
            <select className="input" value={f.kkat} onChange={(e) => setF({ ...f, kkat: e.target.value })}>
              {norms && Object.entries(norms.kkat).map(([k, v]) => <option key={k} value={k}>{v.label} ({v.value})</option>)}
            </select>
          </label>
          <label className="field">Область (КР)
            <select className="input" value={f.kr} onChange={(e) => setF({ ...f, kr: e.target.value })}>
              {norms?.regions.map((r) => <option key={r}>{r}</option>)}
            </select>
          </label>
          <label className="field">База γ
            <select className="input" value={f.gamma_base} onChange={(e) => setF({ ...f, gamma_base: e.target.value })}>
              <option value="lab2011">766,96 грн/т (2011) + ІСЦ</option>
              <option value="order94_2023">3076,16 грн/т (2023) + ІСЦ</option>
            </select>
          </label>
          <label className="checkbox"><input type="checkbox" checked={f.in_settlement} onChange={(e) => setF({ ...f, in_settlement: e.target.checked })} /> У межах населеного пункту (×1,2)</label>
          <label className="checkbox"><input type="checkbox" checked={f.stagnant} onChange={(e) => setF({ ...f, stagnant: e.target.checked })} /> Непроточний об'єкт (×1,5)</label>
        </div>

        {subs.map((s, i) => (
          <div className="calc-row" key={i}>
            <label className={`field ${fieldError(`substances.${i}.name`) ? 'invalid' : ''}`}>Речовина
              <input className="input" list="ref-subs" value={s.name} onChange={(e) => {
                const ref = norms?.reference_substances[e.target.value];
                setSub(i, { name: e.target.value, ...(ref !== undefined ? { gdk: ref, gdk_kind: 'value' } : {}) });
              }} />
            </label>
            {['s1', 's2', 's3'].map((k, j) => (
              <label key={k} className={`field ${fieldError(`substances.${i}.samples.${j}`) || fieldError(`substances.${i}.samples`) ? 'invalid' : ''}`}>Проба {j + 1}, г/м³
                <input className="input" type="number" step="any" value={s[k]} onChange={(e) => setSub(i, { [k]: e.target.value })} />
              </label>
            ))}
            <label className="field">Cід, г/м³ (порожньо → ф. 4)
              <input className="input" type="number" step="any" value={s.permitted_c} onChange={(e) => setSub(i, { permitted_c: e.target.value })} />
            </label>
            <label className="field">ГДК
              <select className="input" value={s.gdk_kind} onChange={(e) => setSub(i, { gdk_kind: e.target.value })}>
                <option value="value">значення</option><option value="none">відсутня (A=500)</option><option value="absence">«відсутність» (A=10000)</option>
              </select>
            </label>
            {s.gdk_kind === 'value' && (
              <label className="field">ГДК, г/м³
                <input className="input" type="number" step="any" value={s.gdk} onChange={(e) => setSub(i, { gdk: e.target.value })} />
              </label>
            )}
            {subs.length > 1 && <button type="button" className="btn btn-danger" onClick={() => setSubs(subs.filter((_, j) => j !== i))}>×</button>}
          </div>
        ))}
        <datalist id="ref-subs">{norms && Object.keys(norms.reference_substances).map((k) => <option key={k} value={k} />)}</datalist>
        <div className="actions">
          <button type="button" className="btn btn-secondary" onClick={() => setSubs([...subs, sub()])}>+ речовина</button>
          <button type="submit" className="btn btn-primary" disabled={state.status === 'loading'}>Розрахувати збитки</button>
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
          <p className="state-success">Збитки З = <strong>{state.data.damage_uah} грн</strong> (γ = {Number(state.data.gamma_uah_t).toFixed(2)} грн/т)</p>
          <div className="table-wrap">
            <table className="data-table">
              <thead><tr><th>Речовина</th><th>Cіф, г/м³</th><th>Ф.</th><th>Mі, т</th><th>Aі</th><th>γі, грн/т</th><th>Збиток, грн</th></tr></thead>
              <tbody>
                {state.data.substances.map((r) => (
                  <tr key={r.name}><td>{r.name}</td><td>{r.c_f_gm3}</td><td>{r.mass_formula}</td><td>{r.M_t}</td><td>{Number(r.A).toFixed(2)}</td><td>{Number(r.gamma_i_uah_t).toFixed(2)}</td><td>{r.damage_uah}</td></tr>
                ))}
              </tbody>
            </table>
          </div>
          <PassportView passport={state.passport} />
        </>
      )}
    </section>
  );
}

export default Variant9Form;
