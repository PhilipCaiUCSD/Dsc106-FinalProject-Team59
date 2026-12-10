// Visualizing Historic Olympic Trends (D3 v7)
// Part 1: how widely the medals spread, and who wins them. Part 2: who goes to the Games.
// Part 3: body types by sport.
import * as d3 from 'https://cdn.jsdelivr.net/npm/d3@7.9.0/+esm';
import { H, M, MEASURES, PALETTE, SEASON_COLOR, W, annotate, cityOf, drawY, fmtInt, fmtPct, frame, hideTip, segButtons, segments, setXDomain, showTip } from './common.js?v=20261202z';
import { GUESSES, boycottQuiz, drawItChart, medalGuess, renderScore } from './guess.js?v=20261202z';
import { decorInit } from './decor.js?v=20261202z';

// ---------------- Part 2. Who goes to the Games ----------------
// Notes are placed on Summer Games (offsets in px from the point).
const GROWTH_NOTES = {
  athletes: [
    { year: 1904, lines: ["St. Louis 1904", "few Europeans made the trip"], dx: 8, dy: -46 },
    { year: 1980, lines: ["Moscow 1980", "US-led boycott"], dx: -6, dy: 44, anchor: "end" },
    { year: 1984, lines: ["Los Angeles 1984", "Soviet-led boycott"], dx: -44, dy: -64, anchor: "end" },
  ],
  womenShare: [
    { year: 1900, lines: ["Paris 1900", "the first 23 women"], dx: 10, dy: -40 },
    { year: 1976, lines: ["1 in 5 by 1976"], dx: -10, dy: -40, anchor: "end" },
    { year: 2016, lines: ["Rio 2016", "45% women"], dx: -8, dy: 92, anchor: "end" },
  ],
  countries: [
    { year: 1976, lines: ["Montreal 1976", "African boycott"], dx: -40, dy: -50, anchor: "end" },
    { year: 1980, lines: ["Moscow 1980", "US-led boycott"], dx: 14, dy: 92 },
    { year: 1984, lines: ["Los Angeles 1984", "140 came anyway"], dx: -60, dy: -48, anchor: "end" },
    { year: 2016, lines: ["Rio 2016", "207 countries"], dx: -16, dy: 34, anchor: "end" },
  ],
};

function growthChart(games) {
  const f = frame("#growth-chart");
  const state = { measure: "athletes", seasons: new Set(["Summer", "Winter"]) };
  const line = d3.line().x(d => f.x(d.Year)).y(d => f.y(d[state.measure]));

  const markMeasure = segButtons("#growth [data-m]", "m", m => { state.measure = m; update(); });
  d3.selectAll("#growth [data-season]").on("change", function () {
    this.checked ? state.seasons.add(this.dataset.season) : state.seasons.delete(this.dataset.season);
    update();
  });

  function update() {
    markMeasure(state.measure);
    const m = MEASURES[state.measure];
    const shown = games.filter(g => state.seasons.has(g.Season));
    f.y.domain([0, d3.max(shown, d => d[state.measure]) || 1]).nice();
    if (state.measure === "womenShare") f.y.domain([0, 0.5]);
    drawY(f, m.fmt);
    f.yLabel.text(m.axis);
    f.plot.selectAll(".empty").remove();
    if (!shown.length) {
      f.plot.append("text").attr("class", "empty").attr("x", (M.l + W - M.r) / 2).attr("y", H / 2)
        .attr("text-anchor", "middle").text("Pick Summer, Winter, or both.");
    }

    const bySeason = d3.groups(shown, d => d.Season);
    const segs = bySeason.flatMap(([s, rows]) => segments(rows, rows.map(r => r.Year)).map((seg, i) => ({ key: `${s}-${i}`, s, seg })));
    f.plot.selectAll("path.series").data(segs, d => d.key).join("path").attr("class", "series")
      .attr("stroke", d => SEASON_COLOR[d.s]).transition().duration(400).attr("d", d => line(d.seg));

    f.plot.selectAll("circle.dot").data(shown, d => `${d.Season}${d.Year}`).join("circle").attr("class", "dot")
      .attr("r", 4.5).attr("fill", d => SEASON_COLOR[d.Season]).attr("cx", d => f.x(d.Year))
      .on("mousemove", (event, d) => showTip(event, `
        <div class="dim">${cityOf(d)} ${d.Year} · ${d.Season}</div>
        <b>${m.fmt(d[state.measure])}</b> ${state.measure === "womenShare" ? "women" : m.label.toLowerCase()}
        <div class="dim">${[
          state.measure !== "athletes" && `${fmtInt(d.athletes)} athletes`,
          state.measure !== "countries" && `${d.countries} countries`,
          state.measure !== "womenShare" && `${fmtPct(d.womenShare)} women`,
        ].filter(Boolean).join(" · ")}</div>`))
      .on("mouseleave", hideTip)
      .transition().duration(400).attr("cy", d => f.y(d[state.measure]));

    const ends = bySeason.map(([s, rows]) => ({ s, d: rows.at(-1) }));
    f.plot.selectAll("text.end-label").data(ends, d => d.s).join("text").attr("class", "end-label")
      .attr("fill", d => SEASON_COLOR[d.s]).attr("x", d => f.x(d.d.Year) + 9).attr("dy", "0.32em").text(d => d.s)
      .transition().duration(400).attr("y", d => f.y(d.d[state.measure]));

    const summer = new Map(games.filter(g => g.Season === "Summer").map(g => [g.Year, g]));
    const notes = state.seasons.has("Summer") ? GROWTH_NOTES[state.measure].map(n => ({
      ...n, key: `${state.measure}-${n.year}`, X: n.year, Y: summer.get(n.year)[state.measure],
    })) : [];
    annotate(f, notes);
  }
  update();
}

