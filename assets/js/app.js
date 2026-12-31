/* IA_Models -- rendu client-side depuis data/models.json */
"use strict";

const DATA_URL = "data/models.json";

const fmt = {
	price(v) {
		if (v == null) return '<span class="na">--</span>';
		if (v === 0) return "gratis";
		if (v < 0.01) return "$" + v.toFixed(4);
		if (v < 1) return "$" + v.toFixed(3);
		return "$" + v.toFixed(2);
	},
	context(t) {
		if (t == null) return '<span class="na">--</span>';
		if (t >= 1_000_000) return Math.round(t / 1_000_000) + "M";
		return Math.round(t / 1000) + "k";
	},
	num(v, digits = 1) {
		return v == null ? '<span class="na">--</span>' : v.toFixed(digits);
	},
	unixToISO(t) {
		return t == null ? "--" : t.replace("T", " ").replace("Z", " UTC");
	},
};

function esc(s) {
	const div = document.createElement("div");
	div.textContent = String(s);
	return div.innerHTML;
}

/* Description helpers */

function hasDesc(m) {
	return m.description && m.description.trim().length > 0;
}

function descBadge(m) {
	if (!hasDesc(m)) return "";
	const d = esc(m.description.trim());
	return '<span class="desc-badge" tabindex="0" role="img" aria-label="' + d + '" data-desc="' + d + '">💬</span>';
}

function descCell(m) {
	if (!hasDesc(m)) return '<span class="na">--</span>';
	const d = esc(m.description.trim());
	return '<span class="cell-desc" title="' + d + '">' + (d.length > 80 ? d.slice(0, 77) + "…" : d) + "</span>";
}

async function loadDataset() {
	const resp = await fetch(DATA_URL);
	if (!resp.ok) throw new Error("data/models.json introuvable (" + resp.status + ")");
	return resp.json();
}

/* ---------- helpers d'indices ---------- */

function bmValue(m, key) {
	const b = m.benchmarks[key];
	return b && b.value != null ? b.value : null;
}

function freshDots(m) {
	if (!m.freshness) return '<span class="na">--</span>';
	const s = Math.min(5, Math.max(0, Math.round(m.freshness.score)));
	const released = m.released_at || "?";
	const age = m.freshness.age_months;
	let out = '<span class="dots" role="img" aria-label="fraîcheur ' + s + ' sur 5, sorti le ' + released + ', ' + age + ' mois" title="sorti le ' + released + ', ' + age + ' mois">';
	for (let i = 1; i <= 5; i++) {
		out += '<span class="dot-f' + (i <= s ? " on" : "") + '">●</span>';
	}
	return out + "</span>";
}

/* Retourne les dots sous forme texte pour les <select> (ex: "●●○○○") */
function freshDotsText(m) {
	if (!m.freshness) return "";
	const s = Math.min(5, Math.max(0, Math.round(m.freshness.score)));
	return "●".repeat(s) + "○".repeat(5 - s) + " ";
}

function modelLink(m) {
	const dots = m.freshness ? freshDots(m) : "";
	return '<a class="cell-main" href="providers.html#model=' + encodeURIComponent(m.id) + '">' +
		esc(m.name) + '</a>' + dots + descBadge(m);
}

function modelNameWithDots(m) {
	const dots = m.freshness ? freshDots(m) : "";
	return esc(m.name) + dots + descBadge(m);
}

function barCell(value, max, cssClass, extraHtml) {
	if (value == null) return '<td class="num"><span class="na">--</span></td>';
	const pct = max > 0 ? Math.max(0, Math.round((value / max) * 100)) : 0;
	return (
		'<td class="num"><div class="bar-cell">' +
		'<div class="bar ' + cssClass + '"><span style="width:' + pct + '%"></span></div>' +
		"<span>" + value.toFixed(1) + "</span>" + (extraHtml || "") + "</div></td>"
	);
}

/* ---------- header : statut ---------- */

function renderStatusBar(dataset) {
	const el = document.querySelector("#data-status");
	if (!el) return;
	el.innerHTML =
		'<span class="dot">●</span> ' +
		dataset.models.length +
		" modèles · data " +
		esc(dataset._meta.generated_at_utc.slice(0, 10));
}

/* ---------- hardware detection ---------- */

/* Mapping GPU connu -> VRAM (Go) */
const GPU_VRAM_MAP = {
	// NVIDIA GeForce RTX 50 series
	"rtx 5090": 32, "rtx 5080": 16, "rtx 5070 ti": 16, "rtx 5070": 12,
	// NVIDIA GeForce RTX 40 series
	"rtx 4090": 24, "rtx 4080 super": 16, "rtx 4080": 16, "rtx 4070 ti super": 16, "rtx 4070 ti": 12, "rtx 4070 super": 12, "rtx 4070": 12, "rtx 4060 ti": 16, "rtx 4060": 8,
	// NVIDIA GeForce RTX 30 series
	"rtx 3090 ti": 24, "rtx 3090": 24, "rtx 3080 ti": 12, "rtx 3080": 10, "rtx 3070 ti": 8, "rtx 3070": 8, "rtx 3060 ti": 8, "rtx 3060": 12, "rtx 3050": 8,
	// NVIDIA GeForce RTX 20 series
	"rtx 2080 ti": 11, "rtx 2080 super": 8, "rtx 2080": 8, "rtx 2070 super": 8, "rtx 2070": 8, "rtx 2060 super": 8, "rtx 2060": 6,
	// NVIDIA GeForce GTX 16/10 series
	"gtx 1660 ti": 6, "gtx 1660 super": 6, "gtx 1660": 6, "gtx 1650 super": 4, "gtx 1650": 4,
	"gtx 1080 ti": 11, "gtx 1080": 8, "gtx 1070 ti": 8, "gtx 1070": 8, "gtx 1060": 6, "gtx 1050 ti": 4, "gtx 1050": 2,
	// NVIDIA Titan
	"titan rtx": 24, "titan v": 12, "titan xp": 12, "titan x": 12,
	// NVIDIA Professional
	"rtx a6000": 48, "rtx a5000": 24, "rtx a4000": 16, "rtx a2000": 12, "rtx a400": 4,
	"rtx 6000 ada": 48, "rtx 5000 ada": 32, "rtx 4500 ada": 24, "rtx 4000 ada": 20, "rtx 2000 ada": 16,
	"a100": 80, "a100 40gb": 40, "a100 80gb": 80,
	"h100": 80, "h100 80gb": 80,
	"l40": 48, "l40s": 48,
	"l4": 24, "l4 24gb": 24,
	"tesla v100": 32, "tesla v100 32gb": 32, "tesla v100 16gb": 16,
	"tesla p100": 16, "tesla p40": 24, "tesla t4": 16,
	// AMD Radeon RX 7000/6000 series
	"rx 7900 xtx": 24, "rx 7900 xt": 20, "rx 7900 gre": 16,
	"rx 7800 xt": 16, "rx 7700 xt": 12,
	"rx 7600 xt": 16, "rx 7600": 8,
	"rx 6950 xt": 16, "rx 6900 xt": 16, "rx 6800 xt": 16, "rx 6800": 16,
	"rx 6750 xt": 12, "rx 6700 xt": 12, "rx 6650 xt": 8, "rx 6600 xt": 8, "rx 6600": 8,
	"rx 6500 xt": 4, "rx 6400": 4,
	// AMD Radeon Pro
	"radeon pro w7900": 48, "radeon pro w7800": 32, "radeon pro w6800": 32,
	// Intel Arc
	"arc a770": 16, "arc a750": 8, "arc a580": 8, "arc a380": 6,
	"arc b580": 12, "arc b570": 10,
	// Apple Silicon (unified memory, report as VRAM equivalent)
	"apple m1": 8, "apple m1 pro": 16, "apple m1 max": 32, "apple m1 ultra": 64,
	"apple m2": 8, "apple m2 pro": 16, "apple m2 max": 32, "apple m2 ultra": 96,
	"apple m3": 8, "apple m3 pro": 18, "apple m3 max": 48, "apple m3 ultra": 96,
	"apple m4": 16, "apple m4 pro": 24, "apple m4 max": 64, "apple m4 ultra": 128,
};

/* Bande passante mémoire unifiée Apple Silicon (GB/s) */
const APPLE_BW_MAP = {
	"apple m1 ultra": 800, "apple m1 max": 400, "apple m1 pro": 200, "apple m1": 68,
	"apple m2 ultra": 800, "apple m2 max": 400, "apple m2 pro": 200, "apple m2": 100,
	"apple m3 ultra": 819, "apple m3 max": 400, "apple m3 pro": 150, "apple m3": 100,
	"apple m4 ultra": 1092, "apple m4 max": 546, "apple m4 pro": 273, "apple m4": 120,
};

/* Chaînes renvoyées quand le navigateur masque le vrai GPU
   (Brave : chaîne générique unique ; Firefox resistFingerprinting ; rendu logiciel). */
const MASKED_GPU_PATTERNS = [/^brave/, /^generic/, /^webkit webgl$/, /^mozilla$/, /^disabled$/, /swiftshader/, /llvmpipe/, /software/, /basic render/];

/* Hypothèse par défaut pour la RAM système : DDR4-3200 double canal ≈ 51 GB/s.
   Aucune API navigateur ne donne la fréquence ni le nombre de canaux. */
const DEFAULT_RAM_BW = 51;
/* Part de la RAM système qu'un modèle peut raisonnablement occuper (OS + appli à côté). */
const RAM_USABLE_RATIO = 0.75;
const LOCAL_HW_KEY = "ia_models.local_hw";

