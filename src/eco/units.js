// Чисті функції: одиниці та контроль якості значень. Без Express/Mongoose.

export const POLLUTANTS = ['PM2.5', 'PM10', 'NO2', 'SO2', 'O3', 'CO'];
export const MOLAR_MASS = { NO2: 46.0055, SO2: 64.066, O3: 47.998, CO: 28.01 }; // г/моль
export const MOLAR_VOLUME = 24.45;                                               // л/моль, 25 °C

// Фізичні межі (стандартні одиниці: мкг/м3, CO — мг/м3). Вище max — invalid, вище suspect — suspect.
export const PHYS_LIMITS = {
  'PM2.5': { max: 1000, suspect: 500 },
  PM10: { max: 2000, suspect: 1000 },
  NO2: { max: 2000, suspect: 800 },
  SO2: { max: 3000, suspect: 1000 },
  O3: { max: 1000, suspect: 500 },
  CO: { max: 100, suspect: 40 }
};

/** Перерахунок у стандартні одиниці: мкг/м3 (CO — мг/м3). C_мкг/м3 = C_ppb · M / 24.45 */
export function toStandardUnit(pollutant, value, unit) {
  if (!Number.isFinite(value)) return NaN;
  const isCO = pollutant === 'CO';
  switch (unit) {
    case 'ppb': {
      const ug = (value * MOLAR_MASS[pollutant]) / MOLAR_VOLUME;
      if (!MOLAR_MASS[pollutant]) return NaN;           // для PM ppb не має сенсу
      return isCO ? ug / 1000 : ug;
    }
    case 'ppm': return toStandardUnit(pollutant, value * 1000, 'ppb');
    case 'mg/m3': return isCO ? value : value * 1000;
    case 'ug/m3': return isCO ? value / 1000 : value;
    default: return NaN;
  }
}

/** Мкг/м3 (CO — мг/м3) → мг/м3 для порівняння з ГДК та ОНД-86 */
export const toMgM3 = (pollutant, stdValue) => (pollutant === 'CO' ? stdValue : stdValue / 1000);

/** Прапорець якості значення у стандартних одиницях */
export function classifyQuality(pollutant, stdValue) {
  const lim = PHYS_LIMITS[pollutant];
  if (!lim || !Number.isFinite(stdValue) || stdValue < 0 || stdValue > lim.max) return 'invalid';
  return stdValue > lim.suspect ? 'suspect' : 'valid';
}

export function worstQuality(list) {
  if (list.includes('invalid')) return 'invalid';
  return list.includes('suspect') ? 'suspect' : 'valid';
}

/**
 * Будує ряди {t, v} по речовинах зі стандартних одиниць з документів Measurement.
 * invalid/suspect відкидаються з агрегатів, але лічильники повертаються (у БД нічого не видаляється).
 */
export function buildSeries(docs) {
  const series = {};
  const rejected = {};
  for (const p of POLLUTANTS) { series[p] = []; rejected[p] = { invalid: 0, suspect: 0 }; }
  for (const doc of docs) {
    const t = new Date(doc.measurement_time).getTime();
    for (const item of doc.pollutants ?? []) {
      const v = toStandardUnit(item.pollutant, item.value, item.unit);
      // quality із БД береться, але перевіряється повторно за фізичними межами
      const q = worstQuality([item.quality ?? 'valid', classifyQuality(item.pollutant, v)]);
      if (q === 'valid') series[item.pollutant]?.push({ t, v });
      else if (rejected[item.pollutant]) rejected[item.pollutant][q] += 1;
    }
  }
  return { series, rejected };
}
