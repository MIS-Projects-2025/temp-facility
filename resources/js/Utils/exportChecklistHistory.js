// Manila has no DST. ExcelJS writes JS Dates as UTC, so shifting by +8h makes
// Excel show Manila wall-clock time instead of the viewer's machine time.
const MANILA_OFFSET_MS = 8 * 60 * 60 * 1000;
const DATE_FMT = "yyyy-mm-dd hh:mm";

const toCell = (iso) => {
	if (!iso) return null;
	const t = new Date(iso).getTime();
	return Number.isNaN(t) ? null : new Date(t + MANILA_OFFSET_MS);
};

const asValue = (value, inputType) => {
	if (inputType === "number" && value !== null && value !== "" && Number.isFinite(Number(value))) {
		return Number(value);
	}
	return value ?? null;
};

const slug = (s) =>
	String(s ?? "")
		.toLowerCase()
		.replace(/[^a-z0-9]+/g, "-")
		.replace(/^-|-$/g, "")
		.slice(0, 40);

// ---------------------------------------------------------------------------
// Fetch (paged, so a big range never becomes one giant response)
// ---------------------------------------------------------------------------

export async function fetchExportData(params, { signal, onProgress } = {}) {
	const clean = Object.fromEntries(
		Object.entries(params).filter(([, v]) => v !== null && v !== undefined && v !== ""),
	);

	const all = [];
	let page = 1;
	let lastPage = 1;

	do {
		const qs = new URLSearchParams({ ...clean, page });
		const res = await fetch(`${route("api.checklist-instance.export")}?${qs}`, {
			headers: { Accept: "application/json", "X-Requested-With": "XMLHttpRequest" },
			credentials: "same-origin",
			signal,
		});
		const json = await res.json().catch(() => ({}));

		if (!res.ok) {
			const firstError = Object.values(json.errors ?? {})[0]?.[0];
			throw new Error(json.message ?? firstError ?? `Export failed (${res.status})`);
		}

		all.push(...json.instances);
		lastPage = json.meta.lastPage;
		onProgress?.(all.length, json.meta.total);
		page += 1;
	} while (page <= lastPage);

	return all;
}

// ---------------------------------------------------------------------------
// Workbook
// ---------------------------------------------------------------------------

const SUBMISSION_COLUMNS = [
	{ header: "Submission #", key: "id", width: 13 },
	{ header: "Checklist", key: "checklist", width: 32 },
	{ header: "Form control no.", key: "form", width: 18 },
	{ header: "Asset(s)", key: "assets", width: 22 },
	{ header: "Submitted by", key: "by", width: 24 },
	{ header: "Submitted at", key: "at", width: 18 },
	{ header: "Type", key: "type", width: 11 },
	{ header: "Items answered", key: "answered", width: 15 },
	{ header: "Late items", key: "lateItems", width: 11 },
	{ header: "Review status", key: "review", width: 24 },
	{ header: "Reviewed by", key: "reviewer", width: 24 },
	{ header: "Reviewed at", key: "reviewedAt", width: 18 },
	{ header: "Notes", key: "notes", width: 40 },
];

const RESULT_COLUMNS = [
	{ header: "Submission #", key: "id", width: 13 },
	{ header: "Checklist", key: "checklist", width: 30 },
	{ header: "Asset", key: "asset", width: 18 },
	{ header: "Location", key: "location", width: 20 },
	{ header: "Schedule", key: "schedule", width: 16 },
	{ header: "Item", key: "item", width: 30 },
	{ header: "Criteria", key: "criteria", width: 32 },
	{ header: "Status", key: "status", width: 16 },
	{ header: "Remarks", key: "remarks", width: 36 },
	{ header: "Period start", key: "periodStart", width: 18 },
	{ header: "Period end", key: "periodEnd", width: 18 },
	{ header: "Checked at", key: "checkedAt", width: 18 },
	{ header: "Timeliness", key: "timeliness", width: 15 },
	{ header: "Checked by", key: "checkedBy", width: 24 },
	{ header: "Review status", key: "review", width: 24 },
];

