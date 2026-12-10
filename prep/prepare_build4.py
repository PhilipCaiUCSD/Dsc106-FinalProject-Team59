"""Data for the build4 additions.

Inputs:  athlete_events.csv, noc_regions.csv (Kaggle "120 years of Olympic history")
         country-codes.csv  (github.com/datasets/country-codes: IOC -> ISO 3166 codes)
         pop2010.json       (World Bank SP.POP.TOTL, 2010)
Usage:   python prep/prepare_build4.py <raw dir> <external dir>
Cells in winrate.json are [sport, sex (1 = men), value, entries, medal-winning entries, team event (1/0)].
Outputs: docs/data/rio.json      every country at Rio 2016, ordered by medal-table rank
         docs/data/winter.json   medals per country, Summer 1996-2016 vs Winter 1994-2014, with population
         docs/data/winrate.json  athlete entries and medals by sport, sex and height / weight / BMI / age / country
         prep/flags.txt          ISO codes whose flags the page needs (downloaded separately)
"""
import json
import sys
import pandas as pd

raw, ext = sys.argv[1], sys.argv[2]
ev = pd.read_csv(f"{raw}/athlete_events.csv")
noc = pd.read_csv(f"{raw}/noc_regions.csv", lineterminator="\r")
ev = ev[ev.Games != "1906 Summer"]

names = {r.NOC: (r.notes if isinstance(r.notes, str) else r.region) for r in noc.itertuples()}
names.update({"URS": "Soviet Union", "GDR": "East Germany", "FRG": "West Germany",
              "EUN": "Unified Team (1992)", "TCH": "Czechoslovakia", "GER": "Germany",
              "RUS": "Russia", "GBR": "Great Britain", "USA": "United States", "KOR": "South Korea",
              "PRK": "North Korea", "CHN": "China", "IOA": "Independent Olympic Athletes",
              "ROT": "Refugee Olympic Team", "TTO": "Trinidad and Tobago", "BOL": "Bolivia",
              "SKN": "Saint Kitts and Nevis", "VIN": "Saint Vincent and the Grenadines",
              "ANT": "Antigua and Barbuda", "TPE": "Chinese Taipei", "HKG": "Hong Kong",
              "ISV": "US Virgin Islands", "IVB": "British Virgin Islands", "SWZ": "Swaziland",
              "MKD": "Macedonia", "TUV": "Tuvalu"})

# IOC -> ISO alpha-2 / alpha-3. The table misses a few Olympic-only codes.
cc = pd.read_csv(f"{ext}/country-codes.csv", keep_default_na=False)
iso2 = {r["IOC"]: r["ISO3166-1-Alpha-2"].lower() for _, r in cc.iterrows() if r["IOC"]}
iso3 = {r["IOC"]: r["ISO3166-1-Alpha-3"] for _, r in cc.iterrows() if r["IOC"]}
iso2.update({"SGP": "sg", "MNE": "me", "MHL": "mh", "SSD": "ss", "KOS": "xk", "TPE": "tw", "HKG": "hk", "GBR": "gb"})
iso3.update({"SGP": "SGP", "MNE": "MNE", "MHL": "MHL", "SSD": "SSD", "KOS": "XKX", "TPE": "TWN", "HKG": "HKG"})

# Medals: a team medal counts once (one row per Games, event, country and medal).
medal_rows = ev.dropna(subset=["Medal"]).drop_duplicates(["Games", "Event", "NOC", "Medal"])
tally = (medal_rows.groupby(["Year", "Season", "NOC", "Medal"]).size()
         .unstack("Medal", fill_value=0).reset_index())
tally["total"] = tally.Gold + tally.Silver + tally.Bronze

# ---------- Rio 2016: every country, ranked ----------
rio_people = ev[(ev.Year == 2016) & (ev.Season == "Summer")].drop_duplicates("ID")
rio = rio_people.groupby("NOC").size().rename("athletes").reset_index()
rio = rio.merge(tally[(tally.Year == 2016) & (tally.Season == "Summer")][["NOC", "Gold", "Silver", "Bronze", "total"]],
                on="NOC", how="left").fillna(0)
# Medal-table order by total medals (golds, then silvers break ties). Countries with no medal are
# ordered by team size, so the order of the empty tail does not give the answer away.
rio = rio.sort_values(["total", "Gold", "Silver", "athletes"], ascending=False).reset_index(drop=True)
rio_out = [{"noc": r.NOC, "name": names.get(r.NOC, r.NOC), "iso": iso2.get(r.NOC, ""),
            "g": int(r.Gold), "s": int(r.Silver), "b": int(r.Bronze), "total": int(r.total),
            "athletes": int(r.athletes)} for r in rio.itertuples()]
