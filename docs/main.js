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

// ---------------- Part 3. Body types by sport ----------------
const LB = 0.45359237;  // kg per pound
// cm -> [feet, inches], with inches rounded and never shown as 12.
const toFeet = cm => { const t = Math.round(cm / 2.54); return [Math.floor(t / 12), t % 12]; };
const feetText = cm => { const [f, i] = toFeet(cm); return `${f}\u2032${i}\u2033`; };
// Famous characters with different builds, for readers who'd rather not type their own numbers.
// sex: 0 = compare with women, 1 = with men. Heights and weights are approximate, commonly listed figures.
const CHARACTERS = [
  { name: "Walter White", from: "Breaking Bad", sex: 1, h: 178, w: 75 },
  { name: "Homer Simpson", from: "The Simpsons", sex: 1, h: 183, w: 109 },
  { name: "Batman", from: "DC films", sex: 1, h: 188, w: 95 },
  { name: "Sheldon Cooper", from: "The Big Bang Theory", sex: 1, h: 186, w: 66 },
  { name: "Rachel Green", from: "Friends", sex: 0, h: 164, w: 54 },
  { name: "Wonder Woman", from: "DC films", sex: 0, h: 178, w: 59 },
  { name: "Brienne of Tarth", from: "Game of Thrones", sex: 0, h: 191, w: 86 },
];