function normalizeGpuName(renderer) {
	const s = String(renderer).toLowerCase();
	let name = s
		.replace(/^angle\s*\(/, "")
		.replace(/direct3d\d+.*$/, "")
		.replace(/vs_\d+.*$/, "")
		.replace(/ps_\d+.*$/, "")
		.replace(/\(r\)|\(tm\)/g, "")
		.replace(/\(.*?\)/g, "")
		.replace(/\[.*?\]/g, "")
		.replace(/,\s*$/, "")
		.trim();
	name = name.replace(/\s+/g, " ");
	// "intel, intel iris xe graphics" -> "intel iris xe graphics"
	const comma = name.match(/^([a-z]+),\s*(.+)$/);
	if (comma && comma[2].startsWith(comma[1])) name = comma[2];
	else if (comma) name = comma[1] + " " + comma[2];
	return name.replace(/[,\s]+$/, "");
}

function isMaskedGpu(name) {
	return !name || MASKED_GPU_PATTERNS.some((re) => re.test(name));
}

/* GPU intégré : partage la RAM système (pas de VRAM dédiée exploitable). */
function isIntegratedGpu(name) {
	if (!name) return false;
	if (/apple m\d/.test(name)) return true;
	if (/intel/.test(name) && !/arc a\d|arc b\d/.test(name)) return true; // UHD, Iris Xe, Arc intégré "intel arc graphics"
	if (/radeon(\(tm\))? (graphics|vega)|radeon \d{3}m|vega \d+ graphics/.test(name)) return true; // APU AMD
	if (/adreno|mali|powervr/.test(name)) return true;
	return false;
}

function estimateVramFromGpuName(gpuName) {
	const name = gpuName.toLowerCase();
	for (const [key, vram] of Object.entries(GPU_VRAM_MAP)) {
		if (name.includes(key)) {
			return vram;
		}
	}
	if (name.includes("rtx 50")) return 16;
	if (name.includes("rtx 40")) return 12;
	if (name.includes("rtx 30")) return 10;
	if (name.includes("rtx 20")) return 8;
	if (name.includes("gtx 16")) return 6;
	if (name.includes("gtx 10")) return 6;
	if (name.includes("rx 79")) return 20;
	if (name.includes("rx 78")) return 16;
	if (name.includes("rx 77")) return 12;
	if (name.includes("rx 76")) return 8;
	if (name.includes("rx 6")) return 12;
	if (name.includes("arc a7")) return 16;
	if (name.includes("arc a5")) return 8;
	if (name.includes("arc a3")) return 6;
	if (name.includes("arc b5")) return 12;
	return null;
}

async function detectHardware() {
	const result = {
		gpu: null,          // nom normalisé, null si inconnu/masqué
		gpuRaw: null,       // chaîne brute renvoyée par le navigateur
		gpuMasked: false,   // le navigateur a renvoyé une chaîne générique
		gpuSource: null,    // "webgl" | "webgpu"
		integrated: false,
		vram: null,
		vramEstimated: false,
		cpuThreads: null,
		ram: null,
		brave: false,
	};

	try {
		result.brave = !!(navigator.brave && typeof navigator.brave.isBrave === "function");
	} catch (e) { /* ignore */ }

	// 1. GPU via WebGL (nom "unmasked" du renderer)
	try {
		const canvas = document.createElement("canvas");
		const gl = canvas.getContext("webgl") || canvas.getContext("experimental-webgl");
		if (gl) {
			const debugRenderer = gl.getExtension("WEBGL_debug_renderer_info");
			const raw = debugRenderer
				? gl.getParameter(debugRenderer.UNMASKED_RENDERER_WEBGL)
				: gl.getParameter(gl.RENDERER);
			if (raw) {
				result.gpuRaw = String(raw);
				const name = normalizeGpuName(raw);
				if (isMaskedGpu(name)) result.gpuMasked = true;
				else { result.gpu = name; result.gpuSource = "webgl"; }
			}
		}
	} catch (e) {
		console.debug("Détection WebGL échouée:", e);
	}

	// 2. Repli WebGPU (vendor/architecture/description), utile si WebGL est masqué
	if (!result.gpu) {
		try {
			if (navigator.gpu && navigator.gpu.requestAdapter) {
				const adapter = await navigator.gpu.requestAdapter();
				const info = adapter && (adapter.info || (adapter.requestAdapterInfo ? await adapter.requestAdapterInfo() : null));
				if (info) {
					const desc = (info.description || "").trim();
					const label = desc || [info.vendor, info.architecture].filter(Boolean).join(" ");
					const name = label ? normalizeGpuName(label) : "";
					if (name && !isMaskedGpu(name)) {
						result.gpu = name;
						result.gpuSource = "webgpu";
						result.gpuMasked = false;
					}
				}
			}
		} catch (e) {
			console.debug("Détection WebGPU échouée:", e);
		}
	}

	if (result.gpu) {
		result.integrated = isIntegratedGpu(result.gpu);
		if (!result.integrated) {
			result.vram = estimateVramFromGpuName(result.gpu);
			result.vramEstimated = result.vram != null;
		}
	}

	// 3. CPU / RAM via Navigator
	//    hardwareConcurrency = threads logiques (Brave le randomise vers le bas) ;
	//    deviceMemory = RAM arrondie à une puissance de 2, plafonnée (8 Go jadis, 32 Go depuis Chrome 147), absente sur Firefox/Safari.
	try {
		if (navigator.hardwareConcurrency) result.cpuThreads = navigator.hardwareConcurrency;
		if (navigator.deviceMemory) result.ram = navigator.deviceMemory;
	} catch (e) {
		console.debug("Détection Navigator échouée:", e);
	}

	return result;
}

function loadLocalOverrides() {
	try {
		return JSON.parse(localStorage.getItem(LOCAL_HW_KEY) || "null") || {};
	} catch (e) {
		return {};
	}
}

function saveLocalOverrides(o) {
	try {
		if (o && Object.keys(o).length) localStorage.setItem(LOCAL_HW_KEY, JSON.stringify(o));
		else localStorage.removeItem(LOCAL_HW_KEY);
	} catch (e) { /* stockage indisponible */ }
}

/* Profil effectif du poste local = détection navigateur, corrigée par la saisie manuelle. */
function localProfile(detected, overrides, hwCatalog) {
	const d = detected || {};
	const o = overrides || {};
	const has = (k) => o[k] !== undefined && o[k] !== null && o[k] !== "";
	const gpu = has("gpu") ? String(o.gpu).toLowerCase().trim() : d.gpu;
	const integrated = has("vram") ? Number(o.vram) === 0 : (gpu ? isIntegratedGpu(gpu) : d.integrated);
	const apple = !!(gpu && /apple m\d/.test(gpu));

	let vram = has("vram") ? Number(o.vram) : (integrated ? 0 : d.vram);
	const ram = has("ram") ? Number(o.ram) : d.ram;

	// Bande passante mémoire : saisie > Apple (unifiée) > défaut DDR4 double canal
	let ramBw = has("ramBw") ? Number(o.ramBw) : null;
	if (ramBw == null && apple) {
		const key = Object.keys(APPLE_BW_MAP).find((k) => gpu.includes(k));
		if (key) ramBw = APPLE_BW_MAP[key];
	}
	const ramBwGuessed = ramBw == null;
	if (ramBw == null) ramBw = DEFAULT_RAM_BW;

	// GPU dédié : bande passante depuis le catalogue si le nom correspond
	let gpuBw = has("gpuBw") ? Number(o.gpuBw) : null;
	if (gpuBw == null && gpu && vram > 0 && hwCatalog) {
		const g = gpu.replace(/^(nvidia|amd|intel)\s+(geforce\s+)?/, "");
		const match = hwCatalog.find((h) => h.name.toLowerCase().startsWith(g.split(" ").slice(0, 3).join(" ")));
		if (match) gpuBw = match.bw_gbs;
	}

	return {
		gpu,
		integrated,
		apple,
		vram: vram || 0,
		vramEstimated: !has("vram") && !!d.vramEstimated,
		ram: ram || null,
		ramUsable: ram ? Math.floor(ram * RAM_USABLE_RATIO) : null,
		ramBw,
		ramBwGuessed: ramBwGuessed && !has("ramBw"),
		gpuBw,
		cpuThreads: has("cpuThreads") ? Number(o.cpuThreads) : d.cpuThreads,
		manual: Object.keys(o).length > 0,
	};
}

/* Peut-on charger le modèle localement ? GPU dédié d'abord, sinon RAM système (CPU / iGPU / Apple). */
function evaluateLocal(p, need, activeGB, eff) {
	if (p.vram > 0 && need <= p.vram) {
		const bw = p.gpuBw || null;
		return { fits: true, where: "VRAM", tok: bw ? eff * bw / activeGB : null };
	}
	if (p.ramUsable && need <= p.ramUsable) {
		return { fits: true, where: p.apple ? "mémoire unifiée" : "RAM", tok: eff * p.ramBw / activeGB };
	}
	return { fits: false, where: null, tok: null };
}

/* ---------- page dashboard : que prendre ? ---------- */

function renderDashboard(dataset) {
	const host = document.querySelector("#dispatch");
	if (!host) return;
	const models = dataset.models;
	const priced = models.filter((m) => m.pricing && m.pricing.blended_per_m > 0);

	const sortedBy = (key) =>
		models
			.filter((m) => bmValue(m, key) != null)
			.sort((a, b) => bmValue(b, key) - bmValue(a, key));

	const aaDesc = (pool) =>
		[...pool].sort((a, b) => (bmValue(b, "aa_intelligence") ?? -1) - (bmValue(a, "aa_intelligence") ?? -1));

	const money = (m) =>
		m.pricing ? fmt.price(m.pricing.blended_per_m) + " /M mélangé" : "prix inconnu";

	function card(question, pick, key, alts, extra, altKey) {
		if (!pick) return "";
		const shownKey = altKey || key;
		const shownVal = (m) => {
			const v = key === "__extra" ? null : bmValue(m, key);
			return v != null ? v.toFixed(1) : "?";
		};
		const badges = pick.open_weights ? '<span class="badge open">OPEN</span>' : "";
		const altLine = alts.length
			? '<div class="pick-alt">sinon : ' +
			  alts
					.map((m) => '<a href="providers.html#model=' + encodeURIComponent(m.id) + '">' +
						esc(m.name) + "</a>" + descBadge(m))
					.join(" · ") + "</div>"
			: "";
		return (
			'<div class="kpi"><div class="k-label">' + question + "</div>" +
			'<div class="k-name">' + modelLink(pick) + badges + "</div>" +
			'<div class="k-value">' + (extra.num ?? shownVal(pick)) +
			'<span class="accent">' + extra.unit + "</span></div>" +
			'<div class="k-sub">' + extra.sub + "</div>" + altLine + "</div>"
		);
	}

	/* pools */
	const codeTop = sortedBy("frontiercode2");
	const analysisTop = sortedBy("gpqa_diamond");
	const hostable = models.filter((m) => m.self_host);
	const host16 = aaDesc(hostable.filter((m) => m.self_host.vram_q4_gb <= 16));
	const openAny = aaDesc(hostable);
	const longCtx = aaDesc(models.filter((m) => m.context_tokens >= 1_000_000));

	host.innerHTML =
		card("écrire du code", codeTop[0], "frontiercode2", codeTop.slice(1, 3), {
			unit: "%", sub: "FrontierCode 2.0 · " + money(codeTop[0])}) +
		card("analyser dur (GPQA)", analysisTop[0], "gpqa_diamond", analysisTop.slice(1, 3), {
			unit: "%", sub: "GPQA Diamond · " + money(analysisTop[0])}) +
		card("le faire tourner chez soi · 16 Go @ Q4", host16[0], "aa_intelligence", host16.slice(1, 3), {
			unit: "", sub: "indice global · tient en " + host16[0].self_host.vram_q4_gb.toFixed(1) + " Go @ Q4"}) +
		card("l'open weights le plus costaud, RAM intendante", openAny[0], "aa_intelligence", openAny.slice(1, 3), {
			unit: "", sub: "indice global · prévoir " + openAny[0].self_host.vram_q4_gb.toFixed(1) + " Go @ Q4"}) +
		card("tronquer le moins · 1M de contexte", longCtx[0], "aa_intelligence", longCtx.slice(1, 3), {
			unit: "", sub: fmt.context(longCtx[0].context_tokens) + " tokens · " + money(longCtx[0])});

}

/* ---------- paliers de score AA -> tâches (indicatif) ---------- */

/* Grille éditoriale : AA ne publie pas de seuils par tâche. Chaque palier hérite des tâches des paliers inférieurs. */
const AA_BANDS = [
	{ min: 55, label: "≥ 55", name: "frontière",
		tasks: "agents autonomes sur plusieurs heures, refonte de code multi-fichiers sur un vrai repo, recherche scientifique outillée, questions expertes de niveau doctorat",
		limits: "cher et lent (raisonnement max) ; sur-dimensionné pour le reste" },
	{ min: 45, label: "45 – 55", name: "haut de gamme",
		tasks: "code agentique (corriger un bug, ajouter une fonctionnalité dans un repo), analyse de longs documents, raisonnement en plusieurs étapes, agents à nombreux appels d'outils",
		limits: "décroche sur les tâches les plus longues et la recherche de pointe" },
	{ min: 35, label: "35 – 45", name: "milieu",
		tasks: "génération et revue de code courant, RAG sur base documentaire, rédaction soignée, agents à quelques appels d'outils, maths de niveau lycée/licence",
		limits: "perd le fil au-delà de quelques étapes, hallucine plus sur les faits pointus" },
	{ min: 20, label: "20 – 35", name: "compact",
		tasks: "résumé, reformulation, traduction, code simple (fonction isolée, script), appel de fonction avec schéma, chat d'assistance",
		limits: "raisonnement long fragile, connaissances factuelles limitées, longs contextes approximatifs" },
	{ min: -Infinity, label: "< 20", name: "petit",
		tasks: "classification, extraction vers JSON, routage, reformatage, tri/score de pertinence ; idéalement sortie contrainte ou fine-tuning",
		limits: "à cantonner aux tâches étroites et vérifiables" },
];

// Benchmarks de la synthèse modèle : 3 métriques curatées (data/benchmarks.json)
// + liste complémentaire publiée par scripts/fetch_benchmarks.py (_meta.extra_benchmarks).
const BENCH_CORE = [
	{ key: "aa_intelligence", label: "AA Intelligence Index", category: "Global", publisher: "Artificial Analysis", unit: "" },
	{ key: "gpqa_diamond", label: "GPQA Diamond", category: "Raisonnement", publisher: "Epoch AI", unit: "%" },
	{ key: "frontiercode2", label: "FrontierCode 2.0", category: "Code", publisher: "Artificial Analysis", unit: "%" },
];

function benchDefs(meta) {
	const extra = (meta && meta.extra_benchmarks) || [];
	const seen = new Set(BENCH_CORE.map((d) => d.key));
	return BENCH_CORE.concat(extra.filter((d) => !seen.has(d.key)));
}

function benchSummaryHTML(m, defs) {
	const groups = new Map();
	for (const d of defs) {
		if (!groups.has(d.category)) groups.set(d.category, []);
		groups.get(d.category).push(d);
	}
	const blocks = [];
	for (const [cat, list] of groups) {
		const rows = list.map((d) => {
			const b = m.benchmarks[d.key];
			let val;
			if (b && b.value != null) {
				const unit = b.unit != null ? b.unit : d.unit || "";
				const setting = b.setting && b.setting !== "not stated" ? b.setting : null;
				const tip = [
					b.name || d.label,
					b.source || d.publisher,
					setting ? "réglage " + setting : null,
					b.version ? "version " + b.version : null,
					b.date || null,
				].filter(Boolean).join(" · ");
				val = '<b title="' + esc(tip) + '">' + Number(b.value).toFixed(unit === "" && b.value >= 1000 ? 0 : 1) +
					(unit ? " " + esc(unit) : "") +
					(d.key === "aa_intelligence" ? aaStar(m) : "") +
					(setting ? ' <span class="faint">' + esc(setting) + "</span>" : "") + "</b>";
			} else {
				val = '<b><span class="na" title="pas de score publié">—</span></b>';
			}
			return '<div class="stat-row"><span title="' + esc(d.publisher || "") + '">' + esc(d.label) + "</span>" + val + "</div>";
		});
		blocks.push('<div class="bench-cat"><div class="bench-cat-title">' + esc(cat) + "</div>" + rows.join("") + "</div>");
	}
	return '<div class="bench-summary">' + blocks.join("") + "</div>";
}

function aaStar(m) {
	const aa = m.benchmarks.aa_intelligence;
	return aa && aa.version && aa.version.startsWith("v4")
		? '<span class="v4-tag" title="score AA Intelligence Index ' + esc(aa.version) + ' : ancienne version, non comparable aux autres scores">*</span>'
		: "";
}

function median(values) {
	const v = values.filter((x) => x != null).sort((a, b) => a - b);
	if (!v.length) return null;
	const mid = Math.floor(v.length / 2);
	return v.length % 2 ? v[mid] : (v[mid - 1] + v[mid]) / 2;
}

function renderAaBands(dataset) {
	const tbody = document.querySelector("#aa-bands tbody");
	if (!tbody) return;
	const scored = dataset.models.filter((m) => bmValue(m, "aa_intelligence") != null);
	const price = (m) => (m.pricing && m.pricing.blended_per_m > 0 ? m.pricing.blended_per_m : Infinity);
	tbody.innerHTML = AA_BANDS.map((band, i) => {
		const max = i === 0 ? Infinity : AA_BANDS[i - 1].min;
		const inBand = scored.filter((m) => {
			const v = bmValue(m, "aa_intelligence");
			return v >= band.min && v < max;
		});
		const examples = [...inBand]
			.sort((a, b) => price(a) - price(b) || bmValue(b, "aa_intelligence") - bmValue(a, "aa_intelligence"))
			.slice(0, 4)
			.map((m) => modelLink(m) + ' <span class="faint">' + bmValue(m, "aa_intelligence").toFixed(1) + aaStar(m) + "</span>")
			.join("<br>");
		const med = (key) => fmt.num(median(inBand.map((m) => bmValue(m, key))));
		return (
			"<tr>" +
			'<td><span class="cell-main">' + band.label + '</span><div class="cell-sub">' + band.name + " · " + inBand.length + " modèle" + (inBand.length > 1 ? "s" : "") + "</div></td>" +
			'<td class="wrap-cell">' + band.tasks + "</td>" +
			'<td class="wrap-cell dim">' + band.limits + "</td>" +
			'<td class="num">' + med("frontiercode2") + "</td>" +
			'<td class="num">' + med("gpqa_diamond") + "</td>" +
			"<td>" + (examples || '<span class="na">--</span>') + "</td>" +
			"</tr>"
		);
	}).join("");
}

/* ---------- hiérarchie AA (escaliers prix et taille) ---------- */

/* On descend le score AA de 100 à 0 : le premier modèle rencontré devient le choix courant,
   puis tout modèle atteint en descendant qui a une valeur plus basse le remplace. Chaque marche =
   le modèle le moins cher (ou le plus petit) qui garantit au moins ce score AA.
   cost(m) renvoie la grandeur à minimiser, ou null si le modèle n'est pas classable. */
function aaLadder(models, cost) {
	const ranked = models
		.filter((m) => bmValue(m, "aa_intelligence") != null && cost(m) != null)
		.sort((a, b) => bmValue(b, "aa_intelligence") - bmValue(a, "aa_intelligence") || cost(a) - cost(b));
	const steps = [];
	for (const m of ranked) {
		if (!steps.length || cost(m) < cost(steps[steps.length - 1])) steps.push(m);
	}
	return steps;
}

function priceOf(m) {
	return m.pricing && m.pricing.blended_per_m > 0 ? m.pricing.blended_per_m : null;
}

/* Taille = paramètres actifs pour les MoE (ce qui pèse sur le calcul à chaque token),
   sinon paramètres totaux. Seuls les modèles à poids ouverts avec taille connue sont concernés. */
function sizeOf(m) {
	if (!m.open_weights || !m.params_total_b) return null;
	const active = m.params_active_b && m.params_active_b < m.params_total_b ? m.params_active_b : null;
	return active || m.params_total_b;
}

function sizeLabel(m) {
	const b = (v) => (Number.isInteger(v) ? String(v) : v.toFixed(1)) + " B";
	const total = m.params_total_b;
	const active = m.params_active_b && m.params_active_b < total ? m.params_active_b : null;
	return active ? b(active) + ' <span class="faint">actifs / ' + b(total) + " total</span>" : b(total);
}

function renderLadder(tableId, steps, cost, fmtCost, nothing) {
	const tbody = document.querySelector(tableId + " tbody");
	if (!tbody) return;
	tbody.innerHTML = steps.map((m, i) => {
		const aa = bmValue(m, "aa_intelligence");
		const to = i === steps.length - 1 ? 0 : bmValue(steps[i + 1], "aa_intelligence");
		const v = cost(m);
		const prev = i > 0 ? cost(steps[i - 1]) : null;
		const gain = prev ? "÷ " + (prev / v).toFixed(prev / v < 10 ? 1 : 0) : "";
		const last = i === steps.length - 1;
		const range = aa.toFixed(1) + " → " + (last ? "0" : to.toFixed(1));
		const sub = i === 0 ? "au-delà de " + aa.toFixed(1) + " : " + nothing : (last ? "jusqu'en bas de l'échelle" : "borne basse exclue");
		return (
			"<tr>" +
			'<td class="num">' + (i + 1) + "</td>" +
			'<td><span class="cell-main">' + range + '</span><div class="cell-sub">' + sub + "</div></td>" +
			"<td>" + modelLink(m) + "</td>" +
			'<td class="num">' + aa.toFixed(1) + aaStar(m) + "</td>" +
			'<td class="num">' + fmtCost(m) + "</td>" +
			'<td class="num dim">' + (gain || '<span class="na">--</span>') + "</td>" +
			"</tr>"
		);
	}).join("");
}

function renderAaLadder(dataset) {
	renderLadder("#aa-ladder", aaLadder(dataset.models, priceOf), priceOf, (m) => fmt.price(priceOf(m)), "aucun modèle");
	renderLadder("#aa-size-ladder", aaLadder(dataset.models, sizeOf), sizeOf, sizeLabel, "aucun modèle à poids ouverts");
	renderQuantLadder(dataset);
}

/* Quantification : chaque couple (modèle, quantisation) est une option. Score = AA estimé après
   quantisation (aaQuantLossPct, indicatif) ; coût = VRAM des poids à cette quantisation. Même
   construction d'escalier que ci-dessus, avec la VRAM à minimiser. Modèles à poids ouverts et
   taille publiée uniquement, comme sur la page auto-hébergement. */
function quantOptions(models, quants) {
	const opts = [];
	for (const m of models) {
		const aa = bmValue(m, "aa_intelligence");
		if (aa == null || !m.open_weights || !m.self_host) continue;
		for (const q of quants) {
			const vram = m.self_host[q.field];
			const loss = aaQuantLossPct(m, q.key);
			if (vram == null || loss == null) continue;
			opts.push({ m, q, est: aa * (1 - loss / 100), vram });
		}
	}
	return opts;
}

function quantStairs(opts) {
	const ranked = opts.slice().sort((a, b) => b.est - a.est || a.vram - b.vram);
	const steps = [];
	for (const o of ranked) {
		if (!steps.length || o.vram < steps[steps.length - 1].vram) steps.push(o);
	}
	return steps;
}

function renderQuantLadder(dataset) {
	const tbody = document.querySelector("#aa-quant-ladder tbody");
	if (!tbody) return;
	const steps = quantStairs(quantOptions(dataset.models, quantDefs(dataset)));
	tbody.innerHTML = steps.map((o, i) => {
		const to = i === steps.length - 1 ? 0 : steps[i + 1].est;
		const prev = i > 0 ? steps[i - 1].vram : null;
		const gain = prev ? "÷ " + (prev / o.vram).toFixed(prev / o.vram < 10 ? 1 : 0) : "";
		const last = i === steps.length - 1;
		const range = o.est.toFixed(1) + " → " + (last ? "0" : to.toFixed(1));
		const sub = i === 0 ? "au-delà de " + o.est.toFixed(1) + " : aucun modèle" : (last ? "jusqu'en bas de l'échelle" : "borne basse exclue");
		return (
			"<tr>" +
			'<td class="num">' + (i + 1) + "</td>" +
			'<td><span class="cell-main">' + range + '</span><div class="cell-sub">' + sub + "</div></td>" +
			"<td>" + modelLink(o.m) + ' <span class="faint">' + o.q.label + "</span></td>" +
			'<td class="num">≈ ' + o.est.toFixed(1) + aaStar(o.m) + "</td>" +
			'<td class="num">' + o.vram.toFixed(o.vram < 10 ? 1 : 0) + " Go</td>" +
			'<td class="num dim">' + (gain || '<span class="na">--</span>') + "</td>" +
			"</tr>"
		);
	}).join("");
}

/* Bascule entre les trois classements : un seul affiché à la fois. */
function setupLadderSwitch() {
	const buttons = document.querySelectorAll("[data-ladder]");
	const panels = document.querySelectorAll("[data-ladder-panel]");
	if (!buttons.length) return;
	function show(key) {
		buttons.forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.ladder === key)));
		panels.forEach((p) => {
			p.hidden = p.dataset.ladderPanel !== key;
		});
	}
	buttons.forEach((b) => b.addEventListener("click", () => show(b.dataset.ladder)));
	show("price");
}

