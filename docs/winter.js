// Part 1c. Small Countries, Big Winners: medals against population, Winter vs Summer.
// Each country is a point (a flag for the leaders). Switching season or measure moves the same
// countries to their new positions, so the reader can follow Norway from the top of one chart
// to the middle of the other.
import * as d3 from 'https://cdn.jsdelivr.net/npm/d3@7.9.0/+esm';
import { M, SEASON_COLOR, hideTip, segButtons, showTip } from './common.js?v=20261202z';

const [countries, rio] = await Promise.all([d3.json('data/winter.json'), d3.json('data/rio.json')]);
// Only countries with at least one medal in these Games can be searched (they are the ones on the charts).
const names = new Map(countries.map((d) => [d.name, d.noc]));
// Everyone else at Rio, so a search for a country with no medals can say why it isn't listed.
const noMedals = new Map(rio.filter((d) => !names.has(d.name)).map((d) => [d.name.toLowerCase(), d.name]));

const width = 940;
const height = 460;
const margin = { top: 20, right: 40, bottom: 46, left: 64 };
const state = { season: 'winter', measure: 'percap', picked: [] };
const ALWAYS = ['NOR', 'AUT', 'SUI', 'USA', 'CHN'];  // always labelled, so the comparison stays readable
const RATES = [0.1, 1, 10];  // reference lines: medals per million people
const fmtPop = (p) => (p >= 1 ? `${d3.format(',.0f')(p)} million` : `${d3.format(',.0f')(p * 1000)} thousand`);
const fmtRate = d3.format(',.2~f');

const svg = d3
  .select('#winter-chart')
  .append('svg')
  .attr('viewBox', [0, 0, width, height]);

svg.append('clipPath').attr('id', 'winter-clip')
  .append('rect')
  .attr('x', margin.left).attr('y', margin.top)
  .attr('width', width - margin.left - margin.right)
  .attr('height', height - margin.top - margin.bottom);

// Population on a log scale: from Liechtenstein to China, five orders of magnitude.
const x = d3
  .scaleLog()
  .domain([0.02, 2000])
  .range([margin.left, width - margin.right]);
const y = d3.scaleLog().range([height - margin.bottom, margin.top]);

svg
  .append('g')
  .attr('class', 'x-axis axis')
  .attr('transform', `translate(0,${height - margin.bottom})`)
  .call(d3.axisBottom(x).tickValues([0.1, 1, 10, 100, 1000]).tickFormat((d) => (d < 1 ? `${d * 1000}k` : `${d}M`)))
  .call((g) =>
    g
      .append('text')
      .attr('x', width - margin.right)
      .attr('y', margin.bottom - 8)
      .attr('fill', 'currentColor')
      .attr('text-anchor', 'end')
      .attr('class', 'axis-label')
      .text('Population, 2010 (log scale) →'),
  );
const yAxisG = svg.append('g').attr('class', 'y-axis axis').attr('transform', `translate(${margin.left},0)`);
const yLabel = svg.append('text').attr('class', 'axis-label').attr('x', margin.left - 50).attr('y', margin.top - 6);
const refG = svg.append('g').attr('clip-path', 'url(#winter-clip)');
const dotG = svg.append('g');

const segX = segButtons('#winter [data-wseason]', 'wseason', (v) => { state.season = v; update(); });
const segM = segButtons('#winter [data-wmeasure]', 'wmeasure', (v) => { state.measure = v; update(); });

// Country search: picked countries are labelled, ringed, and described in the readout.
d3.select('#winter-country-list').selectAll('option').data([...names.keys()].sort()).join('option').attr('value', (d) => d);
d3.select('#winter-search').on('submit', (event) => {
  event.preventDefault();
  const input = d3.select('#winter-country');
  const q = input.property('value').trim().toLowerCase();
  input.property('value', '');
  if (!q) return;
  const hit = [...names].find(([n]) => n.toLowerCase() === q) ?? [...names].find(([n]) => n.toLowerCase().startsWith(q))
    ?? [...names].find(([n, c]) => c.toLowerCase() === q);
  if (!hit) {
    const missing = noMedals.get(q) ?? [...noMedals].find(([n]) => n.startsWith(q))?.[1];
    d3.select('#winter-pick-msg').text(missing
      ? `${missing} won no medals at these Games, so it isn't included.`
      : `No country matches "${q}". Pick one from the list.`);
    return;
  }
  if (!state.picked.includes(hit[1])) state.picked = [...state.picked, hit[1]].slice(-5);
  update();
});

