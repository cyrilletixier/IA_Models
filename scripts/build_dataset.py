#!/usr/bin/env python3
"""build_dataset.py -- Fusion benchmarks + prix et calcul des indices.

Entrées :
    data/benchmarks.json          benchmarks curatés (id OpenRouter + scores sourcés)
    data/raw/openrouter_models.json  snapshot prix/contexte (scripts/fetch_pricing.py)
    data/benchmarks_extra.json    benchmarks complementaires (scripts/fetch_benchmarks.py)
    data/eci.json                 Epoch Capabilities Index (scripts/fetch_eci.py), optionnel

Sortie :
    data/models.json             dataset consommé par le site statique

Indices calculés :
    price_in_out      $ / 1M tokens input et output
    price_blended     (3*in + out) / 4   -- mélange 75/25 standard

Auto-hebergement (modeles open_weights avec params_total_b connus) :
    vram_<q>_gb   pour chaque quantisation (Q2, Q3, Q4, Q5, Q6, Q8, FP16) :
                  total_b * bytes_per_param + overhead_gb,
                  table dans data/hardware.json _meta.quant
    Poids seuls, KV cache et overhead moteur NON inclus. MoE : la totalite
    des poids reside en VRAM, seuls les parametres actifs comptent au compute.

Le site affiche :
    idx_code      FrontierCode 2.0 (%)
    idx_analyse   GPQA Diamond (%)
    idx_global    AA Intelligence Index (0-100)

Catalogue OpenRouter complet : tout modèle du snapshot absent de benchmarks.json
est ajouté (curated = false, sans scores ni VRAM). Exclus : identifiants se
terminant par :batch, :free ou :tee, et préfixés par ~ (alias de routage).
Le laboratoire est déduit du préfixe de l'identifiant (anthropic/, openai/…) ;
la correspondance préfixe -> laboratoire vient de benchmarks.json.

Usage :
    python3 scripts/build_dataset.py
"""

import json
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
BENCH_FILE = ROOT / "data" / "benchmarks.json"
PRICING_FILE = ROOT / "data" / "raw" / "openrouter_models.json"
EXTRA_FILE = ROOT / "data" / "benchmarks_extra.json"
ECI_FILE = ROOT / "data" / "eci.json"
PROVIDERS_FILE = ROOT / "data" / "providers.json"
HARDWARE_FILE = ROOT / "data" / "hardware.json"
OUT_FILE = ROOT / "data" / "models.json"

LAB_COLORS = {
    "Anthropic": "#d97757",
    "OpenAI": "#74aa9c",
    "Google": "#5b9bd5",
    "Mistral AI": "#ff7000",
    "DeepSeek": "#4d6bfe",
    "Moonshot AI": "#a32cdf",
    "Alibaba": "#e6a23c",
    "SpaceXAI": "#9aa0a6",
    "IBM": "#4076d4",
    "Cohere": "#b18cff",
    "Xiaomi": "#ff6900",
    "inclusionAI": "#5fc9a2",
    "StepFun": "#4dabf7",
    "Z.ai": "#3fc1ff",
    "NVIDIA": "#76b900",
    "Thinking Machines": "#f472b6",
    "Meta": "#0866ff",
    "Liquid AI": "#21d0c0",
    "MiniMax": "#f23f5d",
    "Amazon": "#ff9900",
    "Tencent": "#1f6fff",
    "Baidu": "#2932e1",
}
DEFAULT_LAB_COLOR = "#7aa2f7"
QUANT_TABLE: dict = {}


def load_json(path: Path) -> dict:
    if not path.exists():
        raise SystemExit(f"[erreur] fichier manquant : {path}")
    return json.loads(path.read_text(encoding="utf-8"))


