import { useCallback, useLayoutEffect, useMemo, useRef, useState } from "react";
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
