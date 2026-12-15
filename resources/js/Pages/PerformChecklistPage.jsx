import ChecklistItemsForm from "@/Components/ChecklistItemsForm";
import MultiSelectSearchableDropdown from "@/Components/MultiSelectSearchableDropdown";
import PerformChecklistSidebar from "@/Components/PerformChecklistSidebar";
import { useFetch } from "@/Hooks/useFetch";
import { router, usePage } from "@inertiajs/react";
import React, { useState } from "react";
import { AiOutlineExclamationCircle } from "react-icons/ai";
import { MdDone } from "react-icons/md";

const assetModalID = "perform-checklist-assets-modal";
const maxItem = -1; // all

const PerformChecklistPage = () => {
	const { checklistsOverview } = usePage().props;
	const [formVersion, setFormVersion] = useState(0);

	const {
		data: assets,
		isLoading: isLoadingAsset,
		fetch: fetchAssets,
	} = useFetch(route("api.checklist-assets.due-assets"), {
		auto: false,
	});

	const {
		data: checklistItems,
		isLoading: isLoadingChecklistItems,
		fetch: fetchChecklistItems,
	} = useFetch(route("api.checklist-items.scheduled-check-items"), {
		auto: false,
	});

	const {
		data: overdueChecklistItems,
		isLoading: isLoadingOverdueChecklistItems,
		fetch: fetchOverdueChecklistItems,
	} = useFetch(route("api.checklist-items.overdue"), {
		auto: false,
	});

	const [assetSearchInput, setAssetSearchInput] = useState("");
	const [selectedChecklistId, setSelectedChecklistId] = useState(null);
	const [assetDropdownTrigger, setAssetDropdownTrigger] = useState(0);
	const [selectedAssets, setSelectedAssets] = React.useState([]);
	const [isFormFilled, setIsFormFilled] = React.useState(false);

	// Read the checklist from the fresh Inertia props so the counts and details stay
	// current after router.reload({ only: ["checklistsOverview"] }).
	const checklists = checklistsOverview?.checklistArray ?? [];
	const selectedChecklist =
		checklists.find((c) => c.id === selectedChecklistId) ?? null;

	const handleSelectChecklist = (checklist) => {
		if (checklist.id === selectedChecklistId) return;

		if (
			isFormFilled &&
			!window.confirm(
				"You have unsaved answers. Switching checklists will discard them. Continue?",
			)
		) {
			return;
		}

		setSelectedChecklistId(checklist.id);
		setIsFormFilled(false);
		setAssetDropdownTrigger((prev) => prev + 1);
		setSelectedAssets([]);
		setAssetSearchInput("");
		fetchAssets({ search: "", checklistId: checklist.id, perPage: maxItem });
	};

	const handleAssetsChange = (asset) => {
		setSelectedAssets(asset);
	};

	React.useEffect(() => {
		const assetId = selectedAssets[0]?.id;
		const checklistId = selectedChecklist?.id;
		if (!assetId || !checklistId) return;
		fetchChecklistItems({ assetId, checklistId });
		fetchOverdueChecklistItems({ assetId, checklistId });
	}, [selectedAssets, selectedChecklistId]);

	const onSubmit = () => {
		const assetId = selectedAssets[0]?.id;
		const checklistId = selectedChecklist?.id;
		fetchAssets({ search: assetSearchInput, checklistId, perPage: maxItem });
		fetchChecklistItems({ assetId, checklistId });
		fetchOverdueChecklistItems({ assetId, checklistId });
		router.reload({ only: ["checklistsOverview"] });
		setFormVersion((v) => v + 1);
	};

	const isFormLoading = isLoadingChecklistItems || isLoadingOverdueChecklistItems;

	const customAssetListStyle = (option) => {
		return (
			<div className="flex w-full justify-between text-sm">
				<span>
					{option?.value}
					<span className="opacity-60">
						{option?.label ? `@${option?.label}` : ""}
					</span>
				</span>
				<div className="text-sm">
					{option?.dueCheckItems > 0 ? (
						<div className="flex gap-2">
							<div className="flex items-center gap-1">
								<span className="text-base-content">
									{option?.dueCheckItems}
								</span>
								<span className="text-yellow-600">
									<AiOutlineExclamationCircle />
								</span>
							</div>
							<div className="flex items-center gap-1">
								<span className="text-base-content">
									{option?.doneCheckItems}
								</span>
								<span className="text-green-600">
									<MdDone />
								</span>
							</div>
						</div>
					) : option?.doneCheckItems > 0 ? (
						<span className="badge bg-green-600/75 text-neutral badge-sm">
							Complete
						</span>
					) : (
						<span className="text-muted-foreground">No items</span>
					)}
				</div>
			</div>
		);
	};

	return (
		<div className="flex flex-col gap-3 lg:flex-row">
			<PerformChecklistSidebar
				checklists={checklists}
				selectedId={selectedChecklistId}
				onSelect={handleSelectChecklist}
			/>

			<div className="flex min-w-0 grow flex-col bg-base-100 p-4 shadow-2xl lg:h-[calc(100vh-7rem)]">
				<div className="flex shrink-0 flex-wrap items-end justify-between gap-3">
					<div className="min-w-0">
						{selectedChecklist ? (
							<>
								<div className="text-xs opacity-60">Performing</div>
								<h1 className="truncate text-lg font-semibold">
									{selectedChecklist.name}
									{selectedChecklist.form_control_no && (
										<span className="ml-2 text-xs font-normal opacity-70">
											{selectedChecklist.form_control_no}
										</span>
									)}
								</h1>
							</>
						) : (
							<h1 className="text-lg font-semibold">Perform Checklist</h1>
						)}
					</div>

					<div className="w-full sm:w-72">
						<MultiSelectSearchableDropdown
							key={selectedChecklist?.id ?? "no-checklist"}
							modalId={assetModalID}
							options={
								assets?.assets?.map((item) => ({
									value: String(item.code),
									label: item?.location?.location_name,
									totalCheckItems: item?.total_items,
									dueCheckItems: item?.due_items,
									doneCheckItems: item?.done_items,
									original: item,
								})) || []
							}
							onChange={(value) => {
								handleAssetsChange(value);
							}}
							isOpen={selectedChecklist !== null}
							openTrigger={assetDropdownTrigger}
							itemName="Asset List"
							isLoading={isLoadingAsset}
							singleSelect
							disableTooltip
							disableSelectedContainer
							customButtonLabel={({ selectedOptions }) => {
								return (
									<div>
										{selectedOptions?.length > 0 ? (
											<div className="flex items-left justify-between w-full">
												<h2 className="flex flex-col items-center w-full text-lg">
													<span className="text-sm font-normal text-base-content">
														on equipment
													</span>
													<span className="text-sm text-center">
														{selectedOptions[0]}
													</span>
												</h2>
											</div>
										) : (
											"Pick an Asset on this checklist"
										)}
									</div>
								);
							}}
							prompt="Select Asset"
							buttonSelectorClassName={
								"w-full min-h-8 h-auto btn-soft btn-primary text-left"
							}
							contentClassName={"h-120"}
							defaultSelectedOptions={
								selectedAssets?.name ? [selectedAssets.name] : []
							}
							returnKey={"original"}
						>
							{customAssetListStyle}
						</MultiSelectSearchableDropdown>
					</div>
				</div>

				{!selectedChecklist && (
					<p className="py-10 text-center text-sm opacity-60">
						Pick a checklist from the list to get started.
					</p>
				)}

				{selectedChecklist && selectedAssets?.length === 0 && (
					<p className="py-10 text-center text-sm opacity-60">
						Pick an asset to see the items to check.
					</p>
				)}

				{selectedChecklist &&
					selectedAssets?.length > 0 &&
					(isFormLoading ? (
						<div className="skeleton mt-2 flex h-100 w-full items-center justify-center">
							<span className="loading loading-spinner"></span>
						</div>
					) : (
						checklistItems?.length > 0 && (
							<ChecklistItemsForm
								key={`${selectedChecklist.id}-${selectedAssets[0]?.id}-${formVersion}`}
								assetId={selectedAssets[0]?.id}
								checklist={selectedChecklist}
								items={checklistItems}
								overdueItems={overdueChecklistItems}
								onAnyFilled={setIsFormFilled}
								onSubmit={onSubmit}
							/>
						)
					))}
			</div>
		</div>
	);
};

export default PerformChecklistPage;