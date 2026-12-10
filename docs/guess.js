import * as d3 from 'https://cdn.jsdelivr.net/npm/d3@7.9.0/+esm';
import { SEASON_COLOR, W, annotate, drawY, fmtInt, fmtPct, frame, hideTip, showTip } from './common.js?v=20261202z';
import { celebrate } from './decor.js?v=20261202z';

// Guess-then-reveal interactions. Each one asks the reader to commit to a guess before the data
// is shown, then records the guess so the takeaways can compare it with what really happened.

export const GUESSES = {};
const GOLD = "#c9a227";

export function renderScore() {
  const rows = [
    ["Countries that won a medal in Rio", GUESSES.nations, d => `${d.guess} of ${d.total}`, d => `${d.actual} of ${d.total}`],
    ["Soviet medals at Moscow 1980", GUESSES.boycott, d => fmtInt(d.guess), d => fmtInt(d.actual)],
    ["Share of Rio 2016 athletes who were women", GUESSES.women, d => fmtPct(d.guess), d => fmtPct(d.actual)],
  ];
  const tbody = d3.select("#scorecard tbody");
  tbody.selectAll("tr").data(rows).join("tr").html(([label, g, you, real]) => `
    <td>${label}</td>
    <td>${g ? (g.guess == null ? '<span class="dim">skipped</span>' : you(g)) : '<span class="dim">not yet</span>'}</td>
    <td>${g ? `<b>${real(g)}</b>` : "?"}</td>
    <td>${g && g.guess != null ? verdict(g) : ""}</td>`);
  const fit = GUESSES.body;
  d3.select("#score-fit").html(fit
    ? `And your body type? Closest to the average Olympic <b>${fit.sport}</b> ${fit.sexLabel === "men" ? "man" : "woman"}.`
    : "");
  const answered = rows.filter(r => r[1]);
  const tiers = rows.map(r => tier(r[1]));
  const n = t => tiers.filter(x => x === t).length;
  const gold = n("gold"), silver = n("silver"), bronze = n("bronze");
  const icons = TIER_NAMES.map(t => `<span class="medal ${t}"></span>`.repeat(n(t))).join("");
  d3.select("#score-haul").html(answered.length
    ? `Your medal haul: ${icons} <b>${gold}</b> gold, <b>${silver}</b> silver, <b>${bronze}</b> bronze` +
      (gold + silver + bronze === 0 ? ". Like most countries in Rio, you go home empty-handed." : gold === rows.length ? ". A clean sweep!" : ".")
    : "");
  d3.select("#score-hint").attr("hidden", answered.length === rows.length ? true : null);
}

// Medal tiers for each guess: [gold, silver, bronze] limits on how far off the guess may be.
// The women's share is graded in percentage points; the counts are graded relative to the answer.
// Anything beyond the bronze limit wins no medal.
const TIERS = {
  women:   { limits: [0.04, 0.08, 0.15], off: g => Math.abs(g.guess - g.actual) },
  nations: { limits: [0.10, 0.20, 0.35], off: g => Math.abs(g.guess - g.actual) / g.actual },
  boycott: { limits: [0.08, 0.18, 0.30], off: g => Math.abs(g.guess - g.actual) / g.actual },
};
const TIER_NAMES = ["gold", "silver", "bronze"];
const TIER_TEXT = {
  gold:   ["Gold medal", "spot on"],
  silver: ["Silver medal", "close"],
  bronze: ["Bronze medal", "in the ballpark"],
  none:   ["No medal", "way off"],
};

function tier(g) {
  if (!g || g.guess == null) return null;
  const { limits, off } = TIERS[g.key];
  const d = off(g);
  return TIER_NAMES[limits.findIndex(l => d <= l)] ?? "none";
}
function verdict(g) {
  const t = tier(g), dir = g.guess < g.actual ? "too low" : "too high";
  if (t === "gold") return '<span class="medal gold" aria-hidden="true"></span><span class="hit">spot on</span>';
  if (t === "none") return `<span class="miss">no medal, ${dir}</span>`;
  return `<span class="medal ${t}" aria-hidden="true"></span><span class="near">${TIER_TEXT[t][1]}, ${dir}</span>`;
}

// Called after every reveal: mark the card answered, show the guess's medal, and celebrate a podium finish.
function afterReveal(cardId, g) {
  d3.select(cardId).classed("done", true);
  const t = tier(g);
  if (!t) return;  // skipped
  const result = document.querySelector(`${cardId} .result`);
  const [title, sub] = TIER_TEXT[t];
  result.insertAdjacentHTML("afterbegin", `<span class="grade grade-${t}"><b>${title}</b> · ${sub}</span> `);
  if (t !== "none") celebrate(result, t);
}

