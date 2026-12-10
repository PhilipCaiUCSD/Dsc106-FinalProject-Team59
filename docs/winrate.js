// Winrate (Part 1 countries, Part 3 traits): how often an entry (one athlete in one event) ended with a medal, by height,
// weight, build, age or country, for all sports or one. Numeric traits are grouped into bins the
// reader can resize, and bars underneath show how many entries each bin rests on. Countries become a bubble chart of entries against winrate.
import * as d3 from 'https://cdn.jsdelivr.net/npm/d3@7.9.0/+esm';
import { SEASON_COLOR, hideTip, segButtons, showTip } from './common.js?v=20261202z';

const [wr, rio, winterData] = await Promise.all([
  d3.json('data/winrate.json'),
  d3.json('data/rio.json'),
  d3.json('data/winter.json'),
]);
// Flag image for each team (today's flag, or a historical one for countries that no longer exist).
const isoOf = new Map(Object.entries(wr.flags));
// Square crops for flags whose emblem sits off-centre, so the round bubbles still show it.
const ROUND = { 'x-urs': 'x-urs-round' };
const sports = wr.sports;
const sportByName = new Map(sports.map((s, i) => [s.name.toLowerCase(), i]));

// Each value in the data is rounded to `res`; bins are multiples of the bin size.
const ATTRS = {
  height: { domain: [130, 226], res: 1, bin: [1, 10, 1, 4], unit: ' cm', axis: 'Height (cm) →', name: 'height' },
  weight: { domain: [30, 180], res: 1, bin: [1, 10, 1, 4], unit: ' kg', axis: 'Weight (kg) →', name: 'weight' },
  bmi: { domain: [14, 44], res: 0.5, bin: [0.5, 4, 0.5, 1], unit: '', axis: 'Weight ÷ height² (BMI, kg/m²) →', name: 'BMI' },
  age: { domain: [10, 72], res: 1, bin: [1, 8, 1, 2], unit: '', axis: 'Age at the Games →', name: 'age' },
};
const COLORS = { all: '#1d1d1f', w: '#b4457f', m: '#1f8a7a' };
const MIN_N = 40;  // a bin needs this many entries to be plotted
const fmtP = d3.format('.1%');
const fmtN = d3.format(',');

// Scenarios: interesting combinations, each with a caption written from the data.
const PRESETS = {
  swim: {
    sport: 'Swimming', attr: 'height', who: 'split', types: [0],
    caption: 'In individual swimming events, height is close to destiny. Men under 180 cm won a medal in about 1 entry ' +
      'in 22; men 196 cm and taller, in about 1 in 6. Women climb the same way, a few centimetres lower. Longer arms move more water.',
  },
  gym: {
    sport: 'Gymnastics', attr: 'height', who: '0', types: [0],
    caption: "Women's gymnastics runs the other way. In individual events, gymnasts under 148 cm won medals almost three " +
      'times as often as those 164 cm and up (6% against 2%): a small, light body spins faster and lands more safely.',
  },
  cox: {
    sport: 'Rowing', attr: 'weight', who: '1', types: [1],
    caption: "Rowing's lightest men, under 60 kg, win 29% of the time. They are coxswains, who steer and call the stroke " +
      'from the big boats. Among the rowers themselves, heavier is better: winrates climb from about 19% at 70 kg to ' +
      '34% from 95 kg up.',
  },
  hoops: {
    sport: 'Basketball', attr: 'height', who: 'split', types: [1],
    caption: 'Even among giants, height pays. Men 205 cm and taller won a medal in a third of their entries; men under ' +
      '185 cm, in about 15%. (Every player on a medal-winning team counts as a winning entry.)',
  },
  age: {
    sport: null, attr: 'age', who: 'split', types: [0],
    caption: 'In individual events, the chance of a medal doubles from the mid-teens (about 5%) to the late 20s (about 10%), ' +
      'when athletes have years of training behind them, then eases off after 30.',
  },
};

// Shown under the default country view (all sports, everyone), for the event types ticked.
const COUNTRY_CAPTIONS = {
  0: 'In individual events, the Soviet Union turned 28% of its entries into medals and East Germany 23%, about three ' +
    'times the 8% average: both ran state sports systems built to win. The United States, with by far the most entries, ' +
    'converted 20%. Countries that sent big home teams when they hosted, such as Greece (6%) and Mexico (3%), sit far below the line.',
  '0,1': 'Counting team events too, the Soviet Union turned 44% of its entries into medals and East Germany 38%, nearly ' +
    'three times the 15% average. The United States, with by far the most entries, converted 31%. Countries that sent big ' +
    'home teams when they hosted, such as Greece and Mexico, sit far below the line.',
};

