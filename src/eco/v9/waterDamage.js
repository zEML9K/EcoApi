// Варіант 9: наказ Мінприроди № 389 — збитки від наднормативного скиду. Усі гроші/маси — decimal.js.
import Decimal from 'decimal.js';
import { v9Norms } from '../norms/index.js';

Decimal.set({ precision: 40 });
const R = v9Norms.records;
const D = (x) => new Decimal(x);

/** (5): Cіф = (C1+C2+C3)/n */
export const meanConcentration = (samples) => samples.reduce((a, c) => a.plus(c), D(0)).div(samples.length);

/** (1) M = (Cф − Cд)·Q·t·1e-6 (є ліміт Cд); (4) M = Cф·Q·t·1e-6 (немає Cд: аварійний/самовільний скид). М не може бути < 0 */
export function dischargeMass({ cf, cd, Q, t }) {
  const k = D(Q).mul(t).mul('1e-6');
  if (cd == null) return { M: D(cf).mul(k), formula: '(4)' };
  const M = D(cf).minus(cd).mul(k);
  return { M: M.isNegative() ? D(0) : M, formula: '(1)' };
}

/** (14) γ = γп · I/100, послідовно від базового року до year. base: 'lab2011' | 'order94_2023' */
export function indexedGamma(year, base = 'lab2011') {
  const b = base === 'order94_2023' ? R.gamma_order94_2023 : R.gamma_base;
  if (year < b.year) throw new RangeError(`Рік має бути >= ${b.year}`);
  let g = D(b.value);
  const chain = [{ year: b.year, gamma: g.toString() }];
  for (let y = b.year; y < year; y++) {
    const I = v9Norms.cpi_percent.values[String(y)];
    if (I == null) throw new RangeError(`Немає ІСЦ за ${y} рік у довіднику`);
    g = g.mul(I).div(100);
    chain.push({ year: y + 1, cpi_prev_year: I, gamma: g.toString() });
  }
  return { gamma: g, chain, base: b };
}

/** (15) Ai = 1/ГДК; ГДК>1 → 10/ГДК; немає ГДК → 500; «відсутність» → 10000 */
export function relativeHazard({ gdk, gdkKind = 'value' }) {
  if (gdkKind === 'absence') return { A: D(R.A_absence.value), rule: 'ГДК «відсутність» → 10000' };
  if (gdkKind === 'none' || gdk == null) return { A: D(R.A_no_gdk.value), rule: 'ГДК відсутня → 500' };
  const g = D(gdk);
  if (g.lte(0)) throw new RangeError('ГДК має бути > 0');
  return g.gt(1)
    ? { A: D(R.gdk_gt1_numerator.value).div(g), rule: 'ГДК > 1 → A = 10/ГДК' }
    : { A: D(1).div(g), rule: 'A = 1/ГДК' };
}

/**
 * Збитки З = Ккат·КР·kз·Σ(Mi·γi). Ккат додатково × 1.2 (у межах населеного пункту), × 1.5 (непроточний об'єкт).
 * input: { Q, t, kkat, kr, in_settlement, stagnant, year, gamma_base, substances:[{name, samples[3], permitted_c?, gdk?, gdk_kind?}] }
 * Округлення до 0,01 грн (ROUND_HALF_UP) — лише в кінці.
 */
export function waterDamage(input) {
  const kkatBase = D(v9Norms.kkat.values[input.kkat].value);
  const kr = D(v9Norms.kr.values[input.kr]);
  const kz = D(R.kz.value);
  let kkat = kkatBase;
  if (input.in_settlement) kkat = kkat.mul(R.settlement_multiplier.value);
  if (input.stagnant) kkat = kkat.mul(R.stagnant_multiplier.value);
  const { gamma, chain, base } = indexedGamma(input.year, input.gamma_base);
  const factor = kkat.mul(kr).mul(kz);

  let sum = D(0);
  const rows = input.substances.map((s) => {
    const cf = meanConcentration(s.samples);
    const { M, formula: mf } = dischargeMass({ cf, cd: s.permitted_c ?? null, Q: input.Q, t: input.t });
    const { A, rule } = relativeHazard({ gdk: s.gdk, gdkKind: s.gdk_kind });
    const gi = gamma.mul(A);
    const part = M.mul(gi);
    sum = sum.plus(part);
    return {
      name: s.name, c_f_gm3: cf.toString(), mass_formula: mf, M_t: M.toString(),
      A: A.toString(), A_rule: rule, gamma_i_uah_t: gi.toString(),
      damage_uah: factor.mul(part).toDecimalPlaces(2, Decimal.ROUND_HALF_UP).toFixed(2)
    };
  });
  const total = factor.mul(sum).toDecimalPlaces(2, Decimal.ROUND_HALF_UP).toFixed(2);

  return {
    data: { damage_uah: total, gamma_uah_t: gamma.toString(), substances: rows },
    passport: {
      method: 'Наказ Мінприроди від 20.07.2009 № 389: розд. V ф. (1), (4), (5); розд. VII ф. (12)–(15)',
      formula: {
        'Cіф': '(C1+C2+C3)/3', 'Mi': '(Cіф−Cід)·Q·t·1e-6 | Cіф·Q·t·1e-6 (без Cід)',
        gamma: 'γп·I/100 (ланцюг від базового року)', gamma_i: 'γ·Ai', Ai: '1/ГДК (ГДК>1: 10/ГДК; немає: 500; «відсутність»: 10000)',
        З: 'Ккат·КР·kз·Σ(Mi·γi), округлення 0.01 грн ROUND_HALF_UP лише в кінці'
      },
      inputs: { Q_m3_h: input.Q, t_h: input.t, year: input.year, kkat: input.kkat, region: input.kr,
        in_settlement: !!input.in_settlement, stagnant: !!input.stagnant, substances: input.substances },
      coefficients: { Kkat_table: kkatBase.toString(), Kkat_effective: kkat.toString(), KR: kr.toString(), kz: kz.toString(),
        gamma_base: `${base.value} грн/т (${base.year})`, gamma_current: gamma.toString(), gamma_chain: chain },
      norms_version: v9Norms.version,
      norms_sources: [v9Norms.source, v9Norms.kkat.source, v9Norms.kr.source, v9Norms.cpi_percent.source],
      warnings: v9Norms.cpi_percent.approximate ? ['ІСЦ у довіднику орієнтовні (грудень/грудень) — звірити з Держстатом'] : []
    }
  };
}