def merge_model(bench_entry: dict, price_map: dict) -> dict:
    or_id = bench_entry["openrouter_id"]
    price_info = price_map.get(or_id)
    benchmarks = bench_entry.get("benchmarks") or {}

    def metric(name: str):
        m = benchmarks.get(name)
        return m if (m and m.get("value") is not None) else None

    aa = metric("aa_intelligence")
    fc = metric("frontiercode2")
    gpqa = metric("gpqa_diamond")

    # Description : priorité à la description manuelle dans benchmarks.json,
    # sinon on prend celle d'OpenRouter si disponible.
    manual_desc = bench_entry.get("description", "").strip()
    api_desc = (price_info or {}).get("description", "").strip()
    description = manual_desc or api_desc

    model = {
        "id": or_id,
        "name": bench_entry.get("name") or (price_info or {}).get("name") or or_id,
        "lab": bench_entry.get("lab", "?"),
        "lab_color": LAB_COLORS.get(bench_entry.get("lab", ""), DEFAULT_LAB_COLOR),
        "open_weights": bool(bench_entry.get("open_weights")),
        "params_total_b": bench_entry.get("params_total_b"),
        "params_active_b": bench_entry.get("params_active_b"),
        "context_tokens": (price_info or {}).get("context_length"),
        "released_at": None,
        "freshness": None,
        "description": description,
        "benchmarks": {"aa_intelligence": aa, "frontiercode2": fc, "gpqa_diamond": gpqa},
        "pricing": None,
        "self_host": None,
    }

    model["curated"] = bench_entry.get("curated", True)

    params_total = model["params_total_b"]
    if model["open_weights"] and params_total:
        # poids seuls ; MoE = la totalite des poids reside en VRAM, KV cache non inclus
        # table de quantisations : data/hardware.json -> _meta.quant (source unique,
        # partagee avec la page hardware pour les tok/s)
        model["self_host"] = {
            f"vram_{key}_gb": round(
                params_total * qdef["bytes_per_param"] + qdef["overhead_gb"], 1
            )
            for key, qdef in QUANT_TABLE.items()
        }

    created = (price_info or {}).get("created")
    if created:
        from datetime import date, datetime, timezone
        rel = datetime.fromtimestamp(created, tz=timezone.utc).date()
        model["released_at"] = rel.isoformat()
        today = date.today()
        months = (today - rel).days / 30.44
        if months < 2:      score = 5
        elif months < 5:    score = 4
        elif months < 12:   score = 3
        elif months < 24:   score = 2
        else:               score = 1
        model["freshness"] = {"score": score, "age_months": round(months, 1)}

    if price_info:
        price_in = price_info["pricing"]["prompt"] * 1_000_000
        price_out = price_info["pricing"]["completion"] * 1_000_000
        blended = (3 * price_in + price_out) / 4
        model["pricing"] = {
            "in_per_m": round(price_in, 6),
            "out_per_m": round(price_out, 6),
            "blended_per_m": round(blended, 6),
        }

    return model


def merge_providers(model: dict, providers_by_model: dict) -> None:
    """Attache les offres par fournisseur (BenchLeader) au modele, prix melange calcule."""
    entry = providers_by_model.get(model["id"])
    offers = entry.get("providers", []) if entry else []
    out = []
    for o in offers:
        row = dict(o)
        if row.get("in_per_m") is not None and row.get("out_per_m") is not None:
            row["blended_per_m"] = round((3 * row["in_per_m"] + row["out_per_m"]) / 4, 6)
        else:
            row["blended_per_m"] = None
        out.append(row)
    out.sort(key=lambda r: (r.get("blended_per_m") is None, r.get("blended_per_m") or 0))
    model["providers"] = out


def merge_eci(model: dict, eci_by_model: dict) -> None:
    """Ajoute l'ECI (Epoch Capabilities Index) : echelle relative, pas un pourcentage."""
    entry = eci_by_model.get(model["id"])
    model["eci"] = (
        {"value": entry["eci"], "ci_low": entry.get("ci_low"), "ci_high": entry.get("ci_high")}
        if entry else None
    )


EXCLUDED_SUFFIXES = (":batch", ":free", ":tee")
EXCLUDED_PREFIXES = (
    "~",           # alias de routage OpenRouter (ex. ~anthropic/…), pas des modèles
    "openrouter/",  # endpoints de routage (openrouter/auto…), pas des modèles
)
DESCRIPTIONS_FR_FILE = ROOT / "data" / "descriptions_fr.json"


