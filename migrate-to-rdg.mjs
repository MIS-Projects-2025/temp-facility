// TanStack Table -> react-data-grid
// Run once from the Laravel project root (VS Code terminal):  node migrate-to-rdg.mjs
import fs from "node:fs";
import path from "node:path";
import { execSync } from "node:child_process";

const ROOT = process.cwd();
const JS = path.join(ROOT, "resources/js");
const OLD = path.join(JS, "Components/tanStackTable");
const NEW = path.join(JS, "Components/dataGrid");
const HOOK = ["js", "jsx"]
	.map((ext) => path.join(JS, "Hooks/useEditableTable." + ext))
	.find((file) => fs.existsSync(file));

const fail = (message) => {
	console.error("Stopped, nothing changed: " + message);
	process.exit(1);
};
if (!fs.existsSync(path.join(ROOT, "package.json"))) fail("run this from the project root.");
if (!fs.existsSync(OLD)) fail("Components/tanStackTable not found (already migrated?).");
if (!HOOK) fail("Hooks/useEditableTable.js(x) not found.");
if (fs.existsSync(NEW)) fail("Components/dataGrid already exists.");

/* ------------------------------------------------------------------ hook */
const hookSource = String.raw`import { useCallback, useMemo, useState } from "react";
import getObjectChanges from "@/Utils/getObjectChanges";

const EMPTY = [];
let newRowCount = 0;

const fresh = (source) => ({
	source,
	rows: source,
	editedRows: {},
	rowSelection: {},
	changes: [],
});

// blur handlers commit even when nothing changed, so ignore those
const isSame = (a, b) =>
	a === b ||
	(a == null && b === "") ||
	(!!a && !!b && typeof a === "object" && JSON.stringify(a) === JSON.stringify(b));

const resolve = (next, prev) => (typeof next === "function" ? next(prev) : next);

export function useEditableTable(data, columns, options = {}) {
	const source = data?.length ? data : EMPTY;
	const [state, setState] = useState(() => fresh(source));

	// new server data (search, paging, reload) discards local edits
	if (state.source !== source) setState(fresh(source));

	const setData = useCallback(
		(next) => setState((s) => ({ ...s, rows: resolve(next, s.rows) })),
		[],
	);
	const setEditedRows = useCallback(
		(next) => setState((s) => ({ ...s, editedRows: resolve(next, s.editedRows) })),
		[],
	);
	const setRowSelection = useCallback(
		(next) => setState((s) => ({ ...s, rowSelection: resolve(next, s.rowSelection) })),
		[],
	);

	const updateData = useCallback((rowIndex, key, value) => {
		setState((s) => {
			const row = s.rows[rowIndex];
			if (!row || isSame(row[key], value)) return s;
			const nextRow = { ...row, [key]: value };
			const rows = s.rows.slice();
			rows[rowIndex] = nextRow;
			return { ...s, rows, editedRows: { ...s.editedRows, [nextRow.id]: nextRow } };
		});
	}, []);

	const handleAddNewRow = () => {
		newRowCount += 1;
		const row = {
			id: "new_" + Date.now() + "_" + newRowCount,
			isNew: true,
			...(options.createEmptyRow?.() ?? {}),
		};
		setState((s) => ({ ...s, rows: [row, ...s.rows] }));
	};

	const handleResetChanges = () => {
		const dirty =
			Object.keys(state.editedRows).length > 0 || state.rows !== state.source;
		if (dirty && !window.confirm("Discard all changes?")) return;
		setState(fresh(source));
	};

	const getChanges = () => {
		const original = Object.fromEntries(source.map((row) => [row.id, row]));
		const changes = getObjectChanges(state.editedRows, original);
		setState((s) => ({ ...s, changes }));
		return changes;
	};

	const multiple = options.isMultipleSelection === true;

	const table = useMemo(
		() => ({
			rows: state.rows,
			columns,
			multiple,
			rowSelection: state.rowSelection,
			setRowSelection,
			resetRowSelection: () => setRowSelection({}),
			getState: () => ({ rowSelection: state.rowSelection }),
			options: { meta: { updateData } },
		}),
		[state.rows, state.rowSelection, columns, multiple, setRowSelection, updateData],
	);

	return {
		table,
		editedRows: state.editedRows,
		changes: state.changes,
		setData,
		setEditedRows,
		updateData,
		handleAddNewRow,
		handleResetChanges,
		getChanges,
	};
}

export default useEditableTable;
`;

