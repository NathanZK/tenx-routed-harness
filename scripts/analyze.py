"""Tables and intervals from runs/<bucket>/ and traces/<bucket>/ only (#108). Stdlib only.

    python3 scripts/analyze.py --heldout [--write-results RESULTS.md] [--out results] [--root DIR]
    python3 scripts/analyze.py --tuning  [--write-results TUNING_RESULTS.md]

Held-out mode reads only runs/heldout and traces/heldout, lists every combination (missing = "not run", failed = its
recorded failure, never filled), and writes results/heldout.csv. Reference prices come from plugin/prices.ts (one source of truth).
Plain Pi/terminus runs (A, B, F) have no router trace: tokens come from Harbor's result.json (n_input_tokens assumed to include
n_cache_tokens; this is an assumption), and latency/decision time/switches are "n/a".
"""
import argparse
import csv
import json
import math
import pathlib
import random
import re
import sys

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
import collect_run  # noqa: E402

ROOT = pathlib.Path(__file__).resolve().parent.parent
SEED, BOOT = 20261212, 10000
SETS = {"heldout": ("tasks/heldout.txt", ["A", "B", "BEST"]), "tuning": ("tasks/tuning.txt", ["A", "B", "D", "E", "F"])}


def prices(root=ROOT):
    """{model id: (input, output, cacheRead, cacheWrite)} USD per 1M, parsed from the `reference:` lines of plugin/prices.ts."""
    text = (pathlib.Path(root) / "plugin/prices.ts").read_text()
    return {m[0]: tuple(map(float, m[1:])) for m in re.findall(
        r'id: "([^"]+)".*?reference: \{ input: ([\d.]+), output: ([\d.]+), cacheRead: ([\d.]+), cacheWrite: ([\d.]+)', text, re.S)}


def tasks_of(path):
    return [l.split("#")[0].strip() for l in pathlib.Path(path).read_text().splitlines() if l.split("#")[0].strip()]


def pct(xs, q):
    xs = sorted(xs)
    if not xs:
        return None
    k = (len(xs) - 1) * q
    lo, hi = math.floor(k), math.ceil(k)
    return xs[lo] + (xs[hi] - xs[lo]) * (k - lo)


def mean(xs):
    return sum(xs) / len(xs) if xs else None


def secs(r):
    from datetime import datetime
    f = lambda s: datetime.fromisoformat(s.replace("Z", "+00:00"))
    return (f(r["finished_at"]) - f(r["started_at"])).total_seconds() if r.get("started_at") and r.get("finished_at") else None


def cost(tokens_by_model, pr):
    """Reference cost split (uncached, cached, output) in USD from tokens x pinned prices. tokens: {model: (unc, cached, write, out)}."""
    u = c = o = 0.0
    for m, (unc, ca, wr, out) in tokens_by_model.items():
        i_, o_, cr, cw = pr[m]
        u += (unc * i_ + wr * cw) / 1e6; c += ca * cr / 1e6; o += out * o_ / 1e6
    return u, c, o


