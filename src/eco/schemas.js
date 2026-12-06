// Zod-схеми розрахункових endpoints (422 зі списком полів — у utils/validate.js)
import { z } from 'zod';
import { gdk, v9Norms } from './norms/index.js';

const pos = (label) => z.coerce.number({ invalid_type_error: `${label}: потрібне число` }).positive(`${label} має бути > 0`);
const nonneg = (label) => z.coerce.number({ invalid_type_error: `${label}: потрібне число` }).min(0, `${label} не може бути від'ємним`);

const v7Pollutants = gdk.records.filter((r) => r.gdk_mr != null).map((r) => r.pollutant);

export const variant7Schema = z.object({
  station_id: z.string().min(1).optional(),
  year: z.coerce.number().int().min(2000).max(2100).optional(),
  H: pos('H'), D: pos('D'), w0: pos('w0'),
  T_gas: z.coerce.number(), T_air: z.coerce.number(),
  A: pos('A').optional(),
  eta: pos('η').optional(),
  substances: z.array(z.object({
    pollutant: z.enum(v7Pollutants, { errorMap: () => ({ message: `Невідома речовина (дозволено: ${v7Pollutants.join(', ')})` }) }),
    M: nonneg('M'),
    F: pos('F').optional(),
    cleaning: z.coerce.number().min(0).max(1).optional(),
    cf: nonneg('Cф').optional()
  })).min(1, 'Потрібна щонайменше одна речовина')
}).refine((v) => v.T_gas > v.T_air, { path: ['T_gas'], message: 'T_газ має бути вищою за T_повітря (нагріті викиди)' });

const kkatKeys = Object.keys(v9Norms.kkat.values);
const regions = Object.keys(v9Norms.kr.values);

export const variant9Schema = z.object({
  Q: pos('Q'), t: pos('t'),
  kkat: z.enum(kkatKeys, { errorMap: () => ({ message: 'Невідома категорія водного об\'єкта' }) }),
  kr: z.enum(regions, { errorMap: () => ({ message: 'Невідомий регіон (додаток 3)' }) }),
  in_settlement: z.boolean().optional(),
  stagnant: z.boolean().optional(),
  year: z.coerce.number().int().min(2011).max(2100),
  gamma_base: z.enum(['lab2011', 'order94_2023']).optional(),
  substances: z.array(z.object({
    name: z.string().min(1, 'Назва обов\'язкова'),
    samples: z.array(nonneg('Проба')).length(3, 'Потрібно рівно 3 проби'),
    permitted_c: nonneg('Cід').nullable().optional(),
    gdk: pos('ГДК').nullable().optional(),
    gdk_kind: z.enum(['value', 'none', 'absence']).optional()
  })).min(1, 'Потрібна щонайменше одна речовина')
});
