// Shared helpers for every chart on the page: colours, number formats, the tooltip,
// toggle buttons, and the time-axis chart frame with its annotations.
import * as d3 from 'https://cdn.jsdelivr.net/npm/d3@7.9.0/+esm';

export const SEASON_COLOR = { Summer: "#d9822b", Winter: "#2b7bb9" };
export const PALETTE = ["#1f77b4", "#d62728", "#2ca02c", "#9467bd", "#ff7f0e", "#17becf", "#8c564b", "#e377c2"];
// Years with no Games, drawn as shaded bands so lines don't pretend there was data there.
export const NO_GAMES = [
  { from: 1914, to: 1918, label: "WWI: no 1916 Games" },
  { from: 1938, to: 1946, label: "WWII: no 1940 or 1944 Games" },
];
export const CITY = { Athina: "Athens", Moskva: "Moscow", Roma: "Rome", "Sankt Moritz": "St. Moritz",
  Antwerpen: "Antwerp", Torino: "Turin" };
export const cityOf = g => CITY[g.city] ?? g.city;
export const MEASURES = {
  athletes: { label: "Athletes", axis: "Athletes per Games", fmt: d3.format(",") },
  womenShare: { label: "Women's share", axis: "Share of athletes who are women", fmt: d3.format(".0%") },
  countries: { label: "Countries", axis: "Countries sending athletes", fmt: d3.format(",") },
};
export const fmtInt = d3.format(",");
export const fmtPct = d3.format(".0%");

export const W = 940, H = 380, M = { t: 24, r: 130, b: 34, l: 56 };
export const tooltip = d3.select("#tooltip");

export function showTip(event, html) {
  tooltip.attr("hidden", null).html(html);
  const node = tooltip.node(), pad = 14;
  let x = event.clientX + pad, y = event.clientY + pad;
  // Keep the tooltip on screen near the right and bottom edges.
  if (x + node.offsetWidth > window.innerWidth - 8) x = event.clientX - node.offsetWidth - pad;
  if (y + node.offsetHeight > window.innerHeight - 8) y = event.clientY - node.offsetHeight - pad;
  tooltip.style("left", `${x}px`).style("top", `${y}px`);
}
export const hideTip = () => tooltip.attr("hidden", true);

// Toggle buttons in a group: mark the clicked one as on and call back with its data value.
export function segButtons(selector, key, onPick) {
  const buttons = d3.selectAll(selector);
  buttons.on("click", function () { onPick(this.dataset[key]); });
  return value => buttons.classed("on", function () { return this.dataset[key] === String(value); });
}

// Split a year-sorted series into runs, so a line never bridges a war gap or a skipped Games
// (e.g. a boycott). `allYears` is every Games year for that season.
export function segments(rows, allYears) {
  const out = [];
  rows.forEach((r, i) => {
    const prev = rows[i - 1];
    const skipped = prev && allYears.some(y => y > prev.Year && y < r.Year);
    const war = prev && NO_GAMES.some(g => g.from > prev.Year && g.to < r.Year);
    if (!prev || skipped || war) out.push([]);
    out.at(-1).push(r);
  });
  return out;
}

export function frame(selector, { h = H, m = M } = {}) {
  const svg = d3.select(selector).append("svg").attr("viewBox", `0 0 ${W} ${h}`);
  const x = d3.scaleLinear().domain([1894, 2018]).range([m.l, W - m.r]);
  const y = d3.scaleLinear().range([h - m.b, m.t]);
  const bands = svg.append("g");
  NO_GAMES.forEach(g => {
    bands.append("rect").attr("class", "gap-band").attr("x", x(g.from)).attr("width", x(g.to) - x(g.from))
      .attr("y", m.t).attr("height", h - m.b - m.t);
    bands.append("text").attr("class", "gap-label").attr("x", (x(g.from) + x(g.to)) / 2).attr("y", h - m.b - 6)
      .attr("text-anchor", "middle").text(g.label.split(":")[0]);
  });
  const grid = svg.append("g").attr("class", "grid").attr("transform", `translate(${m.l},0)`);
  const xAxis = svg.append("g").attr("class", "axis").attr("transform", `translate(0,${h - m.b})`)
    .call(d3.axisBottom(x).tickFormat(d3.format("d")).ticks(12));
  const yAxis = svg.append("g").attr("class", "axis").attr("transform", `translate(${m.l},0)`);
  const yLabel = svg.append("text").attr("class", "axis-label").attr("x", m.l).attr("y", m.t - 10);
  const plot = svg.append("g");
  const ann = svg.append("g").attr("class", "annotations");
  return { svg, x, y, grid, yAxis, yLabel, plot, ann, h, m, xAxis, bands };
}

// Zoom a frame's time axis to `domain` (years). When zoomed in, tick every Games in `tickYears`.
export function setXDomain(f, domain, tickYears, dur = 400) {
  f.x.domain(domain);
  const axis = d3.axisBottom(f.x).tickFormat(d3.format("d"));
  tickYears ? axis.tickValues(tickYears) : axis.ticks(12);
  f.xAxis.transition().duration(dur).call(axis);
  const lo = f.m.l, hi = W - f.m.r;
  const clampX = v => Math.max(lo, Math.min(hi, v));
  f.bands.selectAll("rect").data(NO_GAMES).transition().duration(dur)
    .attr("x", g => clampX(f.x(g.from))).attr("width", g => clampX(f.x(g.to)) - clampX(f.x(g.from)));
  f.bands.selectAll("text").data(NO_GAMES).transition().duration(dur)
    .attr("x", g => (clampX(f.x(g.from)) + clampX(f.x(g.to))) / 2)
    .attr("opacity", g => clampX(f.x(g.to)) - clampX(f.x(g.from)) < 24 ? 0 : 1);  // too narrow to label
}

export function drawY(f, fmt, tickValues, dur = 400) {
  const axis = d3.axisLeft(f.y).tickFormat(fmt);
  const grid = d3.axisLeft(f.y).tickSize(-(W - f.m.l - f.m.r)).tickFormat("");
  if (tickValues) { axis.tickValues(tickValues); grid.tickValues(tickValues); } else { axis.ticks(6); grid.ticks(6); }
  f.yAxis.transition().duration(dur).call(axis);
  f.grid.transition().duration(dur).call(grid);
}

// Annotations: a short leader line from a data point to a block of text.
// Each note is { key, X, Y (data units), lines, dx, dy (px offset of the text), anchor }.
// A note with dy < 0 sits above its point (text ends at the offset); otherwise below it.
export function annotate(f, notes, delay = 350) {
  const LH = 14;
  f.ann.selectAll("g.ann").data(notes, d => d.key).join(enter => {
    const g = enter.append("g").attr("class", "ann");
    g.append("line"); g.append("text");
    return g;
  }).each(function (d) {
    const g = d3.select(this);
    const px = f.x(d.X), py = f.y(d.Y), tx = px + d.dx, ty = py + d.dy;
    const above = d.dy < 0, top = above ? ty - (d.lines.length - 1) * LH : ty + 11;
    g.select("line").attr("x1", px).attr("y1", py + (above ? -6 : 6)).attr("x2", tx).attr("y2", above ? ty + 4 : ty);
    g.select("text").attr("text-anchor", d.anchor ?? "start").selectAll("tspan").data(d.lines).join("tspan")
      .attr("x", tx).attr("y", (l, i) => top + i * LH).attr("font-weight", (l, i) => i ? null : 600).text(l => l);
  });
  f.ann.interrupt().attr("opacity", 0).transition().delay(delay).duration(250).attr("opacity", 1);
}

