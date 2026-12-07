#!/usr/bin/env python3
"""fetch_benchmarks.py -- Scores de benchmarks complementaires pour chaque modele suivi.

Pour chaque entree de data/benchmarks.json (champ benchleader_slug), recupere la page
modele BenchLeader et parse ses tableaux de scores (une ligne par benchmark, une
colonne par reglage d'effort, une colonne Source). On ne garde qu'une liste curatee
de benchmarks (BENCHMARKS ci-dessous) et, pour chacun, le meilleur score publie
avec le reglage correspondant (meme convention que data/benchmarks.json).

Les trois metriques curatees a la main (aa_intelligence, frontiercode2,
gpqa_diamond) restent dans data/benchmarks.json et ne sont pas touchees ici.

Sortie : data/benchmarks_extra.json
    { "_meta": {..., "benchmarks": [defs]},
      "by_model": { "<openrouter_id>": { "slug", "fetched_at", "scores": {key: {...}} } } }

Resiste aux pages absentes / bloquees : l'entree du tour precedent est conservee
si le fetch echoue ou si aucun tableau n'est parse. Aucune cle requise.

Usage :
    python3 scripts/fetch_benchmarks.py
    python3 scripts/fetch_benchmarks.py --html page.html   # teste le parseur sur un fichier
"""

import html as htmllib
import json
import re
import sys
import time
import urllib.request
from pathlib import Path

BASE_URL = "https://www.benchleader.com/models/{slug}"
ROOT = Path(__file__).resolve().parent.parent
BENCH_FILE = ROOT / "data" / "benchmarks.json"
OUT_FILE = ROOT / "data" / "benchmarks_extra.json"
USER_AGENT = "IA_Models/0.1 (github pages data pipeline)"

# key, libelle affiche, categorie, motif du nom de ligne BenchLeader, editeur
BENCHMARKS = [
    ("livebench", "LiveBench", "Global", r"LiveBench [\d.]+", "LiveBench"),
    ("hle", "Humanity's Last Exam", "Raisonnement", r"Humanity's Last Exam \(AA\)", "Artificial Analysis"),
    ("arc_agi_2", "ARC-AGI-2", "Raisonnement", r"ARC-AGI-2", "ARC Prize"),
    ("critpt", "CritPt (physique)", "Raisonnement", r"CritPt", "Artificial Analysis"),
    ("scicode", "SciCode", "Code", r"SciCode", "SciCode via Epoch AI"),
    ("terminal_bench", "Terminal-Bench", "Agents", r"Terminal-Bench [\d.]+ \(AA\)", "Artificial Analysis"),
    ("livebench_agentic", "LiveBench Long Agentic", "Agents", r"LiveBench Long Agentic", "LiveBench"),
    ("aa_omniscience", "AA-Omniscience", "Connaissances", r"AA-Omniscience v[\d.]+", "Artificial Analysis"),
    ("simpleqa", "SimpleQA Verified", "Connaissances", r"SimpleQA Verified", "Epoch AI"),
    ("aa_lcr", "AA-LCR (contexte long)", "Contexte long", r"AA-LCR v[\d.]+", "Artificial Analysis"),
    ("multichallenge", "MultiChallenge", "Consignes", r"MultiChallenge", "Scale AI"),
    ("frontiermath", "FrontierMath T1-3", "Maths", r"FrontierMath Tiers 1.3", "Epoch AI"),
    ("otis_aime", "OTIS Mock AIME", "Maths", r"OTIS Mock AIME", "Epoch AI"),
    ("arena_text", "Arena Text (Elo)", "Préférence humaine", r"Arena Text", "LMArena"),
]
PATTERNS = [(key, re.compile(pat, re.I)) for key, _l, _c, pat, _s in BENCHMARKS]

ANNOTATIONS = re.compile(r"\s*(not in index|effort not stated)\s*", re.I)
TABLE = re.compile(r"<table\b.*?</table>", re.S | re.I)
ROW = re.compile(r"<tr\b[^>]*>(.*?)</tr>", re.S | re.I)
CELL = re.compile(r"<t([hd])\b[^>]*>(.*?)</t[hd]>", re.S | re.I)
LINK = re.compile(r"<a\b[^>]*>(.*?)</a>", re.S | re.I)
SCORE = re.compile(r"(-?\d[\d,]*(?:\.\d+)?)\s*(%?)")


def fetch_html(slug: str, retries: int = 2, timeout: int = 30) -> str | None:
    url = BASE_URL.format(slug=slug)
    for attempt in range(1, retries + 1):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
            with urllib.request.urlopen(req, timeout=timeout) as resp:
                return resp.read().decode("utf-8", "replace")
        except Exception as exc:  # noqa: BLE001 -- reseau, tolerer et continuer
            print(f"[warn] {slug}: tentative {attempt} echouee: {exc}", flush=True)
            if attempt < retries:
                time.sleep(1.5 * attempt)
    return None


