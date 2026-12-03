#!/usr/bin/env python3
"""
Generate French descriptions for all 46 models in benchmarks.json
using benchmark data, model metadata, and general knowledge.
"""

import json
from pathlib import Path


def load_json(path):
    with open(path, 'r', encoding='utf-8') as f:
        return json.load(f)


def save_json(path, data):
    with open(path, 'w', encoding='utf-8') as f:
        json.dump(data, f, ensure_ascii=False, indent=1)


def generate_description(model, model_info):
    """Generate a French description for a model based on its data."""
    name = model['name']
    lab = model['lab']
    open_weights = model.get('open_weights', False)
    context = model_info.get('context_tokens', 0)
    aa = model['benchmarks'].get('aa_intelligence', {}).get('value')
    fc2 = model['benchmarks'].get('frontiercode2', {}).get('value')
    gpqa = model['benchmarks'].get('gpqa_diamond', {}).get('value')
    pricing = model_info.get('pricing', {})
    blended = pricing.get('blended_per_m', 0)
    freshness = model_info.get('freshness', {})
    age_months = freshness.get('age_months', 0)
    params_total = model.get('params_total_b')
    params_active = model.get('params_active_b')

    # Format context
    if context >= 1000000:
        ctx_str = f"{context // 1000000}M"
    elif context >= 1000:
        ctx_str = f"{context // 1000}k"
    else:
        ctx_str = str(context)

    # Determine positioning tier based on AA Intelligence score
    if aa is not None:
        if aa >= 55:
            tier = "flagship"
        elif aa >= 35:
            tier = "équilibré"
        elif aa >= 15:
            tier = "efficient"
        else:
            tier = "léger"
    else:
        tier = "inconnu"

    # Determine strengths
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

    # Pricing tier
    if blended == 0:
        price_tier = "gratuit (auto-hébergé)"
    elif blended < 0.5:
        price_tier = "très bas coût"
    elif blended < 2:
        price_tier = "bas coût"
    elif blended < 10:
        price_tier = "coût modéré"
    elif blended < 20:
        price_tier = "coût élevé"
    else:
        price_tier = "premium"

    # Open/closed
    weight_status = "poids ouverts" if open_weights else "poids fermés"

    # Notable features
    features = []
    if context >= 1000000:
        features.append(f"contexte {ctx_str}")
    if params_active and params_total and params_active < params_total * 0.5:
        features.append(f"MoE ({params_active}B actifs/{params_total}B total)")
    elif params_total:
        features.append(f"{params_total}B params")
    if freshness.get('score', 0) >= 4:
        features.append("très récent")

    # Build description
    desc_parts = []

    # Sentence 1: Positioning, lab, tier
    desc_parts.append(f"{name} est un modèle {tier} de {lab} ({weight_status})")

    # Sentence 2: Key strengths, context, pricing
    strength_str = ", ".join(strengths) if strengths else "usage général"
    feature_str = ", ".join(features) if features else ""
    price_str = f", {price_tier}"

    second_sentence = f"Il excelle en {strength_str}"
    if feature_str:
        second_sentence += f" avec {feature_str}"
    second_sentence += price_str + "."

    desc_parts.append(second_sentence)

    # Sentence 3: Additional notable info (benchmarks, freshness)
    benchmarks_info = []
    if aa is not None:
        benchmarks_info.append(f"AA Intelligence {aa:.1f}")
    if fc2 is not None:
        benchmarks_info.append(f"FrontierCode2 {fc2:.1f}")
    if gpqa is not None:
        benchmarks_info.append(f"GPQA Diamond {gpqa:.1f}")

    if benchmarks_info:
        desc_parts.append(f"Scores : {', '.join(benchmarks_info)}.")

    return " ".join(desc_parts)


def main():
    benchmarks_path = Path("data/benchmarks.json")
    models_path = Path("data/models.json")

    benchmarks = load_json(benchmarks_path)
    models_data = load_json(models_path)

    # Create lookup for model info by openrouter_id
    model_info_by_id = {m['id']: m for m in models_data['models']}

    # Generate descriptions for all models in benchmarks.json
    for model in benchmarks['models']:
        openrouter_id = model['openrouter_id']
        model_info = model_info_by_id.get(openrouter_id, {})
        description = generate_description(model, model_info)
        model['description'] = description
        print(f"✓ {model['name']}: {description[:80]}...")

    # Save updated benchmarks.json
    save_json(benchmarks_path, benchmarks)
    print(f"\n✅ Updated {benchmarks_path} with descriptions for {len(benchmarks['models'])} models")


if __name__ == "__main__":
    main()