// ---------------- Part 1a. How widely the medals spread ----------------
function spreadChart(games) {
  const f = frame("#spread-chart", { h: 330 });
  const state = { measure: "nations", season: "Summer" };
  const markMeasure = segButtons("#spread [data-sm]", "sm", v => { state.measure = v; update(); });
  const markSeason = segButtons("#spread [data-ss]", "ss", v => { state.season = v; update(); });

  const hover = f.svg.append("line").attr("class", "hover-line").attr("y1", f.m.t).attr("y2", f.h - f.m.b).attr("opacity", 0);
  f.svg.append("rect").attr("x", f.m.l).attr("y", f.m.t).attr("width", W - f.m.l - f.m.r).attr("height", f.h - f.m.t - f.m.b)
    .attr("fill", "transparent")
    .on("mousemove", event => {
      const rows = games.filter(g => g.Season === state.season);
      const [mx] = d3.pointer(event, f.svg.node());
      const g = rows.reduce((a, b) => Math.abs(f.x(b.Year) - mx) < Math.abs(f.x(a.Year) - mx) ? b : a);
      hover.attr("x1", f.x(g.Year)).attr("x2", f.x(g.Year)).attr("opacity", 1);
      showTip(event, `<div class="dim">${cityOf(g)} ${g.Year} · ${g.Season}</div>
        <div><b>${g.medalNations}</b> of ${g.countries} countries won a medal</div>
        <div><b>${g.countries - g.medalNations}</b> went home with nothing</div>
        <div class="dim">Top 10 took ${fmtPct(g.top10Share)} of ${fmtInt(g.medalsAwarded)} medals</div>`);
    })
    .on("mouseleave", () => { hover.attr("opacity", 0); hideTip(); });

  const area = d3.area().x(d => f.x(d.Year)).y0(d => f.y(d.medalNations)).y1(d => f.y(d.countries));
  function update() {
    markMeasure(state.measure); markSeason(state.season);
    const rows = games.filter(g => g.Season === state.season);
    const years = rows.map(r => r.Year);
    const segs = segments(rows, years);
    const color = SEASON_COLOR[state.season];
    const nations = state.measure === "nations";
    // Series to draw as lines: [key, value accessor, label]
    const series = nations
      ? [["countries", d => d.countries, "competed"], ["medalNations", d => d.medalNations, "won a medal"]]
      : [["top10Share", d => d.top10Share, "top 10's share"]];
    f.y.domain(nations ? [0, d3.max(rows, d => d.countries)] : [0, 1]).nice();
    drawY(f, nations ? fmtInt : fmtPct);
    f.yLabel.text(nations ? "Countries per Games" : "Share of all medals won by the 10 biggest winners");

    f.plot.selectAll("path.gap-area").data(nations ? segs : [], (d, i) => i).join("path").attr("class", "gap-area")
      .attr("fill", color).transition().duration(400).attr("d", area);
    const lines = series.flatMap(([key, acc, label]) => segs.map((seg, i) => ({ key: `${key}-${i}`, seg, acc, label, main: key !== "countries" })));
    f.plot.selectAll("path.series").data(lines, d => d.key).join("path").attr("class", "series")
      .attr("stroke", color).attr("stroke-dasharray", d => d.main ? null : "4 3")
      .transition().duration(400).attr("d", d => d3.line().x(r => f.x(r.Year)).y(r => f.y(d.acc(r)))(d.seg));
    const dots = series.flatMap(([key, acc]) => rows.map(r => ({ key: `${key}${r.Year}`, r, acc, main: key !== "countries" })));
    f.plot.selectAll("circle.dot").data(dots, d => d.key).join("circle").attr("class", "dot")
      .attr("r", d => d.main ? 3.8 : 2.6).attr("fill", d => d.main ? color : "#fff").attr("stroke", d => d.main ? "#fff" : color)
      .attr("pointer-events", "none").attr("cx", d => f.x(d.r.Year))
      .transition().duration(400).attr("cy", d => f.y(d.acc(d.r)));
    const last = rows.at(-1);
    f.plot.selectAll("text.end-label").data(series, d => d[0]).join("text").attr("class", "end-label")
      .attr("fill", color).attr("x", f.x(last.Year) + 9).attr("dy", "0.32em").text(d => d[2])
      .transition().duration(400).attr("y", d => f.y(d[1](last)));

    // Notes are built from the data, so they read correctly for either season.
    const first = rows[0];
    const peak = rows.filter(r => r.Year <= 1988).reduce((a, b) => b.top10Share < a.top10Share ? b : a);
    annotate(f, nations ? [
      { key: "n-first", X: first.Year, Y: first.medalNations, dx: 12, dy: -58,
        lines: [`${cityOf(first)} ${first.Year}`, `${first.medalNations} of ${first.countries} countries won a medal`] },
      { key: "n-last", X: last.Year, Y: (last.countries + last.medalNations) / 2, dx: -14, dy: -4, anchor: "end",
        lines: [`${cityOf(last)} ${last.Year}`, `${last.countries - last.medalNations} of ${last.countries} countries`, "won nothing"] },
    ] : [
      { key: "t-peak", X: peak.Year, Y: peak.top10Share, dx: -10, dy: 40, anchor: "end",
        lines: [`${first.Year} to 1988`, `the top 10 always took ${fmtPct(Math.floor(peak.top10Share * 100) / 100)} or more`] },
      { key: "t-last", X: last.Year, Y: last.top10Share, dx: -14, dy: 40, anchor: "end",
        lines: [`${cityOf(last)} ${last.Year}`, `still ${fmtPct(last.top10Share)}`] },
    ]);
  }
  update();
}

