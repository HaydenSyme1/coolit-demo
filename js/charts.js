// Lightweight SVG charts with hover tooltips. No dependencies.
import { esc } from './ui.js';

const W = 600;

function niceMax(v) {
  if (v <= 0) return 1;
  const p = Math.pow(10, Math.floor(Math.log10(v)));
  const n = v / p;
  return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 2.5 ? 2.5 : n <= 5 ? 5 : 10) * p;
}

function gridLines(max, h, top, left, fmt) {
  let out = '';
  for (let i = 0; i <= 4; i++) {
    const v = (max / 4) * i;
    const y = top + h - (v / max) * h;
    out += `<line x1="${left}" x2="${W}" y1="${y}" y2="${y}" class="grid"/>`;
    out += `<text x="${left - 8}" y="${y + 4}" class="axis" text-anchor="end">${esc(fmt(v))}</text>`;
  }
  return out;
}

/** Vertical bar chart. data: [{ label, value, tip? }] */
export function barChart(data, { height = 220, fmt = String, color = 'var(--series-1)', highlightLast = false } = {}) {
  const top = 12, bottom = 28, left = 52;
  const h = height - top - bottom;
  const max = niceMax(Math.max(...data.map((d) => d.value), 0));
  const slot = (W - left) / data.length;
  const bw = Math.min(42, slot * 0.6);
  let bars = '';
  data.forEach((d, i) => {
    const bh = Math.max(1, (d.value / max) * h);
    const x = left + slot * i + (slot - bw) / 2;
    const y = top + h - bh;
    const r = Math.min(4, bw / 2, bh);
    const fill = highlightLast && i === data.length - 1 ? 'var(--series-hi)' : color;
    const tip = d.tip || `${d.label}: ${fmt(d.value)}`;
    bars += `<g class="mark" data-tip="${esc(tip)}">
      <rect class="hit" x="${left + slot * i}" y="${top}" width="${slot}" height="${h}" />
      <path d="M${x},${top + h} V${y + r} Q${x},${y} ${x + r},${y} H${x + bw - r} Q${x + bw},${y} ${x + bw},${y + r} V${top + h} Z" fill="${fill}"/>
      <text x="${x + bw / 2}" y="${height - 8}" class="axis" text-anchor="middle">${esc(d.label)}</text>
    </g>`;
  });
  return `<svg class="chart" viewBox="0 0 ${W} ${height}" role="img">${gridLines(max, h, top, left, fmt)}${bars}</svg>`;
}

/** Horizontal bars, good for rankings / categories with long names. */
export function hBarChart(data, { fmt = String, color = 'var(--series-1)' } = {}) {
  const max = Math.max(...data.map((d) => d.value), 1);
  return `<div class="hbars">${data.map((d) => `
    <div class="hbar" data-tip="${esc(d.tip || `${d.label}: ${fmt(d.value)}`)}">
      <div class="hbar-label">${d.swatch ? `<i class="swatch" style="background:${esc(d.swatch)}"></i>` : ''}${esc(d.label)}</div>
      <div class="hbar-track"><div class="hbar-fill" style="width:${(d.value / max) * 100}%;background:${d.swatch && !d.monochrome ? esc(d.swatch) : color}"></div></div>
      <div class="hbar-value">${esc(fmt(d.value))}</div>
    </div>`).join('')}</div>`;
}

/** Line/area chart for a single series. data: [{ label, value, tip? }] */
export function lineChart(data, { height = 220, fmt = String, color = 'var(--series-1)' } = {}) {
  const top = 14, bottom = 28, left = 52, right = 10;
  const h = height - top - bottom;
  const max = niceMax(Math.max(...data.map((d) => d.value), 0));
  const step = (W - left - right) / Math.max(1, data.length - 1);
  const pts = data.map((d, i) => [left + step * i, top + h - (d.value / max) * h]);
  const line = pts.map((p, i) => `${i ? 'L' : 'M'}${p[0].toFixed(1)},${p[1].toFixed(1)}`).join(' ');
  const area = `${line} L${pts[pts.length - 1][0]},${top + h} L${pts[0][0]},${top + h} Z`;
  const id = `g${Math.random().toString(36).slice(2, 7)}`;
  const every = Math.ceil(data.length / 8);
  let marks = '';
  data.forEach((d, i) => {
    const [x, y] = pts[i];
    marks += `<g class="mark band" data-tip="${esc(d.tip || `${d.label}: ${fmt(d.value)}`)}">
      <rect class="hit" x="${x - step / 2}" y="${top}" width="${step}" height="${h}"/>
      <line class="guide" x1="${x}" x2="${x}" y1="${top}" y2="${top + h}"/>
      <circle cx="${x}" cy="${y}" r="4.5" fill="${color}" class="dot"/>
      ${i % every === 0 ? `<text x="${x}" y="${height - 8}" class="axis" text-anchor="middle">${esc(d.label)}</text>` : ''}
    </g>`;
  });
  return `<svg class="chart" viewBox="0 0 ${W} ${height}" role="img">
    <defs><linearGradient id="${id}" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="${color}" stop-opacity="0.35"/><stop offset="1" stop-color="${color}" stop-opacity="0"/></linearGradient></defs>
    ${gridLines(max, h, top, left, fmt)}
    <path d="${area}" fill="url(#${id})"/>
    <path d="${line}" fill="none" stroke="${color}" stroke-width="2" stroke-linejoin="round"/>
    ${marks}
  </svg>`;
}

/** Ring gauge for a 0..1 ratio. */
export function ring(ratio, { size = 120, stroke = 10, color = 'var(--series-1)', label = '' } = {}) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const v = Math.max(0, Math.min(1, ratio));
  return `<svg class="ring" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">
    <circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="rgba(255,255,255,.1)" stroke-width="${stroke}"/>
    <circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="${color}" stroke-width="${stroke}" stroke-linecap="round"
      stroke-dasharray="${c * v} ${c}" transform="rotate(-90 ${size / 2} ${size / 2})"/>
    <text x="50%" y="50%" text-anchor="middle" dominant-baseline="central" class="ring-text">${esc(label)}</text>
  </svg>`;
}

/* Global hover tooltip for any [data-tip] element. */
let tip;
function ensureTip() {
  if (tip) return tip;
  tip = document.createElement('div');
  tip.className = 'chart-tip';
  document.body.appendChild(tip);
  return tip;
}
document.addEventListener('pointerover', (e) => {
  const el = e.target.closest?.('[data-tip]');
  if (!el) return;
  const t = ensureTip();
  t.textContent = el.dataset.tip;
  t.classList.add('show');
});
document.addEventListener('pointermove', (e) => {
  if (!tip || !tip.classList.contains('show')) return;
  const x = Math.min(window.innerWidth - tip.offsetWidth - 8, e.clientX + 14);
  tip.style.transform = `translate(${Math.max(8, x)}px, ${e.clientY - 40}px)`;
});
document.addEventListener('pointerout', (e) => {
  if (tip && e.target.closest?.('[data-tip]') && !e.relatedTarget?.closest?.('[data-tip]')) tip.classList.remove('show');
});