// ---------------- Guess 1. Draw the women's share line ----------------
export function drawItChart(games) {
  const summer = games.filter(g => g.Season === "Summer");
  const known = summer.filter(g => g.Year <= 1936).map(g => ({ Year: g.Year, v: g.womenShare }));
  const truth = summer.filter(g => g.Year > 1936).map(g => ({ Year: g.Year, v: g.womenShare }));
  const years = truth.map(d => d.Year);
  const guess = years.map(Year => ({ Year, v: null }));
  const color = SEASON_COLOR.Summer;
  const YMAX = 1;  // the full 0-100% range, so the axis itself does not hint at the answer

  const f = frame("#drawit-chart", { h: 330 });
  f.y.domain([0, YMAX]);
  drawY(f, fmtPct, d3.range(0, 1.01, 0.1), 0);
  f.yLabel.text("Share of Summer Olympians who were women");

  const line = d3.line().defined(d => d.v != null).x(d => f.x(d.Year)).y(d => f.y(d.v));
  const zoneX = f.x(1942);
  const zone = f.svg.insert("rect", ":first-child").attr("class", "draw-zone")
    .attr("x", zoneX).attr("y", f.m.t).attr("width", W - f.m.r - zoneX + 10).attr("height", f.h - f.m.t - f.m.b);
  const hint = f.svg.append("text").attr("class", "draw-hint").attr("x", (zoneX + W - f.m.r) / 2).attr("y", f.y(0.62))
    .attr("text-anchor", "middle").text("Drag here to draw your line from 1948 to 2016");
  f.plot.append("path").attr("class", "series").attr("stroke", color).attr("d", line(known));
  f.plot.selectAll("circle.known").data(known).join("circle").attr("class", "dot known").attr("r", 3.5)
    .attr("fill", color).attr("cx", d => f.x(d.Year)).attr("cy", d => f.y(d.v));
  const gapArea = f.plot.append("path").attr("class", "guess-gap");
  const truthPath = f.plot.append("path").attr("class", "series").attr("stroke", color);
  const guessPath = f.plot.append("path").attr("class", "series guess-line");
  const guessDots = f.plot.append("g");
  const knownNote = { key: "k", X: 1936, Y: known.at(-1).v, dx: -10, dy: -44, anchor: "end", lines: ["Berlin 1936", `${fmtPct(known.at(-1).v)} women`] };
  annotate(f, [knownNote], 0);

  const reveal = d3.select("#drawit-reveal"), status = d3.select("#drawit-status");
  let drawing = false, last = null, revealed = false;
  const clampV = v => Math.max(0, Math.min(YMAX, v));

  function setAt(event) {
    const [mx, my] = d3.pointer(event, f.svg.node());
    const target = f.x.invert(mx);
    const i = d3.minIndex(years, y => Math.abs(y - target));
    const v = clampV(f.y.invert(my));
    // Fill every year between the last point and this one, so a fast drag leaves no holes.
    const from = last ?? (guess.slice(0, i).every(d => d.v == null) ? { i: -1, v: known.at(-1).v } : null);
    if (from) {
      const lo = Math.min(from.i, i), hi = Math.max(from.i, i);
      for (let k = Math.max(lo, 0); k <= hi; k++) {
        const t = hi === lo ? 1 : (k - from.i) / (i - from.i);
        guess[k].v = clampV(from.v + (v - from.v) * t);
      }
    }
    guess[i].v = v;
    last = { i, v };
    render();
  }

  function render() {
    guessPath.attr("d", line(guess));
    guessDots.selectAll("circle").data(guess.filter(d => d.v != null), d => d.Year).join("circle")
      .attr("class", "guess-dot").attr("r", 3).attr("cx", d => f.x(d.Year)).attr("cy", d => f.y(d.v));
    const done = guess.every(d => d.v != null);
    hint.attr("opacity", guess.some(d => d.v != null) ? 0 : 1);
    reveal.property("disabled", !done);
    status.text(done ? "You can keep adjusting." : guess.some(d => d.v != null) ? "Keep going all the way to 2016." : "");
  }

  f.svg.style("touch-action", "none")
    .on("pointerdown", event => {
      if (revealed) return;
      drawing = true; last = null;
      f.svg.node().setPointerCapture(event.pointerId);
      setAt(event);
    })
    .on("pointermove", event => { if (drawing && !revealed) setAt(event); })
    .on("pointerup pointercancel", () => { drawing = false; });

  function show(skipped) {
    if (revealed) return;
    revealed = true;
    zone.attr("opacity", 0); hint.attr("opacity", 0);
    f.svg.style("cursor", "default");
    d3.selectAll("#drawit-reveal, #drawit-skip").property("disabled", true);
    status.text("");
    truthPath.attr("d", line(truth));
    const len = truthPath.node().getTotalLength();
    truthPath.attr("stroke-dasharray", `${len} ${len}`).attr("stroke-dashoffset", len)
      .transition().duration(1400).ease(d3.easeCubicInOut).attr("stroke-dashoffset", 0)
      .on("end", () => truthPath.attr("stroke-dasharray", null));
    f.plot.selectAll("circle.truth").data(truth).join("circle").attr("class", "dot truth").attr("r", 3.5)
      .attr("fill", color).attr("cx", d => f.x(d.Year)).attr("cy", d => f.y(d.v))
      .attr("opacity", 0).transition().delay((d, i) => 1400 * i / truth.length).attr("opacity", 1);

    const actual = truth.at(-1).v;
    const notes = [knownNote, { key: "t76", X: 1976, Y: truth.find(d => d.Year === 1976).v, dx: -14, dy: -46, anchor: "end",
      lines: ["Montreal 1976", "only 1 in 5"] }];
    if (skipped) {
      GUESSES.women = { key: "women", guess: null, actual };
      notes.push({ key: "real", X: 2016, Y: actual, dx: -14, dy: -40, anchor: "end", lines: ["Rio 2016", `${fmtPct(actual)} women`] });
    } else {
      gapArea.datum(truth.map((d, i) => ({ Year: d.Year, a: d.v, b: guess[i].v })))
        .attr("d", d3.area().x(d => f.x(d.Year)).y0(d => f.y(d.a)).y1(d => f.y(d.b)))
        .attr("opacity", 0).transition().delay(1200).duration(500).attr("opacity", 1);
      const mine = guess.at(-1).v, up = mine > actual;
      GUESSES.women = { key: "women", guess: mine, actual };
      notes.push(
        { key: "real", X: 2016, Y: actual, dx: -14, dy: up ? 46 : -40, anchor: "end", lines: ["Rio 2016", `${fmtPct(actual)} women`] },
        { key: "you", X: 2016, Y: mine, dx: -14, dy: up ? -34 : 46, anchor: "end", lines: ["Your guess", fmtPct(mine)] });
      const err = d3.mean(truth, (d, i) => Math.abs(d.v - guess[i].v));
      const diff = mine - actual;
      d3.select("#drawit-result").attr("hidden", null).html(
        `You drew <b>${fmtPct(mine)}</b> for Rio 2016. The real share was <b>${fmtPct(actual)}</b>. ` +
        (Math.abs(diff) < 0.04 ? "Spot on. " : diff < 0 ? "You underestimated how far it came. " : "You overestimated: women are still short of half. ") +
        `On average your line was ${Math.round(err * 100)} percentage points off. The share crawled for 80 years, ` +
        "reaching only 1 in 5 by 1976, then more than doubled in the next 40.");
    }
    if (skipped) d3.select("#drawit-result").attr("hidden", null).html(
      `The share crawled for 80 years, reaching only 1 in 5 by 1976, then more than doubled in the next 40, to <b>${fmtPct(actual)}</b> in Rio.`);
    annotate(f, notes, 1300);
    renderScore();
    afterReveal("#drawit", GUESSES.women);
  }
  reveal.on("click", () => show(false));
  d3.select("#drawit-skip").on("click", () => show(true));
  render();
}