def load_attempt(root, bucket, cfg, task, a, pr, plain_model):
    run = pathlib.Path(root) / "runs" / bucket / cfg / task / a
    res = json.loads((run / "result.json").read_text())
    src = [str((run / "result.json").relative_to(root))]
    reward = ((res.get("verifier_result") or {}).get("rewards") or {}).get("reward")
    fail = None
    exc = res.get("exception_info")
    if exc:
        fail = "infra failure: " + (exc.get("exception_type") or exc.get("type") or "exception") if isinstance(exc, dict) else f"infra failure: {exc}"
    trace = pathlib.Path(root) / "traces" / bucket / cfg / task / f"{a}.jsonl"
    recs = [json.loads(l) for l in trace.read_text().splitlines() if l.strip()] if trace.exists() else []
    flagged = [r["infra_failure"] for r in recs if "infra_failure" in r]
    # Same rule as the collector: only the LAST assistant message counts (a 429 that Pi retried, then answered, is not a failure).
    # The collector's own verdict in the trace wins when there is one.
    infra = flagged[-1] if flagged else collect_run.last_assistant_stop(run / "agent/pi.txt") == "error"
    if reward is not None and not fail and infra:
        fail = "infra failure: last assistant message ended in error"
    if reward is None and not fail:
        fail = "infra failure: no reward written"
    at = {"reward": reward, "fail": fail, "wall": secs(res), "calls": None, "switches": None, "lat": [], "dec_ms": None, "src": src,
          "tok": {}, "paid": 0.0, "trace": False}
    if trace.exists():
        at["src"].append(str(trace.relative_to(root)))
        at.update(trace=True, calls=len(recs), switches=sum(r["chosen"]["switched"] for r in recs),
                  dec_ms=sum(r["engine"]["ms"] + r["policy"]["ms"] for r in recs))
        for r in recs:
            u = r.get("usage")
            if not u:
                continue
            at["lat"] += [u["latency_ms"]] if u["latency_ms"] is not None else []
            at["paid"] += u["cost_paid_usd"]
            t = at["tok"].setdefault(r["chosen"]["model"], [0, 0, 0, 0])
            for k, v in enumerate((u["input_uncached"], u["input_cached"], u["cache_write"], u["output"] + u["reasoning"])):
                t[k] += v
    else:
        ar = res.get("agent_result") or {}
        inp, ca = ar.get("n_input_tokens") or 0, ar.get("n_cache_tokens") or 0
        if plain_model:
            at["tok"] = {plain_model: [inp - ca, ca, 0, ar.get("n_output_tokens") or 0]}
    at["tok"] = {m: tuple(v) for m, v in at["tok"].items()}
    return at


def load(root, bucket, cfgs, tasks, pr):
    strong = next(m for m in pr if "hydrogen" in m); cheap = next(m for m in pr if "nemotron" in m)
    plain = {"A": strong, "B": cheap, "F": strong}
    data = {}
    for cfg in cfgs:
        for task in tasks:
            base = pathlib.Path(root) / "runs" / bucket / cfg / task
            atts = sorted(p.name for p in base.iterdir() if (p / "result.json").exists()) if base.exists() else []
            data[cfg, task] = [load_attempt(root, bucket, cfg, task, a, pr, plain.get(cfg)) for a in atts]
    return data, strong


def cell(atts, pr, strong):
    """One combination: status, task score (mean pass over valid attempts) and metrics."""
    if not atts:
        return {"status": "not run", "score": None, "n_att": 0, "src": []}
    ok = [a for a in atts if not a["fail"]]
    c = {"n_att": len(atts), "src": [s for a in atts for s in a["src"]]}
    if not ok:
        return {**c, "status": atts[-1]["fail"], "score": None}
    passed = [a["reward"] >= 1.0 for a in ok]
    c.update(score=mean(passed), status="pass" if all(passed) else ("fail (reward 0)" if not any(passed) else f"{sum(passed)}/{len(ok)} attempts pass"))
    tok = {}
    for a in ok:
        for m, v in a["tok"].items():
            tok[m] = tuple(x + y for x, y in zip(tok.get(m, (0, 0, 0, 0)), v))
    u, ca, o = cost(tok, pr)
    all_in = sum(sum(v[:3]) for v in tok.values())
    rep = cost({strong: tuple(map(sum, zip(*tok.values())))}, pr) if tok else (0, 0, 0)
    tr = [a for a in ok if a["trace"]]
    c.update(wall=mean([a["wall"] for a in ok if a["wall"] is not None]), cost_u=u, cost_c=ca, cost_o=o, cost_ref=u + ca + o, reprice=sum(rep),
             paid=sum(a["paid"] for a in ok), passes=sum(passed), n_valid=len(ok), lat=[x for a in ok for x in a["lat"]],
             cache=sum(v[1] for v in tok.values()) / all_in if all_in else None, cin=sum(v[1] for v in tok.values()), tin=all_in,
             calls=mean([a["calls"] for a in tr]), switches=mean([a["switches"] for a in tr]),
             dec_s=mean([a["dec_ms"] / 1000 for a in tr]), has_trace=bool(tr))
    return c


