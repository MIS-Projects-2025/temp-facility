import DateRangeFilter from "@/Components/DateRangeFilter";
import Modal from "@/Components/Modal";
import { toYmd } from "@/Utils/checklistInstanceHelpers";
import { downloadChecklistHistory } from "@/Utils/exportChecklistHistory";
import { useEffect, useRef, useState } from "react";
import toast from "react-hot-toast";
import { MdFileDownload } from "react-icons/md";

const MODAL_ID = "export-checklist-history-modal";

const STATUS_OPTIONS = [
	{ id: "all", label: "All submissions" },
	{ id: "verified", label: "Verified / approved only" },
	{ id: "unverified", label: "Waiting for verification / approval only" },
];

function initialForm(filters) {
	const today = new Date();
	const weekAgo = new Date(today);
	weekAgo.setDate(weekAgo.getDate() - 6);

	return {
		from: filters.dateFrom ?? toYmd(weekAgo),
		to: filters.dateTo ?? toYmd(today),
		checklistId: filters.checklistId ?? "",
		status: "all",
		search: filters.search ?? "",
	};
}

export default function ExportHistoryButton({ checklists = [], filters = {}, className }) {
	const [form, setForm] = useState(() => initialForm(filters));
	const [busy, setBusy] = useState(false);
	const [phase, setPhase] = useState(null); // { done, total } | "building" | null
	const [error, setError] = useState(null);
	const abortRef = useRef(null);

	useEffect(() => () => abortRef.current?.abort(), []);

	const modalEl = () => document.getElementById(MODAL_ID);
	const set = (patch) => setForm((f) => ({ ...f, ...patch }));

	const open = () => {
		setForm(initialForm(filters)); // pick up whatever is filtered on the page right now
		setError(null);
		modalEl()?.showModal();
	};

	const close = () => {
		abortRef.current?.abort();
		modalEl()?.close();
	};

	const run = async () => {
		const controller = new AbortController();
		abortRef.current = controller;
		setBusy(true);
		setError(null);
		setPhase(null);

		try {
			const result = await downloadChecklistHistory(
				{
					from: form.from,
					to: form.to,
					checklistId: form.checklistId || null,
					status: form.status,
					search: form.search.trim(),
				},
				{
					signal: controller.signal,
					onProgress: (done, total) => setPhase({ done, total }),
					onBuilding: () => setPhase("building"),
				},
			);

			if (result.count === 0) {
				setError("No submissions found for those filters.");
				return;
			}
			toast.success(`Exported ${result.count} submission${result.count === 1 ? "" : "s"}`);
			modalEl()?.close();
		} catch (e) {
			if (e?.name !== "AbortError") setError(e?.message ?? "Export failed.");
		} finally {
			setBusy(false);
			setPhase(null);
			abortRef.current = null;
		}
	};

	const progressText =
		phase === "building"
			? "Building the Excel file…"
			: phase
				? `Fetching submissions… ${phase.done} / ${phase.total}`
				: busy
					? "Starting…"
					: null;

	return (
		<>
			<button type="button" className={className ?? "btn btn-sm btn-outline"} onClick={open}>
				<MdFileDownload className="h-4 w-4" aria-hidden />
				Download Excel
			</button>

			<Modal id={MODAL_ID} title="Download submitted checklists" className="w-11/12 max-w-2xl">
				<div className="flex flex-col gap-4 text-sm">
					<DateRangeFilter
						label="Date performed"
						allowAll={false}
						from={form.from}
						to={form.to}
						onChange={({ from, to }) => set({ from, to })}
					/>

					<div className="grid gap-3 sm:grid-cols-2">
						<label className="flex flex-col gap-1">
							<span className="text-xs opacity-70">Checklist</span>
							<select
								className="select select-sm w-full"
								value={form.checklistId}
								onChange={(e) => set({ checklistId: e.target.value })}
							>
								<option value="">All checklists</option>
								{checklists.map((c) => (
									<option key={c.id} value={c.id}>
										{c.name}
										{c.form_control_no ? ` (${c.form_control_no})` : ""}
										{c.archived ? " – archived" : ""}
									</option>
								))}
							</select>
						</label>

						<label className="flex flex-col gap-1">
							<span className="text-xs opacity-70">Status</span>
							<select
								className="select select-sm w-full"
								value={form.status}
								onChange={(e) => set({ status: e.target.value })}
							>
								{STATUS_OPTIONS.map((s) => (
									<option key={s.id} value={s.id}>
										{s.label}
									</option>
								))}
							</select>
						</label>

						<label className="flex flex-col gap-1 sm:col-span-2">
							<span className="text-xs opacity-70">Asset code (optional)</span>
							<input
								type="search"
								className="input input-sm w-full"
								placeholder="Only submissions for assets matching…"
								value={form.search}
								onChange={(e) => set({ search: e.target.value })}
							/>
						</label>
					</div>

					<p className="text-xs opacity-60">
						One file, two sheets: <strong>Submissions</strong> (one row per submission) and{" "}
						<strong>Item results</strong> (one row per answered item). Times are in Manila time.
					</p>

					{progressText && (
						<div className="flex items-center gap-2 text-xs">
							<span className="loading loading-spinner loading-xs" />
							{progressText}
						</div>
					)}

					{error && (
						<div role="alert" className="alert alert-error alert-soft py-2 text-sm">
							{error}
						</div>
					)}
				</div>

				<div className="mt-4 flex justify-end gap-2">
					<button type="button" className="btn" onClick={close}>
						{busy ? "Cancel" : "Close"}
					</button>
					<button
						type="button"
						className="btn btn-primary"
						onClick={run}
						disabled={busy || !form.from || !form.to}
					>
						<MdFileDownload className="h-4 w-4" aria-hidden />
						Download
					</button>
				</div>
			</Modal>
		</>
	);
}