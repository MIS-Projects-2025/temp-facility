import Modal from "@/Components/Modal";
import { useMutation } from "@/Hooks/useMutation";
import { router } from "@inertiajs/react";
import clsx from "clsx";
import { useState } from "react";
import toast from "react-hot-toast";
import { FaArrowDown, FaArrowUp, FaGripVertical, FaSort } from "react-icons/fa";

const MODAL_ID = "arrange-checklist-items-modal";

export default function ArrangeChecklistItems({
	checklistId,
	items = [],
	disabled = false,
	disabledReason,
}) {
	const { mutate, isLoading } = useMutation();
	const [order, setOrder] = useState(items);
	const [dragIndex, setDragIndex] = useState(null);
	const [overIndex, setOverIndex] = useState(null);

	const dialog = () => document.getElementById(MODAL_ID);

	const open = () => {
		setOrder(items); // always start from the server order
		dialog()?.showModal();
	};

	const move = (from, to) => {
		if (to < 0 || to >= order.length || from === to) return;
		setOrder((prev) => {
			const next = [...prev];
			const [moved] = next.splice(from, 1);
			next.splice(to, 0, moved);
			return next;
		});
	};

	const resetDrag = () => {
		setDragIndex(null);
		setOverIndex(null);
	};

	const isDirty = order.some((o, i) => o.id !== items[i]?.id);

	const save = async () => {
		try {
			await mutate(route("api.checklist-items.reorder"), {
				method: "PATCH",
				body: { checklist_id: checklistId, ids: order.map((o) => o.id) },
			});
			toast.success("Order saved!");
			dialog()?.close();
			router.reload();
		} catch (error) {
			toast.error(error?.message);
		}
	};

	return (
		<>
			<button
				type="button"
				className="btn btn-secondary"
				onClick={open}
				disabled={disabled || items.length < 2}
				title={disabled ? disabledReason : undefined}
			>
				<FaSort className="mr-2" />
				Arrange order
			</button>

			<Modal id={MODAL_ID} title="Arrange checklist items" className="max-w-2xl">
				<p className="text-xs opacity-60 mb-2">
					Drag rows or use the arrows. This is the order used on the Perform
					Checklist page. Items are still grouped by schedule there: the order
					applies inside each group, and the first item of a group decides
					where the group appears.
				</p>

				<ol className="max-h-[60vh] overflow-y-auto border border-base-300 rounded-box">
					{order.map((entry, i) => (
						<li
							key={entry.id}
							draggable
							onDragStart={(e) => {
								e.dataTransfer.effectAllowed = "move";
								e.dataTransfer.setData("text/plain", String(i)); // Firefox needs this
								setDragIndex(i);
							}}
							onDragOver={(e) => {
								e.preventDefault();
								setOverIndex(i);
							}}
							onDrop={(e) => {
								e.preventDefault();
								if (dragIndex !== null) move(dragIndex, i);
								resetDrag();
							}}
							onDragEnd={resetDrag}
							className={clsx(
								"flex items-center gap-2 px-2 py-1 border-b border-base-300 bg-base-100",
								{
									"opacity-40": dragIndex === i,
									"border-t-2 border-t-primary":
										overIndex === i && dragIndex !== null && dragIndex !== i,
								},
							)}
						>
							<FaGripVertical className="opacity-40 cursor-grab shrink-0" />
							<span className="w-8 text-right text-xs opacity-50">{i + 1}</span>
							<div className="flex-1 min-w-0">
								<div className="truncate">{entry.item?.name}</div>
								<div className="truncate text-xs opacity-60">{entry.criteria}</div>
							</div>
							{entry.schedule?.schedule_name && (
								<span className="badge badge-sm badge-outline">
									{entry.schedule.schedule_name}
								</span>
							)}
							<button
								type="button"
								className="btn btn-xs btn-ghost btn-square"
								disabled={i === 0}
								onClick={() => move(i, i - 1)}
							>
								<FaArrowUp />
							</button>
							<button
								type="button"
								className="btn btn-xs btn-ghost btn-square"
								disabled={i === order.length - 1}
								onClick={() => move(i, i + 1)}
							>
								<FaArrowDown />
							</button>
						</li>
					))}
				</ol>

				<div className="flex justify-end gap-2 mt-4">
					<button type="button" className="btn" onClick={() => dialog()?.close()}>
						Cancel
					</button>
					<button
						type="button"
						className="btn btn-primary"
						onClick={save}
						disabled={!isDirty || isLoading}
					>
						{isLoading ? <span className="loading loading-spinner" /> : "Save order"}
					</button>
				</div>
			</Modal>
		</>
	);
}