/* ---------- page modèles ---------- */

const COLUMNS = [
	{ key: "name", label: "Modèle", sortable: true },
	{ key: "lab", label: "Labo", sortable: true },
	{ key: "context_tokens", label: "Ctx", sortable: true, num: true },
	{ key: "in", label: "$ IN /M", sortable: true, num: true },
	{ key: "out", label: "$ OUT /M", sortable: true, num: true },
	{ key: "blended", label: "$ mélangé /M", sortable: true, num: true },
	{ key: "bench", label: "Score", sortable: true, num: true },
	{ key: "eci", label: "ECI (Epoch)", sortable: true, num: true },
];

function sortValue(m, key) {
	switch (key) {
		case "name": return m.name.toLowerCase();
		case "lab": return m.lab.toLowerCase();
		case "context_tokens": return m.context_tokens || 0;
		case "in": return m.pricing ? m.pricing.in_per_m : -1;
		case "out": return m.pricing ? m.pricing.out_per_m : -1;
		case "blended": return m.pricing ? m.pricing.blended_per_m : -1;
		case "frontiercode2": return bmValue(m, "frontiercode2") ?? -1;
		case "gpqa_diamond": return bmValue(m, "gpqa_diamond") ?? -1;
		case "aa_intelligence": return bmValue(m, "aa_intelligence") ?? -1;
		case "eci": return m.eci ? m.eci.value : -1;
		default: return 0;
	}
}

