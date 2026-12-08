import { describe, it, expect, vi, beforeEach } from 'vitest';
import express from 'express';
import request from 'supertest';
import ecoRouter from '../routes/eco.routes.js';
import Measurement from '../models/Measurement.js';

const app = express();
app.use(express.json());
app.use('/api/eco', ecoRouter);

describe('REST API екологічного моніторингу (/api/eco)', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  describe('GET /api/eco/stations/:code/annual', () => {
    it('повертає 200, структуру річної статистики, ІЗА та фон Cф', async () => {
      vi.spyOn(Measurement, 'find').mockReturnValue({
        sort: () => ({
          lean: async () => [
            {
              station_id: 'KYIV-01',
              measurement_time: new Date('2025-06-01T12:00:00Z'),
              pollutants: [{ pollutant: 'NO2', value: 65.24, unit: 'ug/m3', quality: 'valid' }]
            }
          ]
        })
      });

      const res = await request(app)
        .get('/api/eco/stations/KYIV-01/annual')
        .query({ year: 2025 });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data).toHaveProperty('pollutants');
      expect(res.body.data).toHaveProperty('iza');
      expect(res.body.data.pollutants.NO2.background).toBeDefined();
      expect(res.body.passport).toHaveProperty('norms_version');
    });

    it('повертає 422 при некоректному році', async () => {
      const res = await request(app)
        .get('/api/eco/stations/KYIV-01/annual')
        .query({ year: 1800 });

      expect(res.status).toBe(422);
      expect(res.body.success).toBe(false);
    });
  });

  describe('POST /api/eco/variant7', () => {
    it('повертає 200, data та заповнений passport при коректних вхідних даних', async () => {
      const res = await request(app)
        .post('/api/eco/variant7')
        .send({
          H: 30,
          D: 1.2,
          w0: 8,
          T_gas: 120,
          T_air: 25,
          A: 200,
          eta: 1,
          substances: [{ pollutant: 'NO2', M: 2.5, F: 1, cleaning: 0, cf: 0.06524 }]
        });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(Array.isArray(res.body.data)).toBe(true);
      expect(res.body.passport).toHaveProperty('method');
      expect(res.body.passport).toHaveProperty('inputs');
      expect(res.body.passport).toHaveProperty('norms_version');
    });

    it('повертає 422 зі списком помилкових полів при від’ємній висоті H або T_gas <= T_air', async () => {
      const res = await request(app)
        .post('/api/eco/variant7')
        .send({
          H: -10,
          D: 1.2,
          w0: 8,
          T_gas: 20,
          T_air: 25,
          substances: [{ pollutant: 'NO2', M: 2.5, F: 1 }]
        });

      expect(res.status).toBe(422);
      expect(res.body.success).toBe(false);
      expect(Array.isArray(res.body.fields)).toBe(true);
      expect(res.body.fields.length).toBeGreaterThan(0);
    });
  });

  describe('POST /api/eco/variant9', () => {
    it('повертає 200, точну суму збитків у data та заповнений passport', async () => {
      const res = await request(app)
        .post('/api/eco/variant9')
        .send({
          Q: 120,
          t: 8,
          year: 2026,
          kkat: 'fishery_1',
          kr: 'Черкаська',
          substances: [
            {
              name: 'Амоній сольовий (N)',
              samples: [3.2, 3.8, 3.5],
              permitted_c: 1.5,
              gdk: 0.5,
              gdk_kind: 'value'
            }
          ]
        });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.damage_uah).toBe('52.71');
      expect(res.body.passport).toHaveProperty('method');
      expect(res.body.passport).toHaveProperty('coefficients');
      expect(res.body.passport).toHaveProperty('norms_version');
    });

    it('повертає 422 при від’ємній витраті Q або неправильній кількості проб (не 3 проби)', async () => {
      const res = await request(app)
        .post('/api/eco/variant9')
        .send({
          Q: -50,
          t: 8,
          year: 2026,
          kkat: 'fishery_1',
          kr: 'Черкаська',
          substances: [
            {
              name: 'Амоній сольовий (N)',
              samples: [3.2, 3.8],
              permitted_c: 1.5,
              gdk: 0.5,
              gdk_kind: 'value'
            }
          ]
        });

      expect(res.status).toBe(422);
      expect(res.body.success).toBe(false);
      expect(Array.isArray(res.body.fields)).toBe(true);
      expect(res.body.fields.length).toBeGreaterThan(0);
    });
  });
});