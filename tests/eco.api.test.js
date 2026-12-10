import { describe, it, expect, vi, beforeEach } from 'vitest';
import request from 'supertest';
import app from '../app.js';
import Measurement from '../models/Measurement.js';
import DailyStat from '../models/DailyStat.js';
import Alert from '../models/Alert.js';

const mockFind = (docs) =>
  vi.spyOn(Measurement, 'find').mockReturnValue({ sort: () => ({ lean: async () => docs }) });

const hourDoc = (iso, pollutants) => ({
  station_id: 'KYIV-01',
  measurement_time: new Date(iso),
  pollutants: pollutants.map(([pollutant, value]) => ({ pollutant, value, unit: 'ug/m3', quality: 'valid' }))
});

describe('GET /api/eco/stations/:code/stats', () => {
  beforeEach(() => vi.restoreAllMocks());

  it('granularity=hour: повертає годинні значення та meta.count', async () => {
    mockFind([hourDoc('2025-06-01T10:00:00Z', [['PM10', 40]]), hourDoc('2025-06-01T11:00:00Z', [['PM10', 55]])]);

    const res = await request(app)
      .get('/api/eco/stations/KYIV-01/stats')
      .query({ granularity: 'hour', pollutant: 'PM10', year: 2025 });

    expect(res.status).toBe(200);
    expect(res.body.data.map((p) => p.value)).toEqual([40, 55]);
    expect(res.body.meta).toEqual({ count: 2, truncated: false });
    expect(res.body.passport).toHaveProperty('norms_version');
  });

  it('granularity=day (за замовчуванням): повертає добові статистики; неповна доба має complete: false', async () => {
    mockFind([hourDoc('2025-06-01T10:00:00Z', [['PM10', 40]])]);

    const res = await request(app)
      .get('/api/eco/stations/KYIV-01/stats')
      .query({ pollutant: 'PM10', year: 2025 });

    expect(res.status).toBe(200);
    expect(res.body.data).toHaveLength(1);
    expect(res.body.data[0]).toMatchObject({ date: '2025-06-01', n: 1, complete: false });
    expect(res.body.meta).toHaveProperty('count', 1);
    expect(res.body.meta).toHaveProperty('gdk_sd');
  });

  it('granularity=day для CO додає max8h', async () => {
    mockFind([hourDoc('2025-06-01T10:00:00Z', [['CO', 1]])]);

    const res = await request(app)
      .get('/api/eco/stations/KYIV-01/stats')
      .query({ granularity: 'day', pollutant: 'CO', year: 2025 });

    expect(res.status).toBe(200);
    expect(res.body.data[0]).toHaveProperty('max8h');
  });

  it('granularity=year: повертає річну статистику речовини', async () => {
    mockFind([hourDoc('2025-06-01T10:00:00Z', [['PM10', 40]])]);

    const res = await request(app)
      .get('/api/eco/stations/KYIV-01/stats')
      .query({ granularity: 'year', pollutant: 'PM10', year: 2025 });

    expect(res.status).toBe(200);
    expect(res.body.data).toHaveProperty('background');
    expect(res.body.data).toHaveProperty('exceed');
  });

  it('повертає 422 при невідомій речовині та неправильній granularity', async () => {
    const res = await request(app)
      .get('/api/eco/stations/KYIV-01/stats')
      .query({ granularity: 'week', pollutant: 'XYZ', year: 2025 });

    expect(res.status).toBe(422);
    expect(res.body.success).toBe(false);
    expect(res.body.fields.map((f) => f.field)).toEqual(expect.arrayContaining(['pollutant', 'granularity']));
  });

  it('повертає 422, якщо from >= to', async () => {
    const res = await request(app)
      .get('/api/eco/stations/KYIV-01/stats')
      .query({ from: '2025-06-02T00:00:00Z', to: '2025-06-01T00:00:00Z' });

    expect(res.status).toBe(422);
    expect(res.body.fields.map((f) => f.field)).toContain('from/to');
  });

  it('повертає 500 при помилці БД', async () => {
    vi.spyOn(Measurement, 'find').mockImplementation(() => {
      throw new Error('db down');
    });

    const res = await request(app).get('/api/eco/stations/KYIV-01/stats').query({ year: 2025 });

    expect(res.status).toBe(500);
    expect(res.body.success).toBe(false);
  });
});

describe('GET /api/eco/stations/:code/aqi', () => {
  beforeEach(() => vi.restoreAllMocks());

  it('без параметра at бере останнє вимірювання та повертає категорію індексу', async () => {
    vi.spyOn(Measurement, 'findOne').mockReturnValue({
      sort: () => ({
        lean: async () => hourDoc('2025-06-01T12:00:00Z', [['PM2.5', 16], ['PM10', 20], ['NO2', 15]])
      })
    });

    const res = await request(app).get('/api/eco/stations/KYIV-01/aqi');

    expect(res.status).toBe(200);
    expect(res.body.data.category.index).toBe(3);
    expect(res.body.data.incomplete).toBe(true);
    expect(res.body.passport).toHaveProperty('norms_version');
  });

  it('з параметром at округлює час до години й шукає за ним', async () => {
    const spy = vi.spyOn(Measurement, 'findOne').mockReturnValue({
      lean: async () => hourDoc('2025-06-01T12:00:00Z', [['PM10', 20]])
    });

    const res = await request(app)
      .get('/api/eco/stations/KYIV-01/aqi')
      .query({ at: '2025-06-01T12:34:56Z' });

    expect(res.status).toBe(200);
    expect(spy.mock.calls[0][0].measurement_time.toISOString()).toBe('2025-06-01T12:00:00.000Z');
  });

  it('повертає 422 при некоректній даті at', async () => {
    const res = await request(app).get('/api/eco/stations/KYIV-01/aqi').query({ at: 'not-a-date' });

    expect(res.status).toBe(422);
    expect(res.body.fields[0].field).toBe('at');
  });

  it('повертає 404, якщо вимірювань немає', async () => {
    vi.spyOn(Measurement, 'findOne').mockReturnValue({ sort: () => ({ lean: async () => null }) });

    const res = await request(app).get('/api/eco/stations/KYIV-01/aqi');

    expect(res.status).toBe(404);
    expect(res.body.success).toBe(false);
  });
});

