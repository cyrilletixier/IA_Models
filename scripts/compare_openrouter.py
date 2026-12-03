#!/usr/bin/env python3
"""Compare OpenRouter models with our 46 benchmarked models.

Run from the repo root:
    python3 scripts/compare_openrouter.py
"""

import json
import subprocess
import sys
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parent.parent


def run_fetch_pricing():
    """Run the fetch_pricing.py script to get latest OpenRouter data."""
    print("Running fetch_pricing.py...")
    result = subprocess.run(
        [sys.executable, "scripts/fetch_pricing.py"],
        cwd=REPO_ROOT,
        capture_output=True,
        text=True
    )
    print(result.stdout)
    if result.stderr:
        print(result.stderr, file=sys.stderr)
    return result.returncode == 0


def load_openrouter_models():
    """Load OpenRouter models from the raw data file."""
    raw_path = REPO_ROOT / "data" / "raw" / "openrouter_models.json"
    if not raw_path.exists():
        print(f"ERROR: {raw_path} not found. Run fetch_pricing.py first.")
        return None
    
    with open(raw_path) as f:
        data = json.load(f)
    return {m["id"]: m for m in data["models"]}


def load_our_models():
    """Load our 46 benchmarked models."""
    bench_path = REPO_ROOT / "data" / "benchmarks.json"
    with open(bench_path) as f:
        data = json.load(f)
    return [m["openrouter_id"] for m in data["models"]], data["models"]


def main():
    # Step 1: Fetch latest OpenRouter data
    if not run_fetch_pricing():
        print("Failed to fetch OpenRouter data")
        sys.exit(1)
    
    # Step 2: Load both datasets
    or_models = load_openrouter_models()
    if or_models is None:
        sys.exit(1)
    
    our_ids, our_models = load_our_models()
    
    our_set = set(our_ids)
    or_set = set(or_models.keys())
    
    in_both = our_set & or_set
    only_ours = our_set - or_set
    only_or = or_set - our_set
    
    # Step 3: Report comparison
    print(f"\n{'='*60}")
    print(f"COMPARISON RESULTS")
    print(f"{'='*60}")
    print(f"Models on OpenRouter:     {len(or_set):>4}")
    print(f"Our benchmarked models:   {len(our_set):>4}")
    print(f"In both (matched):        {len(in_both):>4}")
    print(f"Only in our 46 (missing): {len(only_ours):>4}")
    print(f"Only on OpenRouter:       {len(only_or):>4}")
    
    # Our models missing from OpenRouter
    if only_ours:
        print(f"\n{'='*60}")
        print(f"OUR MODELS MISSING FROM OPENROUTER ({len(only_ours)})")
        print(f"{'='*60}")
        for mid in sorted(only_ours):
            name = next(m["name"] for m in our_models if m["openrouter_id"] == mid)
            lab = next(m["lab"] for m in our_models if m["openrouter_id"] == mid)
            print(f"  - {mid} ({name}) [{lab}]")
    
    # OpenRouter models not in our 46 - show major ones
    if only_or:
        print(f"\n{'='*60}")
        print(f"OPENROUTER MODELS NOT IN OUR 46 ({len(only_or)})")
        print(f"{'='*60}")
        
        # Categorize by potential importance
        major_models = []
        other_models = []
        
        for mid in sorted(only_or):
            m = or_models[mid]
            name = m.get("name", mid)
            ctx = m.get("context_length", 0)
            prompt_price = m.get("pricing", {}).get("prompt", 0)
            completion_price = m.get("pricing", {}).get("completion", 0)
            open_weights = m.get("open_weights", False)
            
            # Flag potentially major models (high context, known labs, low price)
            is_major = (
                ctx >= 100000 or  # Long context
                prompt_price == 0 or  # Free
                any(lab in mid.lower() for lab in [
                    "anthropic", "openai", "google", "meta", "mistral",
                    "deepseek", "cohere", "x-ai", "z-ai", "qwen"
                ])
            )
            
            if is_major:
                major_models.append((mid, name, ctx, prompt_price, completion_price, open_weights))
            else:
                other_models.append((mid, name, ctx, prompt_price, completion_price, open_weights))
        
        # Sort major by context length descending
        major_models.sort(key=lambda x: x[2], reverse=True)
        other_models.sort(key=lambda x: x[2], reverse=True)
        
        print(f"\nMajor models on OpenRouter not in our 46 ({len(major_models)}):")
        for mid, name, ctx, p_price, c_price, ow in major_models[:50]:
            ow_str = " [open]" if ow else ""
            print(f"  - {mid} ({name}){ow_str}: ctx={ctx:,}, ${p_price:.6f}/${c_price:.6f}")
        
        if len(major_models) > 50:
            print(f"  ... and {len(major_models) - 50} more major models")
        
        print(f"\nOther models on OpenRouter not in our 46 ({len(other_models)}):")
        for mid, name, ctx, p_price, c_price, ow in other_models[:30]:
            ow_str = " [open]" if ow else ""
            print(f"  - {mid} ({name}){ow_str}: ctx={ctx:,}, ${p_price:.6f}/${c_price:.6f}")
        
        if len(other_models) > 30:
            print(f"  ... and {len(other_models) - 30} more models")
    
    # Our models on OpenRouter with pricing AND descriptions
    print(f"\n{'='*60}")
    print(f"OUR 46 MODELS ON OPENROUTER WITH PRICING & DESCRIPTIONS ({len(in_both)})")
    print(f"{'='*60}")
    for mid in sorted(in_both):
        m = or_models[mid]
        name = next(m2["name"] for m2 in our_models if m2["openrouter_id"] == mid)
        prompt = m.get("pricing", {}).get("prompt", 0)
        completion = m.get("pricing", {}).get("completion", 0)
        ctx = m.get("context_length", 0)
        ow = " [open]" if m.get("open_weights") else ""
        desc = m.get("description", "")
        desc_str = f" - {desc[:120]}..." if desc and len(desc) > 120 else f" - {desc}" if desc else ""
        print(f"  {mid} ({name}){ow}: ctx={ctx:,}, prompt=${prompt:.6f}, completion=${completion:.6f}{desc_str}")
    
    # Full descriptions for our 46 models
    print(f"\n{'='*60}")
    print(f"FULL DESCRIPTIONS FOR OUR 46 MODELS")
    print(f"{'='*60}")
    for mid in sorted(in_both):
        m = or_models[mid]
        name = next(m2["name"] for m2 in our_models if m2["openrouter_id"] == mid)
        desc = m.get("description", "")
        if desc:
            print(f"\n{mid} ({name}):")
            print(f"  {desc}")
        else:
            print(f"\n{mid} ({name}): [no description available]")


if __name__ == "__main__":
    main()