// mini indicateur auto-hébergement : tout modèle à poids ouverts figure aussi page
// auto-hébergement ; le lien pré-règle la VRAM sur le besoin Q4 quand la taille est publiée
function selfHostTag(m) {
	if (!m.open_weights) return "";
	const q4 = m.self_host ? m.self_host.vram_q4_gb : null;
	const title = "auto-hébergeable" + (q4 != null ? " · ~" + q4.toFixed(1) + " Go VRAM @ Q4 (poids seuls)" : " · taille non publiée");
	const href = "hosting.html" + (q4 != null ? "#vram=" + Math.ceil(q4) : "");
	return '<a class="selfhost-tag" href="' + href + '" title="' + esc(title) + '">🏠</a>';
}

// ECI : échelle relative (pas un %), valeur seule, intervalle en infobulle
function eciCell(m) {
	if (!m.eci) return '<td class="num"><span class="na">--</span></td>';
	const e = m.eci;
	const title = "ECI " + e.value.toFixed(1) +
		(e.ci_low != null && e.ci_high != null ? " · IC " + e.ci_low.toFixed(1) + " à " + e.ci_high.toFixed(1) : "") +
		" · échelle relative";
	return '<td class="num" title="' + esc(title) + '">' + e.value.toFixed(0) + "</td>";
}

function renderModelsTable(dataset) {
	const host = document.querySelector("#models-table");
	if (!host) return;
	const models = dataset.models;

	// Benchmarks proposés : ceux pour lesquels au moins un modèle a un score publié.
	const defs = benchDefs(dataset._meta).filter((d) => models.some((m) => bmValue(m, d.key) != null));
	const benchSelect = document.querySelector("#bench-select");
	let benchKey = defs.some((d) => d.key === "aa_intelligence") ? "aa_intelligence" : (defs[0] || {}).key;
	const defOf = (key) => defs.find((d) => d.key === key) || { key, label: key, unit: "" };
	const headerLabel = () => {
		const d = defOf(benchKey);
		return esc(d.label) + (d.unit ? " (" + esc(d.unit) + ")" : "");
	};

	if (benchSelect) {
		benchSelect.innerHTML = defs
			.map((d) => '<option value="' + esc(d.key) + '">' + esc(d.label) + (d.unit ? " (" + esc(d.unit) + ")" : "") + "</option>")
			.join("");
		benchSelect.value = benchKey;
		benchSelect.addEventListener("change", () => { benchKey = benchSelect.value; draw(); });
	}

	let sortKey = "bench";
	let sortDir = -1;
	let query = "";
	let labFilter = "";

	const labs = [...new Set(models.map((m) => m.lab))].sort();

	const thead = document.createElement("thead");
	thead.innerHTML =
		"<tr>" +
		COLUMNS.map(
			(c) =>
				'<th class="sortable' + (c.num ? " num" : "") + '" data-key="' + c.key + '">' +
				(c.key === "bench" ? '<span class="bench-head"></span>' : c.label) + '<span class="arrow"></span></th>'
		).join("") +
		"</tr>";
	const tbody = document.createElement("tbody");
	host.append(thead, tbody);

	function draw() {
		const maxBench = Math.max(...models.map((m) => Math.abs(bmValue(m, benchKey) || 0)), 1);
		const benchHead = thead.querySelector(".bench-head");
		if (benchHead) benchHead.innerHTML = headerLabel();

		let rows = models.filter((m) => {
			if (labFilter && m.lab !== labFilter) return false;
			if (query) {
				const q = query.toLowerCase();
				if (
					!m.name.toLowerCase().includes(q) &&
					!m.id.toLowerCase().includes(q) &&
					!m.lab.toLowerCase().includes(q)
				) return false;
			}
			return true;
		});
		const valueOf = (m) => (sortKey === "bench" ? (bmValue(m, benchKey) ?? -1) : sortValue(m, sortKey));
		rows.sort((a, b) => {
			const va = valueOf(a);
			const vb = valueOf(b);
			if (va < vb) return -1 * sortDir;
			if (va > vb) return 1 * sortDir;
			return 0;
		});

		tbody.innerHTML = rows
			.map((m) => {
				const p = m.pricing;
				return (
					"<tr>" +
					"<td>" + modelLink(m) +
					(m.open_weights ? '<span class="badge open">OPEN</span>' + selfHostTag(m) : "") +
					'<div class="cell-sub">' + esc(m.id) + "</div>" +
					"</td>" +
					'<td><span class="lab-dot" style="background:' + m.lab_color + '"></span>' + esc(m.lab) + "</td>" +
					'<td class="num dim">' + fmt.context(m.context_tokens) + "</td>" +
					'<td class="num">' + (p ? fmt.price(p.in_per_m) : '<span class="na">--</span>') + "</td>" +
					'<td class="num">' + (p ? fmt.price(p.out_per_m) : '<span class="na">--</span>') + "</td>" +
					'<td class="num">' + (p ? fmt.price(p.blended_per_m) : '<span class="na">--</span>') + "</td>" +
					// le tag doit être DANS la cellule : hors <td>, le navigateur l'éjecte au-dessus du tableau
					barCell(bmValue(m, benchKey), maxBench, "global", benchKey === "aa_intelligence" ? aaStar(m) : "") +
					eciCell(m) +
					"</tr>"
				);
			})
			.join("");

		thead.querySelectorAll("th").forEach((th) => {
			const isActive = th.dataset.key === sortKey;
			th.querySelector(".arrow").textContent = isActive ? ((sortDir > 0) ? " ↑" : " ↓") : "";
		});

		const countEl = document.querySelector("#row-count");
		if (countEl) countEl.textContent = rows.length + " / " + models.length;
	}

	thead.addEventListener("click", (e) => {
		const th = e.target.closest("th.sortable");
		if (!th) return;
		const key = th.dataset.key;
		if (key === sortKey) sortDir = -sortDir;
		else {
			sortKey = key;
			sortDir = -1;
		}
		draw();
	});

	const search = document.querySelector("#model-search");
	if (search) search.addEventListener("input", () => { query = search.value.trim(); draw(); });

	const select = document.querySelector("#lab-filter");
	if (select) {
		select.innerHTML =
			'<option value="">Tous les labos</option>' +
			labs.map((l) => '<option value="' + esc(l) + '">' + esc(l) + "</option>").join("");
		select.addEventListener("change", () => { labFilter = select.value; draw(); });
	}

	const eciNote = document.querySelector("#eci-note");
	if (eciNote) {
		const eci = dataset._meta && dataset._meta.eci;
		eciNote.textContent = eci && eci.updated
			? "ECI (Epoch) : échelle relative ancrée (Claude 3.5 Sonnet = 130, GPT-5 = 150), mise à jour du " + eci.updated.slice(0, 10) + ". Pas un pourcentage."
			: "ECI (Epoch) : données non encore collectées.";
	}

	draw();
}

/* ---------- page ECI et AA ---------- */

// Nuage ECI (y) en fonction de l'AA (x), pour les modèles qui ont les deux scores.
function renderEciPage(dataset) {
	const host = document.querySelector("#eci-scatter");
	if (!host) return;
	const pts = dataset.models
		.filter((m) => m.eci && bmValue(m, "aa_intelligence") != null)
		.map((m) => ({ m, x: bmValue(m, "aa_intelligence"), y: m.eci.value }));
	const countEl = document.querySelector("#eci-count");
	if (countEl) countEl.textContent = pts.length + " modèles avec les deux scores";
	const noteEl = document.querySelector("#eci-note");
	if (noteEl) {
		const eci = dataset._meta && dataset._meta.eci;
		noteEl.textContent = eci && eci.updated
			? "ECI mis à jour le " + eci.updated.slice(0, 10) + "."
			: "ECI : données non encore collectées (variable de dépôt ECI_CSV_URL).";
	}
	if (pts.length === 0) {
		host.innerHTML = '<p class="legend">Aucun modèle n\'a encore les deux scores.</p>';
	} else {
		const W = 900, H = 460, L = 56, R = 16, T = 16, B = 44;
		const xs = pts.map((p) => p.x), ys = pts.map((p) => p.y);
		const x0 = Math.floor(Math.min(...xs) / 5) * 5 - 2, x1 = Math.ceil(Math.max(...xs) / 5) * 5 + 2;
		const y0 = Math.floor(Math.min(...ys) / 5) * 5 - 2, y1 = Math.ceil(Math.max(...ys) / 5) * 5 + 2;
		const sx = (v) => L + ((v - x0) / (x1 - x0)) * (W - L - R);
		const sy = (v) => H - B - ((v - y0) / (y1 - y0)) * (H - T - B);
		const grid = [];
		for (let v = Math.ceil(y0 / 5) * 5; v <= y1; v += 5)
			grid.push('<line x1="' + L + '" x2="' + (W - R) + '" y1="' + sy(v) + '" y2="' + sy(v) +
				'" stroke="var(--line)" stroke-dasharray="2 4"/><text x="' + (L - 6) + '" y="' + (sy(v) + 4) +
				'" text-anchor="end" font-size="11" fill="var(--text-faint)">' + v + "</text>");
		for (let v = Math.ceil(x0 / 5) * 5; v <= x1; v += 5)
			grid.push('<text x="' + sx(v) + '" y="' + (H - B + 16) + '" text-anchor="middle" font-size="11" fill="var(--text-faint)">' + v + "</text>");
		const dots = pts.map((p) => {
			const color = p.m.open_weights ? "#d97757" : "#5b9bd5";
			const title = p.m.name + " · AA " + p.x.toFixed(1) + " · ECI " + p.y.toFixed(1);
			return '<circle cx="' + sx(p.x) + '" cy="' + sy(p.y) + '" r="5" fill="' + color +
				'" fill-opacity="0.85"><title>' + esc(title) + "</title></circle>";
		});
		host.innerHTML =
			'<svg viewBox="0 0 ' + W + " " + H + '" width="100%" role="img" aria-label="ECI en fonction de l\'AA">' +
			grid.join("") +
			'<line x1="' + L + '" x2="' + L + '" y1="' + T + '" y2="' + (H - B) + '" stroke="var(--text-faint)"/>' +
			'<line x1="' + L + '" x2="' + (W - R) + '" y1="' + (H - B) + '" y2="' + (H - B) + '" stroke="var(--text-faint)"/>' +
			'<text x="' + ((L + W - R) / 2) + '" y="' + (H - 6) + '" text-anchor="middle" font-size="12" fill="var(--text-dim)">AA Intelligence Index (0-100)</text>' +
			'<text transform="translate(14,' + ((T + H - B) / 2) + ') rotate(-90)" text-anchor="middle" font-size="12" fill="var(--text-dim)">ECI (échelle relative)</text>' +
			dots.join("") + "</svg>";
	}

	const table = document.querySelector("#eci-table");
	if (!table) return;
	const rows = pts.slice().sort((a, b) => b.y - a.y);
	table.innerHTML =
		"<thead><tr><th>Modèle</th><th>Labo</th><th>Type</th>" +
		'<th class="num">ECI</th><th class="num">IC 90 %</th><th class="num">AA</th></tr></thead><tbody>' +
		rows.map((p) => {
			const e = p.m.eci;
			const ic = e.ci_low != null && e.ci_high != null ? e.ci_low.toFixed(1) + " – " + e.ci_high.toFixed(1) : "--";
			return "<tr><td>" + modelLink(p.m) + "</td><td>" + esc(p.m.lab) + "</td><td>" +
				(p.m.open_weights ? "ouvert" : "fermé") + '</td><td class="num">' + e.value.toFixed(1) +
				'</td><td class="num dim">' + ic + '</td><td class="num">' + p.x.toFixed(1) + "</td></tr>";
		}).join("") + "</tbody>";
}