function addSheet(wb, name, columns, { dateKeys = [], wrapKeys = [] } = {}) {
	const ws = wb.addWorksheet(name, { views: [{ state: "frozen", ySplit: 1 }] });
	ws.columns = columns;

	dateKeys.forEach((k) => {
		ws.getColumn(k).numFmt = DATE_FMT;
	});
	wrapKeys.forEach((k) => {
		ws.getColumn(k).alignment = { wrapText: true, vertical: "top" };
	});

	const header = ws.getRow(1);
	header.font = { bold: true, color: { argb: "FFFFFFFF" } };
	header.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF1F4E78" } };
	header.alignment = { vertical: "middle", wrapText: true };
	header.height = 22;
	return ws;
}

export async function buildWorkbook(instances, { from, to }) {
	const mod = await import("exceljs");
	const ExcelJS = mod.default ?? mod;

	const wb = new ExcelJS.Workbook();
	wb.creator = "Checklist system";
	wb.created = new Date();

	const submissions = addSheet(wb, "Submissions", SUBMISSION_COLUMNS, {
		dateKeys: ["at", "reviewedAt"],
		wrapKeys: ["notes"],
	});
	const results = addSheet(wb, "Item results", RESULT_COLUMNS, {
		dateKeys: ["periodStart", "periodEnd", "checkedAt"],
		wrapKeys: ["criteria", "remarks"],
	});

	for (const i of instances) {
		const row = submissions.addRow({
			id: i.id,
			checklist: i.checklist,
			form: i.form_control_no,
			assets: (i.assets ?? []).join(", "),
			by: i.created_by,
			at: toCell(i.created_at),
			type: i.submission_type,
			answered: i.results.length,
			lateItems: i.late_items,
			review: i.review_status,
			reviewer: i.reviewed_by,
			reviewedAt: toCell(i.reviewed_at),
			notes: i.notes,
		});
		if (i.submission_type === "Late") {
			row.getCell("type").font = { bold: true, color: { argb: "FFC00000" } };
		}

		for (const r of i.results) {
			const out = results.addRow({
				id: i.id,
				checklist: i.checklist,
				asset: r.asset,
				location: r.location,
				schedule: r.schedule,
				item: r.item,
				criteria: r.criteria,
				status: asValue(r.status, r.input_type),
				remarks: r.remarks,
				periodStart: toCell(r.period_start),
				periodEnd: toCell(r.period_end),
				checkedAt: toCell(r.checked_at),
				timeliness: r.is_late ? "Late (appeal)" : "On time",
				checkedBy: r.checked_by,
				review: i.review_status,
			});
			if (r.is_late) {
				out.getCell("timeliness").font = { bold: true, color: { argb: "FFC00000" } };
			}
		}
	}

	[submissions, results].forEach((ws) => {
		ws.autoFilter = {
			from: { row: 1, column: 1 },
			to: { row: 1, column: ws.columnCount },
		};
	});

	wb.title = `Checklist history ${from} to ${to}`;
	return wb;
}

// ---------------------------------------------------------------------------
// One call for the UI: fetch -> build -> download
// ---------------------------------------------------------------------------

export async function downloadChecklistHistory(
	{ from, to, checklistId, status, search },
	{ signal, onProgress, onBuilding } = {},
) {
	const instances = await fetchExportData(
		{ dateFrom: from, dateTo: to, checklistId, status, search },
		{ signal, onProgress },
	);

	if (instances.length === 0) return { count: 0 };

	onBuilding?.();
	const wb = await buildWorkbook(instances, { from, to });
	const buffer = await wb.xlsx.writeBuffer();

	const blob = new Blob([buffer], {
		type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
	});
	const scope = checklistId ? slug(instances[0]?.checklist) || `checklist-${checklistId}` : "all-checklists";
	const filename = `checklist-history_${scope}_${from}_to_${to}.xlsx`;

	const url = URL.createObjectURL(blob);
	const a = document.createElement("a");
	a.href = url;
	a.download = filename;
	document.body.appendChild(a);
	a.click();
	a.remove();
	setTimeout(() => URL.revokeObjectURL(url), 10_000);

	return { count: instances.length, filename };
}