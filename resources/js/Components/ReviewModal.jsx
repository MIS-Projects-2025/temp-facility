import CancellableActionButton from "@/Components/CancellableActionButton";
import Modal from "@/Components/Modal";
import formatFriendlyDate from "@/Utils/formatFriendlyDate";
import { formatTimestamp } from "@/Utils/formatISOTimestampToDate";
import formatPastDateTimeLabel from "@/Utils/formatPastDateTimeLabel";
import {
	isLateSubmission,
	isPartial,
	personName,
} from "@/Utils/checklistInstanceHelpers";
import clsx from "clsx";
import { useMemo } from "react";
import { MdChevronLeft, MdChevronRight, MdVerified } from "react-icons/md";

const DENY_REASONS = {
	level_already_approved: "Your level has already been approved.",
	previous_level_pending: "Waiting for the previous level to approve.",
};

function ApproverChain({ approvers }) {
	const levels = useMemo(() => {
		const byLevel = {};
		(approvers ?? []).forEach((a) => {
			(byLevel[a.level] ??= []).push(a);
		});
		return Object.entries(byLevel);
	}, [approvers]);

	if (levels.length === 0) return <div />;

	return (
		<div className="flex flex-col gap-1">
			{levels.map(([level, list]) => {
				const levelApproved = list.some((a) => a.status === "approved");
				const shown = levelApproved
					? list.filter((a) => a.status === "approved")
					: list;

				return (
					<div key={level} className="flex items-center gap-1 text-xs">
						<span
							className={clsx(
								"badge badge-xs mr-1 w-14 justify-center",
								levelApproved ? "badge-success" : "badge-warning",
							)}
						>
							Level {level}
						</span>
						<span className="opacity-70">
							{levelApproved
								? "approved by"
								: list.length === 1
									? "waiting for"
									: "waiting for any one of"}
						</span>
						<span className="flex gap-1">
							{shown.map((a, i) => (
								<span key={a.user_id}>
									<span
										className={clsx(
											"font-semibold",
											a.status === "approved" ? "text-success" : "opacity-70",
										)}
									>
										{personName(a.employee) ?? a.user_id}
									</span>
									<span className="ml-0.5 opacity-50">({a.user_id})</span>
									{!levelApproved && i < shown.length - 1 && (
										<span className="mx-1 opacity-40">or</span>
									)}
								</span>
							))}
						</span>
					</div>
				);
			})}
		</div>
	);
}

