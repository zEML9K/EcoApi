import { describe, it, expect } from 'vitest';
import { getNormStd, hourlyAlerts, dailyAlerts, limitValueChecks } from './compare.js';

describe('compare.js — фіксація перевищень (alerts) та контроль Порядку № 827', () => {
  it('створює годинні alerts лише при кратності K > 1', () => {
    const normNo2 = getNormStd('NO2', new Date('2025-07-01T00:00:00Z'));
    const hourlyPts = [
      { t: Date.UTC(2025, 6, 1, 10), v: 200 },
      { t: Date.UTC(2025, 6, 1, 11), v: 250 }
    ];
    const hAlerts = hourlyAlerts('NO2', hourlyPts, normNo2);
    expect(hAlerts).toHaveLength(1);
    expect(hAlerts[0]).toMatchObject({ pollutant: 'NO2', period: 'hour', k: 1.25 });
  });

  it('створює добові alerts лише для повних діб із перевищенням ГДК с.д.', () => {
    const normNo2 = getNormStd('NO2', new Date('2025-07-01T00:00:00Z'));
    const dailyPts = [
      { date: '2025-07-01', mean: 40, complete: true },
      { date: '2025-07-02', mean: 60, complete: true },
      { date: '2025-07-03', mean: 80, complete: false }
    ];
    const dAlerts = dailyAlerts('NO2', dailyPts, normNo2);
    expect(dAlerts).toHaveLength(1);
    expect(dAlerts[0]).toMatchObject({ pollutant: 'NO2', period: 'day', k: 1.5 });
  });

  it('фіксує порушення граничної величини Порядку № 827 при > 35 добах перевищення PM10', () => {
    const normPm10 = getNormStd('PM10', new Date('2025-07-01T00:00:00Z'));
    const checks = limitValueChecks(normPm10, { daily: Array.from({ length: 36 }, () => 55) });
    expect(checks.daily).toMatchObject({ limit: 50, allowed: 35, count: 36, exceeded: true });
  });
});