const medalsOf = (d) => d[state.season];
const valueOf = (d) => (state.measure === 'total' ? medalsOf(d) : medalsOf(d) / d.pop);

function update() {
  segX(state.season);
  segM(state.measure);
  const color = SEASON_COLOR[state.season === 'winter' ? 'Winter' : 'Summer'];
  const shown = countries.filter((d) => medalsOf(d) > 0);
  const [lo, hi] = d3.extent(shown, valueOf);
  y.domain([lo / 1.6, hi * 1.6]);

  const t = svg.transition().duration(900);
  yAxisG.transition(t).call(
    d3.axisLeft(y).ticks(6, state.measure === 'total' ? ',d' : '~g').tickSizeOuter(0),
  );
  yLabel.text(state.measure === 'total'
    ? `↑ ${state.season === 'winter' ? 'Winter medals, 1994–2014' : 'Summer medals, 1996–2016'} (log scale)`
    : `↑ ${state.season === 'winter' ? 'Winter' : 'Summer'} medals per million people (log scale)`);

  // Reference lines of equal medals per person. On the total chart they run diagonally.
  const [x0, x1] = x.domain();
  const refs = RATES.map((r) => ({
    r,
    pts: state.measure === 'total' ? [[x0, r * x0], [x1, r * x1]] : [[x0, r], [x1, r]],
  }));
  refG
    .selectAll('g.ref')
    .data(refs, (d) => d.r)
    .join((enter) => {
      const g = enter.append('g').attr('class', 'ref');
      g.append('line');
      g.append('text').attr('class', 'ref-label');
      return g;
    })
    .each(function (d) {
      const g = d3.select(this);
      g.select('line')
        .transition(t)
        .attr('x1', x(d.pts[0][0])).attr('y1', y(d.pts[0][1]))
        .attr('x2', x(d.pts[1][0])).attr('y2', y(d.pts[1][1]));
      // Label each line near its lower-left end, away from the leaders in the upper right.
      const lx = state.measure === 'total' ? Math.max(x0 * 1.3, (y.domain()[0] * 2.5) / d.r) : x0 * 1.3;
      const ly = state.measure === 'total' ? d.r * lx : d.r;
      g.select('text')
        .transition(t)
        .attr('x', x(lx) + 6).attr('y', y(ly) - 5)
        .attr('text-anchor', 'start')
        .text(`${d.r} per million people`);
    });

  // Labels: the biggest winners, the top per person, and the countries the story names.
  const top = (acc, n) => [...shown].sort((a, b) => acc(b) - acc(a)).slice(0, n).map((d) => d.noc);
  const labelled = new Set([
    ...top(medalsOf, 5),
    ...top((d) => (medalsOf(d) >= 5 ? medalsOf(d) / d.pop : 0), 4),
    ...ALWAYS.filter((n) => shown.some((d) => d.noc === n)),
    ...state.picked,
  ]);
  const picked = new Set(state.picked);

  dotG
    .selectAll('g.country')
    .data(shown, (d) => d.noc)
    .join(
      (enter) => {
        const g = enter
          .append('g')
          .attr('class', 'country')
          .attr('transform', (d) => `translate(${x(d.pop)},${y(valueOf(d))})`)
          .attr('opacity', 0);
        g.append('circle').attr('class', 'pick-ring').attr('r', 15);
        g.append('circle').attr('class', 'dot-mark').attr('r', 4.5);
        g.append('image').attr('width', 24).attr('height', 16).attr('x', -12).attr('y', -8)
          .attr('preserveAspectRatio', 'xMidYMid meet')
          .attr('href', (d) => (d.iso ? `img/web/flags/${d.iso}.png` : null));
        g.append('text').attr('class', 'country-label').attr('x', 15).attr('dy', '0.32em');
        return g;
      },
      (update) => update,
      (exit) => exit.transition(t).attr('opacity', 0).remove(),
    )
    .classed('labelled', (d) => labelled.has(d.noc) && !!d.iso)
    .classed('picked', (d) => picked.has(d.noc))
    .on('mousemove', (event, d) => showTip(event, `<b>${d.name}</b>
      <div class="dim">${fmtPop(d.pop)} people</div>
      <div>Winter 1994–2014: <b>${d.winter}</b> medals (${fmtRate(d.winter / d.pop)} per million)</div>
      <div>Summer 1996–2016: <b>${d.summer}</b> medals (${fmtRate(d.summer / d.pop)} per million)</div>`))
    .on('mouseleave', hideTip)
    .call((g) => g.select('circle.dot-mark').attr('fill', color))
    .call((g) => g.select('text').text((d) => (labelled.has(d.noc) ? d.name : '')))
    .transition(t)
    .attr('opacity', 1)
    .attr('transform', (d) => `translate(${x(d.pop)},${y(valueOf(d))})`);
  dotG.selectAll('g.country.labelled').raise();
  dotG.selectAll('g.country.picked').raise();

  // Chips for the picked countries (click to remove), and a line about each in the readout.
  const nameOf = (noc) => countries.find((d) => d.noc === noc)?.name ?? rio.find((d) => d.noc === noc)?.name ?? noc;
  d3.select('#winter-chips').selectAll('button.chip').data(state.picked, (d) => d).join('button')
    .attr('class', 'chip').attr('title', 'Remove').text((d) => nameOf(d))
    .on('click', (event, d) => { state.picked = state.picked.filter((n) => n !== d); update(); });
  const perPerson = [...shown].sort((a, b) => medalsOf(b) / b.pop - medalsOf(a) / a.pop);
  const seasonName = state.season === 'winter' ? 'Winter' : 'Summer';
  const years = state.season === 'winter' ? '1994–2014' : '1996–2016';
  const pickLines = state.picked.map((noc) => {
    const d = countries.find((c) => c.noc === noc);
    if (!d || !medalsOf(d)) return `<b>${nameOf(noc)}</b> won no ${seasonName} medals in ${years}, so it isn't on this chart.`;
    const rank = perPerson.findIndex((c) => c.noc === noc) + 1;
    return `<b>${d.name}</b> (${fmtPop(d.pop)} people) won <b>${medalsOf(d)}</b> ${seasonName} medals in ${years}, ` +
      `${fmtRate(medalsOf(d) / d.pop)} per million people: <b>#${rank}</b> of ${shown.length} countries per person.`;
  });

  // The readout compares Norway with the United States in whichever season is shown.
  const nor = countries.find((d) => d.noc === 'NOR');
  const usa = countries.find((d) => d.noc === 'USA');
  const rateN = medalsOf(nor) / nor.pop, rateU = medalsOf(usa) / usa.pop;
  const season = state.season === 'winter' ? 'Winter Games from 1994 to 2014' : 'Summer Games from 1996 to 2016';
  d3.select('#winter-note').text(
    `Each point is a country that won at least one medal at the ${season}; hover for its numbers. ` +
      'The dashed lines mark equal medals per person: a country above a line won more than that rate.',
  );
  d3.select('#winter-readout').html(
    `At the ${season}, Norway won <b>${medalsOf(nor)}</b> medals, <b>${fmtRate(rateN)}</b> per million people. ` +
      `The United States won <b>${medalsOf(usa)}</b>, ${fmtRate(rateU)} per million, so per person Norway won ` +
      `<b>${d3.format(',.0f')(rateN / rateU)} times</b> as many.` +
      (state.season === 'winter'
        ? ' Switch to Summer: the same country falls back toward the pack.'
        : ' In the Summer Games, size wins back most of its advantage.') +
      (pickLines.length ? `<span class="picks">${pickLines.map((l) => `<span>${l}</span>`).join('')}</span>` : '') +
      '<span id="winter-pick-msg" class="dim"></span>',
  );
}

update();
