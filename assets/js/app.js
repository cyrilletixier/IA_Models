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

function descTooltip(m) {
	if (!hasDesc(m)) return "";
	const d = esc(m.description.trim());
	return ' data-desc="' + d + '"';
}

function descBadge(m) {
	if (!hasDesc(m)) return "";
	return '<span class="desc-badge" title="' + esc(m.description.trim()) + '">💬</span>';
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
	return '<a class="cell-main" href="providers.html#model=' + encodeURIComponent(m.id) + '"' + descTooltip(m) + '>' +
		esc(m.name) + '</a>' + dots + descBadge(m);
}

function modelNameWithDots(m) {
	const dots = m.freshness ? freshDots(m) : "";
	return esc(m.name) + dots + (hasDesc(m) ? ' <span class="desc-badge" title="' + esc(m.description.trim()) + '">💬</span>' : "");
}

function barCell(value, max, cssClass) {
	if (value == null) return '<td class="num"><span class="na">--</span></td>';
	const pct = max > 0 ? Math.round((value / max) * 100) : 0;
	return (
		'<td class="num"><div class="bar-cell">' +
		'<div class="bar ' + cssClass + '"><span style="width:' + pct + '%"></span></div>' +
		"<span>" + value.toFixed(1) + "</span></div></td>"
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

function normalizeGpuName(renderer) {
	const s = renderer.toLowerCase();
	let name = s
		.replace(/^angle\s*\(/, "")
		.replace(/direct3d\d+.*$/, "")
		.replace(/vs_\d+.*$/, "")
		.replace(/ps_\d+.*$/, "")
		.replace(/\(.*?\)/g, "")
		.replace(/\[.*?\]/g, "")
		.trim();
	name = name.replace(/\s+/g, " ");
	return name;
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
	if (name.includes("apple m1")) return 16;
	if (name.includes("apple m2")) return 16;
	if (name.includes("apple m3")) return 18;
	if (name.includes("apple m4")) return 24;
	return null;
}

async function detectHardware() {
	const result = {
		gpu: null,
		vram: null,
		cpuCores: null,
		ram: null,
		fromWebGL: false,
		fromNavigator: false,
		vramEstimated: false,
	};

	// 1. GPU + VRAM via WebGL
	try {
		const canvas = document.createElement("canvas");
		const gl = canvas.getContext("webgl") || canvas.getContext("experimental-webgl");
		if (gl) {
			const debugRenderer = gl.getExtension("WEBGL_debug_renderer_info");
			if (debugRenderer) {
				const renderer = gl.getParameter(debugRenderer.UNMASKED_RENDERER_WEBGL);
				if (renderer) {
					result.gpu = normalizeGpuName(renderer);
					result.fromWebGL = true;
				}
			}

			let vramBytes = null;
			const videoMemExt = gl.getExtension("WEBGL_video_memory") || gl.getExtension("WEBGL_debug_memory");
			if (videoMemExt) {
				if (videoMemExt.TOTAL_GPU_MEMORY_CHROMIUM !== undefined) {
					vramBytes = gl.getParameter(videoMemExt.TOTAL_GPU_MEMORY_CHROMIUM);
				} else if (videoMemExt.GPU_MEMORY_SIZE_CHROMIUM !== undefined) {
					vramBytes = gl.getParameter(videoMemExt.GPU_MEMORY_SIZE_CHROMIUM);
				}
			}

			if (vramBytes && vramBytes > 0) {
				result.vram = Math.round(vramBytes / (1024 * 1024 * 1024));
			} else if (result.gpu) {
				result.vram = estimateVramFromGpuName(result.gpu);
				result.vramEstimated = true;
			}
		}
	} catch (e) {
		console.debug("Détection WebGL échouée:", e);
	}

	// 2. CPU / RAM via Navigator API
	try {
		if (navigator.hardwareConcurrency) {
			result.cpuCores = navigator.hardwareConcurrency;
			result.fromNavigator = true;
		}
		if (navigator.deviceMemory) {
			result.ram = navigator.deviceMemory;
			result.fromNavigator = true;
		}
	} catch (e) {
		console.debug("Détection Navigator échouée:", e);
	}

	return result;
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
		const desc = hasDesc(pick) ? '<div class="k-desc" title="' + esc(pick.description.trim()) + '">' + esc(pick.description.trim()) + '</div>' : "";
		const altLine = alts.length
			? '<div class="pick-alt">sinon : ' +
			  alts
					.map((m) => '<a href="providers.html#model=' + encodeURIComponent(m.id) + '"' + descTooltip(m) + '>' +
						esc(m.name) + "</a>" + descBadge(m))
					.join(" · ") + "</div>"
			: "";
		return (
			'<div class="kpi"><div class="k-label">' + question + "</div>" +
			'<div class="k-name">' + modelLink(pick) + badges + "</div>" +
			'<div class="k-value">' + (extra.num ?? shownVal(pick)) +
			'<span class="accent">' + extra.unit + "</span></div>" +
			'<div class="k-sub">' + extra.sub + "</div>" + desc + altLine + "</div>"
		);
	}

	/* pools */
	const codeTop = sortedBy("frontiercode2");
	const analysisTop = sortedBy("gpqa_diamond");
	const valueTop = priced
		.filter((m) => m.pricing.perf_per_dollar)
		.sort((a, b) => b.pricing.perf_per_dollar - a.pricing.perf_per_dollar);
	const hostable = models.filter((m) => m.self_host);
	const host16 = aaDesc(hostable.filter((m) => m.self_host.vram_q4_gb <= 16));
	const openAny = aaDesc(hostable);
	const longCtx = aaDesc(models.filter((m) => m.context_tokens >= 1_000_000));

	host.innerHTML =
		card("écrire du code", codeTop[0], "frontiercode2", codeTop.slice(1, 3), {
			unit: "%", sub: "FrontierCode 2.0 · " + money(codeTop[0])}) +
		card("analyser dur (GPQA)", analysisTop[0], "gpqa_diamond", analysisTop.slice(1, 3), {
			unit: "%", sub: "GPQA Diamond · " + money(analysisTop[0])}) +
		card("le meilleur rapport qualité/prix", valueTop[0], "aa_intelligence", valueTop.slice(1, 3), {
			unit: "/$", num: valueTop[0].pricing.perf_per_dollar.toFixed(0),
			sub: "indice global par dollar · " + money(valueTop[0])}) +
		card("le faire tourner chez soi · 16 Go @ Q4", host16[0], "aa_intelligence", host16.slice(1, 3), {
			unit: "", sub: "indice global · tient en " + host16[0].self_host.vram_q4_gb.toFixed(1) + " Go @ Q4"}) +
		card("l'open weights le plus costaud, RAM intendante", openAny[0], "aa_intelligence", openAny.slice(1, 3), {
			unit: "", sub: "indice global · prévoir " + openAny[0].self_host.vram_q4_gb.toFixed(1) + " Go @ Q4"}) +
		card("tronquer le moins · 1M de contexte", longCtx[0], "aa_intelligence", longCtx.slice(1, 3), {
			unit: "", sub: fmt.context(longCtx[0].context_tokens) + " tokens · " + money(longCtx[0])});

	/* top perf/$ */
	const valueRank = valueTop.slice(0, 8);
	const tbody = document.querySelector("#top-value tbody");
	if (tbody) {
		tbody.innerHTML = valueRank
			.map(
				(m, i) =>
					'<tr><td class="faint">' + (i + 1) + "</td><td>" +
					'<span class="lab-dot" style="background:' + m.lab_color + '"></span>' + modelLink(m) +
					'<span class="badge">' + esc(m.lab) + "</span></td>" +
					'<td class="num">' + fmt.num(bmValue(m, "aa_intelligence")) + "</td>" +
					'<td class="num">' + fmt.price(m.pricing.blended_per_m) + "</td>" +
					'<td class="num pos">' + m.pricing.perf_per_dollar.toFixed(2) + "</td></tr>"
			)
			.join("");
	}
}

/* ---------- page modèles ---------- */

const COLUMNS = [
	{ key: "name", label: "Modèle", sortable: true },
	{ key: "lab", label: "Labo", sortable: true },
	{ key: "context_tokens", label: "Ctx", sortable: true, num: true },
	{ key: "in", label: "$ IN /M", sortable: true, num: true },
	{ key: "out", label: "$ OUT /M", sortable: true, num: true },
	{ key: "blended", label: "$ mélangé /M", sortable: true, num: true },
	{ key: "frontiercode2", label: "Code (FC2)", sortable: true, num: true },
	{ key: "gpqa_diamond", label: "Analyse (GPQA)", sortable: true, num: true },
	{ key: "aa_intelligence", label: "Global (AA)", sortable: true, num: true },
	{ key: "perf_per_dollar", label: "Perf / $", sortable: true, num: true },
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
		case "perf_per_dollar": return m.pricing && m.pricing.perf_per_dollar ? m.pricing.perf_per_dollar : -1;
		default: return 0;
	}
}

function renderModelsTable(dataset) {
	const host = document.querySelector("#models-table");
	if (!host) return;
	const models = dataset.models;
	const maxFC = Math.max(...models.map((m) => bmValue(m, "frontiercode2") || 0), 1);
	const maxGPQA = Math.max(...models.map((m) => bmValue(m, "gpqa_diamond") || 0), 1);
	const maxAA = Math.max(...models.map((m) => bmValue(m, "aa_intelligence") || 0), 1);

	let sortKey = "aa_intelligence";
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
				c.label + '<span class="arrow"></span></th>'
		).join("") +
		"</tr>";
	const tbody = document.createElement("tbody");
	host.append(thead, tbody);

	function draw() {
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
		rows.sort((a, b) => {
			const va = sortValue(a, sortKey);
			const vb = sortValue(b, sortKey);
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
					(m.open_weights ? '<span class="badge open">OPEN</span>' : "") +
					'<div class="cell-sub">' + esc(m.id) + "</div>" +
					(hasDesc(m) ? '<div class="cell-desc-full" title="' + esc(m.description.trim()) + '">' + esc(m.description.trim()) + '</div>' : "") +
					"</td>" +
					'<td><span class="lab-dot" style="background:' + m.lab_color + '"></span>' + esc(m.lab) + "</td>" +
					'<td class="num dim">' + fmt.context(m.context_tokens) + "</td>" +
					'<td class="num">' + (p ? fmt.price(p.in_per_m) : '<span class="na">--</span>') + "</td>" +
					'<td class="num">' + (p ? fmt.price(p.out_per_m) : '<span class="na">--</span>') + "</td>" +
					'<td class="num">' + (p ? fmt.price(p.blended_per_m) : '<span class="na">--</span>') + "</td>" +
					barCell(bmValue(m, "frontiercode2"), maxFC, "code") +
					barCell(bmValue(m, "gpqa_diamond"), maxGPQA, "analyse") +
					(() => {
						const aa = m.benchmarks.aa_intelligence;
						return barCell(bmValue(m, "aa_intelligence"), maxAA, "global") +
							(aa && aa.version && aa.version.startsWith("v4")
								? '<span class="v4-tag">v4</span>'
								: "");
					})() +
					'<td class="num">' +
					(p && p.perf_per_dollar
						? '<span class="pos">' + p.perf_per_dollar.toFixed(2) + "</span>"
						: '<span class="na">--</span>') +
					"</td></tr>"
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

	draw();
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
		if (summaryEl) summaryEl.innerHTML = '<div class="provider-summary">' + parts.join("") + "</div>";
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

function renderHosting(dataset) {
	const host = document.querySelector("#hosting-table");
	if (!host) return;
	const open = dataset.models.filter((m) => m.open_weights);
	const QUANTA = quantDefs(dataset);

	let vram = 16;
	let customMode = false;
	let fitOnly = false;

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
		const rows = [...open].sort(
			(a, b) =>
				(a.self_host ? a.self_host.vram_q4_gb : Infinity) -
				(b.self_host ? b.self_host.vram_q4_gb : Infinity)
		);
		tbody.innerHTML = rows
			.map((m) => {
				const sh = m.self_host;
				let vramCells = "";
				if (sh) {
					for (const q of QUANTA) {
						const need = sh[q.field];
						const fits = gpu > 0 && need <= gpu;
						vramCells +=
							'<td class="num ' + (fits ? "fit-ok" : "fit-no") + '">' +
							(fits ? "<b>" : "") + need.toFixed(1) + (fits ? "</b>" : "") + " Go</td>";
					}
				} else {
					vramCells = '<td class="num" colspan="' + QUANTA.length + '"><span class="na">taille non publiée</span></td>';
				}
				const params =
					m.params_total_b == null
						? '<span class="na">--</span>'
						: m.params_total_b + "B" +
						  (m.params_active_b != null ? ' <span class="cell-sub">A' + m.params_active_b + "B</span>" : "");
				if (sh) {
					const smallest = sh[QUANTA[0].field];
					if (fitOnly && !(gpu > 0 && smallest <= gpu)) return "";
				} else if (fitOnly) {
					return "";
				}
				const p = m.pricing;
				return (
					"<tr>" +
					"<td>" + modelLink(m) +
					'<div class="cell-sub">' + esc(m.id) + "</div>" +
					(hasDesc(m) ? '<div class="cell-desc-full" title="' + esc(m.description.trim()) + '">' + esc(m.description.trim()) + '</div>' : "") +
					"</td>" +
					'<td><span class="lab-dot" style="background:' + m.lab_color + '"></span>' + esc(m.lab) + "</td>" +
					'<td class="num">' + params + "</td>" +
					vramCells +
					'<td class="num dim">' + (p ? fmt.price(p.blended_per_m) : '<span class="na">--</span>') + "</td>" +
					'<td class="num">' + (bmValue(m, "aa_intelligence") != null ? bmValue(m, "aa_intelligence").toFixed(1) : '<span class="na">--</span>') + "</td>" +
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
	const countEl = document.querySelector("#hw-fit-count");
	const tbody = host.querySelector("tbody");
	const bannerEl = document.querySelector("#hardware-detected-banner");

	// Détection matérielle au tout début
	detectHardware().then((detected) => {
		if (bannerEl && (detected.gpu || detected.cpuCores || detected.ram)) {
			const parts = [];
			if (detected.gpu) parts.push(esc(detected.gpu));
			if (detected.vram) {
				parts.push(detected.vramEstimated
					? "~" + detected.vram + " Go VRAM (estimé)"
					: detected.vram + " Go VRAM");
			}
			if (detected.cpuCores) parts.push(detected.cpuCores + " cœurs CPU");
			if (detected.ram) parts.push("≈" + detected.ram + " Go RAM");

			let targetVram = detected.vram;
			if (!targetVram && detected.gpu) {
				targetVram = estimateVramFromGpuName(detected.gpu);
			}
			let linkHtml = "";
			if (targetVram) {
				linkHtml = ' <a class="hw-banner-link" href="hosting.html#vram=' + targetVram + '">Voir les modèles compatibles →</a>';
			}

			const textHtml = '<span><span aria-hidden="true">🖥️</span> <strong>Matériel détecté :</strong> ' + parts.join(" · ") + '</span>';
			bannerEl.innerHTML = textHtml + linkHtml;
			bannerEl.hidden = false;
		}
	}).catch((e) => console.debug("Détection matérielle indisponible:", e));

	modelSelect.innerHTML = models
		.slice()
		.sort((a, b) => (bmValue(b, "aa_intelligence") ?? -1) - (bmValue(a, "aa_intelligence") ?? -1))
		.map((m) => '<option value="' + esc(m.id) + '">' + freshDotsText(m) + esc(m.name) + "</option>")
		.join("");

	quantSelect.innerHTML = QUANTA
		.map((q, i) => '<option value="' + q.key + '"' + (q.key === "q4" || (!QUANTA.some((x) => x.key === "q4") && i === 0) ? " selected" : "") + ">" + q.label + " (~" + Math.round(q.bpp * 8) + " bits)" + "</option>")
		.join("");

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

	function draw() {
		const m = models.find((x) => x.id === modelSelect.value) || models[0];
		if (!m) return;
		const q = QUANTA.find((x) => x.key === quantSelect.value) || QUANTA[0];
		const need = m.self_host[q.field];
		const activeB = m.params_active_b != null ? m.params_active_b : m.params_total_b;
		const activeGB = activeB * q.bpp;

		const rows = hw
			.map((h) => {
				const fits = h.vram_gb >= need;
				const tok = eff * h.bw_gbs / activeGB;
				return { h, fits, tok };
			})
			.sort((a, b) => (b.fits - a.fits) || (b.tok - a.tok));

		tbody.innerHTML = rows
			.map(({ h, fits, tok }) => {
				const elecHour = (h.tdp_w / 1000 * elec).toFixed(2);
				return (
					"<tr" + (fits ? "" : ' class="row-dim"') + ">" +
					'<td><span class="cell-main"><a href="hosting.html#vram=' + h.vram_gb + '">' + esc(h.name) + "</a></span>" +
					' <span class="badge">' + esc(h.brand) + " " + h.year + "</span>" +
					'<div class="cell-sub">' + esc(h.note) + "</div></td>" +
					'<td class="num">' + h.vram_gb + " Go</td>" +
					'<td class="num dim">' + h.bw_gbs + " GB/s</td>" +
					'<td class="num dim">' + h.tdp_w + " W</td>" +
					'<td class="num dim">$' + elecHour + "</td>" +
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
			nFit + " / " + hw.length + " configurations tiennent " + esc(m.name) + " @ " + q.label +
			" (" + need.toFixed(1) + " Go)" +
			(best ? " — max ~" + (best.tok >= 10 ? best.tok.toFixed(0) : best.tok.toFixed(1)) + " tok/s (" + esc(best.h.name) + ")" : "");
	}

	modelSelect.addEventListener("change", draw);
	quantSelect.addEventListener("change", () => draw());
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
	try {
		renderStatusBar(dataset);
		renderDashboard(dataset);
		renderModelsTable(dataset);
		renderCosts(dataset);
		renderProviders(dataset);
		renderHosting(dataset);
		renderHardware(dataset);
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