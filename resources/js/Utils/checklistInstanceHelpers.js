const TZ = "Asia/Manila";

export const isLateSubmission = (instance) =>
	instance?.submission_type === "late";

/** Punctual: verified. Late: fully approved. */
export const isResolved = (instance) =>
	isLateSubmission(instance)
		? Boolean(instance?.approved_at)
		: Boolean(instance?.verified_at);

/** Only punctual, unverified submissions can be verified in bulk. */
export const canBulkVerify = (instance) =>
	!isLateSubmission(instance) && !instance?.verified_at;

export const isPartial = (instance) => instance?.coverage?.status === "partial";

export function personName(person) {
	if (!person) return null;
	const name = `${person.FIRSTNAME ?? ""} ${person.LASTNAME ?? ""}`.trim();
	return name || null;
}

/** YYYY-MM-DD in Manila time, used to group the list by day. */
export function dayKey(value) {
	const date = value instanceof Date ? value : new Date(value);
	if (Number.isNaN(date.getTime())) return "unknown";
	return new Intl.DateTimeFormat("en-CA", {
		timeZone: TZ,
		year: "numeric",
		month: "2-digit",
		day: "2-digit",
	}).format(date);
}

export function dayHeading(key) {
	if (key === "unknown") return "Unknown date";

	const long = new Date(`${key}T12:00:00+08:00`).toLocaleDateString("en-PH", {
		timeZone: TZ,
		weekday: "long",
		month: "long",
		day: "numeric",
		year: "numeric",
	});

	if (key === dayKey(new Date())) return `Today, ${long}`;
	if (key === dayKey(new Date(Date.now() - 24 * 60 * 60 * 1000))) {
		return `Yesterday, ${long}`;
	}
	return long;
}

/** Local YYYY-MM-DD (toISOString would shift the day for UTC+8 users). */
export function toYmd(date) {
	const y = date.getFullYear();
	const m = String(date.getMonth() + 1).padStart(2, "0");
	const d = String(date.getDate()).padStart(2, "0");
	return `${y}-${m}-${d}`;
}

export function formatPeriodStart(unixSeconds) {
	if (!unixSeconds) return "";
	return new Date(unixSeconds * 1000).toLocaleString("en-PH", {
		timeZone: TZ,
		month: "short",
		day: "numeric",
		year: "numeric",
		hour: "numeric",
		minute: "2-digit",
	});
}
