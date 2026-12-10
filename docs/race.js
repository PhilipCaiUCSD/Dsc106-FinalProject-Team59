// Part 2b. Who sends the most? A bar chart race of the ten countries with the most entries (or athletes)
// at each Games. Bars slide to their new place on every step: newcomers rise from below the chart and
// countries that drop out slide away, while a counter shows how many countries took part.
import * as d3 from 'https://cdn.jsdelivr.net/npm/d3@7.9.0/+esm';
import { SEASON_COLOR, cityOf, fmtInt, segButtons } from './common.js?v=20261202z';

const data = await d3.json('data/participation.json');
// The host country of every Games, highlighted in the race.
const HOSTS = {
  Summer: { 1896: 'GRE', 1900: 'FRA', 1904: 'USA', 1908: 'GBR', 1912: 'SWE', 1920: 'BEL', 1924: 'FRA', 1928: 'NED', 1932: 'USA',
    1936: 'GER', 1948: 'GBR', 1952: 'FIN', 1956: 'AUS', 1960: 'ITA', 1964: 'JPN', 1968: 'MEX', 1972: 'FRG', 1976: 'CAN',
    1980: 'URS', 1984: 'USA', 1988: 'KOR', 1992: 'ESP', 1996: 'USA', 2000: 'AUS', 2004: 'GRE', 2008: 'CHN', 2012: 'GBR', 2016: 'BRA' },
  Winter: { 1924: 'FRA', 1928: 'SUI', 1932: 'USA', 1936: 'GER', 1948: 'SUI', 1952: 'NOR', 1956: 'ITA', 1960: 'USA', 1964: 'AUT',
    1968: 'FRA', 1972: 'JPN', 1976: 'AUT', 1980: 'USA', 1984: 'YUG', 1988: 'CAN', 1992: 'FRA', 1994: 'NOR', 1998: 'JPN',
    2002: 'USA', 2006: 'ITA', 2010: 'CAN', 2014: 'RUS' },
};

const width = 940;
const height = 470;
const margin = { top: 34, right: 120, bottom: 16, left: 210 };
const TOP = 10;
const STEP = 1800;  // ms per Games while playing: half moving, half still
const K = 8;        // in-between steps per Games, so overtakes happen gradually rather than all at once
const state = { season: 'Summer', measure: 'entries', frame: 0, timer: null };

const svg = d3.select('#race-chart').append('svg').attr('viewBox', [0, 0, width, height]);
const x = d3.scaleLinear().range([margin.left, width - margin.right]);
// Ranks 0-9 are on screen; rank 10 is just below the chart, where bars enter and leave.
const y = d3.scaleBand().domain(d3.range(TOP + 1)).range([margin.top, height - margin.bottom + (height - margin.top - margin.bottom) / TOP]).padding(0.12);
const color = d3.scaleOrdinal(d3.schemeTableau10);

const xAxisG = svg.append('g').attr('class', 'axis race-axis').attr('transform', `translate(0,${margin.top})`);
const barsG = svg.append('g');
svg.append('clipPath').attr('id', 'race-clip').append('rect')
  .attr('x', 0).attr('y', margin.top - 4).attr('width', width).attr('height', height - margin.top - margin.bottom + 4);
barsG.attr('clip-path', 'url(#race-clip)');
const yearLabel = svg.append('text').attr('class', 'race-year').attr('text-anchor', 'end')
  .attr('x', width - 12).attr('y', height - margin.bottom - 46);
const countLabel = svg.append('text').attr('class', 'race-count').attr('text-anchor', 'end')
  .attr('x', width - 12).attr('y', height - margin.bottom - 18);
svg.append('text').attr('class', 'race-host-note').attr('text-anchor', 'end')
  .attr('x', width - 12).attr('y', height - 2)
  .text('The host country of each Games is outlined in gold.');

// Every Games of the chosen season, with its countries ranked by the chosen measure.
const byGames = d3.group(data.rows, (r) => r[0]);
const gamesOf = () => data.games.map((g, i) => ({ ...g, i })).filter((g) => g.season === state.season);
const valuesAt = (g) => {
  const k = state.measure === 'entries' ? 2 : 3;
  return new Map((byGames.get(g.i) ?? []).map((r) => [r[1], r[k]]));
};
// The top 10 at a point between two Games: every country's value is interpolated, then ranked.
function ranked(a, b = a, t = 0) {
  const va = valuesAt(a), vb = valuesAt(b);
  const nocs = new Set([...va.keys(), ...vb.keys()]);
  // v moves gradually (it sizes and orders the bars); actual is the real count at the Games being shown.
  return [...nocs].map((noc) => ({ noc, v: (va.get(noc) ?? 0) * (1 - t) + (vb.get(noc) ?? 0) * t, actual: vb.get(noc) ?? null }))
    .filter((d) => d.v > 0)
    .sort((p, q) => q.v - p.v).slice(0, TOP).map((d, rank) => ({ ...d, rank }));
}

const markSeason = segButtons('#race [data-rseason]', 'rseason', (v) => { state.season = v; state.frame = 0; stop(); show(0); });
const markMeasure = segButtons('#race [data-rmeasure]', 'rmeasure', (v) => { state.measure = v; show(400); });
const slider = d3.select('#race-frame').on('input', function () { stop(); state.frame = +this.value; show(400); });