/* ------------------------------------------------------------------ grid */
const gridSource = String.raw`import { useCallback, useLayoutEffect, useMemo, useRef, useState } from "react";
import ReactDataGrid, { SelectColumn } from "react-data-grid";
import "react-data-grid/lib/styles.css";
import "./DataGrid.css";
import DefaultEditableColumn from "./DefaultEditableColumn";

const MIN_ROW = 36;
const stop = (event) => event.stopPropagation();
const rowKey = (row) => String(row.id);

const readValue = (def, row, index) => {
	if (def.accessorFn) return def.accessorFn(row, index);
	return def.accessorKey?.split(".").reduce((value, key) => value?.[key], row);
};

// Reports the natural height of a cell so the row can grow to fit it.
// It also keeps the grid from stealing focus and arrow keys from inputs.
function Measured({ rowId, colKey, onHeight, children }) {
	const ref = useRef(null);
	useLayoutEffect(() => {
		const element = ref.current;
		const observer = new ResizeObserver(() =>
			onHeight(rowId, colKey, element.offsetHeight),
		);
		observer.observe(element);
		return () => observer.disconnect();
	}, [rowId, colKey, onHeight]);

	return (
		<div
			ref={ref}
			className="app-cell-content"
			onClick={stop}
			onDoubleClick={stop}
			onContextMenu={stop}
			onKeyDown={stop}
		>
			{children}
		</div>
	);
}

function CellContent({ def, colKey, row, index, table }) {
	const Cell = def.cell || DefaultEditableColumn.cell;
	return (
		<Cell
			table={table}
			row={{ id: rowKey(row), index, original: row }}
			column={{ id: def.id || colKey.replace(/\./g, "_"), columnDef: def }}
			getValue={() => readValue(def, row, index)}
		/>
	);
}

// Takes the whole height left below the grid's top edge.
function useFillHeight(ref, bottomOffset) {
	const [height, setHeight] = useState(480);
	useLayoutEffect(() => {
		const element = ref.current;
		const fit = () => {
			let top = element.getBoundingClientRect().top;
			for (let p = element.parentElement; p; p = p.parentElement) top += p.scrollTop;
			setHeight(Math.max(320, Math.floor(window.innerHeight - top - bottomOffset)));
		};
		fit();
		const observer = new ResizeObserver(fit);
		observer.observe(document.body);
		observer.observe(element.parentElement);
		window.addEventListener("resize", fit);
		return () => {
			observer.disconnect();
			window.removeEventListener("resize", fit);
		};
	}, [ref, bottomOffset]);
	return height;
}

export default function DataGrid({ table, isTableLoading, height, bottomOffset = 24 }) {
	const containerRef = useRef(null);
	const fillHeight = useFillHeight(containerRef, bottomOffset);
	const [heights, setHeights] = useState({});

	const onHeight = useCallback((rowId, colKey, value) => {
		setHeights((all) =>
			all[rowId]?.[colKey] === value
				? all
				: { ...all, [rowId]: { ...all[rowId], [colKey]: value } },
		);
	}, []);

	const indexById = useMemo(
		() => new Map(table.rows.map((row, index) => [rowKey(row), index])),
		[table.rows],
	);

	const columns = useMemo(() => {
		const convert = (def) => {
			const name = typeof def.header === "function" ? def.header() : def.header;
			if (def.columns) {
				return { name, children: def.columns.filter((c) => !c.meta?.hidden).map(convert) };
			}
			const key = String(def.id || def.accessorKey || def.header);
			const size = def.size || 150;
			return {
				key,
				name,
				// small columns stay fixed, the rest share the leftover width
				width: size <= 80 ? size : "minmax(" + size + "px, " + size + "fr)",
				minWidth: Math.min(size, 80),
				resizable: true,
				cellClass: "app-cell",
				renderCell: ({ row }) => (
					<Measured rowId={rowKey(row)} colKey={key} onHeight={onHeight}>
						<CellContent
							def={def}
							colKey={key}
							row={row}
							index={indexById.get(rowKey(row))}
							table={table}
						/>
					</Measured>
				),
			};
		};

		const visible = table.columns.filter((c) => c.id !== "select" && !c.meta?.hidden);
		const selectable = table.multiple || table.columns.some((c) => c.id === "select");
		return [...(selectable ? [SelectColumn] : []), ...visible.map(convert)];
	}, [table, indexById, onHeight]);

	const selectedRows = useMemo(
		() => new Set(Object.keys(table.rowSelection)),
		[table.rowSelection],
	);

	const rowHeight = useCallback(
		(row) => Math.max(MIN_ROW, ...Object.values(heights[rowKey(row)] || {}).map((h) => h + 8)),
		[heights],
	);

	return (
		<div
			ref={containerRef}
			className="relative w-full min-w-0 my-2"
			style={{ height: height || fillHeight }}
		>
			<ReactDataGrid
				className="app-grid"
				columns={columns}
				rows={table.rows}
				rowKeyGetter={rowKey}
				rowHeight={rowHeight}
				headerRowHeight={32}
				selectedRows={selectedRows}
				onSelectedRowsChange={(keys) =>
					table.setRowSelection(Object.fromEntries([...keys].map((key) => [key, true])))
				}
				rowClass={(row, index) =>
					row.isNew ? "app-row-new" : index % 2 === 0 ? "app-row-even" : undefined
				}
				renderers={{
					noRowsFallback: <div className="app-grid-empty">No records found</div>,
				}}
			/>
			{isTableLoading && (
				<span className="absolute top-1/2 left-1/2 loading loading-spinner loading-md" />
			)}
		</div>
	);
}
`;

