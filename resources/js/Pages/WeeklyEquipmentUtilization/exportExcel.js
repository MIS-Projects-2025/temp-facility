import ExcelJS from "exceljs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { pct } from "./data";
import { ORANGE, GREEN, SUMMARY, buildList, insightFor } from "./dashboardModel";
import { META, buildRows } from "./Overall";

const FONT = "Calibri";
const NAVY = "FF00133A";
const CRIMSON = "FFA50021";
const WHITE = "FFFFFFFF";
const BLACK = "FF000000";
const GRID = "FFBBBBBB";

// The Dashboard sheet is a fixed grid of COLS narrow columns (COL_PX wide each), so every
// block of the web dashboard can be placed by merging cells. Row heights are set in pixels.
const COL_PX = 12;
const COLS = 94;
const EMU = 9525; // EMU per pixel

const argb = (hex) => `FF${hex.replace("#", "").toUpperCase()}`;
const edge = (style, color) => ({ style, color: { argb: color } });

// Merge a block (if it spans more than one cell), set its value, then style every cell in it.
// o: value, size, bold, italic, color, fill, h, v, wrap, indent,
//    border: { sides: "tblr", style: "thin", color }  (applied to the outline of the block)
function paint(ws, r1, c1, r2, c2, o = {}) {
 if (r2 > r1 || c2 > c1) ws.mergeCells(r1, c1, r2, c2);
 if (o.value !== undefined) ws.getCell(r1, c1).value = o.value;

 for (let r = r1; r <= r2; r += 1) {
   for (let c = c1; c <= c2; c += 1) {
     const style = {
       font: {
         name: FONT,
         size: o.size ?? 10,
         bold: Boolean(o.bold),
         italic: Boolean(o.italic),
         color: { argb: o.color ?? BLACK },
       },
       alignment: {
         horizontal: o.h ?? "center",
         vertical: o.v ?? "middle",
         wrapText: Boolean(o.wrap),
       },
     };
     if (o.indent) style.alignment.indent = o.indent;
     if (o.fill) style.fill = { type: "pattern", pattern: "solid", fgColor: { argb: o.fill } };
     if (o.border) {
       const { sides, style: line, color = BLACK } = o.border;
       const b = {};
       if (sides.includes("t") && r === r1) b.top = edge(line, color);
       if (sides.includes("b") && r === r2) b.bottom = edge(line, color);
       if (sides.includes("l") && c === c1) b.left = edge(line, color);
       if (sides.includes("r") && c === c2) b.right = edge(line, color);
       style.border = b;
     }
     ws.getCell(r, c).style = style;
   }
 }
}

function fillRect(ws, r1, c1, r2, c2, fill) {
 for (let r = r1; r <= r2; r += 1) {
   for (let c = c1; c <= c2; c += 1) {
     ws.getCell(r, c).style = { fill: { type: "pattern", pattern: "solid", fgColor: { argb: fill } } };
   }
 }
}

// Draw a border around a region without touching the cells' other styles.
function outline(ws, r1, c1, r2, c2, line, color) {
 for (let r = r1; r <= r2; r += 1) {
   for (let c = c1; c <= c2; c += 1) {
     if (r !== r1 && r !== r2 && c !== c1 && c !== c2) continue;
     const cell = ws.getCell(r, c);
     const prev = cell.style || {};
     const border = { ...(prev.border || {}) };
     if (r === r1) border.top = edge(line, color);
     if (r === r2) border.bottom = edge(line, color);
     if (c === c1) border.left = edge(line, color);
     if (c === c2) border.right = edge(line, color);
     cell.style = { ...prev, border };
   }
 }
}

// ---------------------------------------------------------------------------
// Images
// ---------------------------------------------------------------------------
const extOf = (url) => (/\.png(\?|$)/i.test(url) ? "png" : /\.gif(\?|$)/i.test(url) ? "gif" : "jpeg");

async function measure(buffer) {
 try {
   const bmp = await createImageBitmap(new Blob([buffer]));
   const size = { w: bmp.width, h: bmp.height };
   if (bmp.close) bmp.close();
   return size;
 } catch (e) {
   return null;
 }
}

async function loadImage(wb, url) {
 try {
   const res = await fetch(url);
   if (!res.ok) return null;
   const buffer = await res.arrayBuffer();
   const size = (await measure(buffer)) || { w: 90, h: 68 };
   return { id: wb.addImage({ buffer, extension: extOf(url) }), w: size.w, h: size.h };
 } catch (e) {
   return null;
 }
}

