/* Hesabat — Royal/Neon theme controller
 * Include after the app's language helper (L) and before rendering settings.
 * This module does not touch business data, calculations, sync, or navigation.
 */
(function (global) {
  'use strict';
  const THEME_DEFS = [
    { id: 'light',       label: 'Gündüz',             mode: 'light', family: 'classic', status: '#F5F2F8', nav: '#FFFFFF', darkIcons: true },
    { id: 'dark',        label: 'Gecə (qızılı)',      mode: 'dark',  family: 'classic', status: '#100D18', nav: '#100D18', darkIcons: false },
    { id: 'royal-light', label: 'Royal — İşıqlı',    mode: 'light', family: 'royal',   status: '#32106F', nav: '#F5EAF7', darkIcons: false },
    { id: 'royal-dark',  label: 'Royal — Qaranlıq',  mode: 'dark',  family: 'royal',   status: '#1D0950', nav: '#0E032E', darkIcons: false },
    { id: 'neon-light',  label: 'Neon — İşıqlı',     mode: 'light', family: 'neon',    status: '#310B70', nav: '#F7EDFB', darkIcons: false },
    { id: 'neon-dark',   label: 'Neon — Qaranlıq',   mode: 'dark',  family: 'neon',    status: '#0A0420', nav: '#05020F', darkIcons: false }
    ,
    { id: 'aurora-light', label: 'Aurora — İşıqlı',    mode: 'light', family: 'aurora', status: '#2D34B8', nav: '#FFFFFF', darkIcons: false },
    { id: 'aurora-dark',  label: 'Aurora — Qaranlıq',  mode: 'dark',  family: 'aurora', status: '#050816', nav: '#0A1030', darkIcons: false }
  ];

  function themeAssetPrefix(id) {
    if (id === 'royal-light' || id === 'royal-dark') return 'royal';
    if (id === 'neon-light' || id === 'neon-dark') return 'neon';
    return id;
  }
  const LEGACY = { royal: 'royal-dark', neon: 'neon-dark', violet: 'royal-light' };
  function normalizeTheme(id) {
    id = LEGACY[id] || id;
    return THEME_DEFS.some(t => t.id === id) ? id : 'light';
  }
  function applyTheme(id, opts) {
    const theme = normalizeTheme(id);
    const def = THEME_DEFS.find(t => t.id === theme);
    const root = document.documentElement;
    root.dataset.theme = theme;
    root.classList.toggle('pt', def.family === 'royal' || def.family === 'neon');
    root.classList.toggle('ptd', def.mode === 'dark' && (def.family === 'royal' || def.family === 'neon'));
    root.classList.toggle('hidenum', !!(opts && opts.hideNumbers));
    try { localStorage.setItem('mfTheme', theme); } catch (_) {}
    if (opts && opts.nativeBridge) {
      const A = opts.nativeBridge;
      if (typeof A.setBars === 'function' && def.family !== 'classic') {
        A.setBars(def.status, def.nav, def.darkIcons, false);
      } else if (typeof A.setDarkBars === 'function') {
        A.setDarkBars(def.mode === 'dark');
      }
    }
    return theme;
  }

  global.HesabatThemes = Object.freeze({
    definitions: THEME_DEFS,
    normalize: normalizeTheme,
    assetPrefix: themeAssetPrefix,
    asset: function (id, key) { return 'theme/' + themeAssetPrefix(normalizeTheme(id)) + '-' + key + '.webp'; },
    apply: applyTheme
  });
})(window);
