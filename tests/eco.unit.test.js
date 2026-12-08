import { describe, it, expect } from 'vitest';
import {
  flowV1,
  windParams,
  coefM,
  coefN,
  calcSubstance,
  dispersion
} from '../src/eco/v7/dispersion.js';
import {
  meanConcentration,
  dischargeMass,
  indexedGamma,
  relativeHazard,
  waterDamage
} from '../src/eco/v9/waterDamage.js';
import { classifyQuality, buildSeries } from '../src/eco/units.js';
import { dailyMean } from '../src/eco/stats.js';
import { hourlyAqi } from '../src/eco/indices.js';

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

  it('граничні випадки Варіанту 7: нульовий викид, холодний викид, фон > ГДК, невідома речовина', () => {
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

    // 4. Речовина без ГДК у довіднику (наприклад PM10 має gdk_mr: null)
    const noGdkRes = dispersion({
      ...baseQ,
      substances: [{ pollutant: 'PM10', M: 1.5, F: 1 }]
    });
    expect(noGdkRes.results[0].gdk_mr_mgm3).toBeNull();
    expect(noGdkRes.results[0].compliant).toBeNull();
  });
});

describe('Варіант 9 — Збитки від наднормативного скиду у водний об’єкт (Наказ № 389)', () => {
  it('збігається з ручним розрахунком для амонію сольового (точність 0.01 грн)', () => {
    const cif = meanConcentration([3.2, 3.8, 3.5]);
    expect(cif.toNumber()).toBeCloseTo(3.5, 5);

    const mass = dischargeMass({ cf: 3.5, cd: 1.5, Q: 120, t: 8 });
    expectSigFigs(mass.M.toNumber(), 0.00192, 3);

    const haz = relativeHazard({ gdk: 0.5, gdkKind: 'value' });
    expect(haz.A.toNumber()).toBe(2);

    const g2026 = indexedGamma(2026, 'lab2011');
    expect(g2026.gamma.toDecimalPlaces(2).toString()).toBe('3910.66');

    const res = waterDamage({
      Q: 120,
      t: 8,
      year: 2026,
      kkat: 'fishery_1',
      kr: 'Черкаська',
      substances: [
        {
          name: 'Амоній сольовий (N)',
          samples: [3.2, 3.8, 3.5],
          permitted_c: 1.5,
          gdk: 0.5,
          gdk_kind: 'value'
        }
      ]
    });

    expect(res.data.damage_uah).toBe('52.71');
  });

  it('граничні випадки Варіанту 9: без перевищення, без дозволу (ф. 4), правила Ai, точність decimal.js', () => {
    // 1. Перевищення відсутнє (cf <= cd => M = 0)
    const noExceed = dischargeMass({ cf: 1.2, cd: 1.5, Q: 120, t: 8 });
    expect(noExceed.M.toNumber()).toBe(0);

    // 2. Скид без дозволу (cd == null => формула (4))
    const noPermit = dischargeMass({ cf: 3.5, cd: null, Q: 120, t: 8 });
    expectSigFigs(noPermit.M.toNumber(), 0.00336, 3);
    expect(noPermit.formula).toBe('(4)');

    // 3. Правила для Ai: без ГДК -> 500, «відсутність» -> 10000, ГДК > 1 -> 10 / ГДК
    expect(relativeHazard({ gdk: null, gdkKind: 'none' }).A.toNumber()).toBe(500);
    expect(relativeHazard({ gdk: null, gdkKind: 'absence' }).A.toNumber()).toBe(10000);
    expect(relativeHazard({ gdk: 5, gdkKind: 'value' }).A.toNumber()).toBe(2);

    // 4. Точність округлення до 0.01 грн через decimal.js
    const res = waterDamage({
      Q: 100,
      t: 1,
      year: 2026,
      kkat: 'fishery_1',
      kr: 'Черкаська',
      substances: [
        { name: 'Речовина 1', samples: [1.1, 1.1, 1.1], permitted_c: 1.0, gdk: 1.0, gdk_kind: 'value' },
        { name: 'Речовина 2', samples: [1.2, 1.2, 1.2], permitted_c: 1.0, gdk: 1.0, gdk_kind: 'value' }
      ]
    });
    expect(res.data.damage_uah).toMatch(/^\d+\.\d{2}$/);
  });
});

describe('Частина А — Очищення даних, повнота доби та індекс якості повітря № 590', () => {
  it('неповна доба (< 18 годин із 24) повертає complete: false і null', () => {
    const partial = dailyMean(Array.from({ length: 12 }, () => 25));
    expect(partial.complete).toBe(false);
    expect(partial.value).toBeNull();

    const full = dailyMean(Array.from({ length: 18 }, () => 25));
    expect(full.complete).toBe(true);
    expect(full.value).toBe(25);
  });

  it('відсіює invalid значення (від’ємні та вище фізичної межі)', () => {
    expect(classifyQuality('PM10', -5)).toBe('invalid');
    expect(classifyQuality('CO', 500)).toBe('invalid');
    expect(classifyQuality('PM10', 35)).toBe('valid');

    const { series, rejected } = buildSeries([
      {
        measurement_time: '2025-05-01T10:00:00Z',
        pollutants: [
          { pollutant: 'PM10', value: 40, unit: 'ug/m3', quality: 'valid' },
          { pollutant: 'PM10', value: -10, unit: 'ug/m3', quality: 'invalid' }
        ]
      }
    ]);
    expect(series.PM10).toHaveLength(1);
    expect(rejected.PM10).toEqual({ invalid: 1, suspect: 0 });
  });

  it('погодинний індекс № 590 обирає найгіршу категорію з 5 речовин без CO та фіксує неповноту', () => {
    const aqi = hourlyAqi({
      'PM2.5': 16, // категорія 3 («Задовільний»)
      PM10: 20,    // категорія 1 («Добрий»)
      NO2: 15,     // категорія 1 («Добрий»)
      CO: 50       // ігнорується індексом № 590
    });

    expect(aqi.category.index).toBe(3);
    expect(aqi.incomplete).toBe(true);
    expect(aqi.sub_indices.CO).toBeUndefined();
  });
});