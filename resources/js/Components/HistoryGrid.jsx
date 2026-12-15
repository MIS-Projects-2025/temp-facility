import clsx from "clsx";
import { useEffect, useMemo, useRef } from "react";

const TZ = "Asia/Manila";

// glyphs as well as colours, so the grid still reads without colour
const STATUS = {
	done: { label: "Done", box: "bg-success text-success-content", glyph: "✓" },
	late: { label: "Done late (appeal)", box: "bg-orange-400 text-black", glyph: "L" },
	partial: { label: "Partial", box: "bg-warning text-warning-content", glyph: null },
	missed: { label: "Missed", box: "bg-error text-error-content", glyph: "✕" },
	open: {
		label: "Open (not due yet)",
		box: "border border-dashed border-base-content/40",
		glyph: "",
	},
	na: { label: "Not tracked yet", box: "bg-base-200 opacity-40", glyph: "" },
};

const fmt = (opts) => new Intl.DateTimeFormat("en-PH", { timeZone: TZ, ...opts });

/** Column headers adapt to the period length: daily, weekly or monthly. */
function periodLabels(periods) {
	if (periods.length === 0) return [];
	const spanDays = (new Date(periods[0].end) - new Date(periods[0].start)) / 86400000;

	return periods.map((p) => {
		const start = new Date(p.start);
		const end = new Date(new Date(p.end).getTime() - 1000);
		const md = { month: "short", day: "numeric" };

		if (spanDays <= 1.5) {
			return { top: fmt({ weekday: "short" }).format(start), bottom: fmt(md).format(start) };
		}
		if (spanDays < 20) {
			return { top: fmt(md).format(start), bottom: `– ${fmt(md).format(end)}` };
		}
		return {
			top: fmt({ month: "short" }).format(start),
			bottom: fmt({ year: "numeric" }).format(start),
		};
	});
}

function Legend() {
	return (
		<div className="mt-2 flex flex-wrap items-center gap-3 text-xs opacity-80">
			{Object.entries(STATUS).map(([key, s]) => (
				<span key={key} className="flex items-center gap-1">
					<span
						className={clsx(
							"inline-flex h-4 w-6 items-center justify-center rounded text-[10px] font-semibold",
							s.box,
						)}
					>
						{key === "partial" ? "½" : s.glyph}
					</span>
					{s.label}
				</span>
			))}
			<span className="flex items-center gap-1">
				<span className="inline-block h-2 w-2 rounded-full bg-info" />
				Has unverified submissions
			</span>
		</div>
	);
}

/**
 * Asset x period grid. Cell format from the server: [status, answeredCount, hasUnverified].
 * Clicking a cell with answers drills down to the submissions for that asset and period.
 */
