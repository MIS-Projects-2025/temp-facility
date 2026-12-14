import { useCallback, useMemo, useState } from "react";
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
