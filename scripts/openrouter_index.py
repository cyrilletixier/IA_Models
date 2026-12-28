#!/usr/bin/env python3
"""openrouter_index.py -- Index committé des modèles OpenRouter, lisible sans réseau.

Lit le snapshot brut data/raw/openrouter_models.json (scripts/fetch_pricing.py)
et écrit data/openrouter_index.json : tous les modèles avec prix, contexte,
date de création (created_date) et drapeau `recent` (créé dans la fenêtre).

Pourquoi : la routine hebdomadaire ne peut pas lire la liste OpenRouter en
entier (WebFetch tronque vers 100k caractères). Cet index est versionné, petit
(sans descriptions) et complet : la routine le lit depuis le dépôt.

La fenêtre se calcule à partir de `fetched_at_utc` du snapshot, et non de
l'horloge : un même snapshot donne toujours le même index (reprocessable).

Usage :
    python3 scripts/openrouter_index.py                  # écrit data/openrouter_index.json
    python3 scripts/openrouter_index.py --candidates     # modèles récents absents de benchmarks.json
"""

import argparse
import json
import sys
from datetime import datetime, timedelta, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DEFAULT_RAW = ROOT / "data" / "raw" / "openrouter_models.json"
DEFAULT_OUT = ROOT / "data" / "openrouter_index.json"
DEFAULT_BENCH = ROOT / "data" / "benchmarks.json"
WINDOW_DAYS = 60


def parse_fetched_at(value: str) -> datetime:
    return datetime.strptime(value, "%Y-%m-%dT%H:%M:%SZ").replace(tzinfo=timezone.utc)


def created_date(ts) -> str | None:
    if not ts:
        return None
    return datetime.fromtimestamp(int(ts), tz=timezone.utc).date().isoformat()


def build(raw_path: Path, out_path: Path) -> int:
    snapshot = json.loads(raw_path.read_text(encoding="utf-8"))
    fetched = parse_fetched_at(snapshot["fetched_at_utc"])
    cutoff = (fetched - timedelta(days=WINDOW_DAYS)).date().isoformat()

    models = []
    for m in snapshot.get("models", []):
        cdate = created_date(m.get("created"))
        pricing = m.get("pricing") or {}
        models.append(
            {
                "id": m["id"],
                "name": m.get("name"),
                "created_date": cdate,
                "recent": bool(cdate and cdate >= cutoff),
                "context_length": m.get("context_length"),
                "pricing": {
                    "prompt": float(pricing.get("prompt", 0) or 0),
                    "completion": float(pricing.get("completion", 0) or 0),
                },
                "open_weights": bool(m.get("open_weights")),
            }
        )
    # Plus récents d'abord, puis id : sortie stable d'un run à l'autre.
    models.sort(key=lambda m: (m["created_date"] or "", m["id"]), reverse=True)

    index = {
        "_meta": {
            "source": "openrouter",
            "api_url": snapshot.get("api_url"),
            "fetched_at_utc": snapshot["fetched_at_utc"],
            "window_days": WINDOW_DAYS,
            "cutoff_date": cutoff,
            "model_count": len(models),
            "recent_count": sum(1 for m in models if m["recent"]),
            "note": "Prix en $/token, tels qu'affichés par OpenRouter. Généré par scripts/openrouter_index.py.",
        },
        "models": models,
    }
    out_path.parent.mkdir(parents=True, exist_ok=True)
    out_path.write_text(
        json.dumps(index, indent=1, ensure_ascii=False) + "\n", encoding="utf-8"
    )
    print(
        f"[done] {len(models)} modèles, {index['_meta']['recent_count']} récents "
        f"(depuis {cutoff}) -> {out_path}"
    )
    return 0


def candidates(index_path: Path, bench_path: Path) -> int:
    index = json.loads(index_path.read_text(encoding="utf-8"))
    bench_ids = {m["openrouter_id"] for m in json.loads(bench_path.read_text(encoding="utf-8"))["models"]}
    recent = [m for m in index["models"] if m["recent"] and m["id"] not in bench_ids]
    print(
        f"Snapshot OpenRouter du {index['_meta']['fetched_at_utc']} : "
        f"{len(recent)} modèles récents (depuis {index['_meta']['cutoff_date']}) absents de benchmarks.json"
    )
    for m in recent:
        p = m["pricing"]
        ow = " [open]" if m["open_weights"] else ""
        print(
            f"  - {m['id']} | {m['name']} | créé {m['created_date']} | "
            f"ctx={m['context_length']} | ${p['prompt']:.9f}/${p['completion']:.9f}{ow}"
        )
    return 0


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--raw", type=Path, default=DEFAULT_RAW, help="snapshot brut (fetch_pricing.py)")
    parser.add_argument("--out", type=Path, default=DEFAULT_OUT, help="index de sortie")
    parser.add_argument("--benchmarks", type=Path, default=DEFAULT_BENCH, help="benchmarks.json")
    parser.add_argument("--candidates", action="store_true", help="lister les modèles récents non suivis")
    args = parser.parse_args()

    if args.candidates:
        return candidates(args.out, args.benchmarks)
    return build(args.raw, args.out)


if __name__ == "__main__":
    sys.exit(main())
