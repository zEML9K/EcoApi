import React from 'react';

// Паспорт розрахунку: методика, формули, вхідні дані, коефіцієнти, версія довідника
function PassportView({ passport }) {
  if (!passport) return null;
  const { method, formula, inputs, coefficients, norms_version, norms_sources, warnings } = passport;
  const block = (title, obj) => obj && (
    <details>
      <summary>{title}</summary>
      <pre>{JSON.stringify(obj, null, 2)}</pre>
    </details>
  );
  return (
    <div className="passport">
      <strong>Паспорт розрахунку</strong>
      <div>Методика: {method}</div>
      <div>Версія довідника: {norms_version}</div>
      {warnings?.map((w) => <div key={w} className="state-error">⚠ {w}</div>)}
      {block('Формули', formula)}
      {block('Вхідні дані', inputs)}
      {block('Коефіцієнти', coefficients)}
      {block('Джерела довідників', norms_sources)}
    </div>
  );
}

export default PassportView;
