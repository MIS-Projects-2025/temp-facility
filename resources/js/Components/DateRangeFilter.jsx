import { toYmd } from "@/Utils/checklistInstanceHelpers";
import clsx from "clsx";
import { useEffect, useState } from "react";

function buildPresets() {
	const today = new Date();
	const daysAgo = (n) => {
		const d = new Date(today);
		d.setDate(d.getDate() - n);
		return d;
	};

	return [
		{ id: "today", label: "Today", from: toYmd(today), to: toYmd(today) },
		{
			id: "yesterday",
			label: "Yesterday",
			from: toYmd(daysAgo(1)),
			to: toYmd(daysAgo(1)),
		},
		{
			id: "7d",
			label: "Last 7 days",
			from: toYmd(daysAgo(6)),
			to: toYmd(today),
		},
		{
			id: "30d",
			label: "Last 30 days",
			from: toYmd(daysAgo(29)),
			to: toYmd(today),
		},
		{
			id: "month",
			label: "This month",
			from: toYmd(new Date(today.getFullYear(), today.getMonth(), 1)),
			to: toYmd(today),
		},
		{
			id: "lastMonth",
			label: "Last month",
			from: toYmd(new Date(today.getFullYear(), today.getMonth() - 1, 1)),
			to: toYmd(new Date(today.getFullYear(), today.getMonth(), 0)),
		},
	];
}

/**
 * Quick presets first, exact dates second. Dates only (no time of day), and the
 * filter is applied once both ends are chosen, so the page never reloads on a half-picked range.
 */
export default function DateRangeFilter({
	from,
	to,
	onChange,
	allowAll = true,
	label = "Date performed",
	className,
}) {
	const [showCustom, setShowCustom] = useState(false);
	const [draftFrom, setDraftFrom] = useState(from ?? "");
	const [draftTo, setDraftTo] = useState(to ?? "");

	useEffect(() => {
		setDraftFrom(from ?? "");
		setDraftTo(to ?? "");
	}, [from, to]);

	const presets = buildPresets();
	const hasRange = Boolean(from || to);
	const activePreset = presets.find((p) => p.from === from && p.to === to);
	const customOpen = showCustom || (hasRange && !activePreset);

	const applyDraft = (nextFrom, nextTo) => {
		if (nextFrom && nextTo) {
			const [a, b] = nextFrom <= nextTo ? [nextFrom, nextTo] : [nextTo, nextFrom];
			onChange({ from: a, to: b });
		} else if (!nextFrom && !nextTo) {
			onChange({ from: null, to: null });
		}
	};

	const chip = (active) =>
		clsx("btn btn-xs", active ? "btn-primary" : "btn-ghost border-base-300");

	return (
		<div className={clsx("flex flex-wrap items-center gap-1", className)}>
			<span className="mr-1 text-xs opacity-70">{label}</span>

			{allowAll && (
				<button
					type="button"
					className={chip(!hasRange)}
					aria-pressed={!hasRange}
					onClick={() => {
						setShowCustom(false);
						onChange({ from: null, to: null });
					}}
				>
					All time
				</button>
			)}

			{presets.map((preset) => (
				<button
					key={preset.id}
					type="button"
					className={chip(activePreset?.id === preset.id)}
					aria-pressed={activePreset?.id === preset.id}
					onClick={() => {
						setShowCustom(false);
						onChange({ from: preset.from, to: preset.to });
					}}
				>
					{preset.label}
				</button>
			))}

			<button
				type="button"
				className={chip(customOpen)}
				aria-pressed={customOpen}
				onClick={() => setShowCustom((open) => !open)}
			>
				Pick dates
			</button>

			{customOpen && (
				<div className="flex items-center gap-1">
					<input
						type="date"
						aria-label="From date"
						className="input input-xs"
						value={draftFrom}
						max={draftTo || undefined}
						onChange={(e) => {
							setDraftFrom(e.target.value);
							applyDraft(e.target.value, draftTo);
						}}
					/>
					<span className="text-xs opacity-60">to</span>
					<input
						type="date"
						aria-label="To date"
						className="input input-xs"
						value={draftTo}
						min={draftFrom || undefined}
						onChange={(e) => {
							setDraftTo(e.target.value);
							applyDraft(draftFrom, e.target.value);
						}}
					/>
				</div>
			)}
		</div>
	);
}
