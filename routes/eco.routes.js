import express from 'express';
import Station from '../models/Station.js';
import Measurement from '../models/Measurement.js';
import DailyStat from '../models/DailyStat.js';
import Alert from '../models/Alert.js';
import { handleError } from '../utils/handleError.js';
import { validate } from '../utils/validate.js';
import { POLLUTANTS, buildSeries, toMgM3 } from '../src/eco/units.js';
import { dailyStats, dailyMax8h, annualStats, percentile, localMidnightUtc } from '../src/eco/stats.js';
import { getNormStd, hourlyAlerts, dailyAlerts, limitValueChecks } from '../src/eco/compare.js';
import { hourlyAqi, annualIza, AQI_POLLUTANTS } from '../src/eco/indices.js';
import { dispersion } from '../src/eco/v7/dispersion.js';
import { waterDamage } from '../src/eco/v9/waterDamage.js';
import { variant7Schema, variant9Schema } from '../src/eco/schemas.js';
import { aqiUa, v7Norms, v9Norms, gdk } from '../src/eco/norms/index.js';

const router = express.Router();
const HOUR = 3600e3;

const ok = (res, data, passport, meta) => res.json({ success: true, data, ...(meta ? { meta } : {}), passport });
const bad = (res, status, error, fields) => res.status(status).json({ success: false, error, ...(fields ? { fields } : {}) });

const yearRange = (year) => [localMidnightUtc(year, 1, 1), localMidnightUtc(year + 1, 1, 1)];

async function loadSeries(code, fromMs, toMs) {
  const docs = await Measurement.find({
    station_id: code, measurement_time: { $gte: new Date(fromMs), $lt: new Date(toMs) }
  }).sort({ measurement_time: 1 }).lean();
  return buildSeries(docs);
}

const parseYear = (v) => {
  const y = Number(v ?? new Date().getFullYear() - 1);
  return Number.isInteger(y) && y >= 2000 && y <= 2100 ? y : null;
};

/** Річні показники станції (з них беруться фон Cф для Варіанту 7, ІЗА тощо) */
async function annualReport(code, year) {
  const [from, to] = yearRange(year);
  const { series, rejected } = await loadSeries(code, from, to);
  const onDate = new Date(Date.UTC(year, 6, 1));
  const pollutants = {};
  const means = {};
  for (const p of POLLUTANTS) {
    const pts = series[p];
    const stat = annualStats(pts, year);
    const norm = getNormStd(p, onDate);
    const daily = dailyStats(pts);
    const max8 = p === 'CO' || p === 'O3' ? dailyMax8h(pts) : null;
    const completeDaily = daily.filter((d) => d.complete);
    const exceed = {
      hours_above_gdk_mr: norm?.gdk_mr != null ? pts.filter((x) => x.v > norm.gdk_mr).length : null,
      days_above_gdk_sd: norm?.gdk_sd != null ? completeDaily.filter((d) => d.mean > norm.gdk_sd).length : null,
      limit_values: norm ? limitValueChecks(norm, {
        hourly: pts.map((x) => x.v), daily: completeDaily.map((d) => d.mean),
        max8h: max8 ? max8.filter((d) => d.complete).map((d) => d.max8h) : null
      }) : {}
    };
    let background = null;
    if (pts.length) {
      const sorted = pts.map((x) => x.v).sort((a, b) => a - b);
      const v = percentile(sorted, 98);
      background = { stat: 'p98_hourly', value_std: v, value_mgm3: toMgM3(p, v) };
    }
    if (stat.complete) means[p] = stat.hourly.mean;
    pollutants[p] = { ...stat, rejected: rejected[p], norm, exceed, background,
      max8h_daily_max: max8 ? Math.max(...max8.filter((d) => d.complete).map((d) => d.max8h), -Infinity) : undefined };
  }
  return { year, pollutants, iza: annualIza(means, onDate), norms_version: gdk.version };
}

// ---------- GET /api/eco/stations/:code/annual?year=2025 ----------
router.get('/stations/:code/annual', async (req, res) => {
  try {
    const year = parseYear(req.query.year);
    if (!year) return bad(res, 422, 'Помилка валідації', [{ field: 'year', message: 'Невірний рік' }]);
    const report = await annualReport(req.params.code, year);
    ok(res, report, {
      method: 'Постанова КМУ № 827 / Директива 2008/50/ЄС (повнота ≥ 90 %), наказ МОЗ № 52 (ГДК), ІЗА',
      formula: { mean: 'Σv/n (валідні години)', percentile: 'лінійна інтерполяція, (n−1)·p', IZA: 'Σ(Ci/ГДКсд,i)^ki', completeness: 'valid_hours/hours_in_year ≥ 0.9' },
      inputs: { station_id: req.params.code, year, quality_used: 'valid' },
      coefficients: { iza_k_by_class: gdk.iza_k_by_class },
      norms_version: gdk.version
    });
  } catch (e) { handleError(res, e); }
});