// Courbe temporelle : ECI en fonction de la date de sortie, fermés et ouverts séparés.
function renderEciTime(dataset) {
	const host = document.querySelector("#eci-time");
	if (!host) return;
	const pts = dataset.models
		.filter((m) => m.eci && m.released_at)
		.map((m) => {
			const d = new Date(m.released_at + "T00:00:00Z");
			return { m, x: 1970 + d.getTime() / 31557600000, y: m.eci.value };
		});
	if (pts.length === 0) {
		host.innerHTML = '<p class="legend">Aucun modèle avec ECI et date de sortie.</p>';
		return;
	}
	const W = 900, H = 400, L = 56, R = 16, T = 16, B = 44;
	const x0 = Math.floor(Math.min(...pts.map((p) => p.x))), x1 = Math.ceil(Math.max(...pts.map((p) => p.x))) + 0.5;
	const ys = pts.map((p) => p.y);
	const y0 = Math.floor(Math.min(...ys) / 5) * 5 - 2, y1 = Math.ceil(Math.max(...ys) / 5) * 5 + 2;
	const sx = (v) => L + ((v - x0) / (x1 - x0)) * (W - L - R);
	const sy = (v) => H - B - ((v - y0) / (y1 - y0)) * (H - T - B);
	const grid = [];
	for (let v = Math.ceil(y0 / 5) * 5; v <= y1; v += 5)
		grid.push('<line x1="' + L + '" x2="' + (W - R) + '" y1="' + sy(v) + '" y2="' + sy(v) +
			'" stroke="var(--line)" stroke-dasharray="2 4"/><text x="' + (L - 6) + '" y="' + (sy(v) + 4) +
			'" text-anchor="end" font-size="11" fill="var(--text-faint)">' + v + "</text>");
	for (let y = x0; y <= x1; y += 1)
		grid.push('<text x="' + sx(y) + '" y="' + (H - B + 16) + '" text-anchor="middle" font-size="11" fill="var(--text-faint)">' + y + "</text>");
	const dots = pts.map((p) => {
		const color = p.m.open_weights ? "#d97757" : "#5b9bd5";
		const title = p.m.name + " · " + p.m.released_at + " · ECI " + p.y.toFixed(1);
		return '<circle cx="' + sx(p.x) + '" cy="' + sy(p.y) + '" r="5" fill="' + color +
			'" fill-opacity="0.85"><title>' + esc(title) + "</title></circle>";
	});
	host.innerHTML =
		'<svg viewBox="0 0 ' + W + " " + H + '" width="100%" role="img" aria-label="ECI en fonction de la date de sortie">' +
		grid.join("") +
		'<line x1="' + L + '" x2="' + L + '" y1="' + T + '" y2="' + (H - B) + '" stroke="var(--text-faint)"/>' +
		'<line x1="' + L + '" x2="' + (W - R) + '" y1="' + (H - B) + '" y2="' + (H - B) + '" stroke="var(--text-faint)"/>' +
		'<text x="' + ((L + W - R) / 2) + '" y="' + (H - 6) + '" text-anchor="middle" font-size="12" fill="var(--text-dim)">Date de sortie</text>' +
		'<text transform="translate(14,' + ((T + H - B) / 2) + ') rotate(-90)" text-anchor="middle" font-size="12" fill="var(--text-dim)">ECI (échelle relative)</text>' +
		dots.join("") + "</svg>";
}

// Couverture : quels modèles de référence ont un ECI et un AA, et lesquels manquent.
function renderEciCoverage(dataset) {
	const cov = document.querySelector("#eci-coverage");
	const host = document.querySelector("#eci-missing");
	if (!cov || !host) return;
	const ref = dataset.models;
	const withEci = ref.filter((m) => m.eci).length;
	const withAa = ref.filter((m) => bmValue(m, "aa_intelligence") != null).length;
	const both = ref.filter((m) => m.eci && bmValue(m, "aa_intelligence") != null).length;
	cov.textContent = ref.length + " modèles de référence · " + withAa + " avec AA · " + withEci + " avec ECI · " + both + " avec les deux";
	const missing = ref.filter((m) => !m.eci);
	host.innerHTML = missing.length === 0
		? '<p class="legend">Tous les modèles de référence ont un ECI.</p>'
		: "<details><summary>" + missing.length + " modèles sans ECI</summary><p class=\"legend\">" +
		  missing.map((m) => esc(m.name) + " (" + esc(m.id) + ")").join(" · ") + "</p></details>";
}

/* ---------- page coûts ---------- */

const WORKLOADS = {
	chat: { label: "Chat simple (10k in / 2k out)", in_k: 10, out_k: 2 },
	refactor: { label: "Gros refactoring (500k in / 100k out)", in_k: 500, out_k: 100 },
	analyse: { label: "Analyse de corpus (2M in / 50k out)", in_k: 2000, out_k: 50 },
};

function renderCosts(dataset) {
	const host = document.querySelector("#costs-table");
	if (!host) return;
	const models = dataset.models.filter((m) => m.pricing);
	let workload = "chat";

	const select = document.querySelector("#workload");
	if (select) {
		select.innerHTML = Object.entries(WORKLOADS)
			.map(([k, w]) => '<option value="' + k + '">' + w.label + "</option>")
			.join("");
		select.addEventListener("change", () => { workload = select.value; draw(); });
	}

	function cost(m) {
		const w = WORKLOADS[workload];
		return (
			(m.pricing.in_per_m * w.in_k) / 1000 +
			(m.pricing.out_per_m * w.out_k) / 1000
		);
	}

	function draw() {
		const rows = [...models].sort((a, b) => cost(a) - cost(b));
		const max = Math.max(...rows.map(cost), 0.000001);
		document.querySelector("#costs-tbody").innerHTML = rows
			.map((m, i) => {
				const c = cost(m);
				const pct = Math.max(2, Math.round((c / max) * 100));
				return (
					"<tr><td class=\"faint\">" + (i + 1) + "</td>" +
					'<td><span class="lab-dot" style="background:' + m.lab_color + '"></span>' +
					modelLink(m) + "</td>" +
					'<td class="num dim">' + fmt.context(m.context_tokens) + "</td>" +
					'<td class="num"><div class="bar-cell">' +
					'<div class="bar analyse"><span style="width:' + pct + '%"></span></div>' +
					"<span>" + (c < 0.01 ? "$" + c.toFixed(4) : "$" + c.toFixed(2)) +
					"</span></div></td></tr>"
				);
			})
			.join("");
	}

	draw();
}

/* ---------- page fournisseurs ---------- */

const LAB_PROVIDER = {
	"Anthropic": "Anthropic",
	"OpenAI": "OpenAI",
	"Google AI Studio": "Google",
	"Google Vertex": "Google",
	"Mistral": "Mistral AI",
	"Moonshot AI": "Moonshot AI",
	"Alibaba Cloud Int.": "Alibaba",
	"Xiaomi": "Xiaomi",
	"Z.ai": "Z.ai",
	"Cohere": "Cohere",
	"DeepSeek": "DeepSeek",
	"SpaceXAI": "SpaceXAI",
	"IBM": "IBM",
	"inclusionAI": "inclusionAI",
	"StepFun": "StepFun",
};

function renderProviders(dataset) {
	const host = document.querySelector("#providers-table");
	const select = document.querySelector("#provider-model");
	if (!host || !select) return;

	const models = [...dataset.models].sort(
		(a, b) => (bmValue(b, "aa_intelligence") ?? -1) - (bmValue(a, "aa_intelligence") ?? -1)
	);

	select.innerHTML = models
		.map((m) => '<option value="' + esc(m.id) + '">' + freshDotsText(m) + esc(m.name) + " — " + esc(m.lab) + "</option>")
		.join("");

	function hashTarget() {
		const match = (location.hash || "").match(/model=([^&]+)/);
		return match ? decodeURIComponent(match[1]) : null;
	}
	const initial = hashTarget();
	if (initial && models.some((m) => m.id === initial)) select.value = initial;
	window.addEventListener("hashchange", () => {
		const target = hashTarget();
		if (target && models.some((m) => m.id === target)) {
			select.value = target;
			draw();
		}
	});

	const tbody = host.querySelector("tbody");
	const countEl = document.querySelector("#offer-count");
	const summaryEl = document.querySelector("#provider-summary");
	const stampEl = document.querySelector("#providers-at");
	if (stampEl) stampEl.textContent = fmt.unixToISO(dataset._meta.providers_fetched_at_utc);

	function describe(m) {
		const offers = m.providers || [];
		const labOffers = offers.filter((o) => LAB_PROVIDER[o.provider] === m.lab);
		const orPrice = m.pricing ? m.pricing.blended_per_m : null;
		const cheapest = offers.length
			? offers.reduce((a, b) => ((b.blended_per_m ?? Infinity) < (a.blended_per_m ?? Infinity) ? b : a))
			: null;
		const parts = [];
		parts.push('<div class="stat-row"><span>Modèle</span><b>' + modelNameWithDots(m) + "</b></div>");
		parts.push('<div class="stat-row"><span>Labo</span><b>' + esc(m.lab) + "</b></div>");
		if (m.released_at) {
			parts.push(
				'<div class="stat-row"><span>Sorti le</span><b>' + esc(m.released_at) +
				" (" + m.freshness.age_months + " mois)</b></div>"
			);
		}
		if (hasDesc(m)) {
			parts.push(
				'<div class="stat-row desc-row"><span>Description</span><b>' + esc(m.description.trim()) + "</b></div>"
			);
		}
		parts.push(
			'<div class="stat-row"><span>Offres publiées</span><b>' + offers.length +
			(offers.length ? " dont " + labOffers.length + " via l'API du labo" : "") + "</b></div>"
		);
		if (cheapest && cheapest.blended_per_m != null) {
			parts.push(
				'<div class="stat-row"><span>Moins cher</span><b>' + esc(cheapest.provider) +
				" (" + fmt.price(cheapest.blended_per_m) + " /M" +
				(cheapest.quant ? ", " + esc(cheapest.quant) : "") + ")</b></div>"
			);
		}
		if (orPrice != null && cheapest && cheapest.blended_per_m != null) {
			const delta = ((cheapest.blended_per_m / orPrice - 1) * 100).toFixed(0);
			parts.push(
				'<div class="stat-row"><span>Routeur vs moins cher</span><b class="' +
				(cheapest.blended_per_m < orPrice ? "pos" : "neg") + '">' +
				(cheapest.blended_per_m < orPrice ? delta + " % de marge à prendre ailleurs" :
					delta + " % (le routeur est le moins cher)") + "</b></div>"
			);
		}
		if (summaryEl) {
			summaryEl.innerHTML =
				'<div class="provider-summary">' + parts.join("") + "</div>" +
				'<div class="provider-summary bench-block"><div class="bench-head">benchmarks</div>' +
				benchSummaryHTML(m, benchDefs(dataset._meta)) + "</div>";
		}
	}

	function draw() {
		const m = models.find((x) => x.id === select.value) || models[0];
		if (!m) return;
		describe(m);

		const offers = m.providers || [];
		const rows = [];
		if (m.pricing) {
			rows.push(
				"<tr>" +
				'<td><span class="cell-main">OpenRouter</span>' +
				'<span class="badge open">routage</span></td>' +
				'<td class="dim">–</td>' +
				'<td class="num">' + fmt.price(m.pricing.in_per_m) + "</td>" +
				'<td class="num">' + fmt.price(m.pricing.out_per_m) + "</td>" +
				'<td class="num">' + fmt.price(m.pricing.blended_per_m) + "</td>" +
				'<td class="num"><span class="na">--</span></td>' +
				'<td class="num"><span class="na">--</span></td>' +
				'<td class="num dim">' + fmt.context(m.context_tokens) + "</td></tr>"
			);
		}
		const minBlend = Math.min(
			m.pricing ? m.pricing.blended_per_m : Infinity,
			...offers.map((o) => o.blended_per_m ?? Infinity)
		);
		rows.push(
			offers
				.map((o) => {
					const isLab = LAB_PROVIDER[o.provider] === m.lab;
					const best = o.blended_per_m != null && o.blended_per_m === minBlend;
					return (
						"<tr>" +
						'<td><span class="cell-main">' + esc(o.provider) + "</span>" +
						(isLab ? '<span class="badge open">API du labo</span>' : "") +
						(best ? '<span class="badge best">moins cher</span>' : "") + "</td>" +
						'<td class="dim">' + (o.quant ? esc(o.quant) : '<span class="na">--</span>') + "</td>" +
						'<td class="num">' + fmt.price(o.in_per_m) + "</td>" +
						'<td class="num">' + fmt.price(o.out_per_m) + "</td>" +
						'<td class="num' + (best ? " pos" : "") + '">' +
						(o.blended_per_m != null ? fmt.price(o.blended_per_m) : '<span class="na">--</span>') + "</td>" +
						'<td class="num dim">' + (o.speed_tok_s != null ? Math.round(o.speed_tok_s) : '<span class="na">--</span>') + "</td>" +
						'<td class="num dim">' + (o.first_token_s != null ? o.first_token_s.toFixed(2) + " s" : '<span class="na">--</span>') + "</td>" +
						'<td class="num dim">' + (o.context ? esc(o.context) : '<span class="na">--</span>') + "</td></tr>"
					);
				})
				.join("")
		);
		if (!m.pricing && !offers.length) {
			rows.push(
				'<tr><td colspan="8"><span class="na">Aucune offre publiée pour ce modèle — ' +
				"servi uniquement par des canaux privés, ou curation incomplète.</span></td></tr>"
			);
		}
		tbody.innerHTML = rows.join("");
		if (countEl)
			countEl.textContent = offers.length + " offre" + (offers.length > 1 ? "s" : "") + " hors routeur";
	}

	select.addEventListener("change", draw);
	draw();
}

