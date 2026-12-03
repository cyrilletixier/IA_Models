#!/usr/bin/env python3
"""
Génère des descriptions en français pour tous les modèles dans benchmarks.json
à partir des données de benchmark, métadonnées du modèle et connaissances générales.

Usage :
    python3 scripts/generate_descriptions.py --dry-run    # défaut, affiche sans écrire
    python3 scripts/generate_descriptions.py --write      # écrit dans benchmarks.json
"""

import argparse
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
BENCH_FILE = ROOT / "data" / "benchmarks.json"
MODELS_FILE = ROOT / "data" / "models.json"


def load_json(path: Path) -> dict:
    if not path.exists():
        raise SystemExit(f"[erreur] fichier manquant : {path}")
    return json.loads(path.read_text(encoding="utf-8"))


def save_json(path: Path, data: dict) -> None:
    path.write_text(json.dumps(data, indent=1, ensure_ascii=False) + "\n", encoding="utf-8")


def elide_de(word: str) -> str:
    """Retourne 'd'' si le mot suivant commence par une voyelle, sinon 'de '."""
    if not word:
        return "de "
    first = word[0].lower()
    if first in "aeiouyàâäéèêëïîôöùûüÿ":
        return "d'"
    return "de "


def get_positioning(model: dict, aa_value: float | None, index: int) -> str:
    """
    Détermine le positionnement : 'haut de gamme', 'milieu de gamme', 'entrée de gamme'.
    Basé sur la taille du modèle (params_total_b) et l'index dans la liste (proxy popularité/ordre).
    """
    params_total = model.get("params_total_b")
    open_weights = model.get("open_weights", False)

    # Modèles fermés (flagship) -> haut de gamme si AA >= 55
    if not open_weights:
        if aa_value is not None and aa_value >= 55:
            return "haut de gamme"
        return "milieu de gamme"

    # Modèles ouverts : selon taille et index
    if params_total is not None:
        if params_total >= 100:
            return "haut de gamme"
        if params_total >= 20:
            return "milieu de gamme"
        return "entrée de gamme"

    # Fallback sur index (premiers modèles = plus gros généralement)
    if index < 10:
        return "haut de gamme"
    if index < 30:
        return "milieu de gamme"
    return "entrée de gamme"


def get_strength_verb(aa_value: float | None, fc2_value: float | None, gpqa_value: float | None) -> str:
    """
    Retourne le verbe approprié selon le niveau de performance.
    Réserve 'excelle' pour le haut de gamme (AA >= 55).
    """
    if aa_value is not None and aa_value >= 55:
        return "excelle"
    if aa_value is not None and aa_value >= 35:
        return "obtient de bons résultats"
    return "couvre"


def format_context(context_tokens: int | None) -> str:
    if not context_tokens:
        return ""
    if context_tokens >= 1_000_000:
        return f"{context_tokens // 1_000_000}M"
    if context_tokens >= 1_000:
        return f"{context_tokens // 1_000}k"
    return str(context_tokens)


def get_pricing_tier(blended: float | None, open_weights: bool) -> str:
    if open_weights and (blended is None or blended == 0):
        return "gratuit (auto-hébergé)"
    if blended is None:
        return "prix non publié"
    if blended < 0.5:
        return "très bas coût"
    if blended < 2:
        return "bas coût"
    if blended < 10:
        return "coût modéré"
    if blended < 20:
        return "coût élevé"
    return "premium"


def get_weight_status(open_weights: bool) -> str:
    return "poids ouverts" if open_weights else "poids fermés"


def build_features(model: dict, model_info: dict, ctx_str: str) -> list[str]:
    features = []
    params_total = model.get("params_total_b")
    params_active = model.get("params_active_b")

    if ctx_str:
        features.append(f"contexte {ctx_str}")

    if params_active and params_total and params_active < params_total * 0.5:
        features.append(f"MoE ({params_active:.1f}B actifs/{params_total:.1f}B total)".rstrip("0").rstrip("."))
    elif params_total:
        features.append(f"{params_total:.1f}B params".rstrip("0").rstrip("."))

    freshness = model_info.get("freshness", {})
    if freshness.get("score", 0) >= 4:
        features.append("très récent")

    return features


def build_strengths(aa: float | None, fc2: float | None, gpqa: float | None) -> list[str]:
    strengths = []
    if fc2 is not None and fc2 >= 40:
        strengths.append("code")
    elif fc2 is not None and fc2 >= 20:
        strengths.append("code correct")
    if gpqa is not None and gpqa >= 90:
        strengths.append("raisonnement scientifique")
    elif gpqa is not None and gpqa >= 80:
        strengths.append("analyse")
    if aa is not None and aa >= 50:
        strengths.append("intelligence générale")
    return strengths