// ---------- GET /api/eco/stations/:code/stats?granularity=hour|day|year&pollutant=PM10&from=&to= ----------
router.get('/stations/:code/stats', async (req, res) => {
  try {
    const { granularity = 'day', pollutant = 'PM10' } = req.query;
    const fields = [];
    if (!POLLUTANTS.includes(pollutant)) fields.push({ field: 'pollutant', message: `Допустимо: ${POLLUTANTS.join(', ')}` });
    if (!['hour', 'day', 'year'].includes(granularity)) fields.push({ field: 'granularity', message: 'hour | day | year' });
    const year = parseYear(req.query.year ?? (req.query.from ? new Date(req.query.from).getUTCFullYear() : undefined));
    const [yFrom, yTo] = year ? yearRange(year) : [NaN, NaN];
    const from = req.query.from ? new Date(req.query.from).getTime() : yFrom;
    const to = req.query.to ? new Date(req.query.to).getTime() : yTo;
    if (!Number.isFinite(from) || !Number.isFinite(to) || from >= to) fields.push({ field: 'from/to', message: 'Потрібен коректний період або year' });
    if (fields.length) return bad(res, 422, 'Помилка валідації', fields);

    if (granularity === 'year') {
      const report = await annualReport(req.params.code, year ?? new Date(from).getUTCFullYear());
      return ok(res, report.pollutants[pollutant], { method: 'див. /annual', inputs: { ...req.query }, norms_version: gdk.version });
    }
    const { series } = await loadSeries(req.params.code, from, to);
    const norm = getNormStd(pollutant, new Date(from));
    const pts = series[pollutant];
    if (granularity === 'hour') {
      const data = pts.slice(0, 5000).map((p) => ({ time: new Date(p.t), value: p.v }));
      return ok(res, data, { method: 'Годинні валідні значення (мкг/м3, CO — мг/м3); порівняння з ГДК м.р.', inputs: { ...req.query }, coefficients: { gdk_mr: norm?.gdk_mr }, norms_version: gdk.version },
        { count: data.length, truncated: pts.length > 5000 });
    }
    const daily = dailyStats(pts);
    const max8 = pollutant === 'CO' || pollutant === 'O3' ? new Map(dailyMax8h(pts).map((d) => [d.date, d.max8h])) : null;
    const data = daily.map((d) => ({ ...d, ...(max8 ? { max8h: max8.get(d.date) ?? null } : {}) }));
    ok(res, data, {
      method: 'Добові середні за Europe/Kyiv, повнота ≥ 18/24 год; для CO/O3 — макс. ковзне 8-год',
      formula: { daily_mean: 'Σv/n, n ≥ 18', max8h: 'max ковзного 8-год середнього (≥ 6 з 8 значень)' },
      inputs: { ...req.query, from: new Date(from), to: new Date(to) },
      coefficients: { gdk_sd: norm?.gdk_sd, gdk_mr: norm?.gdk_mr },
      norms_version: gdk.version
    }, { count: data.length, gdk_sd: norm?.gdk_sd ?? null });
  } catch (e) { handleError(res, e); }
});

// ---------- GET /api/eco/stations/:code/aqi?at=2025-07-01T12:00:00Z (за замовчуванням — остання година) ----------
router.get('/stations/:code/aqi', async (req, res) => {
  try {
    let doc;
    if (req.query.at) {
      const at = new Date(req.query.at);
      if (Number.isNaN(at.getTime())) return bad(res, 422, 'Помилка валідації', [{ field: 'at', message: 'Невірна дата' }]);
      at.setUTCMinutes(0, 0, 0);
      doc = await Measurement.findOne({ station_id: req.params.code, measurement_time: at }).lean();
    } else {
      doc = await Measurement.findOne({ station_id: req.params.code }).sort({ measurement_time: -1 }).lean();
    }
    if (!doc) return bad(res, 404, 'Вимірювань на цей момент немає');
    const { series } = buildSeries([doc]);
    const values = {};
    for (const p of AQI_POLLUTANTS) if (series[p][0]) values[p] = series[p][0].v;
    const aqi = hourlyAqi(values);
    ok(res, { time: doc.measurement_time, ...aqi }, {
      method: 'Наказ Міндовкілля від 24.03.2025 № 590, Порядок п. 6, додаток 1: категорія години = найгірша з 5 речовин (без CO)',
      formula: { category: 'max(категорія_i), i ∈ {PM2.5, PM10, O3, NO2, SO2}', rounding: 'C округлюється до цілого (ROUND_HALF_UP)' },
      inputs: { station_id: req.params.code, time: doc.measurement_time, values_ugm3: values },
      coefficients: { breakpoints_upper: aqiUa.pollutants },
      norms_version: aqiUa.version, norms_sources: [aqiUa.source]
    });
  } catch (e) { handleError(res, e); }
});