// react-icons component -> PNG, so the summary icons survive in Excel.
async function loadIcon(wb, Icon) {
 try {
   const size = 48;
   const svg = renderToStaticMarkup(createElement(Icon, { size, color: "#000000" })).replace(
     "<svg",
     '<svg xmlns="http://www.w3.org/2000/svg"'
   );
   const img = new Image();
   img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
   await img.decode();
   const canvas = document.createElement("canvas");
   canvas.width = size;
   canvas.height = size;
   canvas.getContext("2d").drawImage(img, 0, 0, size, size);
   const blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/png"));
   const buffer = await blob.arrayBuffer();
   return { id: wb.addImage({ buffer, extension: "png" }), w: size, h: size };
 } catch (e) {
   return null;
 }
}

// ---------------------------------------------------------------------------
// Dashboard sheet
// ---------------------------------------------------------------------------
async function buildDashboard(wb, data) {
 const ws = wb.addWorksheet("Dashboard", {
   views: [{ showGridLines: false }],
   pageSetup: { orientation: "landscape", fitToPage: true, fitToWidth: 1, fitToHeight: 1 },
 });
 ws.columns = Array.from({ length: COLS }, () => ({ width: COL_PX / 7 }));

 const rowPx = {};
 const H = (r, px) => {
   rowPx[r] = px;
   ws.getRow(r).height = px * 0.75;
 };
 [
   [1, 40], [2, 26], [3, 10],
   [4, 30], [5, 34], [6, 20], [7, 28], [8, 10], [9, 12],
   [10, 30], [11, 44], [12, 38], [13, 38], [14, 38], [15, 38], [16, 38], [17, 12],
   [18, 30], [19, 30], [20, 32], [21, 32], [22, 32], [23, 32], [24, 12], [25, 32],
 ].forEach(([r, px]) => H(r, px));

 const top = (r) => {
   let y = 0;
   for (let i = 1; i < r; i += 1) y += rowPx[i] ?? 20;
   return y;
 };
 const left = (c) => (c - 1) * COL_PX;

 // pixel position -> exact anchor (column/row index plus EMU offset inside that cell)
 const anchorAt = (x, y) => {
   const col = Math.floor(x / COL_PX);
   let row = 1;
   let acc = 0;
   while (acc + (rowPx[row] ?? 20) <= y) {
     acc += rowPx[row] ?? 20;
     row += 1;
   }
   return {
     nativeCol: col,
     nativeColOff: Math.round((x - col * COL_PX) * EMU),
     nativeRow: row - 1,
     nativeRowOff: Math.round((y - acc) * EMU),
     col,
     row: row - 1,
   };
 };

 // Fit an image inside maxW x maxH (like object-fit: contain) and centre it in the area.
 const put = (img, area, maxW, maxH, alignLeft = false) => {
   if (!img) return;
   const k = Math.min(maxW / img.w, maxH / img.h);
   const w = Math.max(1, Math.round(img.w * k));
   const h = Math.max(1, Math.round(img.h * k));
   const x = alignLeft ? area.x : area.x + (area.w - w) / 2;
   const y = area.y + (area.h - h) / 2;
   ws.addImage(img.id, { tl: anchorAt(x, y), ext: { width: w, height: h }, editAs: "oneCell" });
 };

 const list = buildList(data);
 const loaded = await Promise.all([
   loadImage(wb, "/images/telfordlogo.png"),
   loadImage(wb, "/images/astig.png"),
   ...list.map((e) => loadImage(wb, e.image)),
 ]);
 const logo = loaded[0];
 const member = loaded[1];
 const pics = {};
 list.forEach((e, i) => {
   pics[e.key] = loaded[2 + i];
 });
 const icons = await Promise.all(SUMMARY.map((s) => loadIcon(wb, s.Icon)));

 // ---- header band (rows 1-2)
 fillRect(ws, 1, 1, 2, COLS, NAVY);
 paint(ws, 1, 15, 1, 80, {
   value: "WEEKLY FACILITY EQUIPMENT UTILIZATION DASHBOARD",
   size: 15, bold: true, color: WHITE, fill: NAVY,
 });
 paint(ws, 2, 15, 2, 80, {
   value: `WEEK ENDING: ${data.date}`,
   size: 10, bold: true, color: WHITE, fill: NAVY,
 });
 paint(ws, 1, 82, 2, COLS, {
   value: `DATE: ${data.date}\nFACILITY DEPARTMENT`,
   size: 10, bold: true, color: WHITE, fill: NAVY, h: "left", wrap: true,
 });
 put(logo, { x: 36, y: 0, w: 150, h: top(3) }, 150, 40, true);

 // ---- equipment cards (rows 4-8)
 list.forEach((e, i) => {
   const c0 = 1 + i * 24;
   const c1 = c0 + 21;
   const badge = e.remarks === "NORMAL" || e.util == null ? argb(ORANGE) : argb(GREEN);

   paint(ws, 4, c0, 4, c1, { value: e.card, size: 13, bold: true });
   paint(ws, 5, c0 + 9, 5, c0 + 20, { value: pct(e.util), size: 16, bold: true, color: argb(e.color) });
   paint(ws, 6, c0 + 9, 6, c0 + 20, { value: "UTILIZATION", size: 9 });
   paint(ws, 7, c0 + 10, 7, c0 + 19, {
     value: e.remarks == null ? "" : String(e.remarks),
     size: 9, bold: true, color: WHITE, fill: badge,
   });
   outline(ws, 4, c0, 8, c1, "thin", NAVY);
   put(pics[e.key], { x: left(c0), y: top(5), w: 9 * COL_PX, h: rowPx[5] + rowPx[6] + rowPx[7] }, 90, 68);
 });

 // ---- section bands (row 10)
 paint(ws, 10, 1, 10, 46, {
   value: "EQUIPMENT OPERATIONAL SUMMARY",
   size: 13, bold: true, color: WHITE, fill: NAVY, h: "left", indent: 3,
 });
 paint(ws, 10, 49, 10, 94, {
   value: "UTILIZATION OVERVIEW",
   size: 13, bold: true, color: WHITE, fill: NAVY, h: "left", indent: 3,
 });

 // ---- operational summary table (left, rows 11-16)
 fillRect(ws, 11, 1, 11, 14, CRIMSON);
 list.forEach((e, k) => {
   paint(ws, 11, 15 + 8 * k, 11, 22 + 8 * k, {
     value: `${e.name}\n${e.unit}`,
     size: 10, bold: true, color: WHITE, fill: CRIMSON, wrap: true,
   });
 });
 SUMMARY.forEach((s, j) => {
   const r = 12 + j;
   paint(ws, r, 1, r, 14, { value: s.label, size: 10, bold: true, h: "left", indent: 3 });
   list.forEach((e, k) => {
     paint(ws, r, 15 + 8 * k, r, 22 + 8 * k, { value: s.get(e), size: 10, bold: true, wrap: true });
   });
   put(icons[j], { x: left(1) + 8, y: top(r), w: 18, h: rowPx[r] }, 18, 18, true);
 });

 // ---- utilization overview (right, rows 11-15)
 [0, 25, 50, 75, 100].forEach((n, i) => {
   const k = 66 + 5 * i;
   paint(ws, 11, k - 1, 11, k + 2, { value: `${n}%`, size: 10, bold: true, v: "bottom" });
 });
 list.forEach((e, k) => {
   const r = 12 + k;
   paint(ws, r, 49, r, 66, { value: e.name, size: 10, bold: true, h: "left", indent: 5 });
   put(pics[e.key], { x: left(49) + 8, y: top(r), w: 34, h: rowPx[r] }, 34, 22, true);

   const share = Math.min(Math.max(e.util ?? 0, 0), 1);
   const units = e.util == null ? 0 : Math.max(share > 0 ? 1 : 0, Math.round(share * 20));
   for (let u = 0; u < 20; u += 1) {
     paint(ws, r, 67 + u, r, 67 + u, {
       fill: u < units ? argb(e.color) : undefined,
       border: u % 5 === 0 ? { sides: "l", style: "thin", color: GRID } : undefined,
     });
   }
   paint(ws, r, 87, r, 94, { value: pct(e.util), size: 10, bold: true, h: "left", indent: 1 });
 });

 // ---- trend vs last week (left, rows 18-23)
 paint(ws, 18, 1, 18, 46, {
   value: "TREND VS LAST WEEK",
   size: 13, bold: true, color: WHITE, fill: NAVY, h: "left", indent: 3,
 });
 [
   ["EQUIPMENT", 1, 16],
   ["THIS WEEK", 17, 26],
   ["LAST WEEK", 27, 36],
   ["TREND", 37, 46],
 ].forEach(([label, a, b]) => paint(ws, 19, a, 19, b, { value: label, size: 10, bold: true }));
 list.forEach((e, k) => {
   const r = 20 + k;
   paint(ws, r, 1, r, 16, { value: e.name, size: 10, bold: true });
   paint(ws, r, 17, r, 26, { value: pct(e.util), size: 10, bold: true });
   paint(ws, r, 27, r, 36, { value: pct(e.last), size: 10, bold: true });
   paint(ws, r, 37, r, 46, { value: `\u2690 ${pct(e.diff)}`, size: 10, bold: true, color: argb(GREEN) });
 });

 // ---- key insights (right, rows 18-22)
 paint(ws, 18, 49, 18, 94, {
   value: "KEY INSIGHTS",
   size: 13, bold: true, color: WHITE, fill: NAVY, h: "left", indent: 3,
 });
 list.forEach((e, k) => {
   paint(ws, 19 + k, 49, 19 + k, 94, {
     value: {
       richText: [
         { text: "\u2691 ", font: { name: FONT, size: 11, bold: true, color: { argb: argb(GREEN) } } },
         { text: insightFor(e), font: { name: FONT, size: 11, color: { argb: BLACK } } },
       ],
     },
     size: 11, h: "left", indent: 1,
   });
 });

 // ---- footer (row 25)
 fillRect(ws, 25, 1, 25, COLS, NAVY);
 paint(ws, 25, 60, 25, 84, { value: "A member of", size: 11, color: WHITE, fill: NAVY, h: "right" });
 put(member, { x: COLS * COL_PX - 32 - 80, y: top(25), w: 80, h: rowPx[25] }, 80, 24, true);
}

