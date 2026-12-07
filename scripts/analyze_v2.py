"""Language and date distribution of SWE-rebench V2. Prints counts only, never task IDs.

  uv run --no-project --with pyarrow --with 'fsspec[http]' scripts/analyze_v2.py [JULY_DATASET_DIR]

Reads five columns from Hugging Face (slow, about 10 minutes) and caches them in .home/v2.json.
"""
import collections, json, pathlib, sys, urllib.request

root = pathlib.Path(__file__).resolve().parent.parent
cache = root / ".home/v2.json"
if not cache.exists():
    import fsspec, pyarrow.parquet as pq
    urls = json.load(urllib.request.urlopen("https://huggingface.co/api/datasets/nebius/SWE-rebench-V2/parquet/default/train"))
    found = []
    for url in urls:
        with fsspec.open(url, "rb", block_size=2**20) as f:
            found += pq.ParquetFile(f).read(columns=["instance_id", "repo", "language", "created_at", "image_name"]).to_pylist()
    cache.parent.mkdir(exist_ok=True)
    cache.write_text(json.dumps(found, default=str))

rows = json.loads(cache.read_text())
languages = ["python", "go", "ts", "java", "rust"]
print("tasks:", len(rows), "newest:", max(str(r["created_at"]) for r in rows))
for since in ("2025-01", "2025-05"):
    print("created since", since, {l: sum(r["language"] == l and str(r["created_at"]) >= since for r in rows) for l in languages})
if len(sys.argv) > 1:
    july = [json.loads(p.read_text()) for p in pathlib.Path(sys.argv[1]).glob("*/tests/config.json")]
    assert len(july) == 111, len(july)
    repos = {j["repo"].lower() for j in july}
    print("instance ids shared with July set:", len({j["instance_id"] for j in july} & {r["instance_id"] for r in rows}))
    print("July repositories also in V2:", len(repos & {r["repo"].lower() for r in rows}), "of", len(repos))
