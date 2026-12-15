import clsx from "clsx";
import { useMemo, useState } from "react";
import { MdFolder, MdFolderOpen, MdSearch } from "react-icons/md";

/**
 * Checklist picker for the Perform Checklist page.
 * Same look as ChecklistSidebar (Performed Checklists page), but the badges show
 * how many assets still have due items and how many already have done items.
 */
export default function PerformChecklistSidebar({
	checklists,
	selectedId,
	onSelect,
}) {
	const [query, setQuery] = useState("");
	const [hideEmpty, setHideEmpty] = useState(false);

	const visible = useMemo(() => {
		const q = query.trim().toLowerCase();

		return [...checklists]
			.sort((a, b) => String(a.name).localeCompare(String(b.name)))
			.filter((c) => {
				if (c.id === selectedId) return true;
				if (hideEmpty && !c.total_assets_count) return false;
				if (!q) return true;
				return (
					c.name?.toLowerCase().includes(q) ||
					c.form_control_no?.toLowerCase().includes(q)
				);
			});
	}, [checklists, query, hideEmpty, selectedId]);

	const rowClass = (active) =>
		clsx(
			"flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm",
			active ? "bg-primary/10 font-semibold" : "hover:bg-base-200",
		);

	return (
		<aside className="w-full shrink-0 lg:w-72">
			<div className="rounded-box border border-base-content/10 bg-base-100 p-2 lg:sticky lg:top-2">
				<label className="input input-sm mb-2 flex w-full items-center gap-2">
					<MdSearch className="h-4 w-4 opacity-60" aria-hidden />
					<input
						type="search"
						className="grow"
						placeholder="Find a checklist"
						value={query}
						onChange={(e) => setQuery(e.target.value)}
						aria-label="Find a checklist"
					/>
				</label>

				<label className="mb-2 flex cursor-pointer items-center gap-2 px-1 text-xs opacity-80">
					<input
						type="checkbox"
						className="checkbox checkbox-xs"
						checked={hideEmpty}
						onChange={(e) => setHideEmpty(e.target.checked)}
					/>
					Hide checklists with no assets
				</label>

				<nav
					aria-label="Checklists"
					className="max-h-64 space-y-0.5 overflow-y-auto lg:max-h-[calc(100vh-12rem)]"
				>
					{visible.map((c) => {
						const active = c.id === selectedId;
						const noAssets = !c.total_assets_count;

						return (
							<button
								key={c.id}
								type="button"
								className={clsx(rowClass(active), noAssets && !active && "opacity-60")}
								aria-current={active ? "true" : undefined}
								onClick={() => onSelect(c)}
							>
								{active ? (
									<MdFolderOpen className="h-5 w-5 shrink-0 text-primary" aria-hidden />
								) : (
									<MdFolder className="h-5 w-5 shrink-0 opacity-60" aria-hidden />
								)}

								<span className="min-w-0 grow">
									<span className="block truncate">{c.name}</span>
									<span className="flex gap-1 text-xs font-normal opacity-60">
										{c.form_control_no && <span>{c.form_control_no}</span>}
										{noAssets && <span>no assets</span>}
									</span>
								</span>

								{c.total_assets_with_due > 0 && (
									<span
										className="badge badge-warning badge-sm shrink-0"
										title={`${c.total_assets_with_due} asset(s) with due items`}
									>
										{c.total_assets_with_due}
									</span>
								)}
								{c.total_assets_with_done > 0 && (
									<span
										className="badge badge-success badge-soft badge-sm shrink-0"
										title={`${c.total_assets_with_done} asset(s) with done items`}
									>
										{c.total_assets_with_done}
									</span>
								)}
							</button>
						);
					})}

					{visible.length === 0 && (
						<p className="px-2 py-3 text-sm opacity-60">
							{query
								? `No checklist matches “${query}”.`
								: "No checklists to show."}
						</p>
					)}
				</nav>
			</div>
		</aside>
	);
}
