#!/usr/bin/env bash
# report_failures.sh -- Ouvre ou complète une issue GitHub quand la routine de données échoue.
#
# Lit les issues d'état "failure" passées par update-data.yml (variables OUT_*).
# Sans doublon : si une issue ouverte porte le label maj-donnees, on y ajoute un
# commentaire ; sinon on en crée une. Ne fait rien s'il n'y a aucun échec.
#
# Variables requises : GH_TOKEN, RUN_URL, et les OUT_* (outcome de chaque étape).
set -euo pipefail

LABEL="maj-donnees"
TITLE="Échec de la mise à jour hebdomadaire des données"

failed=()
check() { [ "${2:-}" = "failure" ] && failed+=("$1"); return 0; }
check "Snapshot OpenRouter (scripts/fetch_pricing.py)" "${OUT_PRICING:-}"
check "Descriptions OpenRouter (scripts/fetch_descriptions.py)" "${OUT_DESC_SRC:-}"
check "Offres fournisseurs (scripts/fetch_providers.py)" "${OUT_PROVIDERS:-}"
check "Benchmarks complémentaires BenchLeader (scripts/fetch_benchmarks.py)" "${OUT_EXTRA:-}"
check "Reconstruction de models.json (scripts/build_dataset.py)" "${OUT_BUILD:-}"
check "Descriptions FR (scripts/generate_descriptions.py)" "${OUT_DESCRIPTIONS:-}"
check "Commit des données (git push)" "${OUT_COMMIT:-}"

if [ "${#failed[@]}" -eq 0 ]; then
  echo "[info] aucun échec à signaler"
  exit 0
fi

body="Le workflow [update-data]($RUN_URL) a échoué sur les étapes suivantes :

$(printf -- '- %s\n' "${failed[@]}")

Lien du run : $RUN_URL

_Signalé automatiquement par scripts/report_failures.sh_"

gh label create "$LABEL" --color D93F0B --description "Échecs de la routine de mise à jour des données" --force >/dev/null

existing="$(gh issue list --label "$LABEL" --state open --json number --jq '.[0].number // empty')"
if [ -n "$existing" ]; then
  echo "[info] issue ouverte existante #$existing : commentaire ajouté"
  gh issue comment "$existing" --body "$body"
else
  echo "[info] aucune issue ouverte : création"
  gh issue create --title "$TITLE" --label "$LABEL" --body "$body"
fi
