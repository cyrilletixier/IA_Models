# Architecture — IA_Models

Site statique (GitHub Pages) : pas de build. Les pages HTML chargent `assets/js/app.js` et `assets/css/style.css`, et lisent `data/models.json`.

## Pages (racine)

| Page | Rôle |
|---|---|
| `index.html` | « que prendre ? » : recommandations par usage et bandes AA |
| `hierarchy.html` | Escaliers AA → prix / taille / quantification |
| `models.html` | Tableau des modèles, tri et recherche |
| `comparateur.html` | Comparaison de 2 à 4 modèles côte à côte (sélection dans `?m=id1,id2`) |
| `costs.html` | Coûts selon des charges de travail types |
| `providers.html` | Fournisseurs d'inférence par modèle (`#model=id`) |
| `hosting.html` | Auto-hébergement : VRAM par quantification |
| `hardware.html` | Matériel local et estimations tok/s ; filtres catégorie et gamme de prix |

Toutes les pages partagent la barre de navigation (`<nav class="nav">`) : ajouter une page = la référencer dans chaque page.

## Code client

- `assets/js/app.js` : une seule fonction `boot()` charge les données puis appelle chaque `render*`. Chaque rendu ne fait rien si son élément est absent de la page.
  - Helpers : `fmt`, `esc`, `bmValue`, `aaStar`, `sizeOf`, `priceOf`, `quantDefs`, `aaQuantLossPct`, `benchDefs`.
  - Comparateur : `cmpIdsFromUrl`, `cmpWriteUrl`, `cmpRows`, `renderComparator`. État = URL uniquement, aucune donnée saisie.
- `assets/css/style.css` : thème terminal ; classes de tableau `table.grid`, `.panel`, `.filters`, `.cell-main`, `.cell-sub`.

## Données

- `data/models.json` : dataset généré (modèles, prix, benchmarks, VRAM, métadonnées `_meta`). Affiché tel quel par le site.
- `data/benchmarks.json` : liste curatée des modèles et de leurs scores (source manuelle).
- `data/benchmarks_extra.json` : benchmarks complémentaires scrapés chaque semaine.
- `data/hardware.json` : catalogue matériel et table de quantification.
  - Chaque entrée porte une `category` (clé de `_meta.categories` : grand public, pro, datacenter, mini-PC, Apple, portable, CPU, embarqué).
  - `_meta.price_bands` : gammes de prix du filtre (borne max exclue ; la dernière n'a pas de borne).
  - `source` / `spec_source` (URL https) : où ont été relevés le prix et les caractéristiques d'une ligne ajoutée ; affichés en liens. `tdp_w: null` = TDP non publié (affiché n.c.).
  - `build_dataset.py` recopie `hardware` et `_meta.hardware` dans `data/models.json` : toute modification du catalogue doit être suivie d'un rebuild (ou d'une resynchro identique à ce que fait le script).
- `data/providers.json` : prix propres de chaque fournisseur routant le modèle.

Règle : pas de patch de données. Tout se régénère via les scripts ; les ajouts manuels passent par `benchmarks.json` et doivent pouvoir être réimportés.

## Scripts (`scripts/`)

- `fetch_pricing.py`, `fetch_providers.py`, `fetch_benchmarks.py`, `fetch_descriptions.py` : collecte (OpenRouter, BenchLeader).
- `generate_descriptions.py` : descriptions FR générées à partir des scores.
- `build_dataset.py` : assemble `data/models.json` (lit `data/raw/`, non versionné).
- `compare_openrouter.py`, `report_failures.sh` : contrôle et signalement.

## CI et déploiement

- `.github/workflows/ci.yml` : compilation des scripts, JSON valide, syntaxe JS (`node --check`).
- `.github/workflows/update-data.yml` : mise à jour hebdomadaire des données.
- `.github/workflows/fetch-descriptions.yml`, `deploy-pages.yml` : descriptions et publication GitHub Pages.
