// Варіант 7: ОНД-86 — розсіювання викидів одиночного точкового джерела з нагрітою сумішшю.
// Чисті функції. M у г/с, розміри в м, w0 в м/с, температури в °C, результат Cm у мг/м3.
import { v7Norms, gdk, pickRecord } from '../norms/index.js';

export const sqrt3 = (x) => Math.cbrt(x);

/** V1 = π D² w0 / 4, м3/с */
export const flowV1 = (D, w0) => (Math.PI * D * D * w0) / 4;

/** Параметри f, vm, vm', fe */
export function windParams({ H, D, w0, V1, dT }) {
  const f = dT > 0 ? (1000 * w0 * w0 * D) / (H * H * dT) : Infinity;
  const vm = dT > 0 ? 0.65 * sqrt3((V1 * dT) / H) : NaN;
  const vmP = (1.3 * w0 * D) / H;
  const fe = 800 * Math.pow(vmP, 3);
  return { f, vm, vmP, fe };
}

/** Коефіцієнт m (ОНД-86, п. 2.4): f<100 — за f (або за fe при fe<f<100); f>=100 — 1.47/∛f */
export function coefM(f, fe) {
  const ff = f < 100 && fe < f ? fe : f;
  return ff < 100 ? 1 / (0.67 + 0.1 * Math.sqrt(ff) + 0.34 * sqrt3(ff)) : 1.47 / sqrt3(ff);
}

/** Коефіцієнт n за vm (нагріті) або vm' (холодні, f>=100) */
export function coefN(v) {
  if (v >= 2) return 1;
  if (v >= 0.5) return 0.532 * v * v - 2.13 * v + 3.13;
  return 4.4 * v;
}

/** d для Xm: нагріті (f<100) — за vm та f; холодні — за vm' */
export function coefD({ hot, vm, vmP, f, fe }) {
  if (hot) {
    if (vm <= 0.5) return 2.48 * (1 + 0.28 * sqrt3(fe));
    if (vm <= 2) return 4.95 * vm * (1 + 0.28 * sqrt3(f));
    return 7 * Math.sqrt(vm) * (1 + 0.28 * sqrt3(f));
  }
  if (vmP <= 0.5) return 5.7;
  if (vmP <= 2) return 11.4 * vmP;
  return 16 * Math.sqrt(vmP);
}

/** s1(X), X = x/Xm (ОНД-86, п. 2.9) */
export function s1(X, F) {
  if (X <= 1) return 3 * X ** 4 - 8 * X ** 3 + 6 * X ** 2;
  if (X <= 8) return 1.13 / (0.13 * X * X + 1);
  return F <= 1.5 ? X / (3.58 * X * X - 35.2 * X + 120) : 1 / (0.1 * X * X + 2.456 * X - 17.8);
}

/**
 * Розрахунок для однієї речовини.
 * q = { H, D, w0, T_gas, T_air, A, eta }, s = { pollutant, M, F, cleaning, cf, gdk_mr }
 */
export function calcSubstance(q, s, { points = 41, maxX = 10 } = {}) {
  const V1 = flowV1(q.D, q.w0);
  const dT = q.T_gas - q.T_air;
  const wp = windParams({ H: q.H, D: q.D, w0: q.w0, V1, dT });
  const hot = wp.f < 100;                                   // ΔT>0 і f<100
  const m = hot ? coefM(wp.f, wp.fe) : 1;
  const n = coefN(hot ? wp.vm : wp.vmP);
  const Meff = s.M * (1 - (s.cleaning ?? 0));               // M після очищення
  const d = coefD({ hot, ...wp });
  const Xm = ((5 - s.F) / 4) * d * q.H;

  const Cm = hot
    ? (q.A * Meff * s.F * m * n * q.eta) / (q.H * q.H * sqrt3(V1 * dT))
    : (q.A * Meff * s.F * n * q.eta * (q.D / (8 * V1))) / Math.pow(q.H, 4 / 3);  // K = D/(8V1)

  const profile = [];
  const step = maxX / (points - 1);
  for (let i = 0; i < points; i++) {
    const X = i * step, s1v = s1(X, s.F);
    profile.push({ X, x: X * Xm, s1: s1v, C: s1v * Cm });
  }
  const sum = Cm + (s.cf ?? 0);
  return {
    pollutant: s.pollutant, regime: hot ? 'heated' : 'cold',
    V1, dT, f: wp.f, vm: wp.vm, vm_prime: wp.vmP, fe: wp.fe, m, n, d, M_eff: Meff,
    Cm_mgm3: Cm, Xm_m: Xm, cf_mgm3: s.cf ?? 0, Cm_plus_cf_mgm3: sum,
    gdk_mr_mgm3: s.gdk_mr, k_gdk: s.gdk_mr ? sum / s.gdk_mr : null,
    compliant: s.gdk_mr == null ? null : sum <= s.gdk_mr, profile
  };
}

/** Повний розрахунок + паспорт. input: { H, D, w0, T_gas, T_air, A?, eta?, substances[] } */
export function dispersion(input, onDate = new Date()) {
  const A = input.A ?? v7Norms.records.A.value;
  const eta = input.eta ?? v7Norms.records.eta.value;
  const q = { H: input.H, D: input.D, w0: input.w0, T_gas: input.T_gas, T_air: input.T_air, A, eta };
  const results = input.substances.map((s) => {
    const rec = pickRecord(gdk.records, s.pollutant, onDate);
    return calcSubstance(q, { ...s, F: s.F ?? v7Norms.records.F.gas.value, gdk_mr: rec?.gdk_mr ?? null });
  });
  return {
    results,
    passport: {
      method: 'ОНД-86 (розд. 2, формули Cm, Xm, s1); фонові концентрації — наказ Мінекоресурсів від 30.07.2001 № 286',
      formula: {
        V1: 'π·D²·w0/4', dT: 'T_газ − T_повітря', f: '1000·w0²·D/(H²·ΔT)', vm: '0.65·∛(V1·ΔT/H)',
        m: 'f<100: 1/(0.67+0.1√f+0.34∛f); f≥100: 1.47/∛f',
        n: 'vm≥2: 1; 0.5≤vm<2: 0.532vm²−2.13vm+3.13; vm<0.5: 4.4vm',
        Cm: 'A·M·F·m·n·η/(H²·∛(V1·ΔT))', Xm: '(5−F)/4·d·H', 'C(x)': 's1(x/Xm)·Cm',
        check: 'Cm + Cф ≤ ГДК м.р.'
      },
      inputs: { ...q, substances: input.substances, units: 'H,D — м; w0 — м/с; T — °C; M — г/с; Cф — мг/м3' },
      coefficients: { A, eta, A_approximate: !!v7Norms.records.A.approximate && input.A == null,
        by_substance: results.map((r) => ({ pollutant: r.pollutant, F: input.substances.find((s) => s.pollutant === r.pollutant).F ?? 1, m: r.m, n: r.n, d: r.d, regime: r.regime })) },
      norms_version: `${v7Norms.version}; gdk ${gdk.version}`,
      norms_sources: [v7Norms.source, v7Norms.records.A.source]
    }
  };
}