/* ---------- page auto-hebergement ---------- */

function quantDefs(dataset) {
	const meta = ((dataset._meta || {}).hardware || {}).quant || {};
	const order = meta.order || [];
	return order
		.map((k) => ({ key: k, field: "vram_" + k + "_gb", label: meta[k].label, bpp: meta[k].bytes_per_param }))
		.filter((q) => q.label && q.bpp != null);
}

const VRAM_PRESETS = [4, 6, 8, 10, 12, 16, 20, 24, 32, 48, 64, 80, 96];

/* Score AA estimé après quantisation (indicatif, AA ne publie aucun score quantifié).
   Perte relative (%) pour un modèle de ~30B, calée sur les études citées en pied de
   page hosting.html, puis modulée par la taille : facteur (30 / params_B)^0.25 borné
   à [0.5, 2] — les petits modèles perdent plus, les gros (et les MoE, dont tous les
   poids sont quantifiés mais nombreux) résistent mieux. */
const QUANT_AA_LOSS = { q2: 18, q3: 6, q4: 2.5, q5: 1.2, q6: 0.6, q8: 0.2, fp16: 0 };

function aaQuantLossPct(m, qKey) {
	const base = QUANT_AA_LOSS[qKey];
	if (base == null || m.params_total_b == null) return null;
	const factor = Math.min(2, Math.max(0.5, Math.pow(30 / m.params_total_b, 0.25)));
	return base * factor;
}

function renderHosting(dataset) {
	const host = document.querySelector("#hosting-table");
	if (!host) return;
	// seuls les modèles dont la taille est connue : sans elle, ni VRAM ni AA ≈
	const open = dataset.models.filter((m) => m.open_weights && m.self_host);
	const QUANTA = quantDefs(dataset);

	let vram = 16;
	let customMode = false;
	let fitOnly = false;

	const quantSelect = document.querySelector("#host-quant");
	const aaEstHead = document.querySelector("#aa-est-head");
	const vramHead = document.querySelector("#vram-head");
	if (quantSelect) {
		// « max » : pour chaque modèle, la quantisation la plus haute qui tient dans la VRAM choisie
		quantSelect.innerHTML =
			'<option value="max" selected>max (selon VRAM)</option>' +
			QUANTA.map((q) => '<option value="' + q.key + '">' + q.label + "</option>").join("");
	}
	function isMaxMode() {
		return !!quantSelect && quantSelect.value === "max";
	}
	function currentQuant() {
		return QUANTA.find((x) => quantSelect && x.key === quantSelect.value) || QUANTA.find((x) => x.key === "q4") || QUANTA[0];
	}
	// Quantisation retenue pour une ligne : la choisie, ou en mode max la plus haute qui tient
	// (à défaut la plus petite, affichée en rouge).
	function rowQuant(sh, gpu) {
		if (!isMaxMode()) return currentQuant();
		const fitting = QUANTA.filter((q) => gpu > 0 && sh[q.field] <= gpu);
		return fitting.length ? fitting[fitting.length - 1] : QUANTA[0];
	}
	function aaEstCell(m, q, fits) {
		const aa = bmValue(m, "aa_intelligence");
		const loss = q ? aaQuantLossPct(m, q.key) : null;
		if (aa == null || loss == null) return '<td class="num"><span class="na">--</span></td>';
		const est = aa * (1 - loss / 100);
		const tip = "estimation, pas une mesure : score AA " + aa.toFixed(1) + " × (1 − " + loss.toFixed(1) +
			" %), perte typique en " + q.label + " pour " + m.params_total_b + "B de paramètres. AA ne publie pas de score par quantisation." +
			(fits ? "" : " Ne tient pas dans la VRAM choisie.");
		return '<td class="num' + (fits ? "" : " dim") + '"><span class="approx" title="' + esc(tip) + '">≈ ' + est.toFixed(1) + "</span>" + aaStar(m) + "</td>";
	}

	const vramSelect = document.querySelector("#vram-select");
	const vramCustom = document.querySelector("#vram-custom");
	const fitOnlyBox = document.querySelector("#fit-only");
	const countEl = document.querySelector("#fit-count");
	const tbody = host.querySelector("tbody");

	function hashVram() {
		const match = (location.hash || "").match(/vram=([\d.]+)/);
		return match ? parseFloat(match[1]) : null;
	}
	if (hashVram() != null) {
		vram = hashVram();
		if (!VRAM_PRESETS.includes(vram)) customMode = true;
	}

	function updateSelect() {
		vramSelect.innerHTML =
			VRAM_PRESETS.map((v) => '<option value="' + v + '"' + (!customMode && v === vram ? " selected" : "") + ">" + v + " Go</option>").join("") +
			'<option value="custom"' + (customMode ? " selected" : "") + ">autre…</option>";
		if (customMode) {
			vramCustom.hidden = false;
			vramCustom.value = String(vram);
		} else {
			vramCustom.hidden = true;
		}
	}

	function currentVram() {
		if (!customMode) return vram;
		const v = parseFloat(vramCustom.value);
		return isNaN(v) || v <= 0 ? 0 : v;
	}

	function draw() {
		const gpu = currentVram();
		const maxMode = isMaxMode();
		const headLabel = maxMode ? "max" : currentQuant().label;
		if (aaEstHead) aaEstHead.textContent = "AA ≈ @" + headLabel;
		if (vramHead) vramHead.textContent = "VRAM @" + headLabel;
		const rows = [...open].sort(
			(a, b) =>
				(a.self_host ? a.self_host.vram_q4_gb : Infinity) -
				(b.self_host ? b.self_host.vram_q4_gb : Infinity)
		);
		tbody.innerHTML = rows
			.map((m) => {
				const sh = m.self_host;
				let vramCell;
				let q = null;
				let fits = false;
				if (sh) {
					q = rowQuant(sh, gpu);
					const need = sh[q.field];
					fits = gpu > 0 && need <= gpu;
					vramCell =
						'<td class="num ' + (fits ? "fit-ok" : "fit-no") + '">' +
						(maxMode ? '<span class="badge">' + esc(q.label) + "</span> " : "") +
						(fits ? "<b>" : "") + need.toFixed(1) + (fits ? "</b>" : "") + " Go</td>";
				} else {
					vramCell = '<td class="num"><span class="na">taille non publiée</span></td>';
				}
				const params =
					m.params_total_b == null
						? '<span class="na">--</span>'
						: m.params_total_b + "B" +
						  (m.params_active_b != null ? ' <span class="cell-sub">A' + m.params_active_b + "B</span>" : "");
				if (fitOnly && !fits) return "";
				const p = m.pricing;
				return (
					"<tr>" +
					"<td>" + modelLink(m) +
					'<div class="cell-sub">' + esc(m.id) + "</div>" +
					"</td>" +
					'<td><span class="lab-dot" style="background:' + m.lab_color + '"></span>' + esc(m.lab) + "</td>" +
					'<td class="num">' + params + "</td>" +
					vramCell +
					'<td class="num dim">' + (p ? fmt.price(p.blended_per_m) : '<span class="na">--</span>') + "</td>" +
					'<td class="num">' + (bmValue(m, "aa_intelligence") != null ? bmValue(m, "aa_intelligence").toFixed(1) + aaStar(m) : '<span class="na">--</span>') + "</td>" +
					aaEstCell(m, q, fits) +
					'<td class="num dim">' + fmt.context(m.context_tokens) + "</td></tr>"
				);
			})
			.join("");

		const nSized = open.filter((m) => m.self_host).length;
		if (gpu <= 0) {
			countEl.textContent = "indiquez votre VRAM";
		} else {
			const parts = QUANTA
				.map((q) => [q.label, open.filter((m) => m.self_host && m.self_host[q.field] <= gpu).length])
				.filter(([, n]) => n > 0)
				.map(([label, n]) => label + " :" + n);
			countEl.textContent = gpu + " Go : " + parts.join(" · ") + " (sur " + nSized + " tailles publiées)";
		}
	}

	vramSelect.addEventListener("change", () => {
		if (vramSelect.value === "custom") {
			customMode = true;
			vramCustom.hidden = false;
			vramCustom.focus();
		} else {
			customMode = false;
			vramCustom.hidden = true;
			vram = parseInt(vramSelect.value, 10);
		}
		draw();
	});
	vramCustom.addEventListener("input", draw);
	if (quantSelect) quantSelect.addEventListener("change", draw);
	if (fitOnlyBox) fitOnlyBox.addEventListener("change", () => { fitOnly = fitOnlyBox.checked; draw(); });
	window.addEventListener("hashchange", () => {
		const v = hashVram();
		if (v == null) return;
		vram = v;
		customMode = !VRAM_PRESETS.includes(v);
		if (customMode) {
			vramSelect.value = "custom";
			vramCustom.hidden = false;
			vramCustom.value = String(v);
		} else {
			vramSelect.value = String(v);
			vramCustom.hidden = true;
		}
		draw();
	});

	updateSelect();
	draw();
}

/* ---------- page hardware ---------- */

