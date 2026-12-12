"""Switch-cost estimate vs reported usage, from joined decision traces (rubric: "every switch is priced before it happens").

    python3 scripts/estimate_drift.py [traces/heldout/BEST]

For each record with an estimate for the chosen path (stay or switch) and a reported cost_ref_usd > 0: ratio = actual / estimate.
Also counts calls the plugin assumed cache-warm for the chosen tier (estimate.cache_warm[tier]) where the provider reported 0 cached tokens.
"""
import json
import pathlib
import statistics
import sys


def rows(trace_dir):
    for f in sorted(pathlib.Path(trace_dir).glob("*/*.jsonl")):
        for line in f.read_text().splitlines():
            r = json.loads(line)
            u = r.get("usage")
            est = r["estimate"]["switch_usd_ref" if r["chosen"]["switched"] else "stay_usd_ref"]
            if not u or est is None or est <= 0 or u["cost_ref_usd"] <= 0:
                continue
            tier = "strong" if "hydrogen" in r["chosen"]["model"] else "cheap"  # cache_warm is per tier: {"cheap": bool, "strong": bool}
            yield {"task": f.parent.name, "seq": r["seq"], "model": r["chosen"]["model"].split("/")[-1], "est": est,
                   "actual": u["cost_ref_usd"], "ratio": u["cost_ref_usd"] / est,
                   "warm_but_uncached": bool((r["estimate"].get("cache_warm") or {}).get(tier)) and u["input_cached"] == 0}


def summary(rs):
    ratios = [r["ratio"] for r in rs]
    return {"calls": len(rs), "median_ratio": round(statistics.median(ratios), 2), "min_ratio": round(min(ratios), 2),
            "max_ratio": round(max(ratios), 2), "off_by_more_than_1.5x": sum(1 for x in ratios if x > 1.5 or x < 1 / 1.5),
            "assumed_warm_but_0_cached": sum(r["warm_but_uncached"] for r in rs),
            "sum_estimate_usd": round(sum(r["est"] for r in rs), 4), "sum_actual_usd": round(sum(r["actual"] for r in rs), 4)}


if __name__ == "__main__":
    rs = list(rows(sys.argv[1] if len(sys.argv) > 1 else "traces/heldout/BEST"))
    print(json.dumps(summary(rs), indent=1))
    for m in sorted({r["model"] for r in rs}):
        print(m, json.dumps(summary([r for r in rs if r["model"] == m])))
