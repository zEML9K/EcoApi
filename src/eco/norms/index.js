// Статичні довідники. Читання JSON — єдина "зовнішня" залежність; розрахункові функції від БД/Express не залежать.
import { readFileSync } from 'node:fs';

const load = (name) => JSON.parse(readFileSync(new URL(`./${name}.json`, import.meta.url), 'utf8'));

export const gdk = load('gdk');
export const aqiUa = load('aqi-ua');
export const v7Norms = load('v7-ond86');
export const v9Norms = load('v9-water');

// Запис довідника, чинний на дату (останній valid_from <= date) — розрахунки минулих періодів відтворювані
export function pickRecord(records, pollutant, onDate = new Date()) {
  const d = new Date(onDate).toISOString().slice(0, 10);
  return records
    .filter((r) => r.pollutant === pollutant && r.valid_from <= d)
    .sort((a, b) => b.valid_from.localeCompare(a.valid_from))[0] ?? null;
}
