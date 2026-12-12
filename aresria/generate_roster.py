#!/usr/bin/env python3
"""Generate the Aresria 100-person roster from the library. Does not upload."""
import json
import random
from pathlib import Path

ROOT = Path(__file__).resolve().parent
LIB = json.loads((ROOT / "library" / "aresria-library.json").read_text(encoding="utf-8"))
SEED = 20261213
COUNT = int(LIB.get("listSize") or 100)

def pool(rows):
    by = {}
    for row in rows:
        if not row.get("cityResident", True):
            continue
        by.setdefault(int(row["score"]), []).append(row)
    return by

def draw_score(rng, weights):
    scores = [int(k) for k in weights]
    w = [int(weights[str(s)]) for s in scores]
    return rng.choices(scores, weights=w, k=1)[0]

def draw_column(rng, by_score, weights, count):
    """Use the score weights as counts when they sum to the list size."""
    scores = [int(k) for k in weights]
    counts = [int(weights[str(s)]) for s in scores]
    picked = []
    if sum(counts) == count:
        for score, n in zip(scores, counts):
            choices = by_score.get(score) or []
            if not choices:
                raise SystemExit(f"no entries for score {score}")
            for _ in range(n):
                picked.append(rng.choice(choices))
        rng.shuffle(picked)
        return picked
    for _ in range(count):
        score = draw_score(rng, weights)
        choices = by_score.get(score) or []
        if not choices:
            raise SystemExit(f"no entries for score {score}")
        picked.append(rng.choice(choices))
    return picked

def main():
    rng = random.Random(SEED)
    weights = LIB["scoreWeights"]
    races = pool(LIB["races"])
    jobs = pool(LIB["occupations"])
    surnames = pool(LIB["surnames"])
    race_col = draw_column(rng, races, weights, COUNT)
    job_col = draw_column(rng, jobs, weights, COUNT)
    surname_col = draw_column(rng, surnames, weights, COUNT)
    rows = []
    for i in range(1, COUNT + 1):
        race = race_col[i - 1]
        job = job_col[i - 1]
        surname = surname_col[i - 1]
        rows.append({
            "id": i,
            "race": race["name"],
            "raceEn": race["nameEn"],
            "raceScore": race["score"],
            "occupation": job["name"],
            "occupationEn": job["nameEn"],
            "occupationScore": job["score"],
            "surname": surname["name"],
            "surnameEn": surname["nameEn"],
            "surnameScore": surname["score"],
            "total": race["score"] + job["score"] + surname["score"],
            "status": "未认领",
            "character": "",
            "author": "",
        })
    out = {
        "world": LIB["world"],
        "seed": SEED,
        "generatedBy": "generate_roster.py",
        "count": len(rows),
        "rows": rows,
    }
    dest = ROOT / "seed" / "roster.json"
    dest.write_text(json.dumps(out, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"wrote {dest} count={len(rows)} seed={SEED}")

if __name__ == "__main__":
    main()
