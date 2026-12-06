// npm run seed:year -- --station KYIV-01 --year 2025
// Генерує 8760 (8784 для високосного) годинних вимірювань PM2.5, PM10, NO2, SO2, O3, CO зі сезонністю,
// добовим циклом, шумом, пропусками (5–15 %), 3–5 піковими епізодами та кількома некоректними значеннями.
import 'dotenv/config';
import mongoose from 'mongoose';
import Station from '../models/Station.js';
import Measurement from '../models/Measurement.js';
import { POLLUTANTS, classifyQuality, worstQuality } from '../src/eco/units.js';
import { localMidnightUtc, localHour, hoursInYear } from '../src/eco/stats.js';

const args = Object.fromEntries(process.argv.slice(2).reduce((a, v, i, arr) => (v.startsWith('--') ? [...a, [v.slice(2), arr[i + 1]]] : a), []));
const code = args.station ?? 'KYIV-01';
const year = Number(args.year ?? 2025);
if (!Number.isInteger(year)) { console.error('Невірний --year'); process.exit(1); }

function mulberry32(a) { return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const seed = [...`${code}:${year}`].reduce((h, c) => (Math.imul(h, 31) + c.charCodeAt(0)) | 0, 7);
const rnd = mulberry32(seed);
const gauss = () => Math.sqrt(-2 * Math.log(1 - rnd())) * Math.cos(2 * Math.PI * rnd());
const ri = (a, b) => a + Math.floor(rnd() * (b - a + 1));

const N = hoursInYear(year);
const start = localMidnightUtc(year, 1, 1);
const UNIT = { 'PM2.5': 'ug/m3', PM10: 'ug/m3', NO2: 'ug/m3', SO2: 'ug/m3', O3: 'ug/m3', CO: 'mg/m3' };

// 1. Пропуски: поодинокі години + блоки по кілька діб до 5–15 % на речовину
const missing = {};
for (const p of POLLUTANTS) {
  const m = new Uint8Array(N);
  for (let h = 0; h < N; h++) if (rnd() < 0.02) m[h] = 1;
  const target = 0.06 + rnd() * 0.08;
  let cnt = m.reduce((a, b) => a + b, 0);
  while (cnt / N < target) {
    const s = ri(0, N - 1), len = ri(6, 96);
    for (let h = s; h < Math.min(N, s + len); h++) if (!m[h]) { m[h] = 1; cnt++; }
  }
  missing[p] = m;
}

// 2. Пікові епізоди (3–5): забруднення пилом/NO2 на 6–36 год
const episodes = Array.from({ length: ri(3, 5) }, () => ({ s: ri(0, N - 48), len: ri(6, 36), k: 2.5 + rnd() * 2.5 }));
const peak = (h) => episodes.reduce((m, e) => (h >= e.s && h < e.s + e.len ? Math.max(m, e.k) : m), 1);

// 3. Некоректні значення (від'ємні, вище фізичних меж)
const bad = new Map();
for (let i = 0; i < ri(8, 14); i++) {
  const p = POLLUTANTS[ri(0, 5)], h = ri(0, N - 1);
  bad.set(`${p}:${h}`, rnd() < 0.5 ? -(1 + Math.round(rnd() * 50)) : (p === 'CO' ? 500 : 9999));
}

const ar = Object.fromEntries(POLLUTANTS.map((p) => [p, 0]));
const docs = [];
for (let h = 0; h < N; h++) {
  const t = start + h * 3600e3;
  const hr = localHour(t);
  const doy = h / 24;
  const winter = Math.cos((2 * Math.PI * (doy - 15)) / 365);          // +1 взимку, −1 влітку
  const heat = Math.max(0, winter), summer = Math.max(0, -winter);
  const traffic = Math.exp(-((hr - 8) ** 2) / 8) + Math.exp(-((hr - 18) ** 2) / 8);
  const sun = Math.max(0, Math.sin((Math.PI * (hr - 6)) / 14));
  const base = {
    'PM2.5': (9 + 11 * heat) * (1 + 0.3 * traffic) * peak(h),
    PM10: (16 + 16 * heat) * (1 + 0.3 * traffic) * peak(h),
    NO2: (20 + 8 * heat) * (1 + 0.8 * traffic) * Math.min(peak(h), 2),
    SO2: (4 + 6 * heat) * (1 + 0.2 * traffic),
    O3: (35 + 35 * summer) * (0.5 + 0.9 * sun),
    CO: (0.3 + 0.3 * heat) * (1 + 0.5 * traffic) * Math.min(peak(h), 2)
  };
  const items = [];
  for (const p of POLLUTANTS) {
    ar[p] = 0.9 * ar[p] + 0.3 * gauss();                              // AR(1) шум
    if (missing[p][h]) continue;
    let v = base[p] * Math.exp(0.4 * ar[p]);
    if (bad.has(`${p}:${h}`)) v = bad.get(`${p}:${h}`);
    v = Math.round(v * 100) / 100;
    items.push({ pollutant: p, value: v, unit: UNIT[p], quality: classifyQuality(p, v) });
  }
  if (items.length) docs.push({ station_id: code, measurement_time: new Date(t), pollutants: items, quality: worstQuality(items.map((i) => i.quality)), source: 'generator' });
}

await mongoose.connect(process.env.MONGO_URI);
await Station.updateOne({ code }, { $setOnInsert: {
  name: `Станція ${code}`, city: 'Київ', latitude: 50.4501, longitude: 30.5234, code,
  population: 2952301, settlement_type: 'large_city'
} }, { upsert: true });
const [from, to] = [new Date(start), new Date(start + N * 3600e3)];
await Measurement.deleteMany({ station_id: code, measurement_time: { $gte: from, $lt: to } }); // перегенерація того ж року
for (let i = 0; i < docs.length; i += 1000) await Measurement.insertMany(docs.slice(i, i + 1000));

const stat = {};
for (const d of docs) for (const i of d.pollutants) { stat[i.pollutant] ??= { valid: 0, suspect: 0, invalid: 0 }; stat[i.pollutant][i.quality]++; }
console.log(`Станція ${code}, ${year}: ${N} годин, документів ${docs.length}, пікових епізодів ${episodes.length}`);
for (const p of POLLUTANTS) console.log(p.padEnd(6), stat[p], `пропусків ${((1 - Object.values(stat[p]).reduce((a, b) => a + b, 0) / N) * 100).toFixed(1)}%`);
await mongoose.disconnect();