def boot_ci(d, seed=SEED, n=BOOT):
    rng = random.Random(seed)
    m = sorted(sum(rng.choice(d) for _ in d) / len(d) for _ in range(n))
    return m[int(0.025 * n)], m[int(0.975 * n) - 1]


def mcnemar(b, c):
    """Exact two-sided p on discordant pairs b (A-only) and c (X-only)."""
    k = b + c
    if k == 0:
        return 1.0
    t = min(b, c)
    return min(1.0, 2 * sum(math.comb(k, i) for i in range(t + 1)) / 2 ** k)


def mdd(n, q=0.3, power=0.8, alpha=0.05):
    """Smallest drop d (pass-rate points, 0..1) that a one-sided exact sign test on n pairs detects with `power`.
    Discordant fraction max(q, d); of those, (q+d)/(2q) go against X. Power is summed exactly (Monte Carlo would only add noise).
    None: no drop up to 100 points is detectable."""
    def pw(d):
        qq = max(q, d)
        p_against = (qq + d) / (2 * qq)
        tot = 0.0
        for k in range(n + 1):
            pk = math.comb(n, k) * qq ** k * (1 - qq) ** (n - k)
            # smallest b with P(Bin(k,.5) >= b) <= alpha
            need = next((b for b in range(k + 1) if sum(math.comb(k, i) for i in range(b, k + 1)) / 2 ** k <= alpha), None)
            if need is not None:
                tot += pk * sum(math.comb(k, b) * p_against ** b * (1 - p_against) ** (k - b) for b in range(need, k + 1))
        return tot
    return next((d / 1000 for d in range(1, 1001) if pw(d / 1000) >= power), None)


def fmt(x, nd=3):
    return "n/a" if x is None else (f"{x:.{nd}f}" if isinstance(x, float) else str(x))


def analyse(root, bucket, cfgs, tasks):
    pr = prices(ROOT)  # one source of truth, even when --root points at fixtures
    data, strong = load(root, bucket, cfgs, tasks, pr)
    cells = {k: cell(v, pr, strong) for k, v in data.items()}
    return cells, strong


