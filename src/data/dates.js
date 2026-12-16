/**
 * Date helpers shared by the journal, the check-in store and Home.
 */

export const DAY_MS = 24 * 60 * 60 * 1000;
// The API counts calendar days in Singapore (UTC+08:00, no daylight saving).
const SG_OFFSET = 8 * 60 * 60 * 1000;

function singaporeClock(date) {
	return new Date(date.getTime() + SG_OFFSET);
}

export function startOfDay(date) {
	const d = singaporeClock(date);
	return new Date(d.setUTCHours(0, 0, 0, 0) - SG_OFFSET);
}

export function weekday(date) {
	return singaporeClock(date).getUTCDay();
}

/**
 * A time `days` ago today. A seeded "today" time that hasn't happened yet would
 * sort above anything the user does now, so it's clamped into the past.
 */
export function daysAgoAt(days, hours, minutes) {
	const d = new Date(startOfDay(new Date()).getTime() - days * DAY_MS + (hours * 60 + minutes) * 60000);
	const latest = Date.now() - 60 * 1000;
	return d.getTime() > latest ? new Date(latest) : d;
}

/** "2026-09-19" in Singapore time, the key for URLs and grouping. */
export function dayKey(date) {
	return singaporeClock(date).toISOString().slice(0, 10);
}

export function parseDay(key) {
	if (typeof key !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(key)) return null;
	const date = new Date(`${key}T00:00:00+08:00`);
	return Number.isFinite(date.getTime()) && dayKey(date) === key ? date : null;
}

export function isSameDay(a, b) {
	return dayKey(a) === dayKey(b);
}

/** Set by the current recruit's company schedule. Unknown dates stay unknown. */
export let BMT_START = null;

export function setBmtStart(isoOrNull) {
	BMT_START = parseDay(isoOrNull);
}

export const BMT_WEEKS = 9;

export function bmtDay(date) {
	if (!BMT_START || date < BMT_START) return null;
	return Math.round((startOfDay(date) - BMT_START) / DAY_MS) + 1;
}

export function bmtWeek(date) {
	const day = bmtDay(date);
	return day ? Math.ceil(day / 7) : null;
}

/** "Morning" / "Afternoon" / "Evening" for greetings and the check-in title. */
export function partOfDay(date) {
	const h = singaporeClock(date).getUTCHours();
	if (h >= 5 && h < 12) return 'Morning';
	if (h >= 12 && h < 18) return 'Afternoon';
	return 'Evening';
}

// Fixed tables rather than toLocaleDateString: its output varies by engine
// (Node's en-GB gives "Sept"; Hermes' Intl support differs again), and the
// frames use exactly three letters.
export const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
export const WEEKDAY_NAMES = [
	'Sunday',
	'Monday',
	'Tuesday',
	'Wednesday',
	'Thursday',
	'Friday',
	'Saturday',
];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** "Today" / "Yesterday" / "Sun 12 Oct" — the day headings in M1 (node 28:19). */
export function dayLabel(date) {
	const diff = Math.round((startOfDay(new Date()) - startOfDay(date)) / DAY_MS);
	if (diff === 0) return 'Today';
	if (diff === 1) return 'Yesterday';
	const d = singaporeClock(date);
	return `${WEEKDAYS[d.getUTCDay()]} ${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}`;
}

/** 24-hour "22:14", as M1 and M3 show it. */
export function timeLabel(date) {
	const d = singaporeClock(date);
	const h = String(d.getUTCHours()).padStart(2, '0');
	const m = String(d.getUTCMinutes()).padStart(2, '0');
	return `${h}:${m}`;
}
