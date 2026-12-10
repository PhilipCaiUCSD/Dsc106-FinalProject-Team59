import * as d3 from 'https://cdn.jsdelivr.net/npm/d3@7.9.0/+esm';
import { M, SEASON_COLOR, annotate, drawY, fmtInt, frame, hideTip, segments, showTip } from './common.js?v=20261202z';

// Part 3 (ages): how old Olympians are, overall and by sport.
// Self-contained: to drop it, delete this file, its <script> tag, the #ages block in Part 3, and
// data/ages.json. Imports the shared helpers from common.js.
//
// Default view: the average age of every Summer and every Winter Olympian. Readers add sports
// (one line per sport and sex) from the Try examples or the search box, and remove them as chips.

const SEX_WORD = { F: "women", M: "men" };
const fmtAge = d3.format(".1f");
// Sport colours, avoiding the orange and blue already used for All summer / All winter.
const AGE_PALETTE = ["#7a3fb0", "#d62728", "#2ca02c", "#e377c2", "#8c564b", "#17becf"];

try {
  const ageData = await d3.json('data/ages.json');
  ageSection(ageData);
} catch (error) {
  console.error('Error loading age data:', error);
  d3.select('#age-chart').append('p').attr('class', 'note').text('The age data failed to load.');
}

function ageSection(data) {
  if (!document.getElementById("ages")) return;
  const idOf = s => `${s.sport}|${s.sex}`;
  const labelOf = s => `${s.sport}, ${SEX_WORD[s.sex]}`;
  const byId = new Map(data.sports.map(s => [idOf(s), s]));
  const overall = season => data.all.filter(r => r.Season === season).map(r => ({ Year: r.Year, age: r.age, n: r.n }));
  const gamesYears = season => data.all.filter(r => r.Season === season).map(r => r.Year);
  const BASE = ["Summer", "Winter"].map(season => ({
    key: season, season, rows: overall(season), color: SEASON_COLOR[season], base: true,
    label: `All ${season.toLowerCase()} Olympians`, short: `All ${season.toLowerCase()}`,
  }));

  const f = frame("#age-chart", { h: 380 });
  f.yLabel.text("Average age at the Games (years)");
  const line = d3.line().x(d => f.x(d.Year)).y(d => f.y(d.age));
  const state = { selected: [] };  // sport ids, in the order they were added

  // Each added sport keeps its colour until it is removed.
  const colorOf = new Map();
  const pickColor = id => {
    if (!colorOf.has(id)) colorOf.set(id, AGE_PALETTE.find(c => ![...colorOf.values()].includes(c)) ?? "#555");
    return colorOf.get(id);
  };
  function add(id) {
    if (!byId.has(id) || state.selected.includes(id)) return;
    if (state.selected.length >= AGE_PALETTE.length) colorOf.delete(state.selected.shift());
    state.selected.push(id); pickColor(id);
  }
  function remove(id) {
    state.selected = state.selected.filter(s => s !== id);
    colorOf.delete(id);
  }

  // ---- controls ----
  d3.selectAll("#ages [data-ap]").on("click", function () {
    const id = this.dataset.ap;
    state.selected.includes(id) ? remove(id) : add(id);
    update(500);
  });
  d3.select("#age-clear").on("click", () => { state.selected = []; colorOf.clear(); update(500); });

  const sorted = [...data.sports].sort((a, b) => d3.ascending(a.sport, b.sport) || d3.ascending(a.sex, b.sex));
  d3.select("#sport-list").selectAll("option").data(sorted).join("option").attr("value", labelOf);
  d3.select("#add-sport").on("submit", event => {
    event.preventDefault();
    const input = d3.select("#sport-input");
    const raw = input.property("value").trim(), q = raw.toLowerCase();
    input.property("value", "");
    if (!q) return;
    // "Gymnastics, women" adds one line; a bare sport name ("Tennis") adds both sexes.
    let hits = sorted.filter(s => labelOf(s).toLowerCase() === q);
    if (!hits.length) hits = sorted.filter(s => s.sport.toLowerCase() === q);
    if (!hits.length) {
      const first = sorted.find(s => labelOf(s).toLowerCase().startsWith(q))
        ?? sorted.find(s => s.sport.toLowerCase().includes(q));
      if (first) hits = first.sport.toLowerCase().startsWith(q) && !q.includes(",")
        ? sorted.filter(s => s.sport === first.sport) : [first];
    }
    if (!hits.length) {
      d3.select("#age-readout").html(`No sport matches <b>${raw.replace(/[<>&]/g, "")}</b>. Pick one from the list.`);
      return;
    }
    hits.forEach(s => add(idOf(s)));
    update(500);
  });

  function update(dur = 0) {
    const picked = state.selected.map(id => {
      const s = byId.get(id);
      return { key: id, season: s.season, rows: s.rows, color: colorOf.get(id), label: labelOf(s), short: labelOf(s), src: s };
    });
    const series = [...BASE, ...picked];

    d3.selectAll("#ages [data-ap]").classed("on", function () { return state.selected.includes(this.dataset.ap); });
    d3.select("#age-clear").attr("hidden", state.selected.length ? null : true);

    const ext = d3.extent(series.flatMap(s => s.rows.filter(r => r.Year > 1896 || !s.base)), d => d.age);
    f.y.domain([Math.floor(ext[0] - 1.5), Math.ceil(ext[1] + 1)]);
    drawY(f, d => `${d}`, null, dur);

    const segs = series.flatMap(s => segments(s.rows, gamesYears(s.season)).map((seg, i) => ({ ...s, k: `${s.key}-${i}`, seg })));
    f.plot.selectAll("path.series").data(segs, d => d.k).join("path").attr("class", "series")
      .attr("stroke", d => d.color).attr("stroke-width", d => d.base ? 2 : 3)
      .attr("stroke-dasharray", d => d.base && picked.length ? "5 3" : null)
      .attr("opacity", d => d.base && picked.length ? 0.75 : 1)
      .transition().duration(dur).attr("d", d => line(d.seg));

    const dots = series.flatMap(s => s.rows.map(r => ({ ...r, s })));
    f.plot.selectAll("circle.dot").data(dots, d => `${d.s.key}${d.Year}`).join("circle").attr("class", "dot")
      .attr("r", d => d.s.base ? 3 : 4).attr("fill", d => d.s.color).attr("cx", d => f.x(d.Year))
      .on("mousemove", (event, d) => showTip(event, `
        <div class="dim">${d.Year} · ${d.s.label}</div>
        <b>${fmtAge(d.age)}</b> years on average
        <div class="dim">${fmtInt(d.n)} athletes with a known age</div>`))
      .on("mouseleave", hideTip)
      .transition().duration(dur).attr("cy", d => f.y(d.age));

    // End labels, nudged apart so they don't overlap.
    const ends = series.map(s => ({ key: s.key, color: s.color, text: s.short, d: s.rows.at(-1) }))
      .map(e => ({ ...e, y: f.y(e.d.age) })).sort((a, b) => a.y - b.y);
    ends.forEach((e, i) => { if (i && e.y - ends[i - 1].y < 14) e.y = ends[i - 1].y + 14; });
    f.plot.selectAll("text.end-label").data(ends, d => d.key).join("text").attr("class", "end-label")
      .attr("fill", d => d.color).attr("dy", "0.32em").text(d => d.text)
      .transition().duration(dur).attr("x", d => f.x(d.d.Year) + 9).attr("y", d => d.y);

    d3.select("#age-chips").selectAll("button.chip").data(picked, d => d.key).join(enter => {
      const b = enter.append("button").attr("class", "chip");
      b.append("i"); b.append("span");
      return b;
    }).attr("title", "Remove").attr("aria-label", d => `Remove ${d.label}`)
      .on("click", (event, d) => { remove(d.key); update(500); })
      .call(b => b.select("i").style("background", d => d.color))
      .call(b => b.select("span").text(d => d.label));

    annotate(f, notesFor(picked), dur ? dur + 100 : 0);
    d3.select("#age-readout").html(readout(picked));
  }

  function notesFor(picked) {
    const summer = BASE[0].rows;
    if (!picked.length) {
      const low = d3.least(summer.filter(r => r.Year > 1900), r => r.age), last = summer.at(-1);
      return [
        { key: "s-low", X: low.Year, Y: low.age, dx: -10, dy: 46, anchor: "end", lines: [`Youngest Summer Games: ${low.Year}`, `${fmtAge(low.age)} years`] },
        { key: "s-pro", X: 1988, Y: summer.find(r => r.Year === 1988).age, dx: 10, dy: 52, lines: ["1988: professionals", "allowed in"] },
        { key: "s-last", X: last.Year, Y: last.age, dx: -14, dy: -44, anchor: "end", lines: [`Rio ${last.Year}`, `${fmtAge(last.age)} years`] },
      ];
    }
    // With one sport in view, point out its youngest Games; more than that gets crowded.
    if (picked.length !== 1) return [];
    const cur = picked[0], rows = cur.rows, notes = [];
    const low = d3.least(rows, r => r.age);
    if (low !== rows[0] && low !== rows.at(-1)) {
      // Near the bottom of the plot, tuck the note beside the point so it clears the axis.
      const nearAxis = f.y(low.age) > f.h - f.m.b - 70;
      notes.push({ key: `low-${cur.key}`, X: low.Year, Y: low.age, lines: [`Youngest: ${low.Year}`, `${fmtAge(low.age)} years`],
        ...(nearAxis ? { dx: -16, dy: 6, anchor: "end" } : { dx: 10, dy: 40 }) });
    }
    if (cur.key === "Gymnastics|F") {
      const r = rows.find(r => r.Year === 2000);
      if (r) notes.push({ key: "rule", X: 2000, Y: r.age, dx: -16, dy: -48, anchor: "end", lines: ["1997: minimum age", "raised to 16"] });
    }
    return notes;
  }

  function readout(picked) {
    if (!picked.length) {
      const s = BASE[0].rows, w = BASE[1].rows;
      const sLow = d3.least(s.filter(r => r.Year > 1900), r => r.age);
      return `<b>All Olympians:</b> the average Summer athlete was ${fmtAge(s.find(r => r.Year === 1920).age)} in 1920, ` +
        `${fmtAge(sLow.age)} in ${sLow.Year}, and ${fmtAge(s.at(-1).age)} in ${s.at(-1).Year}. ` +
        `Winter athletes ran about the same, ${fmtAge(w.at(-1).age)} in ${w.at(-1).Year}. Pick a sport to compare.`;
    }
    const cur = picked.at(-1), rows = cur.rows;
    const first = rows[0], last = rows.at(-1), low = d3.least(rows, r => r.age), high = d3.greatest(rows, r => r.age);
    const bLast = BASE.find(b => b.season === cur.season).rows.at(-1);
    const dip = low.Year !== first.Year && low.Year !== last.Year ? `down to ${fmtAge(low.age)} in ${low.Year}, `
      : high.Year !== first.Year && high.Year !== last.Year ? `up to ${fmtAge(high.age)} in ${high.Year}, ` : "";
    return `<b>${cur.label}:</b> ${fmtAge(first.age)} years in ${first.Year}, ${dip}${fmtAge(last.age)} in ${last.Year}. ` +
      `That is ${fmtAge(Math.abs(last.age - bLast.age))} years ${last.age < bLast.age ? "younger" : "older"} than the average ` +
      `${cur.season.toLowerCase()} Olympian (${fmtAge(bLast.age)}).`;
  }

  // Start with two contrasting sports switched on.
  ["Gymnastics|F", "Basketball|M"].forEach(add);
  update();
}
