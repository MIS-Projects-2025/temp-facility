import CancellableActionButton from "@/Components/CancellableActionButton";
import ChecklistSidebar from "@/Components/ChecklistSidebar";
import DateRangeFilter from "@/Components/DateRangeFilter";
import HistoryGrid from "@/Components/HistoryGrid";
import InstanceTable from "@/Components/InstanceTable";
import ReviewModal from "@/Components/ReviewModal";
import Pagination from "@/Components/Pagination";
import { useMutation } from "@/Hooks/useMutation";
import ExportHistoryButton from "@/Components/ExportHistoryButton";
import {
	canBulkVerify,
	formatPeriodStart,
	isResolved,
} from "@/Utils/checklistInstanceHelpers";
import { router, usePage } from "@inertiajs/react";
import clsx from "clsx";
import { useEffect, useRef, useState } from "react";
import toast from "react-hot-toast";

const MODAL_ID = "checklist-instance-review-modal";

const VIEWS = [
	{ id: "list", label: "Submissions" },
	{ id: "history", label: "History" },
];

const STATUSES = [
	{ id: "unverified", label: "Waiting" },
	{ id: "verified", label: "Done" },
	{ id: "all", label: "All" },
];

function ChecklistInstanceList() {
	const {
		checklistInstance,
		history,
		checklists = [],
		filters = {},
		perPage,
		totalEntries,
	} = usePage().props;

	const isHistory = filters.view === "history";
	const instances = checklistInstance?.data ?? [];
	const { mutate, isLoading: isBusy, cancel: abort } = useMutation();

	const [selectedIds, setSelectedIds] = useState(new Set());
	const [openId, setOpenId] = useState(null);
	const [search, setSearch] = useState(filters.search ?? "");

	// ---- navigation -------------------------------------------------------
	// router.get on the bare pathname so legacy params (?verified=, ?checklistIds=) don't linger.
	// Pass null to drop a param; everything else carries over from the current filters.
	const visit = (patch = {}) =>
		new Promise((resolve) => {
			const next = {
				view: filters.view,
				status: filters.status,
				checklistId: filters.checklistId,
				dateFrom: filters.dateFrom,
				dateTo: filters.dateTo,
				search: filters.search,
				group: filters.group,
				period: filters.period,
				page: filters.page,
				perPage,
				...patch,
			};
			const data = Object.fromEntries(
				Object.entries(next).filter(
					([, v]) => v !== null && v !== undefined && v !== "",
				),
			);
			router.get(window.location.pathname, data, {
				preserveState: true,
				preserveScroll: true,
				replace: true,
				onFinish: resolve,
			});
		});

	// always-fresh visit() for timers
	const latest = useRef(visit);
	latest.current = visit;

	// debounced asset-code search (in the handler, not an effect, so programmatic
	// setSearch() from a drill-down can't trigger a stale visit)
	const searchTimer = useRef(null);
	const onSearchChange = (value) => {
		setSearch(value);
		clearTimeout(searchTimer.current);
		searchTimer.current = setTimeout(
			() => latest.current({ search: value, page: 1 }),
			400,
		);
	};
	useEffect(() => () => clearTimeout(searchTimer.current), []);

	// keep only selections that still exist and can still be verified
	useEffect(() => {
		setSelectedIds((prev) => {
			const ok = new Set(instances.filter(canBulkVerify).map((i) => i.id));
			return new Set([...prev].filter((id) => ok.has(id)));
		});
	}, [checklistInstance]);

	// ---- review modal -----------------------------------------------------
	const index = instances.findIndex((i) => i.id === openId);
	const openInstance = index >= 0 ? instances[index] : null;
	const nextPendingId =
		instances.slice(index + 1).find((i) => !isResolved(i))?.id ?? null;

	const modalEl = () => document.getElementById(MODAL_ID);
	const open = (id) => {
		setOpenId(id);
		modalEl()?.showModal();
	};
	const goTo = (offset) => {
		const target = instances[index + offset];
		if (target) setOpenId(target.id);
	};

	useEffect(() => {
		const onKey = (e) => {
			if (!modalEl()?.open) return;
			if (e.key === "ArrowLeft") goTo(-1);
			if (e.key === "ArrowRight") goTo(1);
		};
		window.addEventListener("keydown", onKey);
		return () => window.removeEventListener("keydown", onKey);
	});

	// ---- actions ----------------------------------------------------------
	const act = async (url, options, message, { advance }) => {
		const nextId = advance ? nextPendingId : null;
		try {
			await mutate(url, options);
			toast.success(message);
		} catch (error) {
			toast.error(error?.message);
			return;
		}
		await visit();
		if (!advance) return;
		if (nextId) setOpenId(nextId);
		else modalEl()?.close();
	};

	const handleVerify = (id) =>
		act(
			route("api.checklist-instance.verify"),
			{ method: "PATCH", body: [id] },
			"Verified",
			{ advance: true },
		);

	const handleApprove = (id) =>
		act(
			route("api.checklist-instance.approve", { id }),
			{ method: "PATCH", body: { remarks: null } },
			"Approved",
			{ advance: true },
		);

	const handleBulkVerify = () =>
		act(
			route("api.checklist-instance.verify"),
			{ method: "PATCH", body: [...selectedIds] },
			"Verified",
			{ advance: false },
		);

	const toggle = (id) =>
		setSelectedIds((prev) => {
			const next = new Set(prev);
			next.has(id) ? next.delete(id) : next.add(id);
			return next;
		});

	const toggleAll = (ids, checked) =>
		setSelectedIds((prev) => {
			const next = new Set(prev);
			ids.forEach((id) => (checked ? next.add(id) : next.delete(id)));
			return next;
		});

	// history cell -> the submissions for that asset and period (any status, any date)
	const openCell = ({ code, ts }) => {
		clearTimeout(searchTimer.current);
		setSearch(code);
		visit({
			view: "list",
			status: "all",
			period: ts,
			search: code,
			dateFrom: null,
			dateTo: null,
			page: 1,
		});
	};

	const selectedCount = selectedIds.size;

	return (
		<div>
			<div className="flex items-center justify-between gap-2">
				<h1 className="text-lg font-semibold">Performed Checklists</h1>
				<ExportHistoryButton checklists={checklists} filters={filters} />
			</div>

			<div className="mt-2 flex flex-col gap-3 lg:flex-row">
				<ChecklistSidebar
					checklists={checklists}
					selectedId={filters.checklistId ?? null}
					status={filters.status}
					onSelect={(id) =>
						visit({ checklistId: id, group: null, period: null, page: 1 })
					}
				/>

				<div className="min-w-0 grow">
					<div className="mb-2 flex flex-wrap items-center gap-3">
						<div className="join">
							{VIEWS.map((v) => (
								<button
									key={v.id}
									type="button"
									className={clsx(
										"btn btn-xs join-item",
										(filters.view ?? "list") === v.id && "btn-primary",
									)}
									aria-pressed={(filters.view ?? "list") === v.id}
									onClick={() => visit({ view: v.id, page: 1 })}
								>
									{v.label}
								</button>
							))}
						</div>

						{!isHistory && (
							<div className="join">
								{STATUSES.map((s) => (
									<button
										key={s.id}
										type="button"
										className={clsx(
											"btn btn-xs join-item",
											filters.status === s.id && "btn-primary",
										)}
										aria-pressed={filters.status === s.id}
										onClick={() => visit({ status: s.id, page: 1 })}
									>
										{s.label}
									</button>
								))}
							</div>
						)}

						<input
							type="search"
							className="input input-xs w-48"
							placeholder="Asset code"
							aria-label="Search by asset code"
							value={search}
							onChange={(e) => onSearchChange(e.target.value)}
						/>

						<DateRangeFilter
							from={filters.dateFrom}
							to={filters.dateTo}
							label={isHistory ? "Periods" : "Date performed"}
							onChange={({ from, to }) =>
								visit({ dateFrom: from, dateTo: to, page: 1 })
							}
						/>
					</div>

					{!isHistory && filters.period && (
						<div className="mb-2 flex items-center gap-2 text-xs">
							<span className="badge badge-info badge-soft">
								Period starting {formatPeriodStart(filters.period)}
							</span>
							<button
								type="button"
								className="btn btn-ghost btn-xs"
								onClick={() => visit({ period: null, page: 1 })}
							>
								Clear
							</button>
						</div>
					)}

					{isHistory ? (
						filters.checklistId ? (
							<HistoryGrid
								history={history}
								onSelectGroup={(key) => visit({ group: key })}
								onOpenCell={openCell}
							/>
						) : (
							<p className="py-10 text-center text-sm opacity-60">
								Pick a checklist from the list on the left to see its history.
							</p>
						)
					) : (
						<>
							<div className="mb-2 flex items-center gap-2">
								<CancellableActionButton
									abort={abort}
									refetch={handleBulkVerify}
									loading={isBusy}
									buttonText={
										selectedCount
											? `Verify ${selectedCount} selected`
											: "Verify selected"
									}
									loadingMessage="Verifying..."
									buttonClassName="btn-accent"
									disabled={selectedCount === 0}
								/>
							</div>

							<Pagination
								links={checklistInstance?.links}
								currentPage={checklistInstance?.current_page}
								goToPage={(page) => visit({ page })}
								filteredTotal={checklistInstance?.total}
								overallTotal={totalEntries}
								start={checklistInstance?.from}
								end={checklistInstance?.to}
							/>

							{instances.length === 0 ? (
								<p className="py-10 text-center text-sm opacity-60">
									No submissions match these filters.
								</p>
							) : (
								<InstanceTable
									instances={instances}
									selectedIds={selectedIds}
									onToggle={toggle}
									onToggleAll={toggleAll}
									onOpen={open}
									showChecklist={!filters.checklistId}
								/>
							)}
						</>
					)}
				</div>
			</div>

			<ReviewModal
				modalId={MODAL_ID}
				instance={openInstance}
				position={{ index: Math.max(index, 0), total: instances.length }}
				onPrev={() => goTo(-1)}
				onNext={() => goTo(1)}
				onVerify={handleVerify}
				onApprove={handleApprove}
				hasNextPending={Boolean(nextPendingId)}
				isBusy={isBusy}
				abort={abort}
			/>
		</div>
	);
}

export default ChecklistInstanceList;