function renderHardware(dataset) {
	const host = document.querySelector("#hardware-table");
	if (!host) return;
	const hw = dataset.hardware || [];
	if (!hw.length) return;

	const models = dataset.models.filter((m) => m.open_weights && m.self_host);
	const meta = dataset._meta.hardware || {};
	const eff = meta.decode_efficiency || 0.55;
	const elec = meta.electricity_usd_kwh || 0.35;
	const QUANTA = quantDefs(dataset);

	const modelSelect = document.querySelector("#hw-model");
	const quantSelect = document.querySelector("#hw-quant");
	const catSelect = document.querySelector("#hw-cat");
	const priceSelect = document.querySelector("#hw-price");
	const countEl = document.querySelector("#hw-fit-count");
	const tbody = host.querySelector("tbody");
	const categories = meta.categories || [];
	const priceBands = meta.price_bands || [];
	const catLabel = (key) => (categories.find((c) => c.key === key) || {}).label || key;
	/* Gamme de prix : chaque bande va de la borne précédente (incluse) à sa borne max (exclue). */
	function bandOf(price) {
		return priceBands.find((b) => b.max == null || price < b.max) || null;
	}
	const fmtTok = (t) => (t >= 10 ? t.toFixed(0) : t.toFixed(1));
	let detected = null;
	let editing = false;
	detectHardware()
		.then((d) => { detected = d; draw(); })
		.catch((e) => console.debug("Détection matérielle indisponible:", e));

	modelSelect.innerHTML = models
		.slice()
		.sort((a, b) => (bmValue(b, "aa_intelligence") ?? -1) - (bmValue(a, "aa_intelligence") ?? -1))
		.map((m) => '<option value="' + esc(m.id) + '">' + freshDotsText(m) + esc(m.name) + "</option>")
		.join("");

	quantSelect.innerHTML = QUANTA
		.map((q, i) => '<option value="' + q.key + '"' + (q.key === "q4" || (!QUANTA.some((x) => x.key === "q4") && i === 0) ? " selected" : "") + ">" + q.label + " (~" + Math.round(q.bpp * 8) + " bits)" + "</option>")
		.join("");

	catSelect.innerHTML = '<option value="all">toutes</option>' + categories
		.map((c) => '<option value="' + esc(c.key) + '">' + esc(c.label) + "</option>")
		.join("");
	priceSelect.innerHTML = '<option value="all">tous prix</option>' + priceBands
		.map((b) => '<option value="' + esc(b.key) + '">' + esc(b.label) + "</option>")
		.join("");
	catSelect.addEventListener("change", () => draw());
	priceSelect.addEventListener("change", () => draw());

	function hashModel() {
		const match = (location.hash || "").match(/model=([^&]+)/);
		return match ? decodeURIComponent(match[1]) : null;
	}
	const initial = hashModel();
	if (initial && models.some((m) => m.id === initial)) modelSelect.value = initial;
	window.addEventListener("hashchange", () => {
		const target = hashModel();
		if (target && models.some((m) => m.id === target)) {
			modelSelect.value = target;
			draw();
		}
	});

	/* Première ligne du tableau : le poste qui affiche la page. */
	function localRowHtml(need, activeGB) {
		if (!detected) {
			return { html: '<tr class="row-local"><td colspan="8"><span class="cell-main">💻 Ce poste</span> <span class="cell-sub">détection en cours…</span></td></tr>', verdict: null };
		}
		const o = loadLocalOverrides();
		const p = localProfile(detected, o, hw);
		const ev = evaluateLocal(p, need, activeGB, eff);
		const unknown = !p.ramUsable && !(p.vram > 0);

		// Titre + badges
		const gpuLabel = p.gpu
			? esc(p.gpu.replace(/\b\w/g, (c) => c.toUpperCase()).replace(/\b(Rtx|Gtx|Rx|Uhd|Amd|Gpu|Xtx|Xt|Ti)\b/g, (w) => w.toUpperCase()))
			: (detected.gpuMasked ? "GPU masqué par le navigateur" : "GPU non détecté");
		const tags = [];
		tags.push(p.manual ? '<span class="badge best">saisie manuelle</span>' : '<span class="badge">détecté</span>');
		if (p.gpu) tags.push('<span class="badge">' + (p.vram > 0 ? "GPU dédié" : p.apple ? "mémoire unifiée" : "GPU intégré") + "</span>");

		// Ligne explicative : ce que l'on sait vraiment
		const notes = [];
		if (p.cpuThreads) notes.push(p.cpuThreads + " threads CPU" + (detected.brave && !o.cpuThreads ? " (Brave randomise cette valeur)" : ""));
		if (!o.gpu && detected.gpuMasked) notes.push(detected.brave ? "Brave remplace le nom du GPU par une valeur générique" : "nom du GPU masqué (« " + esc(detected.gpuRaw || "") + " »)");
		if (!o.ram && detected.ram) notes.push("RAM arrondie et plafonnée par le navigateur");
		if (!o.ram && !detected.ram) notes.push("RAM non exposée par ce navigateur");
		if (p.ramBwGuessed && !(p.vram > 0)) notes.push("bande passante supposée DDR4 double canal");

		let memCell;
		if (p.vram > 0) {
			memCell = (p.vramEstimated ? "~" : "") + p.vram + " Go" +
				(p.ram ? '<div class="cell-sub">+ ' + p.ram + " Go RAM</div>" : "");
		} else if (p.ram) {
			memCell = p.ram + " Go RAM" + '<div class="cell-sub">partagée, ~' + p.ramUsable + " Go utilisables</div>";
		} else {
			memCell = '<span class="na">?</span>';
		}
		const bwCell = ev.where === "VRAM" || (!ev.fits && p.vram > 0)
			? (p.gpuBw ? p.gpuBw + " GB/s" : '<span class="na">?</span>')
			: (p.ramBwGuessed ? "~" : "") + p.ramBw + " GB/s";

		let tokCell = '<span class="na">--</span>';
		if (ev.fits && ev.tok) tokCell = '<span class="pos">' + fmtTok(ev.tok) + "</span>";
		else if (ev.fits) tokCell = '<span class="na" title="renseignez la bande passante du GPU">?</span>';

		let status;
		if (unknown) status = '<span class="badge warn">À RENSEIGNER</span>';
		else if (ev.fits) status = '<span class="badge open">TIENT</span><div class="cell-sub">en ' + ev.where + "</div>";
		else status = '<span class="badge nope">TROP PETIT</span>';

		const linkVram = p.vram > 0 ? p.vram : p.ramUsable;
		const nameHtml = linkVram
			? '<a href="hosting.html#vram=' + linkVram + '">💻 Ce poste</a>'
			: "💻 Ce poste";

		let html =
			'<tr class="row-local' + (ev.fits || unknown ? "" : " row-dim") + '">' +
			'<td><span class="cell-main">' + nameHtml + "</span> " + tags.join(" ") +
			'<div class="cell-sub">' + gpuLabel + (notes.length ? " · " + notes.join(" · ") : "") + "</div>" +
			'<button type="button" class="btn-link" id="hw-local-edit">' + (editing ? "fermer" : "corriger ma config") + "</button></td>" +
			'<td class="num">' + memCell + "</td>" +
			'<td class="num dim">' + bwCell + "</td>" +
			'<td class="num dim">--</td>' +
			'<td class="num dim">--</td>' +
			'<td class="num dim">déjà là</td>' +
			'<td class="num">' + tokCell + "</td>" +
			"<td>" + status + "</td></tr>";

		if (editing) {
			const v = (k, fallback) => esc(o[k] != null ? o[k] : (fallback != null ? fallback : ""));
			html +=
				'<tr class="row-local-edit"><td colspan="8"><form id="hw-local-form" class="local-form">' +
				'<label>GPU <input type="text" name="gpu" placeholder="ex. intel iris xe graphics" value="' + v("gpu", detected.gpu) + '"></label>' +
				'<label>VRAM dédiée (Go, 0 = GPU intégré) <input type="number" min="0" step="1" name="vram" value="' + v("vram", detected.gpu ? p.vram : "") + '"></label>' +
				'<label>RAM (Go) <input type="number" min="1" step="1" name="ram" value="' + v("ram", detected.ram) + '"></label>' +
				'<label>Bande passante RAM (GB/s) <input type="number" min="1" step="1" name="ramBw" placeholder="' + DEFAULT_RAM_BW + '" value="' + v("ramBw") + '"></label>' +
				'<label>Bande passante GPU (GB/s) <input type="number" min="1" step="1" name="gpuBw" placeholder="si GPU dédié" value="' + v("gpuBw") + '"></label>' +
				'<label>Threads CPU <input type="number" min="1" step="1" name="cpuThreads" value="' + v("cpuThreads", detected.cpuThreads) + '"></label>' +
				'<div class="local-form-actions"><button type="submit">enregistrer</button> <button type="button" id="hw-local-reset">revenir à la détection</button></div>' +
				'<p class="cell-sub">Repères : DDR4-3200 double canal ≈ 51 GB/s, DDR5-5600 double canal ≈ 90 GB/s, LPDDR5x-7500 ≈ 120 GB/s. ' +
				"Un GPU intégré (Intel Iris Xe, UHD, Radeon Graphics) n'a pas de VRAM propre : il pioche dans la RAM, c'est elle qui compte. " +
				"Enregistré uniquement dans ce navigateur.</p>" +
				"</form></td></tr>";
		}
		return { html, verdict: unknown ? null : ev };
	}

	// Délégation d'événements pour la ligne locale (le tbody est réécrit à chaque draw)
	tbody.addEventListener("click", (e) => {
		if (e.target.id === "hw-local-edit") { editing = !editing; draw(); }
		else if (e.target.id === "hw-local-reset") { saveLocalOverrides({}); editing = false; draw(); }
	});
	tbody.addEventListener("submit", (e) => {
		if (e.target.id !== "hw-local-form") return;
		e.preventDefault();
		const fd = new FormData(e.target);
		const det = detected || {};
		const o = {};
		const gpu = String(fd.get("gpu") || "").trim().toLowerCase();
		if (gpu && gpu !== det.gpu) o.gpu = gpu;
		for (const k of ["vram", "ram", "ramBw", "gpuBw", "cpuThreads"]) {
			const raw = String(fd.get(k) || "").trim();
			if (raw === "") continue;
			const n = Number(raw);
			if (!Number.isFinite(n) || n < 0) continue;
			o[k] = n; // valeur confirmée par l'utilisateur, même si identique à la détection
		}
		saveLocalOverrides(o);
		editing = false;
		draw();
	});

	function draw() {
		const m = models.find((x) => x.id === modelSelect.value) || models[0];
		if (!m) return;
		const q = QUANTA.find((x) => x.key === quantSelect.value) || QUANTA[0];
		const need = m.self_host[q.field];
		const activeB = m.params_active_b != null ? m.params_active_b : m.params_total_b;
		const activeGB = activeB * q.bpp;

		const catKey = catSelect.value;
		const bandKey = priceSelect.value;
		const hwFiltered = hw.filter((h) =>
			(catKey === "all" || h.category === catKey) &&
			(bandKey === "all" || (bandOf(h.price_usd) || {}).key === bandKey));

		const rows = hwFiltered
			.map((h) => {
				const fits = h.vram_gb >= need;
				const tok = eff * h.bw_gbs / activeGB;
				return { h, fits, tok };
			})
			.sort((a, b) => (b.fits - a.fits) || (b.tok - a.tok));

		const local = localRowHtml(need, activeGB);

		tbody.innerHTML = local.html + rows
			.map(({ h, fits, tok }) => {
				/* TDP absent (constructeur muet, ex. Apple) : on affiche n.c. plutôt qu'un chiffre inventé. */
				const hasTdp = h.tdp_w != null;
				const elecCell = hasTdp ? "$" + (h.tdp_w / 1000 * elec).toFixed(2) : '<span class="na">--</span>';
				const tdpCell = hasTdp ? h.tdp_w + " W" : '<span class="na" title="non publié par le constructeur">n.c.</span>';
				/* Liens vers la source des prix et des caractéristiques (https uniquement, sans doublon). */
				const srcs = [["prix", h.source], ["fiche", h.spec_source]]
					.filter(([, u], i, all) => u && /^https:\/\//.test(u) && all.findIndex(([, v]) => v === u) === i);
				const srcLinks = srcs.map(([label, u]) => ' · <a href="' + esc(u) + '" target="_blank" rel="noopener">' + label + "</a>").join("");
				return (
					"<tr" + (fits ? "" : ' class="row-dim"') + ">" +
					'<td><span class="cell-main"><a href="hosting.html#vram=' + h.vram_gb + '">' + esc(h.name) + "</a></span>" +
					' <span class="badge">' + esc(h.brand) + " " + h.year + "</span>" +
					'<div class="cell-sub">' + esc(catLabel(h.category)) + " · " + '<span class="hw-note">' + esc(h.note) + "</span>" + srcLinks + "</div></td>" +
					'<td class="num">' + h.vram_gb + " Go</td>" +
					'<td class="num dim">' + h.bw_gbs + " GB/s</td>" +
					'<td class="num dim">' + tdpCell + "</td>" +
					'<td class="num dim">' + elecCell + "</td>" +
					'<td class="num">$' + h.price_usd.toLocaleString("en-US") + "</td>" +
					'<td class="num">' +
					(fits
						? '<span class="pos">' + (tok >= 10 ? tok.toFixed(0) : tok.toFixed(1)) + "</span>"
						: '<span class="na">--</span>') +
					"</td>" +
					"<td>" +
					(fits
						? '<span class="badge open">TIENT</span>'
						: '<span class="badge nope">TROP PETIT</span>') +
					"</td></tr>"
				);
			})
			.join("");

		const nFit = rows.filter((r) => r.fits).length;
		const best = rows.find((r) => r.fits);
		countEl.textContent =
			nFit + " / " + hwFiltered.length + " configurations tiennent " + m.name + " @ " + q.label +
			" (" + need.toFixed(1) + " Go)" +
			(best ? " — max ~" + fmtTok(best.tok) + " tok/s (" + best.h.name + ")" : "") +
			(local.verdict
				? " · ce poste : " + (local.verdict.fits
					? "oui, en " + local.verdict.where + (local.verdict.tok ? " (~" + fmtTok(local.verdict.tok) + " tok/s)" : "")
					: "non")
				: "");
	}

	modelSelect.addEventListener("change", draw);
	quantSelect.addEventListener("change", () => draw());
	draw();
}

/* ---------- page comparateur ---------- */

/* Sélection de 2 à 4 modèles, portée par l'URL (?m=id1,id2) : un lien partageable,
   sans aucune donnée saisie à stocker ; tout vient de data/models.json. */
const CMP_MAX = 4;
const CMP_MIN = 2;

function cmpIdsFromUrl(known) {
	const raw = new URLSearchParams(location.search).get("m") || "";
	const ids = [];
	for (const id of raw.split(",")) {
		const t = id.trim();
		if (t && known.has(t) && !ids.includes(t)) ids.push(t);
	}
	return ids.slice(0, CMP_MAX);
}

function cmpWriteUrl(ids) {
	const url = new URL(location.href);
	if (ids.length) url.search = "?m=" + ids.map(encodeURIComponent).join(",");
	else url.searchParams.delete("m");
	history.replaceState(null, "", url);
}

/* Lignes du tableau. num : valeur comparable ; show : rendu ; better : "max", "min" ou null
   (pas de meilleur, par exemple pour la taille). digits : précision de l'écart affiché.
   gu : unité de l'écart affiché (défaut "pts" ; "" si la valeur a déjà son unité, comme le contexte). */
function cmpRows(dataset) {
	const rows = [];
	const group = (label) => rows.push({ group: label });
	const row = (o) => rows.push(o);

	group("Général");
	row({ label: "Labo", text: (m) => esc(m.lab) });
	row({ label: "Poids ouverts", text: (m) => (m.open_weights ? "oui" : "non") });
	row({ label: "Contexte", num: (m) => m.context_tokens, better: "max", digits: 0, gu: "",
		fmtDelta: (x) => (x > 0 ? "+" : x < 0 ? "−" : "") + fmt.context(Math.abs(x)).replace(/^\$/, ""),
		show: (m) => fmt.context(m.context_tokens) });
	row({ label: "Taille (poids)", num: (m) => m.params_total_b, better: null, digits: 1,
		show: (m) => (m.params_total_b != null ? sizeLabel(m) : '<span class="na">--</span>') });

	group("Prix (OpenRouter)");
	row({ label: "$ mélangé / M tokens", num: priceOf, better: "min", digits: 2, gu: "$", show: (m) => fmt.price(priceOf(m)) });
	row({ label: "$ entrée / M", num: (m) => (m.pricing ? m.pricing.in_per_m : null), better: "min", digits: 2, gu: "$",
		show: (m) => fmt.price(m.pricing ? m.pricing.in_per_m : null) });
	row({ label: "$ sortie / M", num: (m) => (m.pricing ? m.pricing.out_per_m : null), better: "min", digits: 2, gu: "$",
		show: (m) => fmt.price(m.pricing ? m.pricing.out_per_m : null) });

	const quants = quantDefs(dataset);
	group("Quantifications (VRAM des poids)");
	for (const q of quants) {
		row({ label: "VRAM " + q.label, num: (m) => (m.self_host ? m.self_host[q.field] : null), better: "min", digits: 1, gu: "Go",
			show: (m) => {
				const v = m.self_host ? m.self_host[q.field] : null;
				return v == null ? '<span class="na">--</span>' : v.toFixed(v < 10 ? 1 : 0) + " Go";
			} });
	}
	const q4 = quants.find((q) => q.key === "q4");
	if (q4) {
		row({ label: "AA ≈ en " + q4.label, num: (m) => {
				const aa = bmValue(m, "aa_intelligence");
				const loss = aaQuantLossPct(m, "q4");
				return aa == null || loss == null || !m.open_weights ? null : aa * (1 - loss / 100);
			}, better: "max", digits: 1,
			show: (m) => {
				const aa = bmValue(m, "aa_intelligence");
				const loss = aaQuantLossPct(m, "q4");
				return aa == null || loss == null || !m.open_weights
					? '<span class="na">--</span>'
					: "≈ " + (aa * (1 - loss / 100)).toFixed(1);
			} });
	}

	let cat = null;
	for (const d of benchDefs(dataset._meta)) {
		if (d.category !== cat) {
			cat = d.category;
			group("Benchmarks · " + cat);
		}
		row({ label: d.label, num: (m) => bmValue(m, d.key), better: "max", digits: 1,
			show: (m) => {
				const b = m.benchmarks[d.key];
				if (!b || b.value == null) return '<span class="na">--</span>';
				const unit = b.unit != null ? b.unit : d.unit || "";
				return Number(b.value).toFixed(1) + (unit ? " " + esc(unit) : "") +
					(d.key === "aa_intelligence" ? aaStar(m) : "");
			} });
	}
	return rows;
}

/* Écart à la meilleure valeur, en valeur absolue : unité, puis pourcentage de la meilleure valeur. */
function cmpGapText(v, best, fmtAbs, unit) {
	const diff = Math.abs(v - best);
	const absTxt = fmtAbs(diff) + (unit ? " " + unit : "");
	if (!best) return absTxt;
	const pct = (diff / Math.abs(best)) * 100;
	return absTxt + " · " + (pct >= 10 ? pct.toFixed(0) : pct.toFixed(1)) + " %";
}

function renderComparator(dataset) {
	const root = document.querySelector("#cmp-root");
	if (!root) return;
	const byId = new Map(dataset.models.map((m) => [m.id, m]));
	const input = document.querySelector("#cmp-search");
	const results = document.querySelector("#cmp-results");
	const chips = document.querySelector("#cmp-chips");
	const hint = document.querySelector("#cmp-hint");
	const table = document.querySelector("#cmp-table");
	const rows = cmpRows(dataset);
	let ids = cmpIdsFromUrl(new Set(byId.keys()));

	const label = (m) => esc(m.name);

	function drawPicker() {
		const q = input.value.trim().toLowerCase();
		const list = dataset.models
			.filter((m) => !ids.includes(m.id))
			.filter((m) => !q || (m.name + " " + m.lab + " " + m.id).toLowerCase().includes(q))
			.sort((a, b) => (bmValue(b, "aa_intelligence") ?? -1) - (bmValue(a, "aa_intelligence") ?? -1) || a.name.localeCompare(b.name))
			.slice(0, 15);
		const full = ids.length >= CMP_MAX;
		results.innerHTML = list.length
			? list.map((m) => {
				const aa = bmValue(m, "aa_intelligence");
				return '<button type="button" data-add="' + encodeURIComponent(m.id) + '"' + (full ? " disabled" : "") + ">" +
					label(m) + ' <span class="faint">' + esc(m.lab) + (aa != null ? " · AA " + aa.toFixed(1) : "") + "</span></button>";
			}).join("")
			: '<span class="na">aucun modèle ne correspond</span>';
	}

	function drawChips() {
		chips.innerHTML = ids.map((id) => {
			const m = byId.get(id);
			return '<span class="cmp-chip">' + label(m) +
				'<button type="button" data-remove="' + encodeURIComponent(id) + '" aria-label="retirer ' + label(m) + '">×</button></span>';
		}).join("") || '<span class="na">aucun modèle sélectionné</span>';
	}

	function drawTable() {
		if (ids.length < CMP_MIN) {
			table.innerHTML = "";
			hint.textContent = "Sélectionnez au moins " + CMP_MIN + " modèles (" + CMP_MAX + " maximum).";
			return;
		}
		hint.textContent = "Le meilleur de chaque ligne est en vert ✓ ; les autres affichent leur écart à ce meilleur, en unité puis en %.";
		const models = ids.map((id) => byId.get(id));
		const head = "<thead><tr><th>Critère</th>" +
			models.map((m) => '<th class="num"><a href="providers.html#model=' + encodeURIComponent(m.id) + '">' + label(m) + "</a>" +
				'<div class="cell-sub">' + esc(m.lab) + "</div></th>").join("") +
			"</tr></thead>";

		const body = rows.map((r) => {
			const span = models.length + 1;
			if (r.group) return '<tr class="cmp-group"><td colspan="' + span + '">' + esc(r.group) + "</td></tr>";
			if (r.text) {
				return "<tr><td>" + esc(r.label) + "</td>" + models.map((m) => '<td class="num dim">' + r.text(m) + "</td>").join("") + "</tr>";
			}
			const values = models.map((m) => r.num(m));
			const present = values.filter((v) => v != null);
			const best = present.length >= 2 && r.better
				? (r.better === "max" ? Math.max(...present) : Math.min(...present))
				: null;
			const d = r.digits || 0;
			const absFmt = r.fmtDelta || ((x) => x.toFixed(d));
			const unit = r.gu !== undefined ? r.gu : "pts";
			const cells = models.map((m, i) => {
				const v = values[i];
				if (v == null) return '<td class="num"><span class="na">--</span></td>';
				const shown = r.show(m);
				if (best == null) return '<td class="num">' + shown + "</td>";
				if (v === best) return '<td class="num cmp-best">' + shown + "</td>";
				return '<td class="num">' + shown + '<span class="cmp-gap">' + cmpGapText(v, best, absFmt, unit) + "</span></td>";
			}).join("");
			return "<tr><td>" + esc(r.label) + "</td>" + cells + "</tr>";
		}).join("");
		table.innerHTML = head + "<tbody>" + body + "</tbody>";
	}

	function draw() {
		drawPicker();
		drawChips();
		drawTable();
		cmpWriteUrl(ids);
	}

	input.addEventListener("input", drawPicker);
	results.addEventListener("click", (e) => {
		const b = e.target.closest("[data-add]");
		if (!b || ids.length >= CMP_MAX) return;
		ids.push(decodeURIComponent(b.dataset.add));
		input.value = "";
		draw();
	});
	chips.addEventListener("click", (e) => {
		const b = e.target.closest("[data-remove]");
		if (!b) return;
		const id = decodeURIComponent(b.dataset.remove);
		ids = ids.filter((x) => x !== id);
		draw();
	});
	draw();
}

/* ---------- boot ---------- */

(async function boot() {
	let dataset;
	try {
		dataset = await loadDataset();
	} catch (err) {
		console.error(err);
		showBootError(
			"Échec du chargement de data/models.json (" + esc(err.message) + ") — " +
			"exécuter scripts/fetch_pricing.py puis scripts/build_dataset.py."
		);
		return;
	}
	// Bascule de la hiérarchie : posée avant les rendus, pour qu'une erreur ailleurs ne la rende pas inerte.
	setupLadderSwitch();
	try {
		renderStatusBar(dataset);
		renderDashboard(dataset);
		renderAaBands(dataset);
		renderAaLadder(dataset);
		renderModelsTable(dataset);
		renderCosts(dataset);
		renderProviders(dataset);
		renderHosting(dataset);
		renderHardware(dataset);
		renderComparator(dataset);
		renderEciPage(dataset);
		renderEciTime(dataset);
		renderEciCoverage(dataset);
		const stamp = document.querySelector("#generated-at");
		if (stamp) stamp.textContent = fmt.unixToISO(dataset._meta.generated_at_utc);
		const pricingStamp = document.querySelector("#pricing-at");
		if (pricingStamp)
			pricingStamp.textContent = fmt.unixToISO(dataset._meta.pricing_fetched_at_utc);
	} catch (err) {
		console.error(err);
		showBootError("Erreur d'affichage de la page (" + esc(err.message) + ") — voir la console du navigateur.");
	}
})();

function showBootError(msg) {
	const body = document.querySelector(".wrap");
	if (!body) return;
	body.insertAdjacentHTML(
		"afterbegin",
		'<div class="panel"><div class="panel-body" style="color:var(--red)">' + msg + "</div></div>"
	);
}

// Infobulle des descriptions (💬) : affichée dans un élément fixe du <body>,
// donc jamais rognée par un conteneur (.panel a overflow: hidden) et toujours dans la fenêtre.
(function () {
	let tip = null;
	const badgeOf = (e) => (e.target && e.target.closest ? e.target.closest(".desc-badge") : null);
	function show(el) {
		const text = el.getAttribute("data-desc");
		if (!text) return;
		if (!tip) {
			tip = document.createElement("div");
			tip.className = "desc-tip";
			tip.setAttribute("role", "tooltip");
			document.body.appendChild(tip);
		}
		tip.textContent = text;
		tip.style.display = "block";
		const r = el.getBoundingClientRect();
		const margin = 8;
		const w = tip.offsetWidth;
		const h = tip.offsetHeight;
		let left = r.left + r.width / 2 - w / 2;
		left = Math.max(margin, Math.min(left, window.innerWidth - w - margin));
		let top = r.top - h - 8;
		if (top < margin) top = r.bottom + 8;
		tip.style.left = left + "px";
		tip.style.top = top + "px";
	}
	function hide() {
		if (tip) tip.style.display = "none";
	}
	document.addEventListener("mouseover", (e) => { const el = badgeOf(e); if (el) show(el); });
	document.addEventListener("mouseout", (e) => { if (badgeOf(e)) hide(); });
	document.addEventListener("focusin", (e) => { const el = badgeOf(e); if (el) show(el); });
	document.addEventListener("focusout", (e) => { if (badgeOf(e)) hide(); });
	window.addEventListener("scroll", hide, true);
	window.addEventListener("resize", hide);
})();