// ---------------- Part 1b. Who wins the medals ----------------
const MEDAL_EVENTS = {
  Summer: [
    { year: 1980, label: "1980: US-led boycott" },
    { year: 1984, label: "1984: Soviet-led boycott" },
    { year: 1992, label: "1992: USSR breaks up" },
    { year: 2008, label: "2008: Beijing hosts" },
  ],
  Winter: [{ year: 1992, label: "1992: USSR breaks up" }],
};
// Stories: each sets the countries, its default measure and medal types, and the years that matter.
// A story stays selected when the reader switches measure or medal types; "Story view" restores its defaults.
const MEDAL_PRESETS = {
  coldwar: {
    selected: ["USA", "URS", "GDR", "FRG"], mode: "rank", season: "Summer", years: [1948, 1992],
    caption: "Ranked by total medals, the US and the Soviet Union traded first place for 36 years: the Soviets topped 7 of the " +
      "9 Games they attended. Each boycott handed the other a record haul, 195 Soviet medals in 1980 and 173 American medals " +
      "in 1984. By 1988 East Germany, a country of about 17 million, finished 2nd, ahead of the US.",
  },
  hands: {
    selected: ["USA", "FRA", "CHN", "JPN"], mode: "share", season: "Summer", years: [1920, 2016],
    caption: "Shares fall for everyone as more countries join, but these didn't just thin out, they changed hands. " +
      "In 1920 the US (21%) and France (9%) took nearly a third of all medals between them; in Rio 2016 the two had about 17%. " +
      "China won nothing at its Games from 1932 to 1952, then took 7% in Rio, and Japan rose from under 1% in 1920 to 4%.",
  },
  home: {
    selected: ["USA", "AUS", "JPN", "KOR", "ESP"], mode: "rank", season: "Summer", years: [1948, 2016],
    highlight: [["AUS", 1956], ["JPN", 1964], ["KOR", 1988], ["ESP", 1992], ["USA", 1996], ["AUS", 2000]],  // each host at home
    events: [
      { year: 1956, label: "1956: Melbourne" }, { year: 1964, label: "1964: Tokyo" }, { year: 1988, label: "1988: Seoul" },
      { year: 1992, label: "1992: Barcelona" }, { year: 1996, label: "1996: Atlanta" }, { year: 2000, label: "2000: Sydney" },
    ],
    caption: "Hosts climb the medal table at home. Spain jumped from 25th to 10th at Barcelona 1992, South Korea from 11th to 6th " +
      "at Seoul 1988, Japan from 9th to 4th at Tokyo 1964, and Australia from 11th to 3rd at Melbourne 1956 and from 5th to 3rd " +
      "at Sydney 2000. The US, 2nd in 1992, topped the table at Atlanta 1996. Every host except the US slipped back at the next Games.",
  },
  winter: {
    selected: ["NOR", "AUT", "SUI", "USA"], mode: "rank", season: "Winter",
    highlight: [["NOR", 1924], ["NOR", 1952], ["NOR", 1968], ["USA", 1932], ["USA", 2010]],
    caption: "Ranked by total medals, Norway, a country of about 5 million, topped five of the first six Winter Games and " +
      "has not finished below 6th since 1994. Austria (8 million) has been in the top 7 at every Winter Games since 1988, " +
      "and Switzerland (8 million) reached 3rd in 1948 and 1988. The United States, with over 300 million people, " +
      "has topped the Winter table only twice, in 1932 and 2010. The chart below shows how far ahead of their size these countries are.",
  },
};
const RANK_CAP = 30;  // the rank view never goes below #30, so the top of the table stays readable

