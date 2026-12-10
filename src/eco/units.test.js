import { describe, it, expect } from 'vitest';
import { toStandardUnit, toMgM3, classifyQuality, buildSeries } from './units.js';

describe('units.js — переведення одиниць вимірювання та якість даних', () => {
  it('переводить ppb у мкг/м3 через молярну масу (NO2)', () => {
    expect(toStandardUnit('NO2', 20, 'ppb')).toBeCloseTo(37.6323, 3);
  });

  it('зводить CO до мг/м3, а інші забруднювачі — до мкг/м3', () => {
    expect(toStandardUnit('CO', 2000, 'ug/m3')).toBe(2);
    expect(toStandardUnit('PM10', 0.05, 'mg/m3')).toBe(50);
    expect(toMgM3('NO2', 200)).toBe(0.2);
    expect(toMgM3('CO', 5)).toBe(5);
  });

  it('повертає NaN при спробі перевести тверді частинки (PM10) із ppb', () => {
    expect(Number.isNaN(toStandardUnit('PM10', 10, 'ppb'))).toBe(true);
  });

  it('відсіює invalid значення (від’ємні та вище фізичної межі) і рахує їх у rejected', () => {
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
});