// ---------- POST /api/eco/stations/:code/recompute?year=2025: daily_stats + alerts ----------
router.post('/stations/:code/recompute', async (req, res) => {
  try {
    const year = parseYear(req.query.year);
    if (!year) return bad(res, 422, 'Помилка валідації', [{ field: 'year', message: 'Невірний рік' }]);
    const code = req.params.code;
    const [from, to] = yearRange(year);
    const { series } = await loadSeries(code, from, to);
    const onDate = new Date(Date.UTC(year, 6, 1));
    const statOps = [], alertDocs = [];
    for (const p of POLLUTANTS) {
      const norm = getNormStd(p, onDate);
      const daily = dailyStats(series[p]);
      const m8 = p === 'CO' || p === 'O3' ? new Map(dailyMax8h(series[p]).map((d) => [d.date, d.max8h])) : null;
      for (const d of daily) {
        const doc = { station_id: code, pollutant: p, date: d.date, mean: d.mean, max: d.max, max8h: m8?.get(d.date) ?? null, n: d.n, complete: d.complete };
        statOps.push({ updateOne: { filter: { station_id: code, pollutant: p, date: d.date }, update: { $set: doc }, upsert: true } });
      }
      alertDocs.push(...hourlyAlerts(p, series[p], norm), ...dailyAlerts(p, daily, norm));
    }
    if (statOps.length) await DailyStat.bulkWrite(statOps);
    const alertOps = alertDocs.map((a) => ({ updateOne: {
      filter: { station_id: code, pollutant: a.pollutant, period: a.period, at: a.at, norm_type: a.norm_type },
      update: { $set: { ...a, station_id: code } }, upsert: true } }));
    if (alertOps.length) await Alert.bulkWrite(alertOps);
    res.json({ success: true, data: { daily_stats: statOps.length, alerts: alertOps.length } });
  } catch (e) { handleError(res, e); }
});

router.get('/stations/:code/alerts', async (req, res) => {
  try {
    const data = await Alert.find({ station_id: req.params.code }).sort({ at: 1 }).limit(Number(req.query.limit) || 200).lean();
    res.json({ success: true, data, meta: { count: data.length } });
  } catch (e) { handleError(res, e); }
});

// ---------- довідники для форм ----------
router.get('/norms/v9', (req, res) => res.json({ success: true, data: {
  kkat: v9Norms.kkat.values, regions: Object.keys(v9Norms.kr.values),
  reference_substances: v9Norms.reference_substances.values, version: v9Norms.version } }));
router.get('/norms/v7', (req, res) => res.json({ success: true, data: {
  A: v7Norms.records.A, pollutants: gdk.records.filter((r) => r.gdk_mr != null).map((r) => r.pollutant) } }));

// ---------- POST /api/eco/variant7 ----------
router.post('/variant7', validate(variant7Schema), async (req, res) => {
  try {
    const body = req.body;
    let background = {};
    if (body.station_id) {
      const year = body.year ?? new Date().getFullYear() - 1;
      const rep = await annualReport(body.station_id, year);
      for (const [p, v] of Object.entries(rep.pollutants)) if (v.background) background[p] = v.background.value_mgm3;
    }
    const substances = body.substances.map((s) => ({ ...s, cf: s.cf ?? background[s.pollutant] ?? 0 }));
    const { results, passport } = dispersion({ ...body, substances });
    passport.inputs.background_source = body.station_id ? `станція ${body.station_id}, P98 годинних значень за ${body.year ?? new Date().getFullYear() - 1}` : 'введено вручну / 0';
    ok(res, results, passport);
  } catch (e) { handleError(res, e); }
});

// ---------- POST /api/eco/variant9 ----------
router.post('/variant9', validate(variant9Schema), (req, res) => {
  try {
    const { data, passport } = waterDamage(req.body);
    ok(res, data, passport);
  } catch (e) {
    if (e instanceof RangeError) return bad(res, 422, 'Помилка валідації', [{ field: 'year', message: e.message }]);
    handleError(res, e);
  }
});

export default router;