describe('POST /api/eco/stations/:code/recompute', () => {
  beforeEach(() => vi.restoreAllMocks());

  it('перераховує daily_stats та alerts і записує їх через bulkWrite', async () => {
    mockFind([
      hourDoc('2025-06-01T10:00:00Z', [['NO2', 200]]),
      hourDoc('2025-06-01T11:00:00Z', [['NO2', 250]])
    ]);
    const statsWrite = vi.spyOn(DailyStat, 'bulkWrite').mockResolvedValue({});
    const alertsWrite = vi.spyOn(Alert, 'bulkWrite').mockResolvedValue({});

    const res = await request(app).post('/api/eco/stations/KYIV-01/recompute').query({ year: 2025 });

    expect(res.status).toBe(200);
    expect(res.body.data.daily_stats).toBeGreaterThan(0);
    expect(res.body.data.alerts).toBeGreaterThan(0);
    expect(statsWrite).toHaveBeenCalledOnce();
    expect(alertsWrite).toHaveBeenCalledOnce();
    expect(statsWrite.mock.calls[0][0][0].updateOne.upsert).toBe(true);
  });

  it('без даних не викликає bulkWrite', async () => {
    mockFind([]);
    const statsWrite = vi.spyOn(DailyStat, 'bulkWrite').mockResolvedValue({});
    const alertsWrite = vi.spyOn(Alert, 'bulkWrite').mockResolvedValue({});

    const res = await request(app).post('/api/eco/stations/KYIV-01/recompute').query({ year: 2025 });

    expect(res.status).toBe(200);
    expect(res.body.data).toEqual({ daily_stats: 0, alerts: 0 });
    expect(statsWrite).not.toHaveBeenCalled();
    expect(alertsWrite).not.toHaveBeenCalled();
  });

  it('повертає 422 при некоректному році', async () => {
    const res = await request(app).post('/api/eco/stations/KYIV-01/recompute').query({ year: 1800 });

    expect(res.status).toBe(422);
  });
});

describe('GET /api/eco/stations/:code/alerts', () => {
  beforeEach(() => vi.restoreAllMocks());

  it('повертає список alerts станції з meta.count та застосовує limit', async () => {
    const limit = vi.fn(() => ({ lean: async () => [{ pollutant: 'NO2', period: 'hour' }] }));
    const find = vi.spyOn(Alert, 'find').mockReturnValue({ sort: () => ({ limit }) });

    const res = await request(app).get('/api/eco/stations/KYIV-01/alerts').query({ limit: 10 });

    expect(res.status).toBe(200);
    expect(res.body.meta.count).toBe(1);
    expect(find).toHaveBeenCalledWith({ station_id: 'KYIV-01' });
    expect(limit).toHaveBeenCalledWith(10);
  });

  it('використовує limit 200 за замовчуванням', async () => {
    const limit = vi.fn(() => ({ lean: async () => [] }));
    vi.spyOn(Alert, 'find').mockReturnValue({ sort: () => ({ limit }) });

    await request(app).get('/api/eco/stations/KYIV-01/alerts');

    expect(limit).toHaveBeenCalledWith(200);
  });
});

describe('GET /api/eco/norms/*', () => {
  it('/norms/v9 повертає довідники для форми Варіанту 9', async () => {
    const res = await request(app).get('/api/eco/norms/v9');

    expect(res.status).toBe(200);
    expect(res.body.data.regions).toContain('Черкаська');
    expect(res.body.data).toHaveProperty('kkat');
    expect(res.body.data).toHaveProperty('reference_substances');
    expect(res.body.data).toHaveProperty('version');
  });

  it('/norms/v7 повертає коефіцієнт A та лише речовини з ГДК м.р.', async () => {
    const res = await request(app).get('/api/eco/norms/v7');

    expect(res.status).toBe(200);
    expect(res.body.data).toHaveProperty('A');
    expect(res.body.data.pollutants).toContain('NO2');
    expect(res.body.data.pollutants).not.toContain('PM10');
  });
});

describe('Загальні поведінки застосунку', () => {
  it('невідомий маршрут повертає 404 у єдиному форматі помилки', async () => {
    const res = await request(app).get('/api/eco/unknown');

    expect(res.status).toBe(404);
    expect(res.body.success).toBe(false);
    expect(res.body.error).toContain('/api/eco/unknown');
  });
});