print("Rio countries:", len(rio_out), "medal winners:", sum(r["total"] > 0 for r in rio_out),
      "no flag code:", [r["noc"] for r in rio_out if not r["iso"]])

# ---------- Winter vs Summer, per capita ----------
# Six Games each, after the Soviet break-up so every country is a present-day country.
pop = {d["countryiso3code"]: d["value"] for d in json.load(open(f"{ext}/pop2010.json"))[1] if d["value"]}
pop["TWN"] = 23_162_000  # Taiwan is not in the World Bank data (2010 estimate, Taiwan's statistics office)
win = tally[((tally.Season == "Winter") & tally.Year.between(1994, 2014)) |
            ((tally.Season == "Summer") & tally.Year.between(1996, 2016))]
both = win.groupby(["NOC", "Season"]).total.sum().unstack(fill_value=0).reset_index()
winter_out = []
for r in both.itertuples():
    code = iso3.get(r.NOC, "")
    p = pop.get(code) if code else None  # some World Bank aggregates have a blank code: never match those
    if not p:
        print("  no population:", r.NOC, names.get(r.NOC))
        continue
    winter_out.append({"noc": r.NOC, "name": names.get(r.NOC, r.NOC), "iso": iso2.get(r.NOC, ""),
                       "pop": round(p / 1e6, 3), "summer": int(r.Summer), "winter": int(r.Winter)})
print("winter/summer countries:", len(winter_out))

# ---------- Win rate ----------
# One row per athlete per event: did that entry end with a medal? Team medals count for every member,
# because each member did win one. Art competitions are left out.
e = ev[ev.Sport != "Art Competitions"].copy()
e["won"] = e.Medal.notna().astype(int)
# Team events: those where one medal is shared by several athletes of the same country
# (relays, doubles, pairs, boats, team games). Classified per event from its medal rows.
share = (e.dropna(subset=["Medal"]).groupby(["Games", "Event", "NOC", "Medal"]).size()
         .groupby("Event").median())
e["t"] = e.Event.isin(share[share > 1].index).astype(int)
print("team events:", int((share > 1).sum()), "of", e.Event.nunique())
e["sex"] = (e.Sex == "M").astype(int)
sports = sorted(e.Sport.unique())
six = {s: i for i, s in enumerate(sports)}
e["s"] = e.Sport.map(six)
e["bmi"] = (e.Weight / (e.Height / 100) ** 2 * 2).round() / 2  # 0.5 steps
attrs = {"height": ("Height", 1), "weight": ("Weight", 1), "bmi": ("bmi", 0.5), "age": ("Age", 1)}
out = {"sports": [{"name": s, "season": e[e.Sport == s].Season.iloc[0]} for s in sports], "attrs": {}}
for key, (col, step) in attrs.items():
    d = e.dropna(subset=[col]).copy()
    d["v"] = (d[col] / step).round() * step
    g = d.groupby(["s", "sex", "v", "t"]).agg(n=("won", "size"), m=("won", "sum")).reset_index()
    out["attrs"][key] = [[int(r.s), int(r.sex), float(r.v) if step < 1 else int(r.v), int(r.n), int(r.m), int(r.t)]
                         for r in g.itertuples()]
g = e.groupby(["s", "sex", "NOC", "t"]).agg(n=("won", "size"), m=("won", "sum")).reset_index()
out["attrs"]["country"] = [[int(r.s), int(r.sex), r.NOC, int(r.n), int(r.m), int(r.t)] for r in g.itertuples()]
out["countries"] = {n: names.get(n, n) for n in sorted(e.NOC.unique())}
# Part 1's time selector: the same counts per Games year, all sports together: [year, sex, NOC, entries, medals, team].
g = e.groupby(["Year", "sex", "NOC", "t"]).agg(n=("won", "size"), m=("won", "sum")).reset_index()
out["countryYears"] = [[int(r.Year), int(r.sex), r.NOC, int(r.n), int(r.m), int(r.t)] for r in g.itertuples()]
# Flag image for every team that has one: today's ISO flag, or a historical flag from Wikimedia Commons
# (prep/historical_flags_sources.json). Teams that competed under the Olympic flag keep a text label.
HIST = {"URS": "x-urs", "GDR": "x-gdr", "YUG": "x-yug", "SCG": "x-scg", "BOH": "x-boh", "UAR": "x-uar", "SAA": "x-saa",
        "AHO": "x-aho", "VNM": "x-vnm", "MAL": "x-mal", "WIF": "x-wif", "RHO": "x-rho", "YAR": "x-yar", "YMD": "x-ymd",
        "NBO": "x-nbo", "TCH": "cz", "FRG": "de"}