function bodyChart(bodies) {
  const BW = 600, BH = 470, BM = { t: 14, r: 14, b: 44, l: 52 };
  const sports = bodies.sports;
  const sportIx = new Map(sports.map((s, i) => [s.name, i]));
  const SEX = ["women", "men"];
  const state = { sex: 1, sport: sportIx.get("Basketball"), medalOnly: false };

  const wrap = d3.select("#body-chart").classed("layered", true);
  const canvas = wrap.append("canvas").attr("width", BW * 2).attr("height", BH * 2).node();
  const ctx = canvas.getContext("2d");
  ctx.scale(2, 2);
  const svg = wrap.append("svg").attr("viewBox", `0 0 ${BW} ${BH}`);
  const x = d3.scaleLinear().domain([135, 226]).range([BM.l, BW - BM.r]);
  const y = d3.scaleLinear().domain([25, 175]).range([BH - BM.b, BM.t]);
  svg.append("g").attr("class", "axis").attr("transform", `translate(0,${BH - BM.b})`).call(d3.axisBottom(x).ticks(9));
  svg.append("g").attr("class", "axis").attr("transform", `translate(${BM.l},0)`).call(d3.axisLeft(y).ticks(7));
  svg.append("text").attr("class", "axis-label").attr("x", BW - BM.r).attr("y", BH - 8).attr("text-anchor", "end").text("Height (cm) →");
  svg.append("text").attr("class", "axis-label").attr("x", BM.l + 6).attr("y", BM.t + 12).text("↑ Weight (kg)");
  const centroidG = svg.append("g");

  // Expand the (height, weight) cells into one dot per athlete, jittered within the 1 cm / 1 kg
  // rounding so the grid doesn't show. A fixed seed keeps the picture identical on every load.
  let seed = 7;
  const rand = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647 - 0.5; };
  const dots = [[], []];
  bodies.cells.forEach(([s, sex, med, h, w, n]) => {
    for (let k = 0; k < n; k++) dots[sex].push({ s, med, px: x(h + rand()), py: y(w + rand()) });
  });

  function centroids() {
    const acc = new Map();
    bodies.cells.forEach(([s, sex, med, h, w, n]) => {
      if (sex !== state.sex || (state.medalOnly && !med)) return;
      const a = acc.get(s) ?? { s, n: 0, h: 0, w: 0 };
      a.n += n; a.h += h * n; a.w += w * n;
      acc.set(s, a);
    });
    return [...acc.values()].filter(a => a.n >= 20).map(a => ({ ...a, h: a.h / a.n, w: a.w / a.n }));
  }

  function draw() {
    ctx.clearRect(0, 0, BW, BH);
    ctx.save();
    ctx.beginPath(); ctx.rect(BM.l, BM.t, BW - BM.l - BM.r, BH - BM.t - BM.b); ctx.clip();
    ctx.strokeStyle = "#ececef"; ctx.lineWidth = 1;
    ctx.beginPath();
    x.ticks(9).forEach(t => { ctx.moveTo(x(t), BM.t); ctx.lineTo(x(t), BH - BM.b); });
    y.ticks(7).forEach(t => { ctx.moveTo(BM.l, y(t)); ctx.lineTo(BW - BM.r, y(t)); });
    ctx.stroke();
    // In animation mode only the athletes at the five Games in the current window are drawn.
    const inWindow = anim.on ? new Set(currentWindow().map(g => g.i)) : null;
    const pool = anim.on ? anim.dots[state.sex].filter(d => inWindow.has(d.g)) : dots[state.sex];
    ctx.fillStyle = anim.on ? "rgba(105,105,115,0.16)" : "rgba(105,105,115,0.10)";
    for (const d of pool) ctx.fillRect(d.px - 0.9, d.py - 0.9, 1.8, 1.8);
    const color = SEASON_COLOR[sports[state.sport].season];
    ctx.fillStyle = d3.color(color).copy({ opacity: anim.on ? 0.7 : 0.5 }).formatRgb();
    for (const d of pool) {
      if (d.s === state.sport && (!state.medalOnly || d.med)) ctx.fillRect(d.px - 1.3, d.py - 1.3, 2.6, 2.6);
    }
    ctx.restore();
  }

  // ---------------- Through time: five consecutive Games at a time ----------------
  // Play steps a window of five Games (1960-1976, 1964-1980, ...) through the selected sport's season.
  // Two markers track the average athlete at those Games and the sport's average, each leaving a trail,
  // so the reader can watch a sport's body pull away from the norm. The per-Games data loads on first use.
  const SPAN = 5;
  const anim = { on: false, frame: 0, timer: null, data: null, dots: null };
  const animG = svg.append("g").attr("class", "anim");
  const windowLabel = svg.append("text").attr("class", "window-label")
    .attr("x", BW - BM.r - 8).attr("y", BM.t + 34).attr("text-anchor", "end");
  const seasonGames = () => anim.data.games.map((g, i) => ({ ...g, i }))
    .filter(g => g.season === sports[state.sport].season);
  const windows = () => { const gs = seasonGames(); return d3.range(0, gs.length - SPAN + 1).map(k => gs.slice(k, k + SPAN)); };
  const currentWindow = () => windows()[anim.frame] ?? [];
  const winText = w => `${w[0].year}–${w.at(-1).year}`;

  async function loadAnim() {
    if (anim.data) return;
    d3.select("#body-play").text("Loading…").property("disabled", true);
    anim.data = await d3.json("data/body_years.json");
    let seed2 = 11;
    const rand2 = () => { seed2 = (seed2 * 16807) % 2147483647; return seed2 / 2147483647 - 0.5; };
    anim.dots = [[], []];
    anim.data.cells.forEach(([s, sex, med, h, w, n, g]) => {
      for (let k = 0; k < n; k++) anim.dots[sex].push({ s, med, g, px: x(h + rand2()), py: y(w + rand2()) });
    });
    d3.select("#body-play").property("disabled", false);
  }

  // Average height and weight of the sport and of everyone, at the Games of one window.
  function windowMeans(win) {
    const ids = new Set(win.map(g => g.i));
    const all = { n: 0, h: 0, w: 0 }, sp = { n: 0, h: 0, w: 0 };
    for (const [s, sex, med, h, w, n, g] of anim.data.cells) {
      if (sex !== state.sex || !ids.has(g) || (state.medalOnly && !med)) continue;
      all.n += n; all.h += h * n; all.w += w * n;
      if (s === state.sport) { sp.n += n; sp.h += h * n; sp.w += w * n; }
    }
    const mean = a => (a.n ? { n: a.n, h: a.h / a.n, w: a.w / a.n } : null);
    return { all: mean(all), sport: mean(sp) };
  }

  function drawAnim() {
    const slider = d3.select("#body-frame");
    d3.select("#body-all").attr("hidden", anim.on ? null : true);
    centroidG.attr("opacity", anim.on ? 0.15 : 1).style("pointer-events", anim.on ? "none" : null);
    if (!anim.on) {
      animG.selectAll("*").remove();
      windowLabel.text("");
      slider.attr("hidden", true);
      d3.select("#body-window-text").text("");
      return;
    }
    const ws = windows();
    anim.frame = Math.min(anim.frame, ws.length - 1);
    slider.attr("hidden", null).attr("max", ws.length - 1).property("value", anim.frame);
    const means = ws.slice(0, anim.frame + 1).map(windowMeans);
    const color = SEASON_COLOR[sports[state.sport].season];
    const trail = (key) => means.map(m => m[key]).filter(Boolean);
    const line = d3.line().x(d => x(d.h)).y(d => y(d.w));
    const tracks = [
      { key: "all", pts: trail("all"), color: "#6b6b70", label: `Average ${sports[state.sport].season.toLowerCase()} Olympian` },
      { key: "sport", pts: trail("sport"), color, label: sports[state.sport].name },
    ].filter(t => t.pts.length);
    animG.selectAll("path.trail").data(tracks, d => d.key).join("path").attr("class", "trail")
      .attr("stroke", d => d.color).attr("d", d => line(d.pts));
    animG.selectAll("g.track").data(tracks, d => d.key).join(enter => {
      const g = enter.append("g").attr("class", "track");
      g.append("circle"); g.append("text");
      return g;
    })
      .call(g => g.select("circle").attr("fill", d => d.color).attr("r", d => (d.key === "sport" ? 8 : 6)))
      .call(g => g.select("text").attr("fill", d => d.color).attr("x", 11).attr("dy", "0.32em").text(d => d.label))
      .transition().duration(170)
      .attr("transform", d => `translate(${x(d.pts.at(-1).h)},${y(d.pts.at(-1).w)})`);
    animG.selectAll("circle.past").data(tracks.flatMap(t => t.pts.slice(0, -1).map((p, i) => ({ ...p, color: t.color, key: `${t.key}${i}` }))), d => d.key)
      .join("circle").attr("class", "past").attr("r", 3.6).attr("fill", d => d.color)
      .attr("cx", d => x(d.h)).attr("cy", d => y(d.w));
    animG.selectAll("g.track").raise();
    const win = ws[anim.frame];
    windowLabel.text(winText(win));
    const now = means.at(-1), first = windowMeans(ws[0]);
    const gap = m => (m.sport && m.all ? m.sport.h - m.all.h : null);
    const g0 = gap(first), g1 = gap(now);
    const who = state.sex ? "men" : "women";
    d3.select("#body-window-text").html(now.sport
      ? `<b>${winText(win)}</b>: ${sports[state.sport].name} ${who} averaged <b>${now.sport.h.toFixed(0)} cm</b> and ` +
        `<b>${now.sport.w.toFixed(0)} kg</b>, against ${now.all.h.toFixed(0)} cm and ${now.all.w.toFixed(0)} kg for all ` +
        `${sports[state.sport].season.toLowerCase()} Olympians. ` +
        (g0 != null && anim.frame > 0
          ? `The height gap went from ${d3.format("+.1f")(g0)} cm in ${winText(ws[0])} to <b>${d3.format("+.1f")(g1)} cm</b>.`
          : "")
      : `<b>${winText(win)}</b>: no measured ${sports[state.sport].name.toLowerCase()} ${who} at these Games.`);
  }

  function stopTimer() {
    if (anim.timer) { anim.timer.stop(); anim.timer = null; }
    d3.select("#body-play").text(anim.on && anim.frame >= windows().length - 1 ? "▶ Play again" : "▶ Play through time");
  }
  d3.select("#body-play").on("click", async () => {
    if (anim.timer) { stopTimer(); return; }  // pause
    await loadAnim();
    if (!anim.on || anim.frame >= windows().length - 1) anim.frame = 0;
    anim.on = true;
    update();
    d3.select("#body-play").text("❚❚ Pause");
    anim.timer = d3.interval(() => {
      if (anim.frame >= windows().length - 1) { stopTimer(); return; }
      anim.frame += 1;
      update();
    }, 470);  // one window about every 0.47 s
  });
  d3.select("#body-frame").on("input", function () {
    stopTimer();
    anim.frame = +this.value;
    update();
  });
  d3.select("#body-all").on("click", () => { anim.on = false; stopTimer(); update(); });

  const select = d3.select("#sport-select").on("change", function () { state.sport = +this.value; update(); });
  const markSex = segButtons("#bodies [data-sex]", "sex", v => { state.sex = +v; update(); });
  d3.select("#medal-only").on("change", function () { state.medalOnly = this.checked; update(); });
  const markPreset = segButtons("#bodies [data-bp]", "bp", v => {
    const [name, sex] = v.split("|");
    Object.assign(state, { sport: sportIx.get(name), sex: +sex, medalOnly: false });
    d3.select("#medal-only").property("checked", false);
    update();
  });

  function update() {
    markSex(state.sex);
    markPreset(`${sports[state.sport].name}|${state.sex}`);
    const cs = centroids();
    const available = new Set(bodies.cells.filter(c => c[1] === state.sex).map(c => c[0]));
    // Some sports only exist for one sex (e.g. softball); fall back to the biggest sport.
    if (!available.has(state.sport)) state.sport = d3.greatest(cs, c => c.n)?.s ?? state.sport;
    select.selectAll("option").data(sports.map((s, i) => ({ ...s, i })).filter(s => available.has(s.i)), d => d.i)
      .join("option").attr("value", d => d.i).text(d => d.name);
    select.property("value", state.sport);
    draw();

    const sel = cs.find(c => c.s === state.sport);
    const label = new Set([state.sport,
      d3.least(cs, c => c.h)?.s, d3.greatest(cs, c => c.h)?.s, d3.greatest(cs, c => c.w)?.s]);
    const ordered = [...cs].sort((a, b) => (a.s === state.sport) - (b.s === state.sport));
    centroidG.selectAll("g.centroid").data(ordered, d => d.s).join(enter => {
      const g = enter.append("g").attr("class", "centroid");
      g.append("circle"); g.append("text");
      return g;
    }).order()
      .classed("on", d => d.s === state.sport)
      .attr("transform", d => `translate(${x(d.h)},${y(d.w)})`)
      .on("mousemove", (event, d) => showTip(event, `<div class="dim">${sports[d.s].name}, ${SEX[state.sex]}</div>
        <b>${d.h.toFixed(0)} cm · ${d.w.toFixed(0)} kg</b>
        <div class="dim">${feetText(d.h)} · ${Math.round(d.w / LB)} lb</div>
        <div class="dim">average of ${fmtInt(d.n)} ${state.medalOnly ? "medalists" : "athletes"} since 1960</div>`))
      .on("mouseleave", hideTip)
      .on("click", (event, d) => { state.sport = d.s; update(); })
      .call(g => g.select("circle").attr("r", d => d.s === state.sport ? 7 : 4.2)
        .attr("fill", d => d.s === state.sport ? SEASON_COLOR[sports[d.s].season] : "#fff"))
      .call(g => g.select("text").attr("x", 9).attr("dy", "0.32em")
        .text(d => label.has(d.s) ? sports[d.s].name : ""));

    trend(sel);
    placeYou();
    drawAnim();
  }

  // "Where would you fit?": the reader's own height and weight, matched to the nearest sport average.
  // Distance is measured in standard deviations of each axis, so 1 cm and 1 kg are not treated as equal.
  const youG = svg.append("g").attr("class", "you").attr("opacity", 0);
  youG.append("path").attr("d", d3.symbol(d3.symbolStar, 220)());
  youG.append("text").attr("y", -13).attr("text-anchor", "middle").text("You");
  const spread = [0, 1].map(sex => {
    const cells = bodies.cells.filter(c => c[1] === sex);
    const sd = i => { const n = d3.sum(cells, c => c[5]), m = d3.sum(cells, c => c[i] * c[5]) / n;
      return Math.sqrt(d3.sum(cells, c => c[5] * (c[i] - m) ** 2) / n); };
    return { h: sd(3), w: sd(4) };
  });
  let you = null;
  function matchYou(cs) {
    const sd = spread[state.sex];
    const dist = c => ((c.h - you.h) / sd.h) ** 2 + ((c.w - you.w) / sd.w) ** 2;
    return { near: d3.least(cs, dist), far: d3.greatest(cs, dist) };
  }
  function placeYou() {
    if (!you) return;
    const cx = Math.max(x.domain()[0], Math.min(x.domain()[1], you.h));
    const cy = Math.max(y.domain()[0], Math.min(y.domain()[1], you.w));
    youG.attr("opacity", 1).attr("transform", `translate(${x(cx)},${y(cy)})`).raise();
  }
  // Units: imperial by default for the site's mostly American readers. Switching converts what is typed.
  let fitUnit = "imperial";
  const num = id => parseFloat(d3.select(id).property("value"));
  const readInputs = () => fitUnit === "metric"
    ? { h: num("#fit-cm"), w: num("#fit-kg") }
    : { h: (num("#fit-ft") * 12 + (num("#fit-in") || 0)) * 2.54, w: num("#fit-lb") * LB };
  function fillInputs(h, w) {
    const ok = Number.isFinite(h), okW = Number.isFinite(w), ft = ok ? toFeet(h) : ["", ""];
    d3.select("#fit-cm").property("value", ok ? Math.round(h) : "");
    d3.select("#fit-ft").property("value", ft[0]);
    d3.select("#fit-in").property("value", ft[1]);
    d3.select("#fit-kg").property("value", okW ? Math.round(w) : "");
    d3.select("#fit-lb").property("value", okW ? Math.round(w / LB) : "");
  }
  // The heights and weights the data covers, for each sex. Entries outside them can't be matched fairly,
  // so the form shows the range, flags values outside it as they are typed, and rejects them.
  const RANGE = [0, 1].map(sex => {
    const cells = bodies.cells.filter(c => c[1] === sex);
    return { h: d3.extent(cells, c => c[3]), w: d3.extent(cells, c => c[4]) };
  });
  const inRange = (h, w, sex) => h >= RANGE[sex].h[0] && h <= RANGE[sex].h[1] && w >= RANGE[sex].w[0] && w <= RANGE[sex].w[1];
  function showRange() {
    const r = RANGE[state.sex];
    const [hLo, hHi] = r.h, [wLo, wHi] = r.w;
    // Limits in display units, rounded inward so every allowed value is inside the data.
    const lbLo = Math.ceil(wLo / LB), lbHi = Math.floor(wHi / LB);
    d3.select("#fit-cm").attr("min", hLo).attr("max", hHi);
    d3.select("#fit-kg").attr("min", wLo).attr("max", wHi);
    d3.select("#fit-ft").attr("min", toFeet(hLo)[0]).attr("max", toFeet(hHi)[0]);
    d3.select("#fit-lb").attr("min", lbLo).attr("max", lbHi);
    const hTxt = fitUnit === "metric" ? `${hLo} to ${hHi} cm` : `${feetText(hLo)} to ${feetText(hHi)}`;
    const wTxt = fitUnit === "metric" ? `${wLo} to ${wHi} kg` : `${lbLo} to ${lbHi} lb`;
    d3.select("#fit-range").html(`Olympic ${SEX[state.sex]} in the data range from <b>${hTxt}</b> and <b>${wTxt}</b>. ` +
      "Enter values in that range.");
    checkTyped();
  }
  // Mark a field red while what is typed falls outside the data.
  function checkTyped() {
    const { h, w } = readInputs(), r = RANGE[state.sex];
    const badH = Number.isFinite(h) && (h < r.h[0] - 0.5 || h > r.h[1] + 0.5);
    const badW = Number.isFinite(w) && (w < r.w[0] - 0.5 || w > r.w[1] + 0.5);
    d3.selectAll("#fit-cm, #fit-ft, #fit-in").classed("out-of-range", badH);
    d3.selectAll("#fit-kg, #fit-lb").classed("out-of-range", badW);
    d3.select("#fit-range").classed("warn", badH || badW);
  }
  d3.selectAll("#fit-form input").on("input", checkTyped);

  const unitMark = segButtons("#fit [data-unit]", "unit", u => {
    const typed = readInputs();
    fitUnit = u;
    d3.selectAll("#fit .metric").attr("hidden", u === "metric" ? null : true);
    d3.selectAll("#fit .imperial").attr("hidden", u === "imperial" ? null : true);
    unitMark(u);
    fillInputs(typed.h, typed.w);
    showRange();
    if (you) findMatch(lastWho);  // restate the result in the new units
  });
  unitMark("imperial");
  const fmtH = cm => fitUnit === "metric" ? `${Math.round(cm)} cm` : (([f, i]) => `${f}\u2032${i}\u2033`)(toFeet(cm));
  const fmtW = kg => fitUnit === "metric" ? `${Math.round(kg)} kg` : `${Math.round(kg / LB)} lb`;

  // Characters the reader can borrow a body from. Figures are the commonly listed ones, approximate.
  // Only characters inside the data's range for their sex are offered.
  d3.select("#char-list").selectAll("button").data(CHARACTERS.filter(c => inRange(c.h, c.w, c.sex))).join("button").attr("type", "button").attr("class", "char")
    .html(d => `<b>${d.name}</b><span>${d.from}</span>`)
    .attr("title", d => `${feetText(d.h)} · ${Math.round(d.w / LB)} lb (${d.h} cm · ${d.w} kg)`)
    .on("click", function (event, d) {
      d3.selectAll("#char-list .char").classed("on", c => c === d);
      state.sex = d.sex;
      fillInputs(d.h, d.w);
      findMatch(d);
    });

  let lastWho = null;
  function findMatch(character = null) {
    lastWho = character;
    const { h, w } = character ?? readInputs();
    const out = d3.select("#fit-result").attr("hidden", null);
    // Typed values are rounded to the nearest cm and kg before checking, as the data is.
    if (!inRange(Math.round(h), Math.round(w), state.sex)) {
      showRange();
      out.html(`That is outside the data. ${d3.select("#fit-range").html()}` +
        (character ? " Or switch Women/Men." : ""));
      return;
    }
    if (!character) d3.selectAll("#char-list .char").classed("on", false);
    you = { h, w };
    youG.select("text").text(character ? character.name : "You");
    const star = youG.select("path").classed("pop", false).node();
    void star.getBoundingClientRect();
    star.classList.add("pop");
    const { near, far } = matchYou(centroids());
    state.sport = near.s;
    update();
    const who = state.sex ? "man" : "woman";
    const subject = character
      ? `<b>${character.name}</b> (${character.from}; ${fmtH(h)}, ${fmtW(w)}) is`
      : `At ${fmtH(h)} and ${fmtW(w)}, you're`;
    out.html(`${subject} built most like the average Olympic <b>${sports[near.s].name}</b> ${who}
      (${fmtH(near.h)}, ${fmtW(near.w)}), now highlighted in the chart. Least like
      ${character ? "them" : "you"}: <b>${sports[far.s].name}</b> (${fmtH(far.h)}, ${fmtW(far.w)}).
      <span class="dim">Comparing with Olympic ${SEX[state.sex]}. Switch Women/Men to compare with the other group.</span>`);
    if (!character) {
      GUESSES.body = { sport: sports[near.s].name, sexLabel: SEX[state.sex] };
      d3.select("#fit").classed("done", true);
      renderScore();
    }
  }
  d3.select("#fit-form").on("submit", event => { event.preventDefault(); findMatch(); });
  // Re-match when the reader switches between women and men.
  d3.selectAll("#bodies [data-sex]").on("click.fit", () => { showRange(); if (you) findMatch(lastWho); });
  showRange();

  // Side panel: the selected sport's average height at each Games, against all sports.
  const TW = 340, TH = 250, TM = { t: 14, r: 70, b: 28, l: 40 };
  const tsvg = d3.select("#trend-chart").append("svg").attr("viewBox", `0 0 ${TW} ${TH}`);
  const tx = d3.scaleLinear().range([TM.l, TW - TM.r]);
  const ty = d3.scaleLinear().range([TH - TM.b, TM.t]);
  const txAxis = tsvg.append("g").attr("class", "axis").attr("transform", `translate(0,${TH - TM.b})`);
  const tyAxis = tsvg.append("g").attr("class", "axis").attr("transform", `translate(${TM.l},0)`);
  const tplot = tsvg.append("g");
  const allTrend = (sex, season) => d3.rollups(bodies.trend.filter(r => r[1] === sex && sports[r[0]].season === season), v => d3.sum(v, r => r[3] * r[4]) / d3.sum(v, r => r[4]), r => r[2])
    .map(([Year, h]) => ({ Year, h })).sort((a, b) => a.Year - b.Year);

  function trend(sel) {
    const sport = sports[state.sport];
    const color = SEASON_COLOR[sport.season];
    const pts = bodies.trend.filter(r => r[0] === state.sport && r[1] === state.sex).map(r => ({ Year: r[2], h: r[3], n: r[4] }));
    const span = d3.extent(pts, d => d.Year);
    const base = allTrend(state.sex, sport.season).filter(d => d.Year >= span[0] && d.Year <= span[1]);
    d3.select("#trend-title").text(`${sport.name}, ${SEX[state.sex]}: average height`);
    tx.domain(span[0] === span[1] ? [span[0] - 4, span[1] + 4] : span);
    ty.domain([d3.min(pts.concat(base), d => d.h) - 2, d3.max(pts.concat(base), d => d.h) + 2]).nice();
    txAxis.call(d3.axisBottom(tx).ticks(5).tickFormat(d3.format("d")));
    tyAxis.call(d3.axisLeft(ty).ticks(5));
    const ln = d3.line().x(d => tx(d.Year)).y(d => ty(d.h));
    tplot.selectAll("path.t-all").data([base]).join("path").attr("class", "t-all series").attr("stroke", "#a0a0a6").attr("d", ln);
    tplot.selectAll("path.t-sport").data([pts]).join("path").attr("class", "t-sport series").attr("stroke", color).attr("d", ln);
    tplot.selectAll("circle.dot").data(pts, d => d.Year).join("circle").attr("class", "dot").attr("r", 3)
      .attr("fill", color).attr("cx", d => tx(d.Year)).attr("cy", d => ty(d.h))
      .on("mousemove", (event, d) => showTip(event, `<div class="dim">${d.Year} · ${sport.name}, ${SEX[state.sex]}</div>
        <b>${d.h.toFixed(1)} cm</b><div class="dim">average of ${d.n} measured athletes</div>`))
      .on("mouseleave", hideTip);
    const first = pts[0], last = pts.at(-1);
    const labels = [
      { key: "s", text: `${last.h.toFixed(0)} cm`, y: ty(last.h), color },
      ...(base.length ? [{ key: "a", text: "all sports", y: ty(base.at(-1).h), color: "#8a8a90" }] : []),
    ].sort((a, b) => a.y - b.y);
    if (labels.length === 2 && labels[1].y - labels[0].y < 13) labels[1].y = labels[0].y + 13;
    tplot.selectAll("text.end-label").data(labels, d => d.key).join("text").attr("class", "end-label")
      .attr("x", TW - TM.r + 5).attr("y", d => d.y).attr("dy", "0.32em").attr("fill", d => d.color).text(d => d.text);
    tplot.selectAll("text.start-label").data([first]).join("text").attr("class", "start-label end-label")
      .attr("x", tx(first.Year) + 4).attr("y", ty(first.h) + (last.h >= first.h ? 16 : -9)).attr("fill", color).text(`${first.h.toFixed(0)} cm`);

    const avgH = d3.sum(base, d => d.h) / (base.length || 1);
    const diff = last.h - first.h;
    d3.select("#body-readout").html(sel
      ? `Since 1960: <b>${fmtInt(sel.n)}</b> ${state.medalOnly ? "medalists" : "athletes"}, averaging <b>${sel.h.toFixed(0)} cm</b> and <b>${sel.w.toFixed(0)} kg</b>.
         From ${first.Year} to ${last.Year} the average ${diff >= 0 ? "rose" : "fell"} by <b>${Math.abs(diff).toFixed(1)} cm</b>.
         The grey line is the average across all ${sport.season.toLowerCase()} sports (${avgH.toFixed(0)} cm over the same years).`
      : "Too few measured athletes to show this sport's average.");
  }

  update();
}

// ---------------- Load the data, then draw every part ----------------
// (At the end of the module, so every constant above is defined before any chart uses it.)
async function loadData() {
  try {
    const [games, medals, bodies, rio] = await Promise.all([
      d3.json('data/games.json'),
      d3.json('data/medals.json'),
      d3.json('data/bodies.json'),
      d3.json('data/rio.json'),
    ]);
    return { games, medals, bodies, rio };
  } catch (error) {
    console.error('Error loading data:', error);
    d3.selectAll('.chart').append('p').attr('class', 'note').text('The data failed to load. Try reloading the page.');
  }
}

const data = await loadData();
if (data) {
  const { games, medals, bodies, rio } = data;
  // Decoration is optional: never let it stop the charts from drawing.
  try { decorInit(games); } catch (err) { console.error("decor:", err); }
  drawItChart(games);
  growthChart(games);
  medalGuess(games, rio);
  spreadChart(games);
  medalChart(medals, games);
  boycottQuiz(medals);
  bodyChart(bodies);
  renderScore();
}
