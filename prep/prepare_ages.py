"""Experimental Part 4: mean athlete age per Games, overall and by sport and sex.

Input:  raw/athlete_events.csv (or a path given as the first argument)
Output: docs/data/ages.json
  all:    mean age of every athlete per Games and season
  sports: mean age per sport, sex and Games (only Games with at least 10 athletes of known age)
Art competitions (1912-1948) are excluded: their entrants were often in their 60s and 70s
and would distort the early averages. The 1906 Intercalated Games are dropped as elsewhere.
"""
import json
import sys
import pandas as pd

src = sys.argv[1] if len(sys.argv) > 1 else "raw/athlete_events.csv"
ev = pd.read_csv(src)
ev = ev[(ev.Games != "1906 Summer") & (ev.Sport != "Art Competitions")]
# One row per athlete per Games and sport, so someone entering five swimming events counts once.
people = ev.dropna(subset=["Age"]).drop_duplicates(["ID", "Games", "Sport"])

overall = (people.drop_duplicates(["ID", "Games"]).groupby(["Season", "Year"]).Age
           .agg(age="mean", n="size").reset_index())
overall["age"] = overall.age.round(2)

by_sport = (people.groupby(["Sport", "Sex", "Season", "Year"]).Age
            .agg(age="mean", n="size").reset_index())
by_sport = by_sport[by_sport.n >= 10]
by_sport["age"] = by_sport.age.round(2)
# Keep sport lines with at least 6 measured Games, so every line has a shape.
counts = by_sport.groupby(["Sport", "Sex", "Season"]).Year.transform("size")
by_sport = by_sport[counts >= 6]

out = {
    "all": overall.to_dict("records"),
    "sports": [
        {"sport": s, "sex": x, "season": season,
         "rows": g[["Year", "age", "n"]].to_dict("records")}
        for (s, x, season), g in by_sport.groupby(["Sport", "Sex", "Season"])
    ],
}
with open("docs/data/ages.json", "w") as f:
    json.dump(out, f, separators=(",", ":"))
print(len(out["sports"]), "sport lines")