// ---------------- Guess 2. How many countries won a medal? (flags in medal-table order) ----------------
// Every country at Rio is a flag, ordered by its place in the medal table (countries with no medal are
// ordered by team size, so the empty tail does not give the answer away). The slider marks how far down
// the table the reader thinks the medals reached.
const flagSrc = iso => `img/web/flags/${iso}.png`;
export function medalGuess(games, rio) {
  const g16 = games.find(g => g.Year === 2016 && g.Season === "Summer");
  const total = rio.length, actual = rio.filter(r => r.total > 0).length;
  const COLS = 23, CW = 39, CH = 31, FW = 33, FH = 22;
  const rows = Math.ceil(total / COLS);
  const ox = (W - COLS * CW) / 2, oy = 26;
  const h = oy + rows * CH + 4;
  const svg = d3.select("#unit-chart").append("svg").attr("viewBox", `0 0 ${W} ${h}`).attr("class", "flag-grid");
  const cells = rio.map((r, i) => ({ ...r, i, x: ox + (i % COLS) * CW, y: oy + Math.floor(i / COLS) * CH }));
  const flags = svg.selectAll("g.flag").data(cells).join(enter => {
    const g = enter.append("g").attr("class", "flag").attr("transform", d => `translate(${d.x},${d.y})`);
    g.append("rect").attr("class", "flag-bg").attr("width", FW).attr("height", FH).attr("rx", 2);
    g.filter(d => d.iso).append("image").attr("href", d => flagSrc(d.iso)).attr("width", FW).attr("height", FH)
      .attr("preserveAspectRatio", "xMidYMid meet");
    g.filter(d => !d.iso).append("text").attr("class", "flag-code").attr("x", FW / 2).attr("y", FH / 2 + 4)
      .attr("text-anchor", "middle").text(d => d.noc);
    g.append("rect").attr("class", "flag-ring").attr("x", -2).attr("y", -2).attr("width", FW + 4).attr("height", FH + 4).attr("rx", 3);
    return g;
  });
  // The reader's cut-off: a bar just after the last flag they think won something.
  const cut = svg.append("line").attr("class", "flag-cut");
  const caption = svg.append("text").attr("class", "unit-caption").attr("x", ox).attr("y", 14);
  const slider = d3.select("#unit-slider").attr("max", total);
  const out = d3.select("#unit-out");
  let revealed = false;

  const medals = d => `🥇${d.g} 🥈${d.s} 🥉${d.b}`;
  flags.on("mousemove", (event, d) => showTip(event, `<div class="dim">#${d.i + 1} in the Rio medal table</div><b>${d.name}</b>
      <div class="dim">${fmtInt(d.athletes)} athletes sent</div>` +
      (revealed ? (d.total ? `<div>${medals(d)} · <b>${d.total}</b> medals</div>` : "<div>No medals</div>") : "")))
    .on("mouseleave", hideTip);

  function placeCut(n) {
    const i = Math.min(n, total) - 1;
    if (n <= 0) { cut.attr("opacity", 0); return; }
    const d = cells[i];
    const x = d.x + FW + (CW - FW) / 2;
    cut.attr("opacity", 1).attr("x1", x).attr("x2", x).attr("y1", d.y - 4).attr("y2", d.y + FH + 4);
  }
  function render() {
    const n = +slider.property("value");
    out.html(`<b>${n}</b> countries won a medal, <b>${total - n}</b> won nothing`);
    flags.classed("off", d => d.i >= n);
    placeCut(n);
    const last = cells[n - 1];
    caption.text(n ? `Your guess: the medals reached as far as ${last.name} (#${n}). Greyed flags won nothing.`
      : "Your guess: no country won a medal.");
  }
  slider.on("input", () => { if (!revealed) render(); });

  function show(skipped) {
    if (revealed) return;
    revealed = true;
    slider.property("disabled", true);
    d3.selectAll("#unit-reveal, #unit-skip").property("disabled", true);
    const n = skipped ? null : +slider.property("value");
    // Sweep down the table: winners light up, the rest grey out.
    flags.transition().delay(d => d.i * 7).duration(10)
      .on("end", function (d) { d3.select(this).classed("off", d.i >= actual).classed("won", d.i < actual); });
    if (n != null) {
      flags.filter(d => (d.i < n) !== (d.i < actual)).transition().delay(total * 7 + 200).duration(10)
        .on("end", function () { d3.select(this).classed("wrong", true); });
    }
    cut.transition().duration(300).attr("opacity", n == null ? 0 : 0.35);
    const lastWin = cells[actual - 1];
    caption.text(`In colour: the ${actual} countries that won a medal, down to ${lastWin.name}. Grey: the ${total - actual} that won nothing.` +
      (n != null && n !== actual ? " Outlined: where your guess was off." : ""));
    GUESSES.nations = { key: "nations", guess: n, actual, total };
    const top = fmtPct(g16.top10Share);
    const surprise = cells.filter(d => d.g > 0 && d.iso && d.athletes < 15).sort((a, b) => a.athletes - b.athletes)
      .map(d => `${d.name} (${d.athletes} athletes)`);
    d3.select("#unit-result").attr("hidden", null).html(
      (n == null ? "" : `You guessed <b>${n}</b>. The answer is <b>${actual}</b>. `) +
      `${total - actual} of ${total} countries went home with nothing, and the ten biggest winners alone took ${top} of all ${fmtInt(g16.medalsAwarded)} medals.` +
      (surprise.length ? ` Some tiny teams still won gold: ${surprise.slice(0, 4).join(", ")}. Hover any flag for its medals.` : ""));
    d3.select("#spread-gate").classed("locked", false);
    d3.select("#gate-msg").attr("hidden", true);
    renderScore();
    afterReveal("#unitguess", GUESSES.nations);
  }
  d3.select("#unit-reveal").on("click", () => show(false));
  d3.select("#unit-skip").on("click", () => show(true));
  render();
}