// One explorer per section: Part 1 shows countries, Part 3 shows height, weight, BMI and age.
// R is the section's selector; P prefixes the element ids inside it.
function createWinrate({ root: R, prefix: P, attr, timeline = false }) {
  const state = {
    attr, who: 'all', sport: null, preset: null,
    bins: Object.fromEntries(Object.entries(ATTRS).map(([k, a]) => [k, a.bin[3]])),
    minIx: 1, sort: 'entries', showAll: false, types: new Set([0]),
  };
  const MINS = { all: [100, 500, 2000], sport: [20, 50, 200] };
  const minEntries = () => (state.minIx === 3 ? 1 : MINS[state.sport == null ? 'all' : 'sport'][state.minIx]);

  // ---------------- Chart scaffold ----------------
  const width = 940;
  const height = 480;
  const margin = { top: 30, right: 130, bottom: 40, left: 60 };
  const stripH = 62;
  const plotBottom = height - margin.bottom - stripH - 30;

  const svg = d3.select(`#${P}-chart`).append('svg').attr('viewBox', [0, 0, width, height]);
  svg.append('defs').append('clipPath').attr('id', `${P}-flag-circle`).attr('clipPathUnits', 'objectBoundingBox')
    .append('circle').attr('cx', 0.5).attr('cy', 0.5).attr('r', 0.5);

  const x = d3.scaleLinear().range([margin.left, width - margin.right]);
  const y = d3.scaleLinear().range([plotBottom, margin.top]);
  const yN = d3.scaleLinear().range([height - margin.bottom, height - margin.bottom - stripH]);

  const gridG = svg.append('g').attr('class', 'grid').attr('transform', `translate(${margin.left},0)`);
  const xAxisG = svg.append('g').attr('class', 'x-axis axis');
  const yAxisG = svg.append('g').attr('class', 'y-axis axis').attr('transform', `translate(${margin.left},0)`);
  const nAxisG = svg.append('g').attr('class', 'axis n-axis').attr('transform', `translate(${margin.left},0)`);
  const xLabel = svg.append('text').attr('class', 'axis-label').attr('x', width - margin.right).attr('text-anchor', 'end');
  svg.append('text').attr('class', 'axis-label').attr('x', margin.left - 52).attr('y', margin.top - 12)
    .text('↑ Share of entries that won a medal');
  const nLabel = svg.append('text').attr('class', 'axis-label').attr('x', width - margin.right + 8)
    .attr('y', height - margin.bottom - stripH / 2).attr('dy', '0.32em').text('entries per bin');
  const stripG = svg.append('g');
  const avgG = svg.append('g');
  const bandG = svg.append('g');
  const lineG = svg.append('g');
  const dotG = svg.append('g');
  const bubbleG = svg.append('g');
  const hoverLine = svg.append('line').attr('class', 'hover-line').attr('y1', margin.top).attr('y2', height - margin.bottom)
    .style('visibility', 'hidden');
  const overlay = svg.append('rect').attr('class', 'overlay')
    .attr('x', margin.left).attr('y', margin.top)
    .attr('width', width - margin.left - margin.right).attr('height', height - margin.top - margin.bottom)
    .style('fill', 'none').style('pointer-events', 'all');

  // ---------------- Controls ----------------
  const markAttr = segButtons(`${R} [data-wa]`, 'wa', (v) => { state.attr = v; state.preset = null; update(); });
  const markWho = segButtons(`${R} [data-wx]`, 'wx', (v) => { state.who = v; state.preset = null; update(); });
  const markPreset = segButtons(`${R} [data-wp]`, 'wp', (v) => {
    const p = PRESETS[v];
    Object.assign(state, {
      preset: v, attr: p.attr, who: p.who, minIx: p.min ?? state.minIx, types: new Set(p.types ?? [0, 1]),
      sport: p.sport == null ? null : sportByName.get(p.sport.toLowerCase()),
    });
    update();
  });
  const markMin = segButtons(`${R} [data-wmin]`, 'wmin', (v) => {
    state.minIx = v === 'all' ? 3 : ['100', '500', '2000'].indexOf(v);
    update();
  });
  const markSort = segButtons(`${R} [data-wsort]`, 'wsort', (v) => { state.sort = v; renderBreakdown(); });

  d3.select(`#${P}-sport-list`).selectAll('option').data(sports).join('option').attr('value', (d) => d.name);
  d3.select(`#${P}-sport-form`).on('submit', (event) => {
    event.preventDefault();
    const input = d3.select(`#${P}-sport`);
    const q = input.property('value').trim().toLowerCase();
    if (!q) return;
    const i = sportByName.get(q) ?? sports.findIndex((s) => s.name.toLowerCase().startsWith(q));
    if (i == null || i < 0) { input.property('value', ''); return; }
    input.property('value', '');
    pickSport(i);
  });
  const binInput = d3.select(`#${P}-bin`).on('input', function () {
    state.bins[state.attr] = +this.value;
    update(250);
  });
  d3.select(`#${P}-more`).on('click', () => { state.showAll = !state.showAll; renderBreakdown(); });

  // Event-type checkboxes. At least one stays ticked.
  const typeBoxes = d3.selectAll(`${R} [data-wt]`).on('change', function () {
    const t = +this.dataset.wt;
    if (!this.checked && state.types.size === 1) { this.checked = true; return; }
    this.checked ? state.types.add(t) : state.types.delete(t);
    state.preset = null;
    update();
  });
  const typesKey = () => [...state.types].sort().join(',');
  const typesText = () => (state.types.size === 2 ? '' : state.types.has(0) ? ' (individual events)' : ' (team events)');

  function pickSport(i) {
    // A sport with nothing under the ticked event types (basketball, say, with only individual events)
    // switches to the types it does have, rather than showing an empty chart.
    if (i != null) {
      const has = new Set(wr.attrs.country.filter((c) => c[0] === i).map((c) => c[5]));
      if (![...state.types].some((t) => has.has(t))) state.types = has;
    }
    state.sport = i;
    state.preset = null;
    update();
  }

  // ---------------- Data ----------------
  const whoSex = () => (state.who === 'all' || state.who === 'split' ? null : +state.who);
  function filtered(attr, sex) {
    return wr.attrs[attr].filter((c) => state.types.has(c[5]) && (state.sport == null || c[0] === state.sport) &&
      (sex == null || c[1] === sex));
  }

  // 95% Wilson interval for a proportion: stays inside 0-100% and behaves for small groups.
  function wilson(m, n) {
    if (!n) return [0, 0];
    const z = 1.96, p = m / n, z2 = z * z;
    const denom = 1 + z2 / n;
    const centre = (p + z2 / (2 * n)) / denom;
    const half = (z * Math.sqrt((p * (1 - p)) / n + z2 / (4 * n * n))) / denom;
    return [Math.max(0, centre - half), Math.min(1, centre + half)];
  }

  function seriesList() {
    if (state.who === 'split' && state.attr !== 'country') {
      return [
        { key: 'w', sex: 0, label: 'Women', color: COLORS.w },
        { key: 'm', sex: 1, label: 'Men', color: COLORS.m },
      ];
    }
    const sex = whoSex();
    return [{ key: sex == null ? 'all' : sex ? 'm' : 'w', sex, label: sex == null ? 'Everyone' : sex ? 'Men' : 'Women',
      color: COLORS[sex == null ? 'all' : sex ? 'm' : 'w'] }];
  }

  function binned(series) {
    const a = ATTRS[state.attr];
    const step = state.bins[state.attr];
    const lo = Math.floor(a.domain[0] / step) * step;
    const hi = Math.ceil(a.domain[1] / step) * step;
    const cells = filtered(state.attr, series.sex);
    const bins = d3
      .bin()
      .value((c) => c[2])
      .domain([lo, hi])
      .thresholds(d3.range(lo + step, hi, step))(cells);
    const total = { n: d3.sum(cells, (c) => c[3]), m: d3.sum(cells, (c) => c[4]) };
    const rows = bins.map((b) => {
      const n = d3.sum(b, (c) => c[3]), m = d3.sum(b, (c) => c[4]);
      const [ciLo, ciHi] = wilson(m, n);
      return { key: `${series.key}-${b.x0}`, series, x0: b.x0, x1: b.x1, n, m, p: n ? m / n : 0, ciLo, ciHi, ok: n >= MIN_N };
    });
    return { series, rows, avg: total.n ? total.m / total.n : 0, total };
  }
  const rangeText = (d) => {
    const a = ATTRS[state.attr], last = d.x1 - a.res;
    const f = d3.format('.1~f');
    return last <= d.x0 ? `${f(d.x0)}${a.unit}` : `${f(d.x0)}–${f(last)}${a.unit}`;
  };
  const yearsText = () => (state.years ? `, ${state.years[0]}–${state.years[1]}` : '');
  const whereText = () => (state.sport == null ? 'across all sports' : `in ${sports[state.sport].name.toLowerCase()}`) +
    yearsText() + typesText();

  // ---------------- Render ----------------
  function update(dur = 600) {
    markAttr(state.attr);
    markWho(state.who);
    markPreset(state.preset ?? '');
    markMin(state.minIx === 3 ? 'all' : ['100', '500', '2000'][state.minIx]);
    d3.select(`${R} [data-wx="split"]`).property('disabled', state.attr === 'country');
    typeBoxes.property('checked', function () { return state.types.has(+this.dataset.wt); });
    d3.select(`#${P}-caption`).text(state.preset ? PRESETS[state.preset].caption
      : state.attr === 'country' && state.sport == null && state.who === 'all' && !state.years
        ? COUNTRY_CAPTIONS[typesKey()] ?? '' : '');
    if (timeline) drawTimeline();
    // The sport chip doubles as the way back to all sports.
    d3.select(`#${P}-sport-chip`).selectAll('button.chip').data(state.sport == null ? [] : [state.sport]).join('button')
      .attr('class', 'chip').attr('title', 'Back to all sports')
      .text((d) => sports[d].name)
      .on('click', () => pickSport(null));
    const country = state.attr === 'country';
    d3.select(`#${P}-bin-wrap`).attr('hidden', country ? true : null);
    d3.select(`#${P}-min-wrap`).attr('hidden', country ? null : true)
      .selectAll('button[data-wmin]').text(function () {
        const v = this.dataset.wmin;
        return v === 'all' ? 'All' : `≥${fmtN(MINS[state.sport == null ? 'all' : 'sport'][['100', '500', '2000'].indexOf(v)])}`;
      });
    hoverLine.style('visibility', 'hidden');
    hideTip();
    if (country) drawCountries(dur);
    else drawCurve(dur);
    renderBreakdown();
  }

  function drawCurve(dur) {
    const a = ATTRS[state.attr];
    const [bmin, bmax, bstep] = a.bin;
    binInput.attr('min', bmin).attr('max', bmax).attr('step', bstep).property('value', state.bins[state.attr]);
    d3.select(`#${P}-bin-out`).text(`${state.bins[state.attr]}${a.unit || (state.attr === 'age' ? ' years' : ' BMI')}`);
    const data = seriesList().map(binned);
    const okRows = data.flatMap((s) => s.rows.filter((r) => r.ok));

    // Fit the x-axis to the bins that have data, so a sport's curve fills the width.
    const xs = okRows.length ? [d3.min(okRows, (r) => r.x0), d3.max(okRows, (r) => r.x1)] : a.domain;
    x.domain(xs);
    y.domain([0, Math.min(1, (d3.max(okRows.map((r) => r.p).concat(data.map((s) => s.avg))) || 0.2) * 1.1)]).nice();
    yN.domain([0, d3.max(okRows, (r) => r.n) || 1]);
    const t = svg.transition().duration(dur);

    xAxisG.attr('transform', `translate(0,${height - margin.bottom})`).transition(t)
      .call(d3.axisBottom(x).ticks(width / 80).tickSizeOuter(0));
    xLabel.attr('y', height - 6).text(a.axis);
    yAxisG.transition(t).call(d3.axisLeft(y).ticks(6, '.0%'));
    gridG.transition(t).call(d3.axisLeft(y).ticks(6).tickSize(-(width - margin.left - margin.right)).tickFormat(''));
    nAxisG.style('display', null).transition(t).call(d3.axisLeft(yN).ticks(2, '~s'));
    nLabel.style('display', null);
    bubbleG.selectAll('*').interrupt().remove();
    avgG.selectAll('g.cavg').remove();

    const mid = (d) => x((d.x0 + d.x1) / 2);
    const line = d3.line().defined((d) => d.ok).x(mid).y((d) => y(d.p));

    lineG.selectAll('path.series').data(data, (d) => d.series.key)
      .join('path').attr('class', 'series')
      .attr('stroke', (d) => d.series.color)
      .transition(t).attr('d', (d) => line(d.rows));

    // Bins: enter from the baseline, move on update, sink and disappear on exit.
    dotG.selectAll('circle.dot').data(okRows, (d) => d.key)
      .join(
        (enter) => enter.append('circle').attr('class', 'dot').attr('r', 0)
          .attr('cx', mid).attr('cy', (d) => y(d.p)).attr('fill', (d) => d.series.color),
        (update) => update,
        (exit) => exit.transition(t).attr('r', 0).remove(),
      )
      .attr('pointer-events', 'none')
      .transition(t).attr('r', 3.4).attr('cx', mid).attr('cy', (d) => y(d.p)).attr('fill', (d) => d.series.color);

    // Entries per bin, as a strip of bars along the bottom (side by side when comparing women and men).
    const k = data.length;
    const barRows = data.flatMap((s, si) => s.rows.filter((r) => r.n > 0 && r.x1 > xs[0] && r.x0 < xs[1]).map((r) => ({ ...r, si })));
    const bw = (d) => Math.max(1, (x(d.x1) - x(d.x0) - 1) / k);
    stripG.selectAll('rect').data(barRows, (d) => d.key)
      .join(
        (enter) => enter.append('rect').attr('y', height - margin.bottom).attr('height', 0)
          .attr('x', (d) => x(d.x0) + 0.5 + d.si * bw(d)).attr('width', bw),
        (update) => update,
        (exit) => exit.transition(t).attr('y', height - margin.bottom).attr('height', 0).remove(),
      )
      .attr('fill', (d) => d.series.color).attr('opacity', (d) => (d.ok ? 0.35 : 0.12))
      .transition(t)
      .attr('x', (d) => x(d.x0) + 0.5 + d.si * bw(d)).attr('width', bw)
      .attr('y', (d) => yN(d.n)).attr('height', (d) => yN(0) - yN(d.n));

    // The average for each series, dashed, labelled at the right.
    avgG.selectAll('g.avg').data(data, (d) => d.series.key)
      .join((enter) => {
        const g = enter.append('g').attr('class', 'avg');
        g.append('line');
        g.append('text');
        return g;
      })
      .call((g) => g.select('line').attr('stroke', (d) => d.series.color)
        .transition(t).attr('x1', margin.left).attr('x2', width - margin.right).attr('y1', (d) => y(d.avg)).attr('y2', (d) => y(d.avg)))
      .call((g) => g.select('text').attr('fill', (d) => d.series.color).attr('x', width - margin.right + 8).attr('dy', '0.32em')
        .text((d) => `${data.length > 1 ? d.series.label + ' ' : ''}avg ${fmtP(d.avg)}`)
        .transition(t).attr('y', (d, i) => y(d.avg) + (data.length > 1 && i === 1 && Math.abs(y(data[0].avg) - y(d.avg)) < 14 ? 14 : 0)));

    overlay.style('display', null)
      .on('mouseover', () => hoverLine.style('visibility', 'visible'))
      .on('mouseout', () => { hoverLine.style('visibility', 'hidden'); hideTip(); })
      .on('mousemove', function (event) {
        const v = x.invert(d3.pointer(event)[0]);
        const bisect = d3.bisector((d) => d.x0).right;
        const at = data.map((s) => s.rows[Math.max(0, bisect(s.rows, v) - 1)]).filter(Boolean);
        if (!at.length) return;
        hoverLine.attr('x1', mid(at[0])).attr('x2', mid(at[0]));
        showTip(event, `<div class="dim">${a.name[0].toUpperCase() + a.name.slice(1)} ${rangeText(at[0])}, ${whereText()}</div>` +
          at.map((d) => `<div><span style="color:${d.series.color}">●</span> ${data.length > 1 ? d.series.label + ': ' : ''}` +
            (d.ok ? `<b>${fmtP(d.p)}</b> won a medal
              <div class="dim">${fmtN(d.m)} of ${fmtN(d.n)} entries won a medal</div>`
              : `<span class="dim">only ${fmtN(d.n)} entries, too few to show</span>`) + '</div>').join(''));
      });

    d3.select(`#${P}-note`).text(
      `Each point groups entries ${whereText()} by ${a.name} in steps of ${state.bins[state.attr]}${a.unit || ''}. ` +
        `Bars along the bottom count the entries in each group; groups under ${MIN_N} entries are left off the line. Hover for details.`,
    );

    // Over- and underperformers: the bins furthest above and below their own average.
    const minPerf = 100;
    const cands = data.flatMap((s) => s.rows.filter((r) => r.n >= minPerf).map((r) => ({
      label: `${data.length > 1 ? s.series.label + ', ' : ''}${rangeText(r)}`, p: r.p, n: r.n, diff: r.p - s.avg })));
    renderPerf(cands, data.length > 1 ? 'their group\'s' : `the ${fmtP(data[0].avg)}`, `${a.name} groups with at least ${minPerf} entries`);
  }

  // ---------------- Timeline: drag to pick the years (Part 1 only) ----------------
  // A strip of bars, one per Games year, sized by entries. d3.brushX lets the reader drag a window,
  // move it, or resize it from either edge; the window snaps to whole Games when released.
  let drawTimeline = () => {};
  if (timeline) {
    const tw = 940, th = 86, tm = { top: 22, right: 130, bottom: 22, left: 60 };
    const tsvg = d3.select(`#${P}-timeline`).append('svg').attr('viewBox', [0, 0, tw, th]);
    const tx = d3.scaleLinear().domain([1894, 2018]).range([tm.left, tw - tm.right]);
    const ty = d3.scaleLinear().range([th - tm.bottom, tm.top]);
    const allYears = [...new Set(wr.countryYears.map((c) => c[0]))].sort(d3.ascending);
    tsvg.append('g').attr('class', 'axis').attr('transform', `translate(0,${th - tm.bottom})`)
      .call(d3.axisBottom(tx).ticks(12).tickFormat(d3.format('d')).tickSizeOuter(0));
    const barsG = tsvg.append('g');
    const label = tsvg.append('text').attr('class', 'timeline-label').attr('x', tm.left).attr('y', 12);
    tsvg.append('text').attr('class', 'axis-label').attr('x', tw - tm.right + 8).attr('y', th - tm.bottom - 4)
      .text('entries per Games');
    const snap = ([a, b]) => {
      const lo = allYears.find((y) => y >= tx.invert(a)) ?? allYears.at(-1);
      const hi = [...allYears].reverse().find((y) => y <= tx.invert(b)) ?? allYears[0];
      return lo <= hi ? [lo, hi] : [hi, lo];
    };
    const brush = d3.brushX()
      .extent([[tm.left, tm.top - 4], [tw - tm.right, th - tm.bottom]])
      .on('brush', (event) => {
        if (!event.selection || !event.sourceEvent) return;
        const [a, b] = snap(event.selection);
        label.text(`${a}–${b}: release to update the chart`);
      })
      .on('end', (event) => {
        if (!event.sourceEvent) return;  // ignore the brush moves made in code below
        if (!event.selection) { state.years = null; update(); return; }  // a click clears the window
        const [a, b] = snap(event.selection);
        state.years = a === allYears[0] && b === allYears.at(-1) ? null : [a, b];
        update();
      });
    const brushG = tsvg.append('g').attr('class', 'brush').call(brush);
    d3.select(`#${P}-years-reset`).on('click', () => { state.years = null; update(); });

    drawTimeline = () => {
      const sex = whoSex();
      const perYear = d3.rollup(wr.countryYears.filter((c) => state.types.has(c[5]) && (sex == null || c[1] === sex)),
        (v) => d3.sum(v, (c) => c[3]), (c) => c[0]);
      const rows = allYears.map((y) => ({ y, n: perYear.get(y) ?? 0 }));
      ty.domain([0, d3.max(rows, (d) => d.n) || 1]);
      const inside = (y) => !state.years || (y >= state.years[0] && y <= state.years[1]);
      barsG.selectAll('rect').data(rows, (d) => d.y)
        .join('rect')
        .attr('x', (d) => tx(d.y) - 2.5).attr('width', 5)
        .attr('y', (d) => ty(d.n)).attr('height', (d) => ty(0) - ty(d.n))
        .attr('class', (d) => (inside(d.y) ? 'tl-bar on' : 'tl-bar'));
      const sel = state.years ?? [allYears[0], allYears.at(-1)];
      brushG.call(brush.move, [tx(sel[0]) - 4, tx(sel[1]) + 4]);
      label.text(state.years ? `Showing ${sel[0]}–${sel[1]}. Drag the window to move it, or its edges to resize it.`
        : `Showing every Games, ${sel[0]}–${sel[1]}. Drag the edges of the grey window to narrow it.`);
      d3.select(`#${P}-years-reset`).attr('hidden', state.years ? null : true);
    };
  }

  function drawCountries(dur) {
    const sex = whoSex();
    // With a timeline, count only the Games inside the brushed years.
    const cells = timeline
      ? wr.countryYears.filter((c) => state.types.has(c[5]) && (sex == null || c[1] === sex) &&
        (!state.years || (c[0] >= state.years[0] && c[0] <= state.years[1])))
      : filtered('country', sex);
    const all = d3.rollups(cells, (v) => ({ n: d3.sum(v, (c) => c[3]), m: d3.sum(v, (c) => c[4]) }), (c) => c[2])
      .map(([noc, d]) => ({ noc, name: wr.countries[noc] ?? noc, iso: isoOf.get(noc), ...d, p: d.m / d.n }));
    const avg = d3.sum(all, (d) => d.m) / (d3.sum(all, (d) => d.n) || 1);
    const shown = all.filter((d) => d.n >= minEntries());
    shown.forEach((d) => { [d.ciLo, d.ciHi] = wilson(d.m, d.n); });
    const t = svg.transition().duration(dur);

    // Clear the curve layers.
    [bandG, lineG, dotG, stripG].forEach((g) => g.selectAll('*').interrupt().remove());
    avgG.selectAll('g.avg').remove();
    nAxisG.style('display', 'none');
    nLabel.style('display', 'none');
    overlay.style('display', 'none');

    const yBottom = height - margin.bottom;
    const xC = d3.scaleLog().domain([d3.min(shown, (d) => d.n) * 0.8 || 1, d3.max(shown, (d) => d.n) * 1.25 || 10])
      .range([margin.left, width - margin.right]);
    const yC = d3.scaleLinear().domain([0, Math.min(1, (d3.max(shown, (d) => d.p) || 0.2) * 1.08)])
      .range([yBottom, margin.top]).nice();
    const r = d3.scaleSqrt().domain([0, d3.max(shown, (d) => d.m) || 1]).range([5, 22]);

    xAxisG.attr('transform', `translate(0,${yBottom})`).transition(t)
      .call(d3.axisBottom(xC).ticks(8, '~s').tickSizeOuter(0));
    xLabel.attr('y', height - 6).text(`Entries ${whereText()} (log scale) →`);
    yAxisG.transition(t).call(d3.axisLeft(yC).ticks(6, '.0%'));
    gridG.transition(t).call(d3.axisLeft(yC).ticks(6).tickSize(-(width - margin.left - margin.right)).tickFormat(''));

    avgG.selectAll('g.cavg').data([avg]).join((enter) => {
      const g = enter.append('g').attr('class', 'avg cavg');
      g.append('line');
      g.append('text');
      return g;
    })
      .call((g) => g.select('line').attr('stroke', '#6b6b70').transition(t)
        .attr('x1', margin.left).attr('x2', width - margin.right).attr('y1', yC(avg)).attr('y2', yC(avg)))
      .call((g) => g.select('text').attr('fill', '#6b6b70').attr('x', width - margin.right + 8).attr('dy', '0.32em')
        .text(`avg ${fmtP(avg)}`).transition(t).attr('y', yC(avg)));

    const top = (acc, n) => [...shown].sort((a, b) => acc(b) - acc(a)).slice(0, n).map((d) => d.noc);
    const labelled = new Set([...top((d) => d.p * Math.min(1, d.n / 300), 7), ...top((d) => d.n, 4)]);

    bubbleG.selectAll('g.bubble').data(shown, (d) => d.noc)
      .join(
        (enter) => {
          const g = enter.append('g').attr('class', 'bubble').attr('opacity', 0)
            .attr('transform', (d) => `translate(${xC(d.n)},${yC(d.p)})`);
          g.append('circle').attr('class', 'bubble-bg');
          g.filter((d) => d.iso).append('image').attr('preserveAspectRatio', 'xMidYMid slice')
            .attr('clip-path', `url(#${P}-flag-circle)`).attr('href', (d) => `img/web/flags/${ROUND[d.iso] ?? d.iso}.png`);
          g.filter((d) => !d.iso).append('text').attr('class', 'bubble-code').attr('text-anchor', 'middle').attr('dy', '0.32em')
            .text((d) => d.noc);
          g.append('circle').attr('class', 'bubble-ring');
          g.append('text').attr('class', 'country-label').attr('dy', '0.32em');
          return g;
        },
        (update) => update,
        (exit) => exit.transition(t).attr('opacity', 0).remove(),
      )
      .on('mousemove', (event, d) => showTip(event, `<b>${d.name}</b>
        <div><b>${fmtP(d.p)}</b> of entries won a medal <span class="dim">(likely ${fmtP(d.ciLo)}–${fmtP(d.ciHi)})</span></div>
        <div class="dim">${fmtN(d.m)} of ${fmtN(d.n)} entries won a medal ${whereText()}</div>`))
      .on('mouseleave', hideTip)
      // select (not selectAll) so each child picks up the group's new data
      .call((g) => g.select('circle.bubble-bg').attr('r', (d) => r(d.m)))
      .call((g) => g.select('circle.bubble-ring').attr('r', (d) => r(d.m)))
      .call((g) => g.select('circle.bubble-ring').attr('stroke', (d) => (d.p >= avg ? '#2f9e44' : '#d6455d')))
      .call((g) => g.select('image').attr('x', (d) => -r(d.m)).attr('y', (d) => -r(d.m))
        .attr('width', (d) => 2 * r(d.m)).attr('height', (d) => 2 * r(d.m)))
      .call((g) => g.select('text.country-label').attr('x', (d) => r(d.m) + 4)
        .text((d) => (labelled.has(d.noc) ? d.name : '')))
      .sort((a, b) => b.m - a.m)
      .transition(t)
      .attr('opacity', 1)
      .attr('transform', (d) => `translate(${xC(d.n)},${yC(d.p)})`);

    d3.select(`#${P}-note`).text(
      `Each flag is a country with at least ${fmtN(minEntries())} entries ${whereText()}${sex == null ? '' : sex ? ' (men)' : ' (women)'}, ` +
        'placed by how many entries it sent and its winrate (entries that won a medal ÷ all entries). Bubble size is medal-winning entries; green rings beat the ' +
        `dashed average (${fmtP(avg)}), red ones fall short. Hover a flag for its numbers.`,
    );
    renderPerf(shown.map((d) => ({ label: d.name, iso: d.iso, p: d.p, n: d.n, diff: d.p - avg })),
      `the ${fmtP(avg)}`, `countries with at least ${fmtN(minEntries())} entries`);
  }

  function renderPerf(cands, avgText, scope) {
    const over = cands.filter((d) => d.diff > 0).sort((a, b) => b.diff - a.diff).slice(0, 6);
    const under = cands.filter((d) => d.diff < 0).sort((a, b) => a.diff - b.diff).slice(0, 6);
    d3.select(`#${P}-perf-note`).text(`The ${scope} furthest above and below ${avgText} average winrate.`);
    const fill = (sel, rows) => sel.selectAll('tr').data(rows.length ? rows : [null]).join('tr')
      .html((d) => (d ? `<td>${d.iso ? `<img class="mini-flag" src="img/web/flags/${d.iso}.png" alt="">` : ''}${d.label}</td>
        <td class="rate">${fmtP(d.p)}</td><td class="n">${fmtN(d.n)}</td>` : '<td colspan="3" class="dim">None</td>'));
    fill(d3.select(`#${P}-perf .over tbody`), over);
    fill(d3.select(`#${P}-perf .under tbody`), under);
  }

  // ---------------- Sport breakdown ----------------
  function renderBreakdown() {
    markSort(state.sort);
    const sex = whoSex();
    const cells = wr.attrs.country.filter((c) => state.types.has(c[5]) && (sex == null || c[1] === sex));
    const per = d3.rollups(cells, (v) => ({ n: d3.sum(v, (c) => c[3]), m: d3.sum(v, (c) => c[4]) }), (c) => c[0])
      .map(([s, d]) => ({ s, name: sports[s].name, season: sports[s].season, ...d, p: d.m / d.n }))
      .filter((d) => d.n >= 50);
    const sorters = {
      entries: (a, b) => b.n - a.n,
      rate: (a, b) => b.p - a.p,
      name: (a, b) => d3.ascending(a.name, b.name),
    };
    per.sort(sorters[state.sort]);
    const allRow = { s: null, name: 'All sports', season: null,
      n: d3.sum(per, (d) => d.n), m: d3.sum(per, (d) => d.m) };
    allRow.p = allRow.m / allRow.n;
    let rows = state.showAll ? per : per.slice(0, 8);
    // Keep the selected sport visible even when the list is collapsed.
    if (state.sport != null && !rows.some((d) => d.s === state.sport)) rows = rows.concat(per.filter((d) => d.s === state.sport));
    rows = [allRow, ...rows];
    const maxP = d3.max(per, (d) => d.p), maxN = d3.max(per, (d) => d.n);

    d3.select(`#${P}-list`).selectAll('button.wr-row').data(rows, (d) => d.name)
      .join((enter) => {
        const b = enter.append('button').attr('type', 'button').attr('class', 'wr-row');
        b.append('span').attr('class', 'wr-name');
        ['rate', 'n'].forEach((k) => {
          const row = b.append('span').attr('class', `wr-bar ${k}`);
          row.append('span').attr('class', 'wr-k').text(k === 'rate' ? 'Winrate' : 'Entries');
          row.append('span').attr('class', 'wr-track').append('i');
          row.append('span').attr('class', 'wr-v');
        });
        return b;
      })
      .order()
      .classed('on', (d) => d.s === state.sport)
      .on('click', (event, d) => pickSport(d.s))
      .call((b) => b.select('.wr-name').html((d) => (d.season ? `<i class="season-dot ${d.season.toLowerCase()}"></i>` : '') + d.name))
      .call((b) => b.select('.rate i').style('width', (d) => `${(100 * d.p) / maxP}%`)
        .style('background', (d) => (d.season ? SEASON_COLOR[d.season] : 'var(--ink)')))
      .call((b) => b.select('.rate .wr-v').text((d) => fmtP(d.p)))
      .call((b) => b.select('.n i').style('width', (d) => `${(100 * d.n) / (d.s == null ? allRow.n : maxN)}%`))
      .call((b) => b.select('.n .wr-v').text((d) => fmtN(d.n)));
    d3.select(`#${P}-more`).text(state.showAll ? 'Show fewer sports' : `View all ${per.length} sports`);
  }

  update(0);
  }

createWinrate({ root: '#wincountry', prefix: 'wc', attr: 'country', timeline: true });
createWinrate({ root: '#winrate', prefix: 'wr', attr: 'height' });