def is_excluded_variant(model_id: str) -> bool:
    return model_id.endswith(EXCLUDED_SUFFIXES) or model_id.startswith(EXCLUDED_PREFIXES)


def load_descriptions_fr() -> dict:
    """Traductions françaises des descriptions OpenRouter hors curation (id -> texte)."""
    if not DESCRIPTIONS_FR_FILE.exists():
        return {}
    return json.loads(DESCRIPTIONS_FR_FILE.read_text(encoding="utf-8")).get("by_model", {})


# Préfixes OpenRouter qui ne sont pas le nom du laboratoire tel qu'affiché ailleurs.
PREFIX_LAB_ALIASES = {
    "meta-llama": "Meta",
    "x-ai": "SpaceXAI",
    "moonshotai": "Moonshot AI",
    "mistralai": "Mistral AI",
    "z-ai": "Z.ai",
    "qwen": "Alibaba",
    "bytedance-seed": "ByteDance",
    "bytedance": "ByteDance",
    "inclusionai": "inclusionAI",
}


def lab_by_prefix(bench_models: list) -> dict:
    """Préfixe OpenRouter (anthropic, openai…) -> laboratoire, d'après benchmarks.json puis alias."""
    mapping = dict(PREFIX_LAB_ALIASES)
    for e in bench_models:
        prefix = e["openrouter_id"].split("/", 1)[0]
        if e.get("lab"):
            mapping.setdefault(prefix, e["lab"])
    return mapping


def openrouter_only_entries(bench_models: list, price_map: dict) -> list:
    """Entrées synthétiques (même forme que benchmarks.json) pour les modèles OpenRouter non curatés."""
    curated_ids = {e["openrouter_id"] for e in bench_models}
    labs = lab_by_prefix(bench_models)
    entries = []
    for or_id, info in price_map.items():
        if or_id in curated_ids or is_excluded_variant(or_id):
            continue
        prefix = or_id.split("/", 1)[0]
        entries.append({
            "openrouter_id": or_id,
            "name": info.get("name") or or_id,
            "lab": labs.get(prefix, prefix),
            "open_weights": bool(info.get("open_weights")),
            "params_total_b": None,
            "params_active_b": None,
            "description": "",
            "benchmarks": {},
            "curated": False,
        })
    return entries


CURATED_KEYS = ("aa_intelligence", "frontiercode2", "gpqa_diamond")


def merge_extra_benchmarks(model: dict, extra_by_model: dict) -> None:
    """Ajoute les benchmarks complementaires (scripts/fetch_benchmarks.py).

    Les trois metriques curatees de benchmarks.json restent prioritaires.
    """
    entry = extra_by_model.get(model["id"]) or {}
    for key, score in (entry.get("scores") or {}).items():
        if key in CURATED_KEYS or not score or score.get("value") is None:
            continue
        model["benchmarks"][key] = score


def load_quant_table() -> dict:
    hw = load_json(HARDWARE_FILE) if HARDWARE_FILE.exists() else {}
    quant = (hw.get("_meta") or {}).get("quant") or {}
    table = {k: v for k, v in quant.items() if k != "order"}
    if not table:
        raise SystemExit("[erreur] data/hardware.json sans _meta.quant : table de quantisations absente")
    return table


def check_unique_ids(bench_models: list) -> None:
    """Refuse les identifiants curatés en double : sinon le modèle apparaît deux fois dans le site."""
    seen: set = set()
    dups = sorted({e["openrouter_id"] for e in bench_models
                   if e["openrouter_id"] in seen or seen.add(e["openrouter_id"])})
    if dups:
        raise SystemExit(
            "[erreur] data/benchmarks.json : identifiants en double (une seule entrée par modèle) : "
            + ", ".join(dups)
        )


