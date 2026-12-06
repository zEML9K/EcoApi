import React, { useState, useEffect } from 'react';
import StationTable from './components/StationTable';
import AirQualityTable from './components/AirQualityTable';
import StationAnalyticsPage from './pages/StationAnalyticsPage';
import Variant7Form from './components/Variant7Form';
import Variant9Form from './components/Variant9Form';

const TABS = [
  ['stations', 'Станції'],
  ['analytics', 'Аналітика станції'],
  ['v7', 'Варіант 7: розсіювання'],
  ['v9', 'Варіант 9: збитки від скиду']
];

function getInitialTheme() {
  try {
    const saved = localStorage.getItem('theme');
    if (saved === 'light' || saved === 'dark') return saved;
  } catch {}
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

function App() {
  const [theme, setTheme] = useState(getInitialTheme);
  const [tab, setTab] = useState('stations');

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    try {
      localStorage.setItem('theme', theme);
    } catch {}
  }, [theme]);

  const toggleTheme = () => setTheme((t) => (t === 'dark' ? 'light' : 'dark'));

  return (
    <div className="app">
      <header className="app-header">
        <button
          className="theme-toggle"
          onClick={toggleTheme}
          title={theme === 'dark' ? 'Світла тема' : 'Темна тема'}
          aria-label="Перемкнути тему"
        >
          {theme === 'dark' ? '☀️' : '🌙'}
        </button>
        <h1>🌿 Система екологічного моніторингу</h1>
        <p>React + Express + MongoDB</p>
      </header>
      <nav className="nav-tabs">
        {TABS.map(([id, label]) => (
          <button key={id} className={`btn btn-secondary ${tab === id ? 'active' : ''}`} onClick={() => setTab(id)}>{label}</button>
        ))}
      </nav>
      <main>
        {tab === 'stations' && (<><StationTable /><AirQualityTable /></>)}
        {tab === 'analytics' && <StationAnalyticsPage />}
        {tab === 'v7' && <Variant7Form />}
        {tab === 'v9' && <Variant9Form />}
      </main>
    </div>
  );
}

export default App;