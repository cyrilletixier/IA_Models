# Architecture — IA_Models

Site statique (GitHub Pages) : pas de build. Les pages HTML chargent `assets/js/app.js` et `assets/css/style.css`, et lisent `data/models.json`.

## Pages (racine)

| Page | Rôle |
|---|---|
| `index.html` | « que prendre ? » : recommandations par usage et bandes AA |
| `hierarchy.html` | Escaliers AA → prix / taille / quantification |
| `models.html` | Tableau des modèles, tri et recherche ; sélecteur de benchmark (une seule colonne de score, tri par cette valeur) |
| `comparateur.html` | Comparaison de 2 à 4 modèles côte à côte (sélection dans `?m=id1,id2`) |
| `costs.html` | Coûts selon des charges de travail types |
| `providers.html` | Fournisseurs d'inférence par modèle (`#model=id`) |
| `hosting.html` | Auto-hébergement : VRAM par quantification |
| `hardware.html` | Matériel local et estimations tok/s ; filtres catégorie et gamme de prix |
| `eci.html` | ECI (Epoch) en fonction de l'AA (nuage) et tableau détaillé ; modèles avec les deux scores |

Toutes les pages partagent la barre de navigation (`<nav class="nav">`) : ajouter une page = la référencer dans chaque page.

## Code client

- `assets/js/app.js` : une seule fonction `boot()` charge les données puis appelle chaque `render*`. Chaque rendu ne fait rien si son élément est absent de la page.
  - Helpers : `fmt`, `esc`, `bmValue`, `aaStar`, `sizeOf`, `priceOf`, `quantDefs`, `aaQuantLossPct`, `benchDefs`.
  - Tableau des modèles (`renderModelsTable`) : `#bench-select` liste `benchDefs` (benchmarks ayant au moins un score) ; la colonne « Score » affiche et trie la valeur du benchmark choisi (défaut AA). Le choix n'est pas persisté.
  - Comparateur : `cmpIdsFromUrl`, `cmpWriteUrl`, `cmpRows`, `renderComparator`. État = URL uniquement, aucune donnée saisie.
  - Infobulle des descriptions (badge 💬, classe `.desc-badge`, attribut `data-desc`) : élément fixe `.desc-tip` ajouté au `<body>` et placé à la volée (bornée à la fenêtre, au-dessus ou en dessous du badge). Ne passe pas par `::after`, car `.panel` a `overflow: hidden` et rognait l'infobulle.
- `assets/css/style.css` : thème terminal ; classes de tableau `table.grid`, `.panel`, `.filters`, `.cell-main`, `.cell-sub`.

## Données

- `data/models.json` : dataset généré (modèles, prix, benchmarks, VRAM, métadonnées `_meta`). Affiché tel quel par le site.
  - Deux origines : les modèles curatés de `benchmarks.json` (`curated: true`, avec scores) et tout le reste du catalogue OpenRouter du snapshot (`curated: false`, sans scores ni VRAM, laboratoire déduit du préfixe). Exclus : identifiants en `:batch`, `:free` ou `:tee`, préfixés par `~` (alias de routage) ou par `openrouter/` (endpoints de routage, ex. `openrouter/auto`) (`build_dataset.py`, `_meta.openrouter_catalogue`).
  - Descriptions en français : `data/descriptions_fr.json` (`by_model`, clé = identifiant OpenRouter), traduction manuelle réimportable. Un identifiant absent garde la description anglaise d'OpenRouter : à traduire dans ce fichier après chaque nouvel import.
- `data/benchmarks.json` : liste curatée des modèles et de leurs scores (source manuelle). Une seule entrée par `openrouter_id` : `build_dataset.py` s'arrête en erreur sur un doublon.
- `data/benchmarks_extra.json` : benchmarks complémentaires scrapés chaque semaine.
- `data/eci.json` : Epoch Capabilities Index par modèle (`fetch_eci.py`, CSV eci-public). Échelle relative, pas un %. Absent tant que `ECI_CSV_URL` (variable de dépôt) n'est pas renseignée. Lu par `models.html` (colonne) et `eci.html` (nuage ECI/AA).
- `data/eci-source/eci-live-snapshot-*.json` : snapshot brut du recalcul ECI (soffits/eci-live, branche `data`, copie verbatim). Entrée = `benchmark_data.zip` d'Epoch, sha256 et version eci-public enregistrés dans le fichier. `fetch_eci.py --snapshot` le lit ; une nouvelle version = un nouveau fichier versionné.
- `data/eci_mapping.json` : correspondance curatée `openrouter_id` → nom Epoch, quand le nom normalisé ne suffit pas.
- `data/hardware.json` : catalogue matériel et table de quantification.
  - Chaque entrée porte une `category` (clé de `_meta.categories` : grand-public, pro, datacenter, mini-pc, mac, cpu, embarque). Un PC portable va dans `cpu` (ex. `gh-runner-i7-8665u`), sa puce et sa mémoire partagée étant décrites dans `note`.
  - `_meta.price_bands` : gammes de prix du filtre (borne max exclue ; la dernière n'a pas de borne).
  - `source` / `spec_source` (URL https) : où ont été relevés le prix et les caractéristiques d'une ligne ajoutée ; affichés en liens. `source` (prix) doit pointer vers un vendeur (boutique, revendeur, site constructeur), jamais vers un article de presse. `tdp_w: null` = TDP non publié (affiché n.c.).
  - `build_dataset.py` recopie `hardware` et `_meta.hardware` dans `data/models.json` : toute modification du catalogue doit être suivie d'un rebuild (ou d'une resynchro identique à ce que fait le script).
- `data/providers.json` : prix propres de chaque fournisseur routant le modèle.
- `data/openrouter_index.json` : index de toute la liste OpenRouter (id, nom, date de création, contexte, prix $/token, open weights, drapeau `recent` sur 60 jours), généré par `openrouter_index.py` à partir du snapshot brut. Lu par la routine hebdomadaire depuis le dépôt, car WebFetch tronque la liste complète.

Règle : pas de patch de données. Tout se régénère via les scripts ; les ajouts manuels passent par `benchmarks.json` et doivent pouvoir être réimportés.

## Scripts (`scripts/`)

- `fetch_pricing.py`, `fetch_providers.py`, `fetch_benchmarks.py`, `fetch_descriptions.py` : collecte (OpenRouter, BenchLeader).
- `fetch_eci.py` : collecte de l'ECI (CSV eci-public, `--input` ou `ECI_CSV_URL`) → `data/eci.json`. Sans source, ne modifie rien.
- `generate_descriptions.py` : descriptions FR générées à partir des scores.
- `build_dataset.py` : assemble `data/models.json` (lit `data/raw/`, non versionné ; y fusionne `data/eci.json` s'il existe, champ `eci` par modèle).
- `openrouter_index.py` : snapshot brut → `data/openrouter_index.json` (fenêtre de 60 jours calculée depuis `fetched_at_utc`, donc reprocessable). `--candidates` liste les modèles récents absents de `benchmarks.json`.
- `compare_openrouter.py`, `report_failures.sh` : contrôle et signalement.

## CI et déploiement

- `.github/workflows/ci.yml` : compilation des scripts, JSON valide, syntaxe JS (`node --check`).
- `.github/workflows/update-data.yml` : mise à jour hebdomadaire des données.
- `.github/workflows/fetch-descriptions.yml`, `deploy-pages.yml` : descriptions et publication GitHub Pages.