// ---------------------------------------------------------------------------
// Overall sheet: same four blocks as the web grid, without the dashed setting
// boxes and without the "*" marker for saved-but-unverified values.
// ---------------------------------------------------------------------------
function buildOverall(wb, data) {
 const ws = wb.addWorksheet("Overall", {
   views: [{ showGridLines: false }],
   pageSetup: { orientation: "landscape", fitToPage: true, fitToWidth: 1, fitToHeight: 1 },
 });
 const PX = [230, 110, 90, 6]; // a, b, c, gap between blocks
 ws.columns = Array.from({ length: 15 }, (_, i) => ({ width: PX[i % 4] / 7 }));

 ws.getRow(1).height = 18;
 ws.getRow(2).height = 18;
 ws.getRow(3).height = 8;
 paint(ws, 1, 1, 1, 15, { value: data.date, size: 11, bold: true });
 paint(ws, 2, 1, 2, 15, { value: "EQUIPMENT CAPACITY UTILIZATION", size: 11, bold: true });

 META.forEach(([key, ...rest], b) => {
   const c0 = 1 + b * 4;
   buildRows(data, key, ...rest, () => {}).forEach((row) => {
     const r = row.id + 1; // web rows start at 3, the sheet leaves a spacer row under the heading
     ws.getRow(r).height = 19.5;
     ["a", "b", "c"].forEach((k, j) => {
       if (k === "b" && row.span) return; // merged into column a
       const c = c0 + j;
       const v = row[k];
       paint(ws, r, c, r, k === "a" && row.span ? c + 1 : c, {
         value: v === "" || v == null ? null : v,
         bold: row.cls && row.cls[k] === "bold",
         italic: row.cls && row.cls[k] === "pending",
         wrap: true,
         // solid box = daily entry cell; capacity settings (dashed in the app) get no box
         border: row.set && row.set[k] && !row.setting ? { sides: "tblr", style: "medium", color: BLACK } : undefined,
       });
     });
   });
 });
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------
export async function exportWorkbook(data) {
 const wb = new ExcelJS.Workbook();
 wb.creator = "Facility Department";
 wb.created = new Date();

 await buildDashboard(wb, data);
 buildOverall(wb, data);

 const buffer = await wb.xlsx.writeBuffer();
 const blob = new Blob([buffer], {
   type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
 });

 const stamp = String(data.weekEnding || data.date || "").replace(/[^\w.-]+/g, "-");
 const url = URL.createObjectURL(blob);
 const a = document.createElement("a");
 a.href = url;
 a.download = `Equipment-Utilization${stamp ? `-${stamp}` : ""}.xlsx`;
 document.body.appendChild(a);
 a.click();
 a.remove();
 setTimeout(() => URL.revokeObjectURL(url), 1000);
}