def format_benchmarks(aa: float | None, fc2: float | None, gpqa: float | None) -> str:
    parts = []
    if aa is not None:
        parts.append(f"AA Intelligence {aa:.1f}")
    if fc2 is not None:
        parts.append(f"FrontierCode2 {fc2:.1f}")
    if gpqa is not None:
        parts.append(f"GPQA Diamond {gpqa:.1f}")
    return ", ".join(parts)


def generate_description(model: dict, model_info: dict, index: int) -> str:
    """Génère une description française pour un modèle."""
    name = model["name"]
    lab = model["lab"]
    open_weights = model.get("open_weights", False)

    # Benchmarks (peuvent être None)
    aa = model["benchmarks"].get("aa_intelligence", {}).get("value")
    fc2 = model["benchmarks"].get("frontiercode2", {}).get("value")
    gpqa = model["benchmarks"].get("gpqa_diamond", {}).get("value")

    # Model info (peut être absent si pas dans models.json)
    context = model_info.get("context_tokens") if model_info else None
    pricing = model_info.get("pricing", {}) if model_info else {}
    blended = pricing.get("blended_per_m")

    # Positionnement
    positioning = get_positioning(model, aa, index)
    weight_status = get_weight_status(open_weights)

    # Verbe selon performance
    verb = get_strength_verb(aa, fc2, gpqa)

    # Points forts
    strengths = build_strengths(aa, fc2, gpqa)
    strength_str = ", ".join(strengths) if strengths else "usage général"

    # Contexte et features
    ctx_str = format_context(context)
    features = build_features(model, model_info, ctx_str)
    feature_str = ", ".join(features) if features else ""

    # Prix
    price_tier = get_pricing_tier(blended, open_weights)

    # Phrase 1 : Positionnement, lab, statut poids
    sentence1 = f"{name} est un modèle {positionning} {elide_de(lab)}{lab} ({weight_status})."

    # Phrase 2 : Verbe + points forts + features + prix
    sentence2 = f"Il {verb} en {strength_str}"
    if feature_str:
        sentence2 += f" avec {feature_str}"
    sentence2 += f", {price_tier}."

    # Phrase 3 : Scores (seulement ceux disponibles)
    benchmarks_str = format_benchmarks(aa, fc2, gpqa)
    if benchmarks_str:
        sentence3 = f"Scores : {benchmarks_str}."
        return f"{sentence1} {sentence2} {sentence3}"

    return f"{sentence1} {sentence2}"


def main() -> int:
    parser = argparse.ArgumentParser(description="Génère les descriptions des modèles")
    parser.add_argument("--write", action="store_true", help="Écrit dans benchmarks.json (défaut: dry-run)")
    parser.add_argument("--dry-run", action="store_true", help="Affiche sans écrire (défaut)")
    args = parser.parse_args()

    write_mode = args.write
    if not write_mode and not args.dry_run:
        write_mode = False  # défaut = dry-run

    benchmarks = load_json(BENCH_FILE)
    models_data = load_json(MODELS_FILE) if MODELS_FILE.exists() else {"models": []}
    model_info_by_id = {m["id"]: m for m in models_data.get("models", [])}

    print(f"[info] Génération des descriptions pour {len(benchmarks['models'])} modèles")
    print(f"[info] Mode : {'écriture' if write_mode else 'simulation (dry-run)'}")
    print(f"[info] models.json requis pour pricing/contexte : {'trouvé' if MODELS_FILE.exists() else 'MANQUANT - relancer build_dataset.py'}")

    updated = 0
    skipped = 0

    for index, model in enumerate(benchmarks["models"]):
        openrouter_id = model["openrouter_id"]
        model_info = model_info_by_id.get(openrouter_id)

        if model_info is None:
            print(f"[attention] {model['name']} : absent de models.json, description basée sur benchmarks seulement")

        existing_desc = model.get("description", "").strip()
        new_desc = generate_description(model, model_info or {}, index)

        if write_mode:
            if existing_desc and existing_desc != new_desc:
                print(f"[conservé] {model['name']} : description existante non écrasée")
                skipped += 1
                continue
            model["description"] = new_desc
            updated += 1
            print(f"[écrit] {model['name']}")
        else:
            print(f"[dry-run] {model['name']} : {new_desc}")

    if write_mode:
        # Préserver l'ordre des clés : n'ajouter que 'description' sans réordonner
        # On sauvegarde directement car json.dump avec dict Python 3.7+ préserve l'ordre d'insertion
        # et on n'a fait qu'ajouter/modifier la clé 'description' existante
        save_json(BENCH_FILE, benchmarks)
        print(f"\n[terminé] {updated} descriptions écrites, {skipped} conservées -> {BENCH_FILE}")
        print("[rappel] Relancer scripts/build_dataset.py pour régénérer data/models.json")
    else:
        print(f"\n[simulation] {len(benchmarks['models'])} modèles traités. Utilisez --write pour appliquer.")

    return 0


if __name__ == "__main__":
    raise SystemExit(main())