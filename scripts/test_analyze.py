"""Tests on SIMULATED fixtures (scripts/fixtures/analyze). Hand-computed:
A passes t1,t2 of 4 (0.5); B passes t1 (0.25); BEST passes t1-t3, t4 is an infra failure (3/3 valid).
BEST vs A paired on t1-t3: d = [0,0,1]. B vs A on 4: d = [0,-1,0,0], bootstrap CI [-0.75, 0.0]."""
import pathlib
import sys

sys.path.insert(0, str(pathlib.Path(__file__).parent))
import analyze

FIX = pathlib.Path(__file__).parent / "fixtures/analyze"
T = [f"simulated__t{i}" for i in range(1, 5)]
CFG = ["A", "B", "BEST"]


def test_pass_rates_cache_and_statuses():
    cells, _ = analyze.analyse(FIX, "heldout", CFG, T)
    score = lambda c: sum(cells[c, t]["score"] for t in T if cells[c, t]["score"] is not None)
    assert (score("A"), score("B"), score("BEST")) == (2, 1, 3)
    assert cells["BEST", T[3]]["status"] == "infra failure: RuntimeError"
    assert abs(cells["BEST", T[0]]["cache"] - 0.45) < 1e-9  # 900 cached / 2000 input
    assert cells["BEST", T[0]]["switches"] == 1 and abs(cells["BEST", T[0]]["dec_s"] - 0.006) < 1e-9
    assert analyze.pct(cells["BEST", T[0]]["lat"], .5) == 1500
    assert cells["A", T[0]]["wall"] == 300 and abs(cells["A", T[0]]["cache"] - 0.4) < 1e-9


def test_ci_bounds_and_mcnemar():
    lo, hi = analyze.boot_ci([0, -1, 0, 0])
    assert abs(lo + 0.75) < 0.01 and abs(hi) < 0.01
    lo, hi = analyze.boot_ci([0, 0, 1])
    assert abs(lo) < 0.01 and abs(hi - 1) < 0.01
    assert analyze.boot_ci([0, -1, 0, 0]) == analyze.boot_ci([0, -1, 0, 0])  # seeded
    assert analyze.mcnemar(1, 0) == 1.0 and abs(analyze.mcnemar(5, 0) - 0.0625) < 1e-9


def test_mdd_monotone_and_n5_plain():
    ms = [analyze.mdd(n) for n in (5, 10, 20, 40, 80)]
    assert ms[0] is not None and ms[0] > 0.9  # n = 5: no drop short of ~100 points is detectable
    assert all(a >= b for a, b in zip(ms, ms[1:])), ms
    assert 0.2 < analyze.mdd(20) < 0.6  # issue: about 20-30 points at n = 20 (with more discordance it is larger)


def test_render_not_run_template_and_fixture_report(tmp_path):
    empty = analyze.render(tmp_path, "heldout", CFG, T, "Results", tmp_path / "o")
    assert empty.count("| not run |") == 15 and "no pass-rate claim is possible" in empty  # 12 cells + 3 per-config rows
    full = analyze.render(FIX, "heldout", CFG, T, "Results", tmp_path / "o")
    assert "infra failure: RuntimeError" in full and "runs/heldout/BEST/simulated__t1/1/result.json" in full
    assert "traces/heldout/BEST/simulated__t1/1.jsonl" in full and (tmp_path / "o/heldout.csv").exists()


def test_prices_single_source():
    p = analyze.prices()
    assert p["google/gemini-4-hydrogen"][:3] == (1.5, 7.5, 0.075)
