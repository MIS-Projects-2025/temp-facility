import { formatTimestamp } from "@/Utils/formatISOTimestampToDate";
import formatPastDateTimeLabel from "@/Utils/formatPastDateTimeLabel";
import {
	canBulkVerify,
	dayHeading,
	dayKey,
	isLateSubmission,
	isPartial,
	isResolved,
	personName,
} from "@/Utils/checklistInstanceHelpers";
import clsx from "clsx";
import React, { useEffect, useMemo, useRef } from "react";
import { MdOutlinePending, MdVerified } from "react-icons/md";

function assetCodes(instance) {
	return [
		...new Set(
			(instance.results ?? []).map((r) => r.asset?.code).filter(Boolean),
		),
	];
}

function CoverageCell({ instance }) {
	const coverage = instance.coverage;
	const lateCount = instance.late_results_count ?? 0;

	if (!coverage) {
		return (
			<span className="text-xs opacity-60">
				{instance.results?.length ?? 0} items
			</span>
		);
	}

	return (
		<div className="flex flex-col items-start gap-1">
			<div className="flex flex-wrap items-center gap-1">
				{coverage.status === "partial" ? (
					<span
						className="badge badge-warning badge-sm"
						title="Some items that were due were left unanswered"
					>
						Partial, {coverage.missing_count} not done
					</span>
				) : (
					<span className="badge badge-success badge-soft badge-sm">Complete</span>
				)}
				{lateCount > 0 && (
					<span className="badge badge-error badge-soft badge-sm">
						{lateCount} late
					</span>
				)}
			</div>

			<div className="flex flex-wrap items-center gap-1">
				{coverage.groups.map((g) => {
					const done = g.answered + g.covered_elsewhere;
					const complete = g.missing.length === 0;
					return (
						<span
							key={g.key}
							className={clsx(
								"badge badge-xs badge-soft gap-1",
								complete ? "badge-neutral" : "badge-warning",
							)}
							title={
								g.covered_elsewhere > 0
									? `${g.covered_elsewhere} item(s) were answered in another submission for the same period`
									: undefined
							}
						>
							{g.schedule_name}
							<span className="font-mono">
								{done}/{g.total}
							</span>
						</span>
					);
				})}
			</div>

			{coverage.not_included.length > 0 && (
				<span
					className="text-xs opacity-50"
					title="These items belong to the checklist but weren't part of this submission. That's fine when they aren't due."
				>
					Not included: {coverage.not_included.map((g) => g.schedule_name).join(", ")}
				</span>
			)}
		</div>
	);
}

function VerificationCell({ instance }) {
	const late = isLateSubmission(instance);
	const resolved = isResolved(instance);

	if (resolved) {
		const by = late ? instance.approver : instance.verifier;
		const byId = late ? instance.approved_by : instance.verified_by;
		const at = late ? instance.approved_at : instance.verified_at;

		return (
			<div className="text-xs">
				<div className="flex items-center gap-1 text-success">
					<MdVerified className="h-4 w-4" aria-hidden />
					{late ? "Approved" : "Verified"}
				</div>
				<div className="opacity-80">{personName(by) ?? byId ?? "unknown"}</div>
				<div className="opacity-50">{formatPastDateTimeLabel(at)}</div>
			</div>
		);
	}

	return (
		<div className="flex flex-col items-start gap-1 text-xs">
			<div className="flex items-center gap-1 text-warning">
				<MdOutlinePending className="h-4 w-4" aria-hidden />
				{late ? "Waiting for approval" : "Waiting for verification"}
			</div>
			{instance.can_approve_now && (
				<span className="badge badge-warning badge-xs animate-pulse">
					Needs your approval
				</span>
			)}
			{instance.is_approver && !instance.can_approve_now && (
				<span className="badge badge-ghost badge-xs opacity-70">
					Approval pending
				</span>
			)}
		</div>
	);
}

