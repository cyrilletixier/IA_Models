#!/usr/bin/env python3
"""fetch_descriptions.py -- Récupère les descriptions des modèles depuis OpenRouter.

Récupère l'API publique https://openrouter.ai/api/v1/models (aucune clé requise),
filtre par openrouter_id exact des modèles dans data/benchmarks.json,
et écrit un mapping JSON openrouter_id -> description dans data/raw/descriptions.json.

Usage :
    python3 scripts/fetch_descriptions.py
    python3 scripts/fetch_descriptions.py --benchmarks data/benchmarks.json --out data/raw/descriptions.json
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


def load_target_ids(bench_path: Path) -> set[str]:
    if not bench_path.exists():
        raise SystemExit(f"[erreur] fichier benchmarks manquant : {bench_path}")
    data = json.loads(bench_path.read_text(encoding="utf-8"))
    return {m["openrouter_id"] for m in data.get("models", []) if m.get("openrouter_id")}


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--benchmarks", type=Path, default=DEFAULT_BENCH, help="fichier benchmarks.json"
    )
    parser.add_argument(
        "--out", type=Path, default=DEFAULT_OUT, help="fichier de sortie JSON"
    )
    args = parser.parse_args()

    target_ids = load_target_ids(args.benchmarks)
    print(f"[info] {len(target_ids)} modeles cibles depuis {args.benchmarks}")

    print(f"[fetch] {API_URL}")
    payload = fetch(API_URL)
    all_models = payload.get("data", [])

    descriptions = {}
    for entry in all_models:
        or_id = entry.get("id")
        if or_id in target_ids:
            desc = entry.get("description", "").strip()
            descriptions[or_id] = desc

    found = len(descriptions)
    missing = sorted(target_ids - descriptions.keys())
    print(f"[info] descriptions trouvees : {found}/{len(target_ids)}")
    if missing:
        print(f"[info] modeles sans description : {', '.join(missing)}")

    args.out.parent.mkdir(parents=True, exist_ok=True)
    snapshot = {
        "source": "openrouter",
        "api_url": API_URL,
        "fetched_at_utc": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
        "target_count": len(target_ids),
        "found_count": found,
        "descriptions": descriptions,
    }
    args.out.write_text(
        json.dumps(snapshot, indent=1, ensure_ascii=False) + "\n", encoding="utf-8"
    )
    print(f"[done] {found} descriptions -> {args.out}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())