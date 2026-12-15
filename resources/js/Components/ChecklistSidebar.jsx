import clsx from "clsx";
import { useMemo, useState } from "react";
import { MdFolder, MdFolderOpen, MdSearch } from "react-icons/md";

const COUNT_LABEL = {
	unverified: "waiting for verification",
	verified: "verified",
	all: "submissions",
};

export default function ChecklistSidebar({
	checklists,
	selectedId,
	status,
	onSelect,
}) {
	const [query, setQuery] = useState("");
	const [hideEmpty, setHideEmpty] = useState(false);

	const countOf = (c) =>
		status === "unverified" ? c.pending : status === "verified" ? c.resolved : c.total;

	const allCount = useMemo(
		() => checklists.reduce((sum, c) => sum + countOf(c), 0),
		[checklists, status],
	);

	const visible = useMemo(() => {
		const q = query.trim().toLowerCase();
		return checklists.filter((c) => {
			if (c.id === selectedId) return true;
			if (hideEmpty && countOf(c) === 0) return false;
			if (!q) return true;
			return (
				c.name?.toLowerCase().includes(q) ||
				c.form_control_no?.toLowerCase().includes(q)
			);
		});
	}, [checklists, query, hideEmpty, selectedId, status]);

	const badge = (n) => (
		<span
			className={clsx(
				"badge badge-sm shrink-0",
				status === "unverified" && n > 0 ? "badge-warning" : "badge-ghost",
			)}
			title={`${n} ${COUNT_LABEL[status]}`}
		>
			{n}
		</span>
	);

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
					Hide empty folders
				</label>

				<nav
					aria-label="Checklists"
					className="max-h-64 space-y-0.5 overflow-y-auto lg:max-h-[calc(100vh-12rem)]"
				>
					<button
						type="button"
						className={rowClass(selectedId == null)}
						aria-current={selectedId == null ? "true" : undefined}
						onClick={() => onSelect(null)}
					>
						{selectedId == null ? (
							<MdFolderOpen className="h-5 w-5 shrink-0 text-primary" aria-hidden />
						) : (
							<MdFolder className="h-5 w-5 shrink-0 opacity-60" aria-hidden />
						)}
						<span className="grow truncate">All checklists</span>
						{badge(allCount)}
					</button>

					{visible.map((c) => {
						const active = c.id === selectedId;
						const n = countOf(c);

						return (
							<button
								key={c.id}
								type="button"
								className={clsx(rowClass(active), n === 0 && !active && "opacity-60")}
								aria-current={active ? "true" : undefined}
								onClick={() => onSelect(c.id)}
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
										{c.archived && <span>archived</span>}
										{c.is_hidden && !c.archived && <span>hidden</span>}
									</span>
								</span>
								{badge(n)}
							</button>
						);
					})}

					{visible.length === 0 && (
						<p className="px-2 py-3 text-sm opacity-60">
							No checklist matches “{query}”.
						</p>
					)}
				</nav>
			</div>
		</aside>
	);
}