export default function HistoryGrid({ history, onSelectGroup, onOpenCell }) {
	const scroller = useRef(null);
	const periods = history?.periods ?? [];
	const labels = useMemo(() => periodLabels(periods), [history?.periods]);

	// newest periods are on the right, so start scrolled to the end
	useEffect(() => {
		const el = scroller.current;
		if (el) el.scrollLeft = el.scrollWidth;
	}, [history?.periods, history?.active_key]);

	if (!history) return null;

	const { groups = [], active_key, item_count, rows = [], range } = history;
	const hasTrackable = groups.some((g) => g.trackable);

	let empty = null;
	if (groups.length === 0) {
		empty = "This checklist has no items yet.";
	} else if (!hasTrackable) {
		empty =
			"None of this checklist's schedules can be laid out by period (hour-based and multi-year schedules can't).";
	} else if (periods.length === 0) {
		empty = `No periods fall between ${range?.from} and ${range?.to}.`;
	} else if (rows.length === 0) {
		empty = "No assets match.";
	}

	return (
		<div>
			{groups.length > 0 && (
				<div className="mb-2 flex flex-wrap items-center gap-1">
					<span className="mr-1 text-xs opacity-70">Schedule</span>
					{groups.map((g) => (
						<button
							key={g.key}
							type="button"
							disabled={!g.trackable}
							aria-pressed={g.key === active_key}
							title={
								g.trackable
									? undefined
									: "Hour-based and multi-year schedules can't be shown as periods"
							}
							className={clsx(
								"btn btn-xs",
								g.key === active_key ? "btn-primary" : "btn-ghost border-base-300",
							)}
							onClick={() => onSelectGroup(g.key)}
						>
							{g.schedule_name}
							<span className="opacity-60">({g.item_count})</span>
						</button>
					))}
				</div>
			)}

			{range && !empty && (
				<p className="mb-1 text-xs opacity-60">
					{range.from} to {range.to}
					{!range.explicit && " (default window, use the date filter to change it)"}
					{" · "}
					{item_count} item{item_count === 1 ? "" : "s"} per period
				</p>
			)}

			{history.truncated_periods && (
				<div role="alert" className="alert alert-warning alert-soft mb-2 py-1 text-xs">
					Too many periods to show. Only the latest are displayed, so narrow the date range.
				</div>
			)}
			{history.truncated_assets && (
				<div role="alert" className="alert alert-warning alert-soft mb-2 py-1 text-xs">
					Too many assets to show. Only the first {rows.length} are displayed, so use the asset search.
				</div>
			)}

			{empty ? (
				<p className="py-10 text-center text-sm opacity-60">{empty}</p>
			) : (
				<>
					<div
						ref={scroller}
						className="overflow-x-auto rounded-box border border-base-content/10"
					>
						<table className="border-separate border-spacing-0 text-xs">
							<thead>
								<tr>
									<th className="sticky left-0 z-20 min-w-44 border-b border-base-content/10 bg-base-100 px-2 py-1 text-left font-semibold">
										Asset
									</th>
									{periods.map((p, i) => (
										<th
											key={p.ts}
											className="border-b border-base-content/10 px-0.5 py-1 text-center font-normal"
											title={`${fmt({ dateStyle: "medium", timeStyle: "short" }).format(new Date(p.start))} to ${fmt({ dateStyle: "medium", timeStyle: "short" }).format(new Date(p.end))}`}
										>
											<div className="opacity-80">{labels[i]?.top}</div>
											<div className="text-[10px] opacity-50">{labels[i]?.bottom}</div>
										</th>
									))}
								</tr>
							</thead>
							<tbody>
								{rows.map((row) => {
									const missed = row.cells.filter((c) => c[0] === "missed").length;

									return (
										<tr key={row.asset_id}>
											<td className="sticky left-0 z-10 border-b border-base-content/5 bg-base-100 px-2 py-0.5">
												<div className="flex items-center justify-between gap-2">
													<div className="min-w-0">
														<div className="truncate font-semibold">{row.code}</div>
														{row.location && (
															<div className="truncate text-[10px] opacity-60">
																{row.location}
															</div>
														)}
													</div>
													{missed > 0 && (
														<span
															className="badge badge-error badge-soft badge-xs shrink-0"
															title={`${missed} missed in this range`}
														>
															{missed} missed
														</span>
													)}
												</div>
											</td>

											{row.cells.map(([status, answered, unverified], i) => {
												const s = STATUS[status] ?? STATUS.na;
												const p = periods[i];
												const clickable = answered > 0;
												const text =
													status === "partial" ? `${answered}/${item_count}` : s.glyph;

												return (
													<td
														key={p.ts}
														className="border-b border-base-content/5 p-0.5"
													>
														<button
															type="button"
															disabled={!clickable}
															onClick={() =>
																onOpenCell({ code: row.code, ts: p.ts })
															}
															title={`${row.code} · ${labels[i]?.top} ${labels[i]?.bottom} · ${s.label}${
																clickable
																	? ` · ${answered}/${item_count} items answered`
																	: ""
															}${unverified ? " · has unverified" : ""}`}
															aria-label={`${row.code}, ${labels[i]?.top} ${labels[i]?.bottom}: ${s.label}`}
															className={clsx(
																"relative flex h-7 w-10 items-center justify-center rounded text-[10px] font-semibold",
																s.box,
																clickable
																	? "cursor-pointer hover:ring-2 hover:ring-primary"
																	: "cursor-default",
															)}
														>
															{text}
															{unverified === 1 && clickable && (
																<span className="absolute right-0.5 top-0.5 h-1.5 w-1.5 rounded-full bg-info" />
															)}
														</button>
													</td>
												);
											})}
										</tr>
									);
								})}
							</tbody>
						</table>
					</div>
					<Legend />
				</>
			)}
		</div>
	);
}