out["flags"] = {n: HIST.get(n) or iso2.get(n, "") for n in out["countries"]}
out["flags"] = {k: v for k, v in out["flags"].items() if v}
for k, v in out["attrs"].items():
    print("winrate", k, len(v), "cells")

json.dump(rio_out, open("docs/data/rio.json", "w"), separators=(",", ":"))
json.dump(winter_out, open("docs/data/winter.json", "w"), separators=(",", ":"))
json.dump(out, open("docs/data/winrate.json", "w"), separators=(",", ":"))
codes = sorted({r["iso"] for r in rio_out + winter_out if r["iso"]})
open("prep/flags.txt", "w").write("\n".join(codes) + "\n")
print("flags needed:", len(codes))

# ---------- Body types by Games, for the Part 3 animation ----------
# One row per athlete per Games per sport (measured athletes, 1960 on), stored as counts per
# (sport, sex, medal, height, weight, Games). Sport numbers match docs/data/bodies.json.
body_sports = [s["name"] for s in json.load(open("docs/data/bodies.json"))["sports"]]
bix = {s: i for i, s in enumerate(body_sports)}
bm = ev[(ev.Year >= 1960) & ev.Sport.isin(bix)].dropna(subset=["Height", "Weight"]).copy()
bm["medal"] = bm.Medal.notna()
bm = (bm.groupby(["ID", "Games", "Sport"], as_index=False)
      .agg(Sex=("Sex", "first"), h=("Height", "first"), w=("Weight", "first"), Year=("Year", "first"),
           Season=("Season", "first"), medal=("medal", "max")))
bm["h"] = bm.h.round().astype(int)
bm["w"] = bm.w.round().astype(int)
games = sorted({(int(y), s) for y, s in zip(bm.Year, bm.Season)})
gix = {g: i for i, g in enumerate(games)}
bm["g"] = [gix[(int(y), s)] for y, s in zip(bm.Year, bm.Season)]
bc = bm.groupby(["Sport", "Sex", "medal", "h", "w", "g"]).size().reset_index(name="n")
json.dump({"games": [{"year": y, "season": s} for y, s in games],
           "cells": [[bix[r.Sport], int(r.Sex == "M"), int(r.medal), int(r.h), int(r.w), int(r.n), int(r.g)]
                     for r in bc.itertuples()]},
          open("docs/data/body_years.json", "w"), separators=(",", ":"))
print("body_years: rows", len(bm), "cells", len(bc), "games", len(games))

# ---------- Participation race (Part 2): entries and athletes per country at every Games ----------
pe = ev[ev.Sport != "Art Competitions"]
# One entry per Games. 1956 had two host cities (equestrian events were held in Stockholm), so the
# city shown is the one where most athletes competed.
host = pe.drop_duplicates(["ID", "Games"]).groupby(["Year", "Season"]).City.agg(lambda c: c.mode()[0])
games_list = [(int(y), s, c) for (y, s), c in host.items()]
gi = {(y, s): i for i, (y, s, c) in enumerate(games_list)}
per = (pe.groupby(["Year", "Season", "NOC"])
       .agg(entries=("ID", "size"), athletes=("ID", "nunique")).reset_index())
race = {
    "games": [{"year": y, "season": s, "city": c,
               "countries": int(pe[(pe.Year == y) & (pe.Season == s)].NOC.nunique()),
               "athletes": int(pe[(pe.Year == y) & (pe.Season == s)].ID.nunique())} for y, s, c in games_list],
    "rows": [[gi[(int(r.Year), r.Season)], r.NOC, int(r.entries), int(r.athletes)] for r in per.itertuples()],
    "names": {n: names.get(n, n) for n in sorted(per.NOC.unique())},
    "flags": {n: f for n in sorted(per.NOC.unique()) if (f := HIST.get(n) or iso2.get(n, ""))},
}
json.dump(race, open("docs/data/participation.json", "w"), separators=(",", ":"))
print("participation: games", len(games_list), "rows", len(race["rows"]))
