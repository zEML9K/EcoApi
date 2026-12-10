import { describe, it, expect } from 'vitest';
import {
  meanConcentration,
  dischargeMass,
  indexedGamma,
  relativeHazard,
  waterDamage
} from './waterDamage.js';

function expectSigFigs(actual, expected, sigFigs = 3) {
  expect(Number(actual.toPrecision(sigFigs))).toBe(Number(expected.toPrecision(sigFigs)));
}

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

  it('граничні випадки: без перевищення, без дозволу (ф. 4), правила Ai, точність decimal.js', () => {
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