export default function ReviewModal({
	modalId,
	instance,
	position,
	onPrev,
	onNext,
	onVerify,
	onApprove,
	hasNextPending,
	isBusy,
	abort,
}) {
	const groups = useMemo(() => {
		if (!instance) return [];

		const coverageByKey = new Map(
			(instance.coverage?.groups ?? []).map((g) => [g.key, g]),
		);
		const byKey = new Map();

		(instance.results ?? []).forEach((r) => {
			const key = r.schedule_key ?? "none";
			if (!byKey.has(key)) {
				byKey.set(key, {
					key,
					name: r.schedule_name ?? "No schedule",
					rows: [],
					coverage: coverageByKey.get(key) ?? null,
				});
			}
			byKey.get(key).rows.push(r);
		});

		const ordered = [];
		(instance.coverage?.groups ?? []).forEach((g) => {
			if (byKey.has(g.key)) {
				ordered.push(byKey.get(g.key));
				byKey.delete(g.key);
			}
		});
		byKey.forEach((g) => ordered.push(g));

		ordered.forEach((g) => {
			g.rows.sort(
				(a, b) =>
					String(a.asset?.code ?? "").localeCompare(String(b.asset?.code ?? "")) ||
					(a.item?.sort_order ?? 0) - (b.item?.sort_order ?? 0) ||
					a.id - b.id,
			);
		});
		return ordered;
	}, [instance]);

	const codes = useMemo(
		() => [
			...new Set(
				(instance?.results ?? []).map((r) => r.asset?.code).filter(Boolean),
			),
		],
		[instance],
	);

	if (!instance) {
		return (
			<Modal id={modalId} title="Review checklist" className="w-11/12 max-w-7xl">
				<p className="p-4 text-sm opacity-70">Nothing selected.</p>
			</Modal>
		);
	}

	const late = isLateSubmission(instance);
	const partial = isPartial(instance);
	const coverage = instance.coverage;

	const verifiedLine = (label, at, who, id) => (
		<div>
			<MdVerified className="inline text-success" aria-hidden />
			<span className="mx-1 text-success">{label}</span>
			{formatPastDateTimeLabel(at)} by
			<span className="px-1 text-primary">{who ?? "unknown"}</span>
			<span>({id ?? "unknown"})</span>
		</div>
	);

	let action;
	if (!late) {
		action = instance.verified_at ? (
			verifiedLine(
				"verified",
				instance.verified_at,
				personName(instance.verifier),
				instance.verified_by,
			)
		) : (
			<CancellableActionButton
				refetch={() => onVerify(instance.id)}
				loading={isBusy}
				buttonText={hasNextPending ? "Verify and go to next" : "Verify"}
				buttonClassName="btn-primary"
				abort={abort}
				loadingMessage="Verifying"
			/>
		);
	} else if (instance.approved_at) {
		action = verifiedLine(
			"approved",
			instance.approved_at,
			personName(instance.approver),
			instance.approved_by,
		);
	} else if (instance.can_approve_now) {
		action = (
			<CancellableActionButton
				refetch={() => onApprove(instance.id)}
				loading={isBusy}
				buttonText={hasNextPending ? "Approve and go to next" : "Approve"}
				buttonClassName="btn-warning"
				abort={abort}
				loadingMessage="Approving"
			/>
		);
	} else if (instance.is_approver) {
		action = (
			<span className="text-xs opacity-60">
				{DENY_REASONS[instance.deny_reason] ?? "Waiting for approval."}
			</span>
		);
	} else {
		action = <span className="text-xs opacity-60">Waiting for approval</span>;
	}

	return (
		<Modal id={modalId} title="Review checklist" className="w-11/12 max-w-7xl">
			<div className="flex items-start justify-between gap-3">
				<div>
					<div className="font-semibold">
						{instance.checklist?.name}
						{instance.checklist?.form_control_no && (
							<span className="ml-2 text-xs font-normal opacity-70">
								{instance.checklist.form_control_no}
							</span>
						)}
					</div>
					<div className="text-sm">
						{codes.length > 0 ? codes.join(", ") : "No asset"}
					</div>
				</div>

				<div className="flex items-center gap-1">
					<button
						type="button"
						className="btn btn-ghost btn-sm btn-circle"
						onClick={onPrev}
						disabled={position.index <= 0}
						aria-label="Previous submission"
						title="Previous (left arrow)"
					>
						<MdChevronLeft className="h-5 w-5" />
					</button>
					<span className="text-xs tabular-nums opacity-70">
						{position.index + 1} of {position.total}
					</span>
					<button
						type="button"
						className="btn btn-ghost btn-sm btn-circle"
						onClick={onNext}
						disabled={position.index >= position.total - 1}
						aria-label="Next submission"
						title="Next (right arrow)"
					>
						<MdChevronRight className="h-5 w-5" />
					</button>
				</div>
			</div>

			<div className="mt-1 flex flex-wrap items-center justify-between gap-2">
				<div className="text-sm">
					Submitted by {personName(instance.creator) ?? instance.created_by ?? "unknown"}
					<span className="ml-2 text-xs opacity-75">
						<span className="font-semibold">
							{formatPastDateTimeLabel(instance.created_at)}
						</span>{" "}
						({formatFriendlyDate(instance.created_at, true)})
					</span>
				</div>
				<div className="flex gap-1">
					{late && (
						<span className="badge badge-error badge-soft">Subject to appeal</span>
					)}
					{partial && <span className="badge badge-warning">Partial</span>}
				</div>
			</div>

			{instance.notes && (
				<p className="mt-2 rounded-md bg-base-200 p-2 text-sm">
					<span className="font-semibold">Notes: </span>
					{instance.notes}
				</p>
			)}

			{partial && (
				<div role="alert" className="alert alert-warning alert-soft mt-2 py-2 text-sm">
					<span>
						{coverage.missing_count} item{coverage.missing_count === 1 ? " was" : "s were"} left
						unanswered. They are listed under their schedule below.
					</span>
				</div>
			)}

			<div className="mt-3 max-h-160 overflow-y-auto">
				{groups.map((g) => {
					const total = g.coverage?.total ?? g.rows.length;
					const done = g.coverage
						? g.coverage.answered + g.coverage.covered_elsewhere
						: g.rows.length;
					const complete = !g.coverage || g.coverage.missing.length === 0;
					const multiAsset = codes.length > 1;

					return (
						<section key={g.key} className="mb-4">
							<div className="mb-1 flex items-center gap-2 px-1">
								<h3 className="text-sm font-semibold">{g.name}</h3>
								<span
									className={clsx(
										"badge badge-sm badge-soft",
										complete ? "badge-success" : "badge-warning",
									)}
								>
									{done} of {total} answered
								</span>
								{g.coverage?.covered_elsewhere > 0 && (
									<span className="text-xs opacity-60">
										{g.coverage.covered_elsewhere} answered in another submission
									</span>
								)}
							</div>

							<div className="overflow-x-auto">
								<table className="table table-zebra table-sm w-full border border-base-content/10">
									<thead>
										<tr>
											{multiAsset && <th>Asset</th>}
											<th>Item</th>
											<th>Criteria</th>
											<th>Status</th>
											<th>Remarks</th>
											<th>Period</th>
										</tr>
									</thead>
									<tbody>
										{g.rows.map((r) => {
											const checkedAt = r.checked_at ?? instance.created_at;
											const rowLate =
												checkedAt && r.period_end
													? new Date(checkedAt) > new Date(r.period_end)
													: false;

											return (
												<tr key={r.id}>
													{multiAsset && <td>{r.asset?.code ?? "N/A"}</td>}
													<td>{r.item?.item?.name || "N/A"}</td>
													<td className={r.item?.criteria ? "" : "opacity-50"}>
														{r.item?.criteria || "N/A"}
													</td>
													<td className={r.item_status ? "" : "opacity-50"}>
														{r.item_status || "N/A"}
													</td>
													<td className={r.remarks ? "" : "opacity-50"}>
														{r.remarks || "N/A"}
													</td>
													<td>
														<div
															className={clsx(
																"flex items-center gap-2 rounded px-1",
																rowLate && "ring ring-error",
															)}
														>
															<span>{formatTimestamp(r.period_start || null) || "N/A"}</span>
															<span className="opacity-50">to</span>
															<span>{formatTimestamp(r.period_end || null) || "N/A"}</span>
															{rowLate && (
																<span className="ml-1 font-extrabold text-error">
																	Appeal
																</span>
															)}
														</div>
													</td>
												</tr>
											);
										})}

										{(g.coverage?.missing ?? []).map((m) => (
											<tr key={`missing-${m.checklist_item_id}`} className="bg-warning/10">
												{multiAsset && <td />}
												<td>{m.name}</td>
												<td className={m.criteria ? "" : "opacity-50"}>
													{m.criteria || "N/A"}
												</td>
												<td colSpan={3}>
													<span className="badge badge-warning badge-sm">Not answered</span>
												</td>
											</tr>
										))}
									</tbody>
								</table>
							</div>
						</section>
					);
				})}

				{groups.length === 0 && (
					<p className="py-6 text-center text-sm opacity-70">
						This submission has no item results.
					</p>
				)}

				{coverage?.not_included?.length > 0 && (
					<p className="px-1 text-xs opacity-60">
						Not part of this submission:{" "}
						{coverage.not_included
							.map((g) => `${g.schedule_name} (${g.item_count} item${g.item_count === 1 ? "" : "s"})`)
							.join(", ")}
						. That's expected when those items aren't due.
					</p>
				)}
			</div>

			<div className="mt-2 flex items-center justify-between gap-3 border-t border-base-content/10 pt-2">
				{late ? <ApproverChain approvers={instance.all_approvers} /> : <div />}
				<div>{action}</div>
			</div>
		</Modal>
	);
}
