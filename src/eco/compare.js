// Чисті функції: порівняння з нормативами. Запис в alerts виконує роут (тут лише формуються об'єкти).
import { pickRecord } from './norms/index.js';
import { gdk } from './norms/index.js';

export const gdkToStd = (pollutant, mgm3) => (mgm3 == null ? null : pollutant === 'CO' ? mgm3 : mgm3 * 1000);

/** Норматив речовини на дату у стандартних одиницях (мкг/м3, CO — мг/м3) */
export function getNormStd(pollutant, onDate = new Date()) {
  const r = pickRecord(gdk.records, pollutant, onDate);
  if (!r) return null;
  return {
    pollutant, gdk_mr: gdkToStd(pollutant, r.gdk_mr), gdk_sd: gdkToStd(pollutant, r.gdk_sd),
    hazard_class: r.hazard_class, source: r.source, valid_from: r.valid_from, approximate: !!r.approximate,
    limit_values: r.limit_values, norms_version: gdk.version
  };
}

export const kratnist = (c, norm) => c / norm;

/** Годинні значення проти ГДК м.р.; повертає події K > 1 */
export function hourlyAlerts(pollutant, points, norm) {
  if (!norm || norm.gdk_mr == null) return [];
  return points.filter((p) => p.v > norm.gdk_mr).map((p) => ({
    pollutant, period: 'hour', at: new Date(p.t), value: p.v, norm: norm.gdk_mr,
    norm_type: 'gdk_mr', k: kratnist(p.v, norm.gdk_mr), norm_source: norm.source
  }));
}

/** Добові середні (повні доби) проти ГДК с.д.; date 'YYYY-MM-DD' зберігається як UTC-північ цієї дати */
export function dailyAlerts(pollutant, daily, norm) {
  if (!norm || norm.gdk_sd == null) return [];
  return daily.filter((d) => d.complete && d.mean > norm.gdk_sd).map((d) => ({
    pollutant, period: 'day', at: new Date(`${d.date}T00:00:00Z`), value: d.mean, norm: norm.gdk_sd,
    norm_type: 'gdk_sd', k: kratnist(d.mean, norm.gdk_sd), norm_source: norm.source
  }));
}

/** Кількість перевищень граничних величин Порядку 827 (з допустимою кількістю на рік) */
export function limitValueChecks(norm, { hourly, daily, max8h }) {
  const lv = norm?.limit_values ?? {};
  const out = {};
  const check = (key, arr) => {
    if (!lv[key] || !arr) return;
    const limit = gdkToStd(norm.pollutant, lv[key].value);
    const count = arr.filter((v) => v > limit).length;
    out[key] = { limit, allowed: lv[key].allowed_exceedances, count, exceeded: count > lv[key].allowed_exceedances };
  };
  check('hourly', hourly); check('daily', daily); check('max8h', max8h);
  return out;
}
