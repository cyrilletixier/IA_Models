#!/usr/bin/env python3
"""fetch_descriptions.py -- Recupere les descriptions OpenRouter pour nos 46 modeles benchmarkes.

Recupere l'API publique https://openrouter.ai/api/v1/models (aucune cle requise),
filtre par openrouter_id exact des modeles presents dans data/benchmarks.json,
et ecrit un JSON map openrouter_id -> description.

Usage :
    python3 scripts/fetch_descriptions.py [--benchmarks data/benchmarks.json] [--out data/raw/descriptions.json]
"""

import argparse
import json
import sys
import time
import urllib.request
from pathlib import Path

API_URL = "https://openrouter.ai/api/v1/models"
ROOT = Path(__file__).resolve().parent.parent
DEFAULT_BENCH = ROOT / "data" / "benchmarks.json"
DEFAULT_OUT = ROOT / "data" / "raw" / "descriptions.json"
USER_AGENT = "IA_Models/0.1 (github pages data pipeline)"


def fetch(url: str, retries: int = 3, timeout: int = 30) -> dict:
    for attempt in range(1, retries + 1):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
            with urllib.request.urlopen(req, timeout=timeout) as resp:
                return json.loads(resp.read().decode("utf-8"))
        except Exception as exc:  # noqa: BLE001 -- reseau, on retente puis on echoue propre
            print(f"[warn] tentative {attempt}/{retries} echouee: {exc}", file=sys.stderr)
            if attempt == retries:
                raise
            time.sleep(2 * attempt)
    raise RuntimeError("inatteignable")


def load_benchmark_ids(bench_path: Path) -> set[str]:
    """Charge les openrouter_id depuis benchmarks.json."""
    data = json.loads(bench_path.read_text(encoding="utf-8"))
    ids = {m["openrouter_id"] for m in data.get("models", []) if m.get("openrouter_id")}
    print(f"[info] {len(ids)} modeles cibles depuis {bench_path}")
    return ids


def extract_descriptions(api_data: dict, target_ids: set[str]) -> dict[str, str]:
    """Extrait les descriptions pour les modeles cibles (match exact sur id)."""
    descriptions = {}
    found = 0
    for entry in api_data.get("data", []):
        or_id = entry.get("id")
        if or_id in target_ids:
            desc = entry.get("description", "").strip()
            if desc:
                descriptions[or_id] = desc
                found += 1
            else:
                descriptions[or_id] = ""
    missing = target_ids - set(descriptions.keys())
    print(f"[info] {found} descriptions trouvees, {len(missing)} modeles absents de l'API")
    if missing:
        for mid in sorted(missing):
            print(f"  - {mid} (non trouve sur OpenRouter)")
    return descriptions


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--benchmarks", type=Path, default=DEFAULT_BENCH, help="fichier benchmarks.json"
    )
    parser.add_argument(
        "--out", type=Path, default=DEFAULT_OUT, help="fichier de sortie JSON"
    )
    args = parser.parse_args()

    target_ids = load_benchmark_ids(args.benchmarks)

    print(f"[fetch] {API_URL}")
    payload = fetch(API_URL)

    descriptions = extract_descriptions(payload, target_ids)

    args.out.parent.mkdir(parents=True, exist_ok=True)
    snapshot = {
        "source": "openrouter",
        "api_url": API_URL,
        "fetched_at_utc": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
        "target_count": len(target_ids),
        "found_count": sum(1 for v in descriptions.values() if v),
        "descriptions": descriptions,
    }
    args.out.write_text(
        json.dumps(snapshot, indent=1, ensure_ascii=False) + "\n", encoding="utf-8"
    )
    print(f"[done] {len(descriptions)} entrees -> {args.out}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())