export default function InstanceTable({
	instances,
	selectedIds,
	onToggle,
	onToggleAll,
	onOpen,
	showChecklist,
}) {
	const days = useMemo(() => {
		const map = new Map();
		instances.forEach((instance) => {
			const key = dayKey(instance.created_at);
			if (!map.has(key)) map.set(key, []);
			map.get(key).push(instance);
		});
		return [...map.entries()];
	}, [instances]);

	const selectable = instances.filter(canBulkVerify);
	const checkedCount = selectable.filter((i) => selectedIds.has(i.id)).length;
	const allChecked = selectable.length > 0 && checkedCount === selectable.length;

	const headerCheckbox = useRef(null);
	useEffect(() => {
		if (headerCheckbox.current) {
			headerCheckbox.current.indeterminate = checkedCount > 0 && !allChecked;
		}
	}, [checkedCount, allChecked]);

	return (
		<div className="overflow-x-auto rounded-box border border-base-content/10">
			<table className="table table-sm">
				<thead>
					<tr>
						<th className="w-8">
							<input
								ref={headerCheckbox}
								type="checkbox"
								className="checkbox checkbox-sm"
								aria-label="Select all that can be verified on this page"
								disabled={selectable.length === 0}
								checked={allChecked}
								onChange={(e) =>
									onToggleAll(
										selectable.map((i) => i.id),
										e.target.checked,
									)
								}
							/>
						</th>
						<th>Asset</th>
						<th>What was submitted</th>
						<th>Performed</th>
						<th>Verification</th>
						<th className="w-20" />
					</tr>
				</thead>
				<tbody>
					{days.map(([key, items]) => (
						<React.Fragment key={key}>
							<tr className="bg-base-200/60">
								<th colSpan={6} className="text-xs font-semibold">
									{dayHeading(key)}
									<span className="ml-2 font-normal opacity-60">
										{items.length} submission{items.length === 1 ? "" : "s"}
									</span>
								</th>
							</tr>

							{items.map((instance) => {
								const codes = assetCodes(instance);
								const late = isLateSubmission(instance);
								const partial = isPartial(instance);
								const creator =
									personName(instance.creator) ?? instance.created_by ?? "unknown";

								return (
									<tr
										key={instance.id}
										className="hover cursor-pointer align-top"
										tabIndex={0}
										onClick={() => onOpen(instance.id)}
										onKeyDown={(e) => {
											if (e.key === "Enter" && e.target === e.currentTarget) {
												onOpen(instance.id);
											}
										}}
									>
										<td
											className={clsx(
												"border-l-4",
												late
													? "border-error"
													: partial
														? "border-warning"
														: "border-transparent",
											)}
											onClick={(e) => e.stopPropagation()}
										>
											<input
												type="checkbox"
												className="checkbox checkbox-sm"
												aria-label={`Select submission ${instance.id}`}
												disabled={!canBulkVerify(instance)}
												checked={selectedIds.has(instance.id)}
												onChange={() => onToggle(instance.id)}
											/>
										</td>

										<td>
											<div className="font-semibold">
												{codes.length > 0 ? (
													<>
														{codes.slice(0, 2).join(", ")}
														{codes.length > 2 && (
															<span className="ml-1 text-xs font-normal opacity-60">
																+{codes.length - 2} more
															</span>
														)}
													</>
												) : (
													<span className="opacity-50">No asset</span>
												)}
											</div>
											<div className="text-xs opacity-70">
												{showChecklist && instance.checklist?.name}
												{instance.checklist?.form_control_no && (
													<span className={clsx(showChecklist && "ml-1", "opacity-70")}>
														{instance.checklist.form_control_no}
													</span>
												)}
											</div>
										</td>

										<td>
											<CoverageCell instance={instance} />
										</td>

										<td className="text-xs">
											<div>{creator}</div>
											<div className="opacity-70">
												{formatPastDateTimeLabel(instance.created_at)}
											</div>
											<div className="opacity-50">
												{instance.created_at ? formatTimestamp(instance.created_at) : ""}
											</div>
										</td>

										<td>
											<VerificationCell instance={instance} />
										</td>

										<td className="text-right">
											<button
												type="button"
												className="btn btn-xs btn-soft btn-primary"
												onClick={(e) => {
													e.stopPropagation();
													onOpen(instance.id);
												}}
											>
												Review
											</button>
										</td>
									</tr>
								);
							})}
						</React.Fragment>
					))}
				</tbody>
			</table>
		</div>
	);
}