/* Unlayered on purpose: it must win over the grid's own @layer rdg styles */
const cssSource = String.raw`.app-grid {
	block-size: 100%;
	inline-size: 100%;
	border: 1px solid var(--color-base-300);
	--rdg-color: var(--color-base-content);
	--rdg-background-color: var(--color-base-100);
	--rdg-header-background-color: var(--color-base-200);
	--rdg-border-color: var(--color-base-300);
	--rdg-row-hover-background-color: var(--color-base-200);
	--rdg-row-selected-background-color: color-mix(in oklab, var(--color-primary) 18%, var(--color-base-100));
	--rdg-row-selected-hover-background-color: color-mix(in oklab, var(--color-primary) 26%, var(--color-base-100));
	--rdg-selection-color: var(--color-primary);
}

.app-grid .app-cell {
	display: flex;
	align-items: center;
	padding-inline: 4px;
	overflow: visible;
	white-space: normal;
	line-height: 1.4;
}

.app-grid .app-cell-content {
	position: relative;
	width: 100%;
	min-width: 0;
}

.app-grid .app-row-even {
	background-color: var(--color-base-200);
}

.app-grid .app-row-new {
	background-color: color-mix(in oklab, var(--color-warning) 12%, var(--color-base-100));
}

.app-grid-empty {
	grid-column: 1 / -1;
	padding: 2rem;
	text-align: center;
	opacity: 0.6;
}
`;

/* ------------------------------------------------------------------ apply */
const run = (command) => {
	console.log("> " + command);
	execSync(command, { stdio: "inherit" });
};
const manager = fs.existsSync("pnpm-lock.yaml") ? "pnpm" : fs.existsSync("yarn.lock") ? "yarn" : "npm";

const backup = path.join(ROOT, ".rdg-backup-" + Date.now());
fs.cpSync(JS, path.join(backup, "resources/js"), { recursive: true });
for (const file of ["package.json", "package-lock.json", "yarn.lock", "pnpm-lock.yaml"]) {
	if (fs.existsSync(file)) fs.copyFileSync(file, path.join(backup, file));
}
console.log("Backup: " + backup);

// pinned: this release supports both React 18 and 19
run(
	{
		npm: "npm install react-data-grid@7.0.0-beta.47 --save-exact",
		yarn: "yarn add react-data-grid@7.0.0-beta.47 --exact",
		pnpm: "pnpm add react-data-grid@7.0.0-beta.47 --save-exact",
	}[manager],
);

const dropped = ["TanstackTable.jsx", "TableBody.jsx", "TableHeader.jsx"];
fs.mkdirSync(NEW, { recursive: true });
for (const name of fs.readdirSync(OLD)) {
	if (!dropped.includes(name)) {
		fs.cpSync(path.join(OLD, name), path.join(NEW, name), { recursive: true });
	}
}
fs.writeFileSync(path.join(NEW, "DataGrid.jsx"), gridSource);
fs.writeFileSync(path.join(NEW, "DataGrid.css"), cssSource);
fs.writeFileSync(HOOK, hookSource);
fs.rmSync(OLD, { recursive: true, force: true });

const walk = (dir) =>
	fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
		const full = path.join(dir, entry.name);
		if (entry.isDirectory()) return walk(full);
		return /\.(jsx?|tsx?)$/.test(entry.name) ? [full] : [];
	});

for (const file of walk(JS)) {
	const before = fs.readFileSync(file, "utf8");
	let after = before
		.replace(/tanStackTable\/TanstackTable/g, "dataGrid/DataGrid")
		.replace(/tanStackTable\//g, "dataGrid/")
		.replace(/\bTanstackTable\b/g, "DataGrid");
	// this page has pagination under the grid, so leave room for it
	if (path.basename(file) === "ChecklistAssetList.jsx") {
		after = after.replace(
			"<DataGrid table={table} />",
			"<DataGrid table={table} bottomOffset={96} />",
		);
	}
	if (after !== before) {
		fs.writeFileSync(file, after);
		console.log("updated " + path.relative(ROOT, file));
	}
}

const sources = walk(JS).map((file) => [file, fs.readFileSync(file, "utf8")]);
const unused = ["@tanstack/react-table", "@tanstack/react-virtual"].filter((name) => {
	const users = sources.filter(([, text]) => text.includes(name));
	users.forEach(([file]) =>
		console.warn("Still imports " + name + ": " + path.relative(ROOT, file)),
	);
	const pkg = JSON.parse(fs.readFileSync("package.json", "utf8"));
	return users.length === 0 && (pkg.dependencies?.[name] || pkg.devDependencies?.[name]);
});
if (unused.length) {
	run(manager + (manager === "npm" ? " uninstall " : " remove ") + unused.join(" "));
}

console.log("\nDone. Restart the Vite dev server.");