def render(root, bucket, cfgs, tasks, title, out_dir):
    root = pathlib.Path(root)
    cells, strong = analyse(root, bucket, cfgs, tasks)
    L = [f"# {title}", ""]
    if bucket == "heldout":
        L += ["**Results come only from official held-out Harbor runs executed by the owner after merge.** This file is generated by",
              "`scripts/analyze.py --heldout` from `runs/heldout/` and `traces/heldout/` and nothing else. A combination that was not",
              "run says \"not run\"; a failed one shows its recorded failure; nothing is filled in. Paid cost is $0 (free tier, D12).", ""]
    else:
        L += ["Generated by `scripts/analyze.py --tuning` from `runs/tuning/` and `traces/tuning/`. Tuning only; not the held-out result.", ""]
    L += [f"Reference model for repricing: `{strong}` (ESTIMATE, D26). Intervals: 95% paired bootstrap over tasks, {BOOT} resamples, seed {SEED}.", "",
          "## Every combination", "", "| Config | Task | Result | Wall s | Calls | Switches | Cache hit | Ref USD (uncached / cached / output) | Repriced USD (ESTIMATE) | Sources |", "|---|---|---|---|---|---|---|---|---|---|"]
    rows = []
    for cfg in cfgs:
        for t in tasks:
            c = cells[cfg, t]
            if "cost_ref" in c:
                cs = f"{c['cost_ref']:.4f} ({c['cost_u']:.4f} / {c['cost_c']:.4f} / {c['cost_o']:.4f})"
                L.append(f"| {cfg} | {t} | {c['status']} | {fmt(c['wall'], 0)} | {fmt(c['calls'], 1)} | {fmt(c['switches'], 1)} | {fmt(c['cache'])} | {cs} | {c['reprice']:.4f} | {', '.join(c['src'])} |")
            else:
                L.append(f"| {cfg} | {t} | {c['status']} | n/a | n/a | n/a | n/a | n/a | n/a | {', '.join(c['src']) or 'none'} |")
            rows.append({"config": cfg, "task": t, "status": c["status"], "score": c["score"], **{k: c.get(k) for k in ("wall", "calls", "switches", "cache", "dec_s", "cost_u", "cost_c", "cost_o", "cost_ref", "reprice", "paid")}, "sources": ";".join(c["src"])})
    L += ["", "## Per configuration", "", "| Config | Tasks run | Pass rate | Passed | Ref USD per passed task (ESTIMATE repriced) | Paid USD | Cache hit | Latency p50 / p90 ms | Wall s | Decision s | Switches mean / max | Sources |", "|---|---|---|---|---|---|---|---|---|---|---|---|"]
    for cfg in cfgs:
        cs = [cells[cfg, t] for t in tasks]
        v = [c for c in cs if c["score"] is not None]
        run = sum(c["n_att"] > 0 for c in cs)
        if not v:
            L.append(f"| {cfg} | {run}/{len(tasks)} | not run | | | | | | | | | {', '.join(s for c in cs for s in c['src']) or 'none'} |")
            continue
        passes = sum(c["score"] for c in v)
        ref, rep = sum(c["cost_ref"] for c in v), sum(c["reprice"] for c in v)
        lat = [x for c in v for x in c["lat"]]
        tot_in = v
        sw = [c["switches"] for c in v if c["switches"] is not None]
        per = f"{ref / passes:.4f} ({rep / passes:.4f})" if passes else "n/a (none passed)"
        L.append(f"| {cfg} | {run}/{len(tasks)} ({len(v)} valid) | {passes / len(v):.3f} | {passes:g}/{len(v)} | {per} | {sum(c['paid'] for c in v):.2f} | {fmt(sum(c['cin'] for c in tot_in) / sum(c['tin'] for c in tot_in) if sum(c['tin'] for c in tot_in) else None)} | "
                 f"{fmt(pct(lat, .5), 0)} / {fmt(pct(lat, .9), 0)} | {fmt(mean([c['wall'] for c in v if c['wall'] is not None]), 0)} | {fmt(mean([c['dec_s'] for c in v if c['dec_s'] is not None]))} | "
                 f"{fmt(mean(sw), 2)} / {fmt(max(sw) if sw else None, 0)} | {', '.join(s for c in cs for s in c['src'])} |")
    L += ["", "Cache hit is the sum of cached input tokens over the sum of all input tokens. Pass rate is over tasks with a valid result; infra failures are not counted as passes or fails.", "",
          "## Paired difference against A", "", "| Config | Paired tasks | Mean difference (X - A) | 95% CI | Exact McNemar p | Ref cost ratio X/A [95% CI] | Sources |", "|---|---|---|---|---|---|---|"]
    mdds = []
    for cfg in cfgs:
        if cfg == "A":
            continue
        pairs = [(cells[cfg, t], cells["A", t]) for t in tasks if cells[cfg, t]["score"] is not None and cells["A", t]["score"] is not None]
        if not pairs:
            L.append(f"| {cfg} | 0 | not computable | | | | |")
            continue
        d = [x["score"] - a["score"] for x, a in pairs]
        lo, hi = boot_ci(d)
        single = all(x["n_att"] == 1 and a["n_att"] == 1 for x, a in pairs)
        b = sum(a["score"] > x["score"] for x, a in pairs); c = sum(x["score"] > a["score"] for x, a in pairs)
        rng = random.Random(SEED); cr = []
        for _ in range(BOOT):
            s = [rng.choice(pairs) for _ in pairs]
            den = sum(a["cost_ref"] for x, a in s)
            cr.append(sum(x["cost_ref"] for x, a in s) / den if den else None)
        cr = sorted(v for v in cr if v is not None)
        den = sum(a["cost_ref"] for _, a in pairs)
        ratio = f"{sum(x['cost_ref'] for x, _ in pairs) / den:.2f} [{cr[int(.025 * len(cr))]:.2f}, {cr[int(.975 * len(cr)) - 1]:.2f}]" if den and cr else "n/a"
        src = ", ".join(s for x, a in pairs for s in x["src"] + a["src"])
        L.append(f"| {cfg} | {len(pairs)} | {mean(d):+.3f} | [{lo:+.3f}, {hi:+.3f}] | {fmt(mcnemar(b, c), 3) if single else 'n/a (more than one attempt)'} | {ratio} | {src} |")
        mdds.append((cfg, len(pairs), sum(1 for x, a in pairs if x["score"] != a["score"]) / len(pairs)))
    L += ["", "## Smallest detectable drop", ""]
    for cfg, n, q in mdds:
        m = mdd(n, q if q > 0 else 0.3)
        txt = f"{m * 100:.0f} points" if m is not None else "more than 100 points (no drop is detectable)"
        L.append(f"- {cfg} vs A, n = {n} paired tasks, discordance {q if q > 0 else 0.3:.2f}{'' if q > 0 else ' (assumed; none observed)'}: smallest drop detected with 80% power, one-sided exact sign test at alpha 0.05: **{txt}**.")
    if not mdds:
        L.append(f"- No paired comparison exists yet. For n = {len(tasks)} tasks and 30% discordant pairs the smallest detectable drop is " + (f"{mdd(len(tasks)) * 100:.0f} points." if mdd(len(tasks)) else "more than 100 points."))
    n = len(tasks)
    if n <= 10:
        L += ["", f"**With n = {n} tasks no pass-rate claim is possible.** A difference in pass rate between configurations cannot be told from chance; the intervals above are shown for completeness, not as evidence of equality or of a drop.", ""]
    if bucket == "heldout":  # the brief's other required tables: say plainly when they do not exist, never leave them silent
        root_p = pathlib.Path(root)
        tuning = sorted(p.name for p in (root_p / "runs/tuning").glob("*") if p.is_dir())
        injected = sorted(p for p in (root_p / "runs/smoke/BEST").glob("*") if p.is_dir())  # scripts/run-injection.sh collects here
        L += ["## Other required results", "",
              "- **Tuning-set table** (A and BEST at least 3x per tuning task, B, D, E once, F on 10): " +
              (f"runs exist for {', '.join(tuning)}; see `python3 scripts/analyze.py --tuning`." if tuning else "**not produced: no tuning run exists** (`runs/tuning/` is empty)."),
              "- **Injection test on at least 5 tasks:** " +
              (f"{len(injected)} task dirs under `runs/smoke/BEST/` (from `scripts/run-injection.sh`); check them with `scripts/check_minimums.py`." if injected else "**not produced: no live injection run exists** (only the in-process `plugin/injection.test.ts`)."),
              ""]
    out_dir = pathlib.Path(out_dir); out_dir.mkdir(parents=True, exist_ok=True)
    with open(out_dir / f"{bucket}.csv", "w", newline="") as f:
        w = csv.DictWriter(f, fieldnames=list(rows[0])); w.writeheader(); w.writerows(rows)
    return "\n".join(L) + "\n"


def main():
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    g = ap.add_mutually_exclusive_group(required=True)
    g.add_argument("--heldout", action="store_true"); g.add_argument("--tuning", action="store_true")
    ap.add_argument("--root", default=str(ROOT)); ap.add_argument("--out", default="results")
    ap.add_argument("--write-results"); ap.add_argument("--tasks")
    a = ap.parse_args()
    bucket = "heldout" if a.heldout else "tuning"
    tasklist, cfgs = SETS[bucket]
    text = render(a.root, bucket, cfgs, tasks_of(a.tasks or pathlib.Path(a.root) / tasklist), "Results" if a.heldout else "Tuning results", a.out)
    dest = a.write_results or (None if a.heldout else "TUNING_RESULTS.md")
    pathlib.Path(dest).write_text(text) if dest else print(text)


if __name__ == "__main__":
    main()