// ---------------- Guess 3. The 1980 boycott ----------------
export function boycottQuiz(medals) {
  const total = (noc, year) => medals.rows.find(r => r.Season === "Summer" && r.NOC === noc && r.Year === year)?.total ?? 0;
  const before = total("URS", 1976), actual = total("URS", 1980);
  const usBefore = total("USA", 1976), usAfter = total("USA", 1984);
  const BH = 150, BM = { l: 190, r: 70 };
  const svg = d3.select("#boycott-chart").append("svg").attr("viewBox", `0 0 ${W} ${BH}`);
  const x = d3.scaleLinear().domain([0, 300]).range([BM.l, W - BM.r]);
  const bars = [
    { key: "before", label: "Montreal 1976", v: before, cls: "known" },
    { key: "guess", label: "Your guess for 1980", v: before, cls: "mine" },
    { key: "actual", label: "Moscow 1980", v: 0, cls: "answer" },
  ];
  const y = d3.scaleBand().domain(bars.map(b => b.key)).range([8, BH - 8]).padding(0.3);
  const g = svg.selectAll("g.bar").data(bars, d => d.key).join(enter => {
    const g = enter.append("g").attr("class", d => `bar ${d.cls}`);
    g.append("text").attr("class", "bar-label").attr("x", BM.l - 10).attr("text-anchor", "end").attr("dy", "0.32em");
    g.append("rect").attr("x", BM.l).attr("rx", 3);
    g.append("text").attr("class", "bar-value").attr("dy", "0.32em");
    return g;
  });
  const slider = d3.select("#boycott-slider");
  let revealed = false;

  function render(dur = 0) {
    g.each(function (d) {
      const b = d3.select(this), cy = y(d.key) + y.bandwidth() / 2;
      b.select(".bar-label").attr("y", cy).text(d.label);
      b.select("rect").attr("y", y(d.key)).attr("height", y.bandwidth())
        .transition().duration(dur).attr("width", x(d.v) - BM.l);
      b.select(".bar-value").attr("y", cy).transition().duration(dur).attr("x", x(d.v) + 6)
        .text(d.key === "actual" && !revealed ? "?" : fmtInt(d.v));
    });
  }
  slider.on("input", () => {
    if (revealed) return;
    bars[1].v = +slider.property("value");
    d3.select("#boycott-out").html(`<b>${bars[1].v}</b> medals`);
    render();
  });

  function show(skipped) {
    if (revealed) return;
    revealed = true;
    slider.property("disabled", true);
    d3.selectAll("#boycott-reveal, #boycott-skip").property("disabled", true);
    const n = skipped ? null : bars[1].v;
    if (skipped) bars[1].label = "Your guess (skipped)", bars[1].v = 0;
    bars[2].v = actual;
    render(900);
    GUESSES.boycott = { key: "boycott", guess: n, actual };
    const pct = d3.format("+.0%");
    d3.select("#boycott-result").attr("hidden", null).html(
      (n == null ? "" : `You guessed <b>${n}</b>. `) +
      `With the Americans gone, the Soviets won <b>${actual}</b>, ${pct(actual / before - 1)} on 1976. ` +
      `Four years later the Soviets stayed home from Los Angeles, and the US went from ${usBefore} medals in 1976 to <b>${usAfter}</b> (${pct(usAfter / usBefore - 1)}). ` +
      "Neither country has won that many at a single Games since. " +
      '<button type="button" class="link" id="boycott-story">Show me the Cold War race in the chart below</button>');
    d3.select("#boycott-story").on("click", () => {
      document.querySelector('#medals [data-preset="coldwar"]')?.click();
      document.getElementById("medal-chart").scrollIntoView({ behavior: "smooth", block: "center" });
    });
    renderScore();
    afterReveal("#boycott", GUESSES.boycott);
  }
  d3.select("#boycott-reveal").on("click", () => show(false));
  d3.select("#boycott-skip").on("click", () => show(true));
  slider.property("value", before);
  d3.select("#boycott-out").html(`<b>${before}</b> medals`);
  render();
}
