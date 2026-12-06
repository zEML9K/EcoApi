// Чисті функції: добові/річні агрегати за Europe/Kyiv. Без Express/Mongoose.
const TZ = 'Europe/Kyiv';
const HOUR = 3600e3;
const fmt = new Intl.DateTimeFormat('en-CA', {
  timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit',
  hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23'
});

function localParts(ms) {
  const o = {};
  for (const p of fmt.formatToParts(new Date(ms))) o[p.type] = p.value;
  return o;
}
export const localDateKey = (ms) => { const p = localParts(ms); return `${p.year}-${p.month}-${p.day}`; };
export const localHour = (ms) => Number(localParts(ms).hour);
export function tzOffsetMs(ms) {
  const p = localParts(ms);
  return Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute, +p.second) - Math.floor(ms / 1000) * 1000;
}
/** UTC-момент локальної півночі Kyiv для (рік, місяць 1..12, день) */
export function localMidnightUtc(y, m, d) {
  const base = Date.UTC(y, m - 1, d);
  const g = base - tzOffsetMs(base);
  return base - tzOffsetMs(g);
}
export const isLeap = (y) => (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
export const hoursInYear = (y) => (isLeap(y) ? 8784 : 8760);

/** Лабораторний приклад: добове середнє з перевіркою повноти (>= 18 з 24 год) */
export function dailyMean(hourly, { minHours = 18 } = {}) {
  const valid = hourly.filter((v) => Number.isFinite(v));
  if (valid.length < minHours) return { value: null, n: valid.length, complete: false };
  return { value: valid.reduce((a, v) => a + v, 0) / valid.length, n: valid.length, complete: true };
}

function groupByLocalDay(points) {
  const m = new Map();
  for (const p of points) {
    const k = localDateKey(p.t);
    if (!m.has(k)) m.set(k, []);
    m.get(k).push(p);
  }
  return [...m.entries()].sort((a, b) => a[0].localeCompare(b[0]));
}

/** Добові середні [{date, mean|null, max, n, complete}] */
export function dailyStats(points, opts) {
  return groupByLocalDay(points).map(([date, pts]) => {
    const r = dailyMean(pts.map((p) => p.v), opts);
    return { date, mean: r.value, max: Math.max(...pts.map((p) => p.v)), n: r.n, complete: r.complete };
  });
}

/** Ковзне 8-год середнє (на кінець вікна); потрібно >= minValid з 8 значень (75 %) */
export function rolling8h(points, { minValid = 6 } = {}) {
  if (!points.length) return [];
  const map = new Map(points.map((p) => [Math.round(p.t / HOUR), p.v]));
  const hs = [...map.keys()];
  const lo = Math.min(...hs), hi = Math.max(...hs), out = [];
  for (let h = lo; h <= hi; h++) {
    let s = 0, c = 0;
    for (let k = 0; k < 8; k++) { const v = map.get(h - k); if (v !== undefined) { s += v; c++; } }
    if (c >= minValid) out.push({ t: h * HOUR, v: s / c });
  }
  return out;
}

/** Максимальне ковзне 8-год середнє за добу (для CO та O3): [{date, max8h|null, n, complete}] */
export function dailyMax8h(points, { minHours = 18 } = {}) {
  return groupByLocalDay(rolling8h(points)).map(([date, pts]) => ({
    date, max8h: pts.length >= minHours ? Math.max(...pts.map((p) => p.v)) : null,
    n: pts.length, complete: pts.length >= minHours
  }));
}

/** Перцентиль з лінійною інтерполяцією (як PERCENTILE.INC): для 365 значень P90.4 ≈ 36-те найбільше */
export function percentile(sortedAsc, p) {
  const n = sortedAsc.length;
  if (!n) return null;
  const pos = ((n - 1) * p) / 100;
  const lo = Math.floor(pos), hi = Math.ceil(pos);
  return sortedAsc[lo] + (sortedAsc[hi] - sortedAsc[lo]) * (pos - lo);
}

export function describe(values) {
  if (!values.length) return null;
  const s = [...values].sort((a, b) => a - b);
  return {
    n: s.length,
    mean: s.reduce((a, v) => a + v, 0) / s.length,
    median: percentile(s, 50), min: s[0], max: s[s.length - 1],
    p90_4: percentile(s, 90.4), p98: percentile(s, 98)
  };
}

/** Річна статистика: повнота >= 90 % годинних значень, інакше complete=false і значення не обчислюються */
export function annualStats(points, year, { minCompleteness = 0.9 } = {}) {
  const expected = hoursInYear(year);
  const completeness = points.length / expected;
  const base = { year, hours_valid: points.length, hours_expected: expected, completeness, complete: completeness >= minCompleteness };
  if (!base.complete) return { ...base, hourly: null, daily: null };
  const daily = dailyStats(points).filter((d) => d.complete);
  return {
    ...base,
    hourly: describe(points.map((p) => p.v)),
    daily: { days_complete: daily.length, ...describe(daily.map((d) => d.mean)) }
  };
}
