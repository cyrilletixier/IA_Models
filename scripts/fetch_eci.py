#!/usr/bin/env python3
"""fetch_eci.py -- Epoch Capabilities Index (ECI) pour chaque modele suivi.

Entree : un CSV de scores ECI au format de sortie de eci-public
(https://github.com/epoch-research/eci-public, scripts/fit_eci.py, eci_df) :
    colonnes Model, eci, eci_ci_low, eci_ci_high

Source possible B : un snapshot eci-live (data/eci-source/*.json, copie brute de
soffits/eci-live, branche data, dossier snapshots/ : fit eci-public sur le benchmark_data.zip
d'Epoch, sha256 de l'entrée enregistré). Option --snapshot. Pour chaque groupe de modèles, on
prend le variant non « pro » au score ECI le plus élevé.

Source de l'URL : variable d'environnement ECI_CSV_URL (dans le workflow,
variable de depot `vars.ECI_CSV_URL`), ou --url, ou --input (fichier local).
Sans URL ni fichier, le script ne fait rien et garde data/eci.json tel quel.
En cas d'echec de telechargement, l'entree precedente est conservee.

Correspondance modele -> nom Epoch :
    1. data/eci_mapping.json : { "<openrouter_id>": "<nom exact dans le CSV>" } (curatee, versionnee)
    2. sinon, egalite du nom normalise (minuscules, alphanumerique seul) avec le nom de benchmarks.json

Sortie : data/eci.json
    { "_meta": {...}, "by_model": { "<openrouter_id>": {"model", "eci", "ci_low", "ci_high"} } }

L'ECI est une echelle relative ancree (Claude 3.5 Sonnet = 130, GPT-5 = 150),
recalculee a chaque mise a jour : ne pas la lire comme un pourcentage.

Usage :
    python3 scripts/fetch_eci.py --input chemin/eci.csv
    ECI_CSV_URL=https://... python3 scripts/fetch_eci.py
"""

import argparse
import csv
import io
import json
import os
import re
import sys
import time
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
BENCH_FILE = ROOT / "data" / "benchmarks.json"
MAPPING_FILE = ROOT / "data" / "eci_mapping.json"
OUT_FILE = ROOT / "data" / "eci.json"
USER_AGENT = "IA_Models/0.1 (github pages data pipeline)"

# colonnes du CSV eci-public (eci_df) ; ne pas renommer sans verifier le CSV
COL_MODEL = "Model"
COL_ECI = "eci"
COL_LOW = "eci_ci_low"
COL_HIGH = "eci_ci_high"
SCALE_NOTE = "Echelle relative ancree (Claude 3.5 Sonnet = 130, GPT-5 = 150) ; recalculee a chaque mise a jour."


def norm(name: str) -> str:
    return re.sub(r"[^a-z0-9]", "", name.lower())


def snapshot_rows(path: Path) -> tuple[list[dict], dict]:
    """Une ligne par groupe de modèles : variant non « pro » au score ECI le plus élevé."""
    snap = json.loads(path.read_text(encoding="utf-8"))
    best: dict = {}
    for m in snap["models"]:
        if m.get("pro") or m.get("eci") is None:
            continue
        g = m["group"]
        if g not in best or m["eci"] > best[g]["eci"]:
            best[g] = m
    rows = [
        {COL_MODEL: g, COL_ECI: str(m["eci"]), COL_LOW: str(m["ci_low"]), COL_HIGH: str(m["ci_high"]),
         "variant": m["version"]}
        for g, m in best.items()
    ]
    meta = {"snapshot_id": snap.get("id"), "input_sha256": snap["input"]["sha256"],
            "fetched_at": snap["input"]["fetched_at"], "eci_public_commit": snap["fit"]["eci_public_commit"]}
    return rows, meta


def read_csv_text(text: str) -> list[dict]:
    reader = csv.DictReader(io.StringIO(text))
    missing = [c for c in (COL_MODEL, COL_ECI) if c not in (reader.fieldnames or [])]
    if missing:
        raise SystemExit(f"[erreur] colonnes absentes du CSV ECI : {missing} (trouvees : {reader.fieldnames})")
    return list(reader)


def download(url: str, timeout: int = 60) -> str | None:
    for attempt in range(1, 3):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
            with urllib.request.urlopen(req, timeout=timeout) as resp:
                return resp.read().decode("utf-8", "replace")
        except Exception as exc:  # noqa: BLE001 -- reseau, tolerer et continuer
            print(f"[warn] ECI tentative {attempt} echouee: {exc}", flush=True)
            if attempt < 2:
                time.sleep(2)
    return None


def to_float(value: str | None) -> float | None:
    try:
        return round(float(value), 2) if value not in (None, "") else None
    except ValueError:
        return None


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--input", help="CSV local (sortie eci-public)")
    ap.add_argument("--url", help="URL du CSV (defaut : variable ECI_CSV_URL)")
    ap.add_argument("--snapshot", help="snapshot eci-live versionné (data/eci-source/*.json)")
    args = ap.parse_args()

    snap_meta = None
    if args.snapshot:
        rows, snap_meta = snapshot_rows(Path(args.snapshot))
    elif args.input:
        text = Path(args.input).read_text(encoding="utf-8")
    else:
        url = args.url or os.environ.get("ECI_CSV_URL", "").strip()
        if not url:
            print("[skip] ni --input ni ECI_CSV_URL : data/eci.json inchange")
            return 0
        text = download(url)
        if text is None:
            print("[warn] telechargement ECI echoue : entree precedente conservee")
            return 0
        rows = read_csv_text(text)
    by_name = {norm(r[COL_MODEL]): r for r in rows if r.get(COL_MODEL)}
    by_exact = {r[COL_MODEL]: r for r in rows if r.get(COL_MODEL)}

    mapping = json.loads(MAPPING_FILE.read_text(encoding="utf-8")) if MAPPING_FILE.exists() else {}
    bench = json.loads(BENCH_FILE.read_text(encoding="utf-8"))

    by_model: dict = {}
    unmatched: list[str] = []
    for m in bench["models"]:
        or_id = m["openrouter_id"]
        row = None
        if or_id in mapping:
            row = by_exact.get(mapping[or_id])
        if row is None:
            row = by_name.get(norm(m.get("name") or ""))
        if row is None or to_float(row.get(COL_ECI)) is None:
            unmatched.append(or_id)
            continue
        by_model[or_id] = {
            "model": row[COL_MODEL],
            "eci": to_float(row[COL_ECI]),
            "ci_low": to_float(row.get(COL_LOW)),
            "ci_high": to_float(row.get(COL_HIGH)),
        }

    out = {
        "_meta": {
            "source": (
                "Epoch AI, Epoch Capabilities Index (CC BY 4.0), recalcul par soffits/eci-live "
                "avec eci-public (non officiel, snapshot versionné dans data/eci-source/)"
                if snap_meta else "Epoch AI, Epoch Capabilities Index (eci-public, fit_eci.py)"
            ),
            "updated": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
            "scale_note": SCALE_NOTE,
            "matched": len(by_model),
            "unmatched": len(unmatched),
            "unmatched_ids": unmatched,
            "snapshot": snap_meta,
        },
        "by_model": by_model,
    }
    OUT_FILE.write_text(json.dumps(out, indent=1, ensure_ascii=False) + "\n", encoding="utf-8")
    print(f"[done] ECI : {len(by_model)} modeles apparies, {len(unmatched)} sans ECI -> {OUT_FILE}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