def main() -> int:
    global QUANT_TABLE
    QUANT_TABLE = load_quant_table()
    bench = load_json(BENCH_FILE)
    check_unique_ids(bench["models"])
    pricing_snapshot = load_json(PRICING_FILE)
    providers_snapshot = load_json(PROVIDERS_FILE) if PROVIDERS_FILE.exists() else None
    hardware_snapshot = load_json(HARDWARE_FILE) if HARDWARE_FILE.exists() else None
    price_map = {m["id"]: m for m in pricing_snapshot["models"]}
    providers_by_model = (providers_snapshot or {}).get("by_model", {})
    extra_snapshot = load_json(EXTRA_FILE) if EXTRA_FILE.exists() else {}
    extra_by_model = extra_snapshot.get("by_model", {})
    eci_snapshot = load_json(ECI_FILE) if ECI_FILE.exists() else {}
    eci_by_model = eci_snapshot.get("by_model", {})

    extra_or_entries = openrouter_only_entries(bench["models"], price_map)
    fr_by_id = load_descriptions_fr()
    for e in extra_or_entries:
        e["description"] = fr_by_id.get(e["openrouter_id"], "")
    models = [merge_model(e, price_map) for e in bench["models"] + extra_or_entries]
    for m in models:
        merge_providers(m, providers_by_model)
        merge_extra_benchmarks(m, extra_by_model)
        merge_eci(m, eci_by_model)

    dataset = {
        "_meta": {
            "generated_at_utc": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
            "pricing_fetched_at_utc": pricing_snapshot.get("fetched_at_utc"),
            "benchmarks_updated": bench["_meta"].get("updated"),
            "providers_fetched_at_utc": (providers_snapshot or {}).get("_meta", {}).get("updated"),
            "providers_source": (providers_snapshot or {}).get("_meta", {}).get("source"),
            "hardware": (hardware_snapshot or {}).get("_meta", {}),
            "sources": dict(bench["_meta"].get("sources", {})),
            "openrouter_catalogue": {
                "curated_count": len(bench["models"]),
                "openrouter_only_count": len(extra_or_entries),
                "excluded_suffixes": list(EXCLUDED_SUFFIXES),
                "excluded_prefixes": list(EXCLUDED_PREFIXES),
                "translated_count": sum(1 for e in extra_or_entries if e["description"]),
            },
            "extra_benchmarks": (extra_snapshot.get("_meta") or {}).get("benchmarks", []),
            "extra_benchmarks_fetched_at_utc": (extra_snapshot.get("_meta") or {}).get("updated"),
            "eci": {
                "source": (eci_snapshot.get("_meta") or {}).get("source"),
                "updated": (eci_snapshot.get("_meta") or {}).get("updated"),
                "scale_note": (eci_snapshot.get("_meta") or {}).get("scale_note"),
            },
            "formula": {
                "blended_per_m": "(3*price_in + price_out)/4, $/1M tokens",
            "provider_blended": "meme formule appliquee aux prix propres de chaque fournisseur",
                "freshness": "score 1-5 : 5 < 2 mois, 4 < 5 mois, 3 < 1 an, 2 < 2 ans, 1 plus vieux",
                "self_host_vram": "vram = total_b * bytes_per_param + overhead_gb par quantisation (Q2..FP16), table dans data/hardware.json _meta.quant (GB, poids seuls, KV cache non inclus)",
            },
        },
        "models": models,
    }

    if hardware_snapshot:
        dataset["hardware"] = hardware_snapshot["hardware"]

    OUT_FILE.write_text(
        json.dumps(dataset, indent=1, ensure_ascii=False) + "\n", encoding="utf-8"
    )

    n_priced = sum(1 for m in models if m["pricing"])
    n_benched = sum(1 for m in models if m["benchmarks"]["aa_intelligence"])
    n_open = sum(1 for m in models if m["open_weights"])
    n_hostable = sum(1 for m in models if m["self_host"])
    n_offers = sum(len(m["providers"]) for m in models)
    n_multi = sum(1 for m in models if len(m["providers"]) > 1)
    print(f"[done] {len(models)} modeles ({len(extra_or_entries)} hors curation), {n_priced} prix OpenRouter, "
          f"{n_benched} avec indice global, {n_open} open weights, "
          f"{n_hostable} avec VRAM calculee, {n_offers} offres fournisseurs "
          f"({n_multi} modeles multi-offres) -> {OUT_FILE}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())