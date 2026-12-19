// Lightweight SVG charts (no external libraries, CSP-safe).
// Marks follow one spec: bars <= 24px thick, 4px rounded data end, square at the
// baseline, hairline grid, value at the tip, hover tooltip on a generous hit area.
import { esc, html, setHtml, attachTooltips } from './ui.js';

const NS = 'http://www.w3.org/2000/svg';
const fmtDefault = (n) => new Intl.NumberFormat('en-US').format(n);

function niceStep(max, targetTicks = 4) {
  const rough = max / targetTicks;
  const mag = 10 ** Math.floor(Math.log10(rough || 1));
  const norm = rough / mag;
  const step = norm <= 1 ? 1 : norm <= 2 ? 2 : norm <= 2.5 ? 2.5 : norm <= 5 ? 5 : 10;
  return step * mag;
}

function scaleMax(values, fixedMax) {
  if (fixedMax) return { max: fixedMax, step: niceStep(fixedMax) };
  const max = Math.max(1, ...values);
  const step = niceStep(max);
  return { max: Math.ceil(max / step) * step, step };
}

// Bar with a rounded data end and a square baseline end
function columnPath(x, y, w, h, r = 4) {
  r = Math.min(r, w / 2, h);
  if (h <= 0) return '';
  return `M${x},${y + h}V${y + r}Q${x},${y} ${x + r},${y}H${x + w - r}Q${x + w},${y} ${x + w},${y + r}V${y + h}Z`;
}
function barPath(x, y, w, h, r = 4) {
  r = Math.min(r, h / 2, w);
  if (w <= 0) return '';
  return `M${x},${y}H${x + w - r}Q${x + w},${y} ${x + w},${y + r}V${y + h - r}Q${x + w},${y + h} ${x + w - r},${y + h}H${x}Z`;
}

function svgEl(width, height, label) {
  return `<svg xmlns="${NS}" class="chart-svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" aria-label="${esc(label)}">`;
}

/** Re-renders `draw(width)` whenever the container width changes. */
function responsive(container, draw) {
  let lastWidth = 0;
  const render = () => {
    const width = Math.floor(container.clientWidth);
    if (!width || width === lastWidth) return;
    lastWidth = width;
    container.innerHTML = draw(width);
  };
  render();
  const ro = new ResizeObserver(render);
  ro.observe(container);
  attachTooltips(container);
}

/**
 * Vertical columns. data: [{ label, value, tip? }]
 * Options: format, max (fixed axis maximum), height, label (aria)
 */
/** When some items carry `highlight: true`, only they get the accent; the rest step back to a neutral. */
const markClass = (data, d) => (!data.some((x) => x.highlight) || d.highlight ? 's1' : 'muted');

export function columnChart(container, { data, format = fmtDefault, max: fixedMax, height = 230, label = 'Column chart' }) {
  responsive(container, (width) => {
    const m = { top: 22, right: 8, bottom: 30, left: 40 };
    const w = width - m.left - m.right;
    const h = height - m.top - m.bottom;
    const { max, step } = scaleMax(data.map((d) => d.value), fixedMax);
    const band = w / Math.max(1, data.length);
    const barW = Math.max(4, Math.min(24, band * 0.62));
    const y = (v) => m.top + h - (v / max) * h;
    const showValues = data.length <= 12 && band >= 26;

    let out = svgEl(width, height, label);
    for (let t = 0; t <= max + 1e-9; t += step) {
      const ty = y(t);
      out += `<line class="grid" x1="${m.left}" x2="${width - m.right}" y1="${ty}" y2="${ty}"/>`;
      out += `<text class="tick" x="${m.left - 8}" y="${ty + 4}" text-anchor="end">${esc(format(Math.round(t * 100) / 100))}</text>`;
    }
    out += `<line class="baseline" x1="${m.left}" x2="${width - m.right}" y1="${y(0)}" y2="${y(0)}"/>`;
    data.forEach((d, i) => {
      const cx = m.left + band * i + band / 2;
      const top = y(d.value);
      out += `<path class="mark ${markClass(data, d)}" d="${columnPath(cx - barW / 2, top, barW, y(0) - top)}"/>`;
      if (showValues && d.value > 0) {
        out += `<text class="value" x="${cx}" y="${top - 6}" text-anchor="middle">${esc(format(d.value))}</text>`;
      }
      out += `<text class="tick" x="${cx}" y="${height - 10}" text-anchor="middle">${esc(d.short ?? d.label)}</text>`;
      out += `<rect class="hit" x="${m.left + band * i}" y="${m.top}" width="${band}" height="${h}" tabindex="0" data-tip="${esc(d.tip ?? `${d.label}: ${format(d.value)}`)}"/>`;
    });
    return `${out}</svg>`;
  });
}

/**
 * Ranked list: label and value on one line, a thin bar under it.
 * A secondary view next to the main chart (different in kind, not a second chart).
 * data: [{ label, value, highlight? }]
 */
export function rankList(container, { data, format = fmtDefault, max: fixedMax, label = 'Ranked list' }) {
  const max = fixedMax ?? Math.max(1, ...data.map((d) => d.value));
  const lead = data.some((d) => d.highlight);
  const rows = data.map((d) => {
    const pct = Math.max(0, Math.min(100, (d.value / max) * 100)).toFixed(1);
    return `<li class="${!lead || d.highlight ? 'is-lead' : ''}">
      <span class="rank-label">${esc(d.label)}</span>
      <span class="rank-value">${esc(format(d.value))}</span>
      <svg class="rank-track" viewBox="0 0 100 4" preserveAspectRatio="none" aria-hidden="true">
        <rect class="track" width="100" height="4"/><rect class="bar" width="${pct}" height="4"/>
      </svg>
    </li>`;
  }).join('');
  container.innerHTML = `<ol class="rank" aria-label="${esc(label)}">${rows}</ol>`;
}

/**
 * Horizontal bars with category labels on the left. data: [{ label, value, tip? }]
 */
export function barChart(container, { data, format = fmtDefault, max: fixedMax, label = 'Bar chart' }) {
  responsive(container, (width) => {
    const rowH = 34;
    const height = data.length * rowH + 8;
    const labelW = Math.min(170, Math.round(width * 0.36));
    const valueW = 44;
    const plotX = labelW + 10;
    const plotW = Math.max(40, width - plotX - valueW);
    const { max } = scaleMax(data.map((d) => d.value), fixedMax);
    const maxChars = Math.floor(labelW / 6.6);

    let out = svgEl(width, height, label);
    out += `<line class="baseline" x1="${plotX}" x2="${plotX}" y1="0" y2="${height - 8}"/>`;
    data.forEach((d, i) => {
      const y0 = i * rowH;
      const barH = Math.min(18, rowH - 12);
      const by = y0 + (rowH - barH) / 2;
      const bw = (d.value / max) * plotW;
      const text = d.label.length > maxChars ? `${d.label.slice(0, maxChars - 1)}…` : d.label;
      out += `<text class="cat" x="${labelW}" y="${y0 + rowH / 2 + 4}" text-anchor="end">${esc(text)}</text>`;
      out += `<path class="mark ${markClass(data, d)}" d="${barPath(plotX, by, bw, barH)}"/>`;
      out += `<text class="value" x="${plotX + bw + 6}" y="${y0 + rowH / 2 + 4}">${esc(format(d.value))}</text>`;
      out += `<rect class="hit" x="0" y="${y0}" width="${width}" height="${rowH}" tabindex="0" data-tip="${esc(d.tip ?? `${d.label}: ${format(d.value)}`)}"/>`;
    });
    return `${out}</svg>`;
  });
}

/**
 * One stacked horizontal bar with a legend (parts of a whole).
 * data: [{ label, value }] in fixed category order; colours follow series slots 1..n.
 */
export function stackedBar(container, { data, format = fmtDefault, label = 'Stacked bar' }) {
  const total = data.reduce((s, d) => s + d.value, 0) || 1;
  const legend = html`<ul class="legend">${data.map((d, i) => html`
    <li><span class="swatch s${i + 1}"></span>${d.label}<strong>${format(d.value)}</strong><span class="muted">${Math.round((d.value / total) * 100)}%</span></li>`)}</ul>`;
  const bar = document.createElement('div');
  const legendEl = document.createElement('div');
  container.replaceChildren(bar, legendEl);
  setHtml(legendEl, legend);

  responsive(bar, (width) => {
    const height = 28;
    const gap = 2;
    const visible = data.filter((d) => d.value > 0);
    const usable = width - gap * Math.max(0, visible.length - 1);
    let x = 0;
    let out = svgEl(width, height, label);
    data.forEach((d, i) => {
      if (d.value <= 0) return;
      const w = Math.max(2, (d.value / total) * usable);
      const isFirst = x === 0;
      const isLast = d === visible[visible.length - 1];
      const r = 4;
      // round only the outer ends of the whole bar
      const path = isFirst && isLast
        ? `M${x + r},0H${x + w - r}Q${x + w},0 ${x + w},${r}V${height - r}Q${x + w},${height} ${x + w - r},${height}H${x + r}Q${x},${height} ${x},${height - r}V${r}Q${x},0 ${x + r},0Z`
        : isFirst
          ? `M${x + r},0H${x + w}V${height}H${x + r}Q${x},${height} ${x},${height - r}V${r}Q${x},0 ${x + r},0Z`
          : isLast
            ? barPath(x, 0, w, height)
            : `M${x},0H${x + w}V${height}H${x}Z`;
      out += `<path class="mark s${i + 1}" d="${path}"/>`;
      out += `<rect class="hit" x="${x}" y="0" width="${w}" height="${height}" tabindex="0" data-tip="${esc(`${d.label}: ${format(d.value)} (${Math.round((d.value / total) * 100)}%)`)}"/>`;
      x += w + gap;
    });
    return `${out}</svg>`;
  });
}

/** A small data table used as the accessible "table view" of a chart. */
export function chartTable(rows, headers) {
  return html`<table class="table table-compact"><thead><tr>${headers.map((h) => html`<th>${h}</th>`)}</tr></thead>
    <tbody>${rows.map((r) => html`<tr>${r.map((c) => html`<td>${c}</td>`)}</tr>`)}</tbody></table>`;
}

/**
 * Wires a chart card's Chart/Table toggle. `card` contains .chart-body, .chart-table
 * and a [data-toggle-view] button.
 */
export function wireChartCard(card) {
  const btn = card.querySelector('[data-toggle-view]');
  if (!btn) return;
  btn.addEventListener('click', () => {
    const showTable = !card.classList.contains('show-table');
    card.classList.toggle('show-table', showTable);
    btn.textContent = showTable ? 'Chart' : 'Table';
    btn.setAttribute('aria-pressed', String(showTable));
  });
}
