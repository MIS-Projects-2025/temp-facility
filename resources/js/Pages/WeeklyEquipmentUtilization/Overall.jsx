import { useRef, useState } from "react";
import { router } from "@inertiajs/react";
import axios from "axios";
import DataGrid, { textEditor } from "react-data-grid";
import "react-data-grid/lib/styles.css";
import { pct, num } from "./data";

export const META = [
  ["air", "AIR COMPRESSOR", "Air Compressor", "m^3 / min"],
  ["vac", "VACUUM PUMP", "Vacuum Pump", "m^3 / min"],
  ["chiller", "CHILLER", "Chiller", "TR"],
  ["gen", "GENSET", "Genset", "KW"],
];
const WIDTHS = { a: 230, b: 110, c: 90 };
const LABEL = { running: "ON", standby: "STBY", off: "OFF" };

// Excel rows 3–28 for one block, so all four grids line up like the sheet.
export function buildRows(data, key, title, name, unit, save) {
  const t = data.equipment[key];
  const r = {};
  const put = (n, a, b, c, more) => (r[n] = { id: n, a, b, c, cls: {}, ...more });
  const sumRow = (n, label, value) => put(n, label, value, "", { cls: { a: "bold", b: "bold" } });

  put(3, title, "", "", { span: true, cls: { a: "bold" } });
  sumRow(4, `TOTAL CAPACITY (${unit})`, num(t.capacity));
  sumRow(5, `CURRENT CONSUMPTION (${unit})`, num(t.used));
  sumRow(6, "TOTAL UTILIZATION", pct(t.util));
  sumRow(7, "RUNNING / STANDBY", t.running);
  put(9, `${name} Capacity (${unit})`, "", "");
  t.caps.forEach((m, i) =>
    put(10 + i, m.label, m.size, "", {
      setting: true,
      set: { b: (v) => v > 0 && save("models", [{ id: m.id, rated_capacity: v }], "patch") },
    }));
  put(13, "Total Capacity", num(t.capacity), "");
  put(15, `${name} Status`, "", "");
  t.units.forEach((u, i) =>
    put(16 + i, u.name, LABEL[u.status] ?? "—", num(u.load)));

  const total = put(16 + t.units.length, "Current Consumption", "", num(t.used), { span: true });
  if (key === "gen") {
    total.c = t.entry ? t.entry.value : num(t.used);
    total.set = { c: (v) => save("readings", { category: "gen", date: data.weekEnding, value: v }) };
  }
  if (key === "vac") {
    put(21, "Vacuum pump flow", "l / s", "m^3 / min");
    t.units.forEach((u, i) =>
      put(22 + i, u.name, u.entry?.value ?? "", num(u.load), {
        set: { b: (v) => save("readings", { category: "vac", date: data.weekEnding, asset_id: u.assetId, value: v }) },
      }));
  }
  return Array.from({ length: 26 }, (_, i) => r[i + 3] ?? { id: i + 3, cls: {} });
}

const columns = Object.entries(WIDTHS).map(([k, width]) => ({
  key: k,
  name: "",
  width,
  cellClass: (row) => `${row.cls[k] ?? ""} ${row.set?.[k] ? (row.setting ? "setting" : "input") : ""}`,
  colSpan: k === "a" ? (args) => (args.type === "ROW" && args.row.span ? 2 : undefined) : undefined,
  editable: (row) => Boolean(row.set?.[k]),
  renderEditCell: textEditor,
}));

export default function Overall({ data }) {
  const [error, setError] = useState("");

  // One selected cell across all four grids: when a cell is picked in another grid,
  // the grid that was active is remounted, which clears its selection.
  const [gens, setGens] = useState({});
  const active = useRef(null);
  const pick = (key) => {
    const prev = active.current;
    active.current = key;
    if (prev && prev !== key) setGens((g) => ({ ...g, [prev]: (g[prev] ?? 0) + 1 }));
  };

  const save = async (path, body, method = "post") => {
    setError("");
    try {
      await axios[method](route(`api.utilization.${path}`), body);
      router.reload({ only: ["data"] });
    } catch (e) {
      setError(e.response?.data?.message ?? "Could not save. Try again.");
    }
  };

  const edit = (rows, { indexes, column }) => {
    const row = rows[indexes[0]];
    const text = String(row[column.key]).trim();
    const value = Number(text);
    if (text === "" || !Number.isFinite(value) || value < 0) return;
    row.set[column.key](value);
  };

  return (
    <div className="sheet">
      <div className="sheet-head">
        <div>{data.date}</div>
        <div>EQUIPMENT CAPACITY UTILIZATION</div>
        <p className="legend">
          Solid box: daily entry (double-click to type). Dashed box: capacity setting.
        </p>
        {error && <div role="alert" className="alert">{error}</div>}
      </div>
      <div className="grids">
        {META.map(([key, ...rest]) => (
          <DataGrid
            key={`${key}-${gens[key] ?? 0}`}
            onSelectedCellChange={() => pick(key)}
            className="rdg-light"
            style={{ width: 432 }}
            columns={columns}
            rows={buildRows(data, key, ...rest, save)}
            rowKeyGetter={(row) => row.id}
            onRowsChange={edit}
            headerRowHeight={0}
            rowHeight={26}
            enableVirtualization={false}
          />
        ))}
      </div>
    </div>
  );
}