// Show one Games exactly (used for the slider, the toggles and the first frame).
function show(dur) {
  const games = gamesOf();
  state.frame = Math.min(state.frame, games.length - 1);
  render(ranked(games[state.frame]), games[state.frame], dur);
}
d3.select('#race-play').on('click', () => (state.timer ? stop() : play()));

function render(top, g, dur) {
  markSeason(state.season);
  markMeasure(state.measure);
  slider.attr('max', gamesOf().length - 1).property('value', state.frame);
  x.domain([0, d3.max(top, (d) => d.v) || 1]);
  const t = svg.transition().duration(dur).ease(d3.easeLinear);

  xAxisG.transition(t).call(d3.axisTop(x).ticks(width / 140, '~s').tickSizeOuter(0).tickSize(-(height - margin.top - margin.bottom)))
    .call((ax) => ax.select('.domain').remove());

  const enterY = y(TOP);
  // Bars already fading out are left alone, so each step doesn't restart (and stall) their exit.
  barsG.selectAll('g.race-bar:not(.leaving)').data(top, (d) => d.noc).join(
    (enter) => {
      const b = enter.append('g').attr('class', 'race-bar').attr('transform', `translate(0,${enterY})`).attr('opacity', 0);
      b.append('rect').attr('x', x(0)).attr('height', y.bandwidth()).attr('width', 0).attr('rx', 3);
      b.append('image').attr('x', margin.left - 34).attr('y', y.bandwidth() / 2 - 10).attr('width', 28).attr('height', 20)
        .attr('preserveAspectRatio', 'xMidYMid meet')
        .attr('href', (d) => (data.flags[d.noc] ? `img/web/flags/${data.flags[d.noc]}.png` : null));
      b.append('text').attr('class', 'race-name').attr('x', margin.left - 40).attr('y', y.bandwidth() / 2).attr('dy', '0.35em')
        .attr('text-anchor', 'end').text((d) => data.names[d.noc] ?? d.noc);
      b.append('text').attr('class', 'race-value').attr('y', y.bandwidth() / 2).attr('dy', '0.35em').attr('x', x(0) + 6);
      return b;
    },
    (update) => update,
    // Countries leaving the top 10 fade out quickly as they drop below the chart, then are removed.
    (exit) => exit.classed('leaving', true).transition().duration(Math.max(dur, 300)).ease(d3.easeCubicIn)
      .attr('transform', `translate(0,${enterY})`).attr('opacity', 0).remove(),
  )
    .call((b) => b.select('rect').attr('fill', (d) => color(d.noc)))
    .classed('host', (d) => d.noc === HOSTS[state.season][g.year])
    .transition(t)
    .attr('opacity', 1)
    .attr('transform', (d) => `translate(0,${y(d.rank)})`)
    .call((tr) => tr.select('rect').attr('width', (d) => x(d.v) - x(0)))
    .call((tr) => tr.select('.race-value').attr('x', (d) => x(d.v) + 6));
  // The number jumps straight to the real count for the Games in the label (blank if the country
  // didn't take part), instead of counting through in-between values with the bar.
  barsG.selectAll('g.race-bar:not(.leaving)').select('.race-value').text((d) => (d.actual ? fmtInt(d.actual) : '') +
    (d.actual && d.noc === HOSTS[state.season][g.year] ? ' · host' : ''));

  yearLabel.text(`${g.year}`).attr('fill', SEASON_COLOR[state.season]);
  countLabel.text(`${cityOf(g)} · ${g.countries} countries · ${fmtInt(g.athletes)} athletes`);
  const leader = top[0];
  d3.select('#race-readout').html(
    `<b>${cityOf(g)} ${g.year}:</b> ${g.countries} countries took part. ` +
      `${data.names[leader.noc]} had the most ${state.measure} (${fmtInt(leader.v)}).`,
  );
}

function play() {
  if (state.frame >= gamesOf().length - 1) state.frame = 0;
  d3.select('#race-play').text('❚❚ Pause');
  let k = 0;  // step between the current Games and the next
  // Each Games gets one interval: the bars move during the first half (K small steps), then hold
  // still for the second half so the reader can take in the new order.
  const tick = () => {
    const games = gamesOf();
    if (state.frame >= games.length - 1) { stop(); return; }
    k += 1;
    const a = games[state.frame], b = games[state.frame + 1];
    const per = STEP;
    const step = (per * 0.5) / K;
    if (k >= K) {
      k = 0; state.frame += 1;
      render(ranked(b), b, step);
      state.timer = d3.timeout(tick, step + per * 0.5);  // settle on this Games before moving on
      return;
    }
    // The label switches to the next Games as soon as the bars start moving toward it.
    render(ranked(a, b, k / K), b, step);
    state.timer = d3.timeout(tick, step);
  };
  state.timer = d3.timeout(tick, 0);
}
function stop() {
  if (state.timer) { state.timer.stop(); state.timer = null; }
  d3.select('#race-play').text(state.frame >= gamesOf().length - 1 ? '▶ Play again' : '▶ Play');
}

show(0);
