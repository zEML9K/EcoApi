import { describe, it, expect } from 'vitest';
import {
  localDateKey,
  localMidnightUtc,
  dailyMean,
  dailyStats,
  rolling8h,
  dailyMax8h,
  percentile
} from './stats.js';

const HOUR = 3600e3;

describe('stats.js — час Europe/Kyiv, повнота доби, ковзне 8-год середнє та перцентилі', () => {
  it('визначає календарну дату за київським часом (22:00 UTC 31 грудня = 1 січня)', () => {
    const utcMs = Date.UTC(2025, 11, 31, 22, 0, 0);
    expect(localDateKey(utcMs)).toBe('2026-01-01');
  });

  it('неповна доба (< 18 годин із 24) повертає complete: false і null', () => {
    const partial = dailyMean(Array.from({ length: 12 }, () => 25));
    expect(partial.complete).toBe(false);
    expect(partial.value).toBeNull();

    const full = dailyMean(Array.from({ length: 18 }, () => 25));
    expect(full.complete).toBe(true);
    expect(full.value).toBe(25);
  });

  it('дотримується порогу повноти 18 год у день переходу на зимовий час (25-годинна доба)', () => {
    const startUtc = localMidnightUtc(2025, 10, 26);
    const pts18 = Array.from({ length: 18 }, (_, i) => ({ t: startUtc + i * HOUR, v: 30 }));
    const stats = dailyStats(pts18);
    expect(stats).toHaveLength(1);
    expect(stats[0]).toMatchObject({ date: '2025-10-26', mean: 30, n: 18, complete: true });
  });

  it('не рахує ковзне 8-годинне середнє, якщо у вікні менше 6 валідних годин', () => {
    const base = localMidnightUtc(2025, 6, 15);
    const fivePts = Array.from({ length: 5 }, (_, i) => ({ t: base + i * HOUR, v: 4 }));
    expect(rolling8h(fivePts)).toHaveLength(0);
  });

  it('обчислює ковзне 8-годинне середнє за наявності >= 6 значень та знаходить добовий максимум', () => {
    const base = localMidnightUtc(2025, 6, 15);
    const sixPts = [2, 4, 6, 8, 10, 12].map((v, i) => ({ t: base + i * HOUR, v }));
    const rolled = rolling8h(sixPts);
    expect(rolled).toHaveLength(1);
    expect(rolled[0].v).toBe(7);

    const fullDayPts = Array.from({ length: 24 }, (_, h) => ({
      t: base + h * HOUR,
      v: h >= 8 && h < 16 ? 10 : 2
    }));
    const max8 = dailyMax8h(fullDayPts);
    expect(max8[0]).toMatchObject({ date: '2025-06-15', max8h: 10, complete: true });
  });

  it('обчислює перцентилі P90.4 та P98 лінійною інтерполяцією', () => {
    const arr = Array.from({ length: 365 }, (_, i) => i + 1);
    expect(percentile(arr, 90.4)).toBeCloseTo(330.056, 3);
    expect(percentile(arr, 98)).toBeCloseTo(357.72, 2);
  });
});