def text(fragment: str) -> str:
    t = htmllib.unescape(re.sub(r"<[^>]+>", " ", fragment))
    t = t.replace("’", "'").replace("–", "-").replace("‑", "-")
    return re.sub(r"\s+", " ", t).strip()


def match_key(name_cell: str) -> tuple[str, str] | None:
    """Retourne (key, nom affiche par BenchLeader) si la ligne est un benchmark suivi."""
    candidates = []
    link = LINK.search(name_cell)
    if link:
        candidates.append(text(link.group(1)))
    candidates.append(ANNOTATIONS.sub(" ", text(name_cell)).strip())
    for cand in candidates:
        for key, pat in PATTERNS:
            if pat.fullmatch(cand):
                return key, cand
    return None


def parse_score(cell: str) -> tuple[float, str] | None:
    t = text(cell)
    if not t or t in {"-", "--"}:
        return None
    t = t.split("#", 1)[0]  # "88.8% #20" -> rang ignore
    m = SCORE.search(t)
    if not m:
        return None
    return float(m.group(1).replace(",", "")), m.group(2)


def parse_benchmarks(page: str) -> dict:
    """Parse tous les tableaux 'benchmark x effort x Source' de la page modele."""
    out: dict = {}
    for table in TABLE.findall(page):
        rows = ROW.findall(table)
        if not rows:
            continue
        header = [text(c) for kind, c in CELL.findall(rows[0]) if kind.lower() == "h"]
        lower = [h.lower() for h in header]
        if "source" not in lower or len(header) < 3:
            continue
        i_src = lower.index("source")
        settings = header[1:i_src]
        for tr in rows[1:]:
            cells = [c for _k, c in CELL.findall(tr)]
            if len(cells) <= i_src:
                continue
            hit = match_key(cells[0])
            if not hit:
                continue
            key, shown = hit
            best = None
            for setting, cell in zip(settings, cells[1:i_src]):
                sc = parse_score(cell)
                if sc and (best is None or sc[0] > best["value"]):
                    best = {"value": sc[0], "unit": sc[1], "setting": None if setting.lower() in ("", "not stated") else setting}
            if best is None:
                continue
            best["name"] = shown
            best["source"] = text(cells[i_src]) or None
            prev = out.get(key)
            if prev is None or best["value"] > prev["value"]:
                out[key] = best
    return out


def load_json(path: Path) -> dict | None:
    if not path.exists():
        return None
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except Exception as exc:  # noqa: BLE001
        print(f"[warn] {path} illisible, repart de zero: {exc}", flush=True)
        return None


def main() -> int:
    if len(sys.argv) == 3 and sys.argv[1] == "--html":
        print(json.dumps(parse_benchmarks(Path(sys.argv[2]).read_text(encoding="utf-8")), indent=1, ensure_ascii=False))
        return 0

    bench = json.loads(BENCH_FILE.read_text(encoding="utf-8"))
    previous = load_json(OUT_FILE) or {"_meta": {}, "by_model": {}}
    by_model = previous.get("by_model", {})

    n_ok = n_fail = 0
    for entry in bench["models"]:
        or_id = entry["openrouter_id"]
        slug = entry.get("benchleader_slug")
        if not slug:
            print(f"[skip] {or_id}: pas de benchleader_slug", flush=True)
            continue
        page = fetch_html(slug)
        scores = parse_benchmarks(page) if page else {}
        if not scores:
            # page absente ou format change : on garde le tour precedent
            print(f"[fail] {or_id} ({slug}): aucun score parse, entree precedente conservee", flush=True)
            n_fail += 1
            continue
        by_model[or_id] = {
            "slug": slug,
            "fetched_at": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
            "scores": dict(sorted(scores.items())),
        }
        n_ok += 1

    known = {m["openrouter_id"] for m in bench["models"]}
    by_model = {k: v for k, v in by_model.items() if k in known}

    out = {
        "_meta": {
            "updated": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
            "source": "BenchLeader pages modeles, tableaux de scores par benchmark et reglage d'effort",
            "note": (
                "Meilleur score publie par benchmark, reglage note. Elo pour Arena, % sinon "
                "(AA-Omniscience : indice -100..100). Un fetch echoue garde l'entree precedente."
            ),
            "benchmarks": [
                {"key": k, "label": l, "category": c, "publisher": s}
                for k, l, c, _p, s in BENCHMARKS
            ],
        },
        "by_model": dict(sorted(by_model.items())),
    }
    OUT_FILE.write_text(json.dumps(out, indent=1, ensure_ascii=False) + "\n", encoding="utf-8")
    n_scores = sum(len(v.get("scores", {})) for v in by_model.values())
    print(f"[done] {n_ok} pages ok, {n_fail} echecs -> {OUT_FILE} ({len(by_model)} modeles, {n_scores} scores)")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