function medalChart(medals, games) {
  const f = frame("#medal-chart", { h: 430, m: { ...M, t: 74 } });
  const byNoc = new Map(medals.countries.map(c => [c.noc, c]));
  const nameToNoc = new Map(medals.countries.map(c => [`${c.name} (${c.noc})`, c.noc]));
  const rows = d3.group(medals.rows, d => d.Season, d => d.NOC);
  // Medal types the reader has ticked. Every measure (count, share, change) uses only these.
  const TYPES = ["Gold", "Silver", "Bronze"];
  const picked = r => TYPES.reduce((sum, t) => sum + (state.types.has(t) ? r[t] : 0), 0);
  const typesLabel = () => state.types.size === 3 ? "gold + silver + bronze"
    : TYPES.filter(t => state.types.has(t)).map(t => t.toLowerCase()).join(" + ");
  // Medals of each type handed out at each Games (team medals count once, as in the rows).
  const awardedAt = d3.rollup(medals.rows, v => ({ Gold: d3.sum(v, r => r.Gold), Silver: d3.sum(v, r => r.Silver), Bronze: d3.sum(v, r => r.Bronze) }),
    r => `${r.Season}${r.Year}`);
  const awarded = year => picked(awardedAt.get(`${state.season}${year}`) ?? { Gold: 0, Silver: 0, Bronze: 0 });
  // Free explore starts from these countries; the US is in both for the site's mostly American readers.
  const DEFAULTS = { Summer: ["USA", "URS", "CHN", "GBR"], Winter: ["USA", "NOR", "SWE", "FIN"] };
  const isDefault = s => state.selected.length === DEFAULTS[s].length && DEFAULTS[s].every(n => state.selected.includes(n));
  const state = { season: "Summer", mode: "count", base: 1988, pinned: false, selected: [...DEFAULTS.Summer], preset: null,
    types: new Set(TYPES), years: null };
  const FULL = [1894, 2018];
  const inRange = y => !state.years || (y >= state.years[0] && y <= state.years[1]);

  // Rank of every medal-winning country at each Games, by the ticked medal types (ties share a rank).
  const rankCache = new Map();
  function rankOf(year, noc) {
    const key = `${state.season}|${[...state.types].sort()}`;
    if (!rankCache.has(key)) {
      const table = new Map();
      d3.group(medals.rows.filter(r => r.Season === state.season), r => r.Year).forEach((rs, y) => {
        const counts = rs.map(r => [r.NOC, picked(r)]).filter(d => d[1] > 0);
        table.set(y, new Map(counts.map(([n, v]) => [n, 1 + counts.filter(d => d[1] > v).length])));
      });
      rankCache.set(key, table);
    }
    return rankCache.get(key).get(year)?.get(noc) ?? null;
  }
  const colorOf = new Map();
  const pickColor = noc => {
    if (!colorOf.has(noc)) colorOf.set(noc, PALETTE.find(c => ![...colorOf.values()].includes(c)) ?? "#555");
    return colorOf.get(noc);
  };
  state.selected.forEach(pickColor);

  d3.select("#country-list").selectAll("option").data(medals.countries).join("option")
    .attr("value", d => `${d.name} (${d.noc})`);

  d3.select("#add-country").on("submit", event => {
    event.preventDefault();
    const input = d3.select("#country-input");
    const q = input.property("value").trim().toLowerCase();
    if (!q) return;
    const noc = nameToNoc.get(input.property("value").trim())
      ?? medals.countries.find(c => c.noc.toLowerCase() === q || c.name.toLowerCase() === q)?.noc
      ?? medals.countries.find(c => c.name.toLowerCase().startsWith(q))?.noc;
    if (noc && !state.selected.includes(noc)) {
      if (state.selected.length >= PALETTE.length) { colorOf.delete(state.selected.shift()); }
      state.selected.push(noc); pickColor(noc);
    }
    input.property("value", "");
    state.preset = null;
    update();
  });
  const markSeason = segButtons("#medals [data-ms]", "ms", v => {
    // Switching season swaps in that season's defaults, unless the reader picked their own countries.
    if (state.preset || isDefault(state.season)) {
      state.selected = [...DEFAULTS[v]];
      colorOf.clear(); state.selected.forEach(pickColor);
    }
    state.season = v; state.preset = null; snapBase(); update();
  });
  const markMode = segButtons("#medals [data-mm]", "mm", v => {
    state.mode = v;
    // Inside a story's years, measure change against the first Games in view.
    if (v === "change" && state.years && !inRange(state.base)) state.base = seasonYears(state.season).find(inRange);
    update();
  });
  const markPreset = segButtons("#medals [data-preset]", "preset", key => {
    if (key === "free") {  // back to the default starting view for this season
      state.preset = null; state.selected = [...DEFAULTS[state.season]];
      colorOf.clear(); state.selected.forEach(pickColor);
      update(); return;
    }
    const p = MEDAL_PRESETS[key];
    colorOf.clear();
    state.types = new Set(p.types ?? TYPES);
    Object.assign(state, { selected: [...p.selected], mode: p.mode, season: p.season, preset: key, years: p.years ?? null,
      base: p.base ?? state.base, pinned: p.pinned ?? false });
    state.selected.forEach(pickColor);
    snapBase();
    update();
  });

  // Medal-type checkboxes. At least one stays ticked: an empty selection would leave nothing to plot.
  const typeBoxes = d3.selectAll("#medals [data-mt]").on("change", function () {
    const t = this.dataset.mt;
    if (!this.checked && state.types.size === 1) { this.checked = true; return; }
    this.checked ? state.types.add(t) : state.types.delete(t);
    update();
  });

  const seasonYears = s => games.filter(g => g.Season === s).map(g => g.Year);
  const nearestYear = (years, target) => years.reduce((a, b) => Math.abs(b - target) < Math.abs(a - target) ? b : a);
  const snapBase = () => { state.base = nearestYear(seasonYears(state.season), state.base); };

  // One point per Games the country competed in (0 if it won nothing). Games it skipped,
  // such as boycotts or years it competed under another code, are gaps, not zeros.
  function series(noc) {
    const won = new Map((rows.get(state.season)?.get(noc) ?? []).map(r => [r.Year, r]));
    if (!won.size) return [];
    return (medals.competed[state.season][noc] ?? [])
      .map(y => won.get(y) ?? { Year: y, NOC: noc, Gold: 0, Silver: 0, Bronze: 0, total: 0 });
  }
  const competedIn = (noc, year) => (medals.competed[state.season][noc] ?? []).includes(year);

  // The value plotted for one country at one Games, in the current mode.
  function value(r, c) {
    if (state.mode === "count") return picked(r);
    if (state.mode === "share") return awarded(r.Year) ? picked(r) / awarded(r.Year) : null;
    if (state.mode === "rank") return rankOf(r.Year, r.NOC);
    return c.baseTotal ? picked(r) / c.baseTotal : null;
  }
  const fmtChange = r => Math.abs(r - 1) < 1e-9 ? "0%" : d3.format("+,.0%")(r - 1);
  const fmtValue = v => state.mode === "count" ? fmtInt(v) : state.mode === "share" ? d3.format(".1%")(v)
    : state.mode === "rank" ? `#${v}` : fmtChange(v);

  const line = d3.line().x(d => f.x(d.Year)).y(d => f.y(d.v));
  const eventG = f.svg.append("g").attr("class", "events");
  const baseLine = f.svg.append("g").attr("class", "base-marker").attr("opacity", 0);
  baseLine.append("line").attr("y1", f.m.t).attr("y2", f.h - f.m.b);
  baseLine.append("text").attr("y", f.h - f.m.b - 6).attr("text-anchor", "middle");
  const zeroLine = f.svg.append("line").attr("class", "zero-line").attr("x1", f.m.l).attr("x2", W - f.m.r).attr("opacity", 0);
  const hover = f.svg.append("line").attr("class", "hover-line").attr("y1", f.m.t).attr("y2", f.h - f.m.b).attr("opacity", 0);
  f.svg.append("rect").attr("x", f.m.l).attr("y", f.m.t).attr("width", W - f.m.l - f.m.r).attr("height", f.h - f.m.t - f.m.b)
    .attr("class", "hit")
    .attr("fill", "transparent")
    .on("mousemove", function (event) { hoverAt(event); })
    .on("click", function (event) {
      if (state.mode !== "change") return;
      state.pinned = !state.pinned;
      update(0);
      hoverAt(event);
    })
    .on("mouseleave", () => { hover.attr("opacity", 0); hideTip(); });

  let current = [];
  function hoverAt(event) {
    const years = seasonYears(state.season).filter(inRange);
    const [mx] = d3.pointer(event, f.svg.node());
    const year = nearestYear(years, f.x.invert(mx));
    const g = games.find(d => d.Year === year && d.Season === state.season);
    if (state.mode === "change" && !state.pinned) {
      hover.attr("opacity", 0);
      if (year !== state.base) { state.base = year; update(0); }
      showTip(event, `<div class="dim">Base Games</div><b>${cityOf(g)} ${year}</b>
        <div class="dim">Every line is measured against this Games. Click to lock it.</div>`);
      return;
    }
    hover.attr("x1", f.x(year)).attr("x2", f.x(year)).attr("opacity", 1);
    const rowsAt = current.map(c => ({ c, r: c.values.find(v => v.Year === year) }));
    const lines = rowsAt.filter(d => d.r).sort((a, b) => picked(b.r) - picked(a.r))
      .map(({ c, r }) => {
        const v = value(r, c);
        const main = state.mode === "count" ? fmtInt(picked(r)) : v == null ? (state.mode === "rank" ? "no medal" : "–") : fmtValue(v);
        const extra = state.mode === "count" ? `(${r.Gold} G · ${r.Silver} S · ${r.Bronze} B)`
          : `(${picked(r)} ${state.mode === "rank" ? typesLabel() + " " : ""}medals)`;
        return `<div><span style="color:${c.color}">●</span> ${c.name}: <b>${main}</b> <span class="dim">${extra}</span></div>`;
      })
      .concat(rowsAt.filter(d => !d.r && !competedIn(d.c.noc, year) && d.c.values.length)
        .map(({ c }) => `<div class="dim"><span style="color:${c.color}">●</span> ${c.name}: did not compete</div>`))
      .join("");
    const head = state.mode === "change" ? `${cityOf(g)} ${year} vs. ${state.base}` : `${cityOf(g)} ${year}`;
    const foot = state.mode === "change"
      ? `<div class="dim">All ${typesLabel()} medals awarded: ${fmtChange(awarded(year) / awarded(state.base))}. Click to unlock the base.</div>`
      : state.mode === "share" ? `<div class="dim">${fmtInt(awarded(year))} ${typesLabel()} medals awarded</div>` : "";
    showTip(event, `<div class="dim">${head}</div>${lines || '<div class="dim">None of these countries competed.</div>'}${foot}`);
  }

  function updateNote() {
    const text = {
      count: `Medals per Games (${typesLabel()}). Team medals count once. Click a name to remove it.`,
      share: `Each country's ${typesLabel()} medals as a share of all ${typesLabel()} medals awarded at that Games, so 1920 and 2016 compare fairly.`,
      rank: `Rank by ${typesLabel()} medals among all countries at each Games (#1 = most; ties share a rank). Finishes below #${RANK_CAP} are left off.`,
      change: state.pinned
        ? `Change in ${typesLabel()} medals since ${state.base}, locked. Click the chart to unlock it, then hover to move the base Games.`
        : "Hover to move the base Games, click to lock it. Above the grey dashed line, a country grew faster than the Games did.",
    }[state.mode];
    d3.select("#medal-note").text(text);
    // Stories zoom to their years; this link toggles between the story's years and the full history.
    const p = state.preset && MEDAL_PRESETS[state.preset];
    const storyTypes = new Set(p?.types ?? TYPES);
    const offStory = p && (state.mode !== p.mode || state.types.size !== storyTypes.size || [...storyTypes].some(t => !state.types.has(t)));
    d3.select("#medal-storyview").attr("hidden", offStory ? null : true)
      .on("click", () => { Object.assign(state, { mode: p.mode, years: p.years ?? null }); state.types = new Set(p.types ?? TYPES); update(); });
    d3.select("#medal-years").attr("hidden", p?.years ? null : true)
      .text(state.years ? "Show all years" : p?.years ? `Back to ${p.years[0]}–${p.years[1]}` : "")
      .on("click", () => { state.years = state.years ? null : p.years; update(); });
  }

  function update(dur = 400) {
    markSeason(state.season); markMode(state.mode); markPreset(state.preset ?? "free");
    typeBoxes.property("checked", function () { return state.types.has(this.dataset.mt); })
      .attr("title", function () { return state.types.size === 1 && this.checked ? "Keep at least one medal type ticked" : null; });
    if (!state.preset) state.years = null;  // leaving a story returns to the full history
    updateNote();
    d3.select("#medal-caption").text(state.preset ? MEDAL_PRESETS[state.preset].caption : "");
    const years = seasonYears(state.season).filter(inRange);
    setXDomain(f, state.years ? [state.years[0] - 2, state.years[1] + 2] : FULL, state.years ? years : null, dur);
    current = state.selected.map(noc => {
      const values = series(noc);
      const baseRow = values.find(v => v.Year === state.base);
      const baseTotal = baseRow ? picked(baseRow) : 0;
      return { noc, name: byNoc.get(noc).name, color: pickColor(noc), values, baseTotal };
    });
    // Points to plot: in "change" mode a log scale cannot show zero, so Games with no medals become gaps.
    current.forEach(c => {
      c.pts = c.values.filter(r => inRange(r.Year)).map(r => ({ ...r, v: value(r, c) }))
        .filter(p => p.v != null && (state.mode !== "change" || p.v > 0) && (state.mode !== "rank" || p.v <= RANK_CAP));
    });
    const ref = state.mode === "change"
      ? years.map(y => ({ Year: y, v: awarded(y) / awarded(state.base) })) : [];
    const all = current.flatMap(c => c.pts);

    if (state.mode === "change") {
      const vals = all.map(d => d.v).concat(ref.map(d => d.v), [1]);
      const lo = d3.min(vals) / 1.15, hi = d3.max(vals) * 1.15;
      f.y = d3.scaleLog().domain([lo, hi]).range([f.h - f.m.b, f.m.t]);
      let ticks = [0.05, 0.1, 0.2, 0.5, 1, 2, 3, 5, 10, 20, 50].filter(t => t >= lo && t <= hi);
      if (ticks.length < 4) ticks = [0.25, 0.5, 0.75, 1, 1.5, 2, 3, 4].filter(t => t >= lo && t <= hi);
      drawY(f, fmtChange, ticks, dur);
      f.yLabel.text(`Change in ${state.season} medals (${typesLabel()}) since ${state.base} (log scale)`);
    } else if (state.mode === "rank") {
      // #1 at the top; the bottom fits the worst rank shown (rounded up to 5), at most #30.
      const bottom = Math.max(5, Math.min(RANK_CAP, Math.ceil((d3.max(all, d => d.v) ?? 5) / 5) * 5));
      f.y = d3.scaleLinear().domain([0.5, bottom + 0.5]).range([f.m.t, f.h - f.m.b]);
      drawY(f, d => `#${d}`, bottom <= 10 ? d3.range(1, bottom + 1) : [1, 5, 10, 15, 20, 25, 30].filter(t => t <= bottom), dur);
      f.yLabel.text(`${state.season} rank by ${typesLabel()} medals (#1 = most)`);
    } else {
      f.y = d3.scaleLinear().domain([0, d3.max(all, d => d.v) || 10]).range([f.h - f.m.b, f.m.t]).nice();
      drawY(f, state.mode === "share" ? fmtPct : d3.format("d"), null, dur);
      f.yLabel.text(state.mode === "share" ? `Share of all ${state.season} ${typesLabel()} medals awarded` : `${state.season} medals per Games (${typesLabel()})`);
    }

    // Base marker and 0% line for change mode.
    const change = state.mode === "change";
    baseLine.attr("opacity", change && inRange(state.base) ? 1 : 0).classed("pinned", state.pinned)
      .call(g => g.select("line").attr("x1", f.x(state.base)).attr("x2", f.x(state.base)))
      .call(g => g.select("text").attr("x", f.x(state.base)).text(`${state.pinned ? "locked: " : ""}${state.base}`));
    zeroLine.attr("opacity", change ? 1 : 0).attr("y1", change ? f.y(1) : 0).attr("y2", change ? f.y(1) : 0);

    const segs = current.flatMap(c => segments(c.pts, years).map((seg, i) => ({ key: `${c.noc}-${i}`, color: c.color, seg })));
    const refSegs = segments(ref, years).map((seg, i) => ({ key: `ref-${i}`, color: "#9a9aa0", seg, ref: true }));
    f.plot.selectAll("path.series").data(refSegs.concat(segs), d => d.key).join("path").attr("class", "series")
      .classed("ref-line", d => !!d.ref).attr("stroke", d => d.color)
      .transition().duration(dur).attr("d", d => line(d.seg));
    f.plot.selectAll("circle.dot").data(all, d => `${d.NOC}${d.Year}`).join("circle").attr("class", "dot")
      .attr("r", 3.5).attr("fill", d => colorOf.get(d.NOC)).attr("cx", d => f.x(d.Year))
      .attr("pointer-events", "none")
      .transition().duration(dur).attr("cy", d => f.y(d.v));

    // Story highlights: a ring around points the caption talks about (e.g. each host at its home Games).
    const marks = (state.preset && MEDAL_PRESETS[state.preset].highlight || [])
      .map(([noc, year]) => all.find(d => d.NOC === noc && d.Year === year)).filter(Boolean);
    f.plot.selectAll("circle.story-ring").data(marks, d => `${d.NOC}${d.Year}`).join("circle").attr("class", "story-ring")
      .attr("r", 8).attr("stroke", d => colorOf.get(d.NOC)).attr("cx", d => f.x(d.Year))
      .transition().duration(dur).attr("cy", d => f.y(d.v));

    // End labels, nudged apart so they don't overlap.
    const ends = current.filter(c => c.pts.length).map(c => ({ key: c.noc, color: c.color, text: c.noc, d: c.pts.at(-1) }))
      .concat(ref.length ? [{ key: "ref", color: "#7a7a80", text: state.types.size === 3 ? "All medals" : `All ${typesLabel()}`, d: ref.at(-1) }] : [])
      .map(e => ({ ...e, y: f.y(e.d.v) })).sort((a, b) => a.y - b.y);
    ends.forEach((e, i) => { if (i && e.y - ends[i - 1].y < 14) e.y = ends[i - 1].y + 14; });
    f.plot.selectAll("text.end-label").data(ends, d => d.key).join("text").attr("class", "end-label")
      .attr("fill", d => d.color).attr("x", d => f.x(d.d.Year) + 8).attr("dy", "0.32em").text(d => d.text)
      .transition().duration(dur).attr("y", d => d.y);

    f.plot.selectAll(".empty").remove();
    if (current.every(c => !c.pts.length)) {
      const msg = !state.selected.length ? "Add a country to start."
        : change ? `None of these countries won a medal in ${state.base}. Pick another base Games.`
        : state.mode === "rank" ? `None of these countries finished in the top ${RANK_CAP}.`
        : `None of these countries won a ${state.season} medal of the ticked types.`;
      f.plot.append("text").attr("class", "empty").attr("x", (f.m.l + W - f.m.r) / 2).attr("y", f.h / 2).attr("text-anchor", "middle").text(msg);
    }

    // Story events: a dotted line at the year and a label in the margin above the plot.
    const ev = ((state.preset && MEDAL_PRESETS[state.preset].events) || MEDAL_EVENTS[state.season]).filter(d => inRange(d.year));
    eventG.selectAll("g.event").data(ev, d => d.label).join(enter => {
      const g = enter.append("g").attr("class", "event");
      g.append("line"); g.append("text");
      return g;
    }).each(function (d, i) {
      const g = d3.select(this), x = f.x(d.year), ty = 16 + (i % 3) * 15;
      g.select("line").attr("x1", x).attr("x2", x).attr("y1", ty + 4).attr("y2", f.h - f.m.b);
      g.select("text").attr("x", x + 4).attr("y", ty).text(d.label);
    });

    d3.select("#chips").selectAll("button.chip").data(current, d => d.noc).join(enter => {
      const b = enter.append("button").attr("class", "chip");
      b.append("i"); b.append("span");
      return b;
    }).attr("title", "Remove").attr("aria-label", d => `Remove ${d.name}`)
      .on("click", (event, d) => { state.selected = state.selected.filter(n => n !== d.noc); colorOf.delete(d.noc); state.preset = null; update(); })
      .call(b => b.select("i").style("background", d => d.color))
      .call(b => b.select("span").text(d => !d.values.length ? `${d.name} (none)`
        : change && !d.baseTotal ? `${d.name} (no medals in ${state.base})` : d.name));
  }
  update();
}

// ---------------- Load the data, then draw every part ----------------
// (At the end of the module, so every constant above is defined before any chart uses it.)
async function loadData() {
  try {
    const [games, medals, rio] = await Promise.all([
      d3.json('data/games.json'),
      d3.json('data/medals.json'),
      d3.json('data/rio.json'),
    ]);
    return { games, medals, rio };
  } catch (error) {
    console.error('Error loading data:', error);
    d3.selectAll('.chart').append('p').attr('class', 'note').text('The data failed to load. Try reloading the page.');
  }
}

const data = await loadData();
if (data) {
  const { games, medals, rio } = data;
  // Decoration is optional: never let it stop the charts from drawing.
  try { decorInit(games); } catch (err) { console.error("decor:", err); }
  drawItChart(games);
  growthChart(games);
  medalGuess(games, rio);
  spreadChart(games);
  medalChart(medals, games);
  boycottQuiz(medals);
  renderScore();
}
