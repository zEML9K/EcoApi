import { describe, it, expect } from 'vitest';
import { hourlyAqi, annualIza } from './indices.js';

describe('indices.js — індекс якості повітря за наказом № 590 та річний ІЗА', () => {
  it('погодинний індекс № 590 обирає найгіршу категорію з 5 речовин без CO та фіксує неповноту', () => {
    const aqi = hourlyAqi({
      'PM2.5': 16,
      PM10: 20,
      NO2: 15,
      CO: 50
    });

    expect(aqi.category.index).toBe(3);
    expect(aqi.incomplete).toBe(true);
    expect(aqi.sub_indices.CO).toBeUndefined();
  });

  it('річний ІЗА підносить відношення C/ГДК с.д. до степеня ki залежно від класу небезпеки', () => {
    const izaRes = annualIza(
      { O3: 30, PM10: 25, CO: 3 },
      new Date('2025-07-01T00:00:00Z')
    );
    expect(izaRes.iza).toBeCloseTo(2.5, 5);
    expect(izaRes.n).toBe(3);
  });
});