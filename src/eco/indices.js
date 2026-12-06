// Чисті функції: індекс якості повітря за наказом Міндовкілля № 590 та ІЗА.
import Decimal from 'decimal.js';
import { aqiUa, gdk, pickRecord } from './norms/index.js';
import { gdkToStd } from './compare.js';

export const AQI_POLLUTANTS = ['PM2.5', 'PM10', 'O3', 'NO2', 'SO2']; // CO не входить

function categoryOf(pollutant, conc) {
  // таблиця в цілих мкг/м3 → округлення до цілого (ROUND_HALF_UP)
  const c = new Decimal(conc).toDecimalPlaces(0, Decimal.ROUND_HALF_UP).toNumber();
  const upper = aqiUa.pollutants[pollutant].upper;
  const i = upper.findIndex((u) => c <= u);
  const idx = i === -1 ? 6 : i + 1;
  return { ...aqiUa.categories[idx - 1], rounded: c };
}

/**
 * Погодинний індекс: values = { 'PM2.5': мкг/м3, ... } (відсутні/нечислові ігноруються).
 * Загальна категорія = найгірша; incomplete=true, якщо виміряно не всі 5 речовин.
 */
export function hourlyAqi(values) {
  const sub = {};
  for (const p of AQI_POLLUTANTS) {
    const v = values[p];
    if (Number.isFinite(v)) sub[p] = { value: v, ...categoryOf(p, v) };
  }
  const present = Object.keys(sub);
  if (!present.length) return { category: null, sub_indices: {}, incomplete: true, missing: [...AQI_POLLUTANTS], dominant: [] };
  const worst = Math.max(...present.map((p) => sub[p].index));
  return {
    category: aqiUa.categories[worst - 1],
    sub_indices: sub,
    dominant: present.filter((p) => sub[p].index === worst),
    incomplete: present.length < AQI_POLLUTANTS.length,
    missing: AQI_POLLUTANTS.filter((p) => !present.includes(p))
  };
}

/** Річний ІЗА = Σ (C_i / ГДК_сд,i)^k_i; annualMeans у стандартних одиницях */
export function annualIza(annualMeans, onDate = new Date()) {
  const terms = [];
  let sum = 0;
  for (const [pollutant, c] of Object.entries(annualMeans)) {
    if (!Number.isFinite(c)) continue;
    const rec = pickRecord(gdk.records, pollutant, onDate);
    if (!rec || rec.gdk_sd == null) continue;
    const gdkSd = gdkToStd(pollutant, rec.gdk_sd);
    const k = gdk.iza_k_by_class[String(rec.hazard_class)];
    const term = Math.pow(c / gdkSd, k);
    sum += term;
    terms.push({ pollutant, c_annual: c, gdk_sd: gdkSd, hazard_class: rec.hazard_class, k, term });
  }
  return { iza: sum, n: terms.length, terms, norms_version: gdk.version };
}
