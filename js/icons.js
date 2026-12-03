// Small inline SVG icon set for the menus (replaces emoji / unicode symbols).
const P = {
  lock: '<rect x="5" y="11" width="14" height="10" rx="1"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>',
  shard: '<path d="M12 2 20 12 12 22 4 12Z"/><path d="M4 12h16M12 2v20" opacity=".45"/>',
  check: '<path d="M4 12.5 9.5 18 20 6.5"/>',
  star: '<path d="M12 2.8l2.7 6.1 6.6.6-5 4.4 1.5 6.5L12 17l-5.8 3.4 1.5-6.5-5-4.4 6.6-.6Z"/>',
  play: '<path d="M7 4.5v15l12.5-7.5Z" fill="currentColor"/>',
  arrow: '<path d="M4 12h15M13 6l6 6-6 6"/>',
  back: '<path d="M20 12H5M11 6l-6 6 6 6"/>',
  reroll: '<path d="M20 11a8 8 0 1 0-2.3 5.7"/><path d="M20 4v7h-7"/>',
  target: '<circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="3.5"/><path d="M12 1v5M12 18v5M1 12h5M18 12h5"/>',
  bolt: '<path d="M13.5 2 5 13.5h6L10 22l9-12h-6Z"/>',
  ram: '<path d="M4 18 12 5l8 13Z"/>',
  dot: '<circle cx="12" cy="12" r="3" fill="currentColor"/>',
  calendar: '<rect x="3.5" y="5" width="17" height="15.5" rx="1"/><path d="M3.5 10h17M8 3v4M16 3v4"/>',
  rotate: '<rect x="7" y="3" width="10" height="18" rx="1.5"/><path d="M2 14a9 9 0 0 0 7 7M22 10a9 9 0 0 0-7-7"/>',
  trophy: '<path d="M7 4h10v5a5 5 0 0 1-10 0Z"/><path d="M7 6H3.5a3.5 3.5 0 0 0 4 4M17 6h3.5a3.5 3.5 0 0 1-4 4M12 14v4M8 21h8"/>',
  warn: '<path d="M12 3 22 20H2Z"/><path d="M12 10v4M12 17v.5"/>',
};
export function ico(name, cls = '') {
  return `<svg class="ico ${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${P[name] || P.dot}</svg>`;
}
