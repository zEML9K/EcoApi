import { describe, it, expect } from 'vitest';
import { flowV1, windParams, coefM, coefN, calcSubstance, dispersion } from './dispersion.js';

function expectSigFigs(actual, expected, sigFigs = 3) {
  expect(Number(actual.toPrecision(sigFigs))).toBe(Number(expected.toPrecision(sigFigs)));
}

describe('Варіант 7 — Розсіювання викидів точкового джерела (ОНД-86)', () => {
  it('збігається з ручним розрахунком для NO2 (до 3 значущих цифр)', () => {
    const q = { H: 30, D: 1.2, w0: 8, T_gas: 120, T_air: 25, A: 200, eta: 1 };
    const s = { pollutant: 'NO2', M: 2.5, F: 1, cleaning: 0, cf: 0.06524, gdk_mr: 0.2 };

    const V1 = flowV1(q.D, q.w0);
    expectSigFigs(V1, 9.05, 3);

    const dT = q.T_gas - q.T_air;
    const wp = windParams({ H: q.H, D: q.D, w0: q.w0, V1, dT });
    expectSigFigs(wp.f, 0.898, 3);
    expectSigFigs(wp.vm, 1.99, 3);

    expectSigFigs(coefM(wp.f, wp.fe), 0.915, 3);
    expectSigFigs(coefN(wp.vm), 0.998, 3);

    const res = calcSubstance(q, s);
    expectSigFigs(res.Cm_mgm3, 0.0534, 3);
    expectSigFigs(res.Xm_m, 375, 3);
    expectSigFigs(res.Cm_plus_cf_mgm3, 0.119, 3);
    expect(res.compliant).toBe(true);
    expect(res.profile).toHaveLength(41);
  });

  it('граничні випадки: нульовий викид, холодний викид, фон > ГДК, невідома речовина', () => {
    const baseQ = { H: 30, D: 1.2, w0: 8, T_gas: 120, T_air: 25, A: 200, eta: 1 };

    // 1. Нульовий викид (M = 0 => Cm = 0)
    const zeroEmission = calcSubstance(baseQ, { pollutant: 'NO2', M: 0, F: 1, cf: 0.05, gdk_mr: 0.2 });
    expect(zeroEmission.Cm_mgm3).toBe(0);

    // 2. Холодний викид (T_gas <= T_air => regime: 'cold')
    const coldEmission = calcSubstance(
      { ...baseQ, T_gas: 20, T_air: 25 },
      { pollutant: 'NO2', M: 2.5, F: 1, cf: 0, gdk_mr: 0.2 }
    );
    expect(coldEmission.regime).toBe('cold');
    expect(coldEmission.Cm_mgm3).toBeGreaterThan(0);

    // 3. Фон уже перевищує ГДК м.р. (cf = 0.25 > 0.2)
    const highBg = calcSubstance(baseQ, { pollutant: 'NO2', M: 1.0, F: 1, cf: 0.25, gdk_mr: 0.2 });
    expect(highBg.compliant).toBe(false);

    // 4. Речовина без ГДК у довіднику (PM10 має gdk_mr: null)
    const noGdkRes = dispersion({
      ...baseQ,
      substances: [{ pollutant: 'PM10', M: 1.5, F: 1 }]
    });
    expect(noGdkRes.results[0].gdk_mr_mgm3).toBeNull();
    expect(noGdkRes.results[0].compliant).toBeNull();
  });
});