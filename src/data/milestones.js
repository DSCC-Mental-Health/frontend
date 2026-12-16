import { DAY_MS, WEEKDAY_NAMES, bmtDay, isSameDay, parseDay, startOfDay, weekday } from './dates';

// Keep the company's dates verbatim. An event can have just a week number,
// or no date at all. Neither is enough to trigger a journal prompt.
export function scheduleFromApi(data, companyId) {
	if (!data || data.companyId !== companyId || !Array.isArray(data.events)) {
		throw new Error('Couldn’t confirm your company schedule. Try again.');
	}
	return data.events.map((event) => {
		const date = parseDay(event.scheduledDate);
		if (!Number.isSafeInteger(event.highkeyId) || typeof event.name !== 'string'
			|| !event.name.trim() || (event.scheduledDate != null && !date)) {
			throw new Error('Couldn’t read a scheduled event. Try again.');
		}
		const day = date && bmtDay(date);
		return {
			id: `${companyId}-${event.highkeyId}`,
			highkeyId: event.highkeyId,
			title: event.name,
			day,
			scheduledDate: event.scheduledDate,
			week: event.weekNumber ?? (day ? Math.ceil(day / 7) : null),
		};
	});
}

export function getMilestone(id, events = []) {
	return events.find((m) => m.id === id);
}

export function milestoneDate(milestone) {
	return parseDay(milestone.scheduledDate);
}

export function milestoneWeek(milestone) {
	return milestone.week;
}

export function trainingProgress(company, now = new Date()) {
	const start = parseDay(company?.startDate);
	const end = parseDay(company?.endDate);
	if (!start || !end || end < start) return null;
	const days = 1 + Math.round((end - start) / DAY_MS);
	const day = 1 + Math.round((startOfDay(now) - start) / DAY_MS);
	const week = Math.ceil(day / 7);
	const weeks = Math.ceil(days / 7);
	const label = day < 1 ? `BMT starts ${company.startDate}`
		: day > days ? `BMT ended ${company.endDate}`
			: `Day ${day} · Week ${week} of ${weeks}`;
	return { label, days, elapsed: Math.min(days, Math.max(day, 0)) };
}

export function daysUntil(milestone, now = new Date()) {
	const date = milestoneDate(milestone);
	return date ? Math.round((date - startOfDay(now)) / DAY_MS) : null;
}

export function daysSinceEnd(milestone, now = new Date()) {
	const n = daysUntil(milestone, now);
	return n === null ? null : 1 - (milestone.days ?? 1) - n;
}

export function isOver(milestone, now = new Date()) {
	return daysSinceEnd(milestone, now) > 0;
}

/** A title mid-sentence: "live firing", but "SOC" stays as it is. */
export function inSentence(title) {
	if (title === title.toUpperCase()) return title;
	return title[0].toLowerCase() + title.slice(1);
}

/** "Today", "Tomorrow", "In 6 days", "Day 2 of 5", "Yesterday", "3 days ago". */
export function relativeLabel(milestone, now = new Date()) {
	const n = daysUntil(milestone, now);
	if (n === null) return 'Date to be confirmed';
	const length = milestone.days ?? 1;
	if (length > 1 && n <= 0 && !isOver(milestone, now)) return `Day ${1 - n} of ${length}`;
	if (n === 0) return 'Today';
	if (n === 1) return 'Tomorrow';
	if (n > 1) return `In ${n} days`;
	// Past: count from when it ended, not when it started.
	const ago = daysSinceEnd(milestone, now);
	return ago === 1 ? 'Yesterday' : `${ago} days ago`;
}

// ---------------------------------------------------------------------------
// Reflection options (U2, U3, U5)

/** U2 "Compared to what you expected" — five choices instead of the slider. */
export const EXPECTATIONS = [
	{ value: 1, label: 'Much harder', result: 'Much harder than you expected', short: 'Much harder than expected' },
	{ value: 2, label: 'Harder', result: 'Harder than you expected', short: 'Harder than expected' },
	{ value: 3, label: 'As expected', result: 'About what you expected', short: 'About as expected' },
	{ value: 4, label: 'Easier', result: 'Easier than you expected', short: 'Easier than expected' },
	{ value: 5, label: 'Much easier', result: 'Much easier than you expected', short: 'Much easier than expected' },
];

export function expectationOf(value) {
	return EXPECTATIONS.find((e) => e.value === value);
}

/** U3 "What stood out?" */
export const STOOD_OUT = [
	'The noise',
	'Kept my hands steady',
	'Section had my back',
	"Sergeant's briefing helped",
	'Shaky afterwards',
	'Did better than I thought',
	'Still not confident',
	'Wanted it over with',
];

/** U5 "How are you feeling about it?" */
export const FEELINGS = ['Dreading it', 'Nervous', 'Ready enough', 'Looking forward'];

/** U5 "What's on your mind about it?" — generic enough for any milestone. */
export const CONCERNS = [
	'Sleeping outside',
	'The heat',
	'Not enough food',
	'Being cut off from home',
	'Letting my section down',
];

// ---------------------------------------------------------------------------
// Saved answers. Reflections and expectations are journal entries with
// `kind: 'reflection' | 'expectation'`, a `milestoneId` and structured
// `answers`, so these read them back out of the journal list.

export function reflectionFor(entries, milestoneId) {
	return entries.find((e) => e.kind === 'reflection' && e.milestoneId === milestoneId);
}

export function expectationFor(entries, milestoneId) {
	return entries.find((e) => e.kind === 'expectation' && e.milestoneId === milestoneId);
}

export function milestoneMood(entries, milestone) {
	return reflectionFor(entries, milestone.id)?.mood ?? null;
}

/**
 * Reflections made before `milestoneId`'s that were easier than expected, most
 * recent first, stopping at the first one that wasn't. Backs "That's the
 * third time" (U2) and "Third time running" (U4).
 */
export function easierRun(entries, excludeMilestoneId) {
	const reflections = entries
		.filter((e) => e.kind === 'reflection' && e.milestoneId !== excludeMilestoneId)
		.sort((a, b) => b.createdAt - a.createdAt);
	const run = [];
	for (const r of reflections) {
		if (r.answers?.expectation >= 4) run.push(r);
		else break;
	}
	return run;
}

/** All reflections that came out easier than expected — backs U5's "From your own logs". */
export function easierCount(entries) {
	return entries.filter((e) => e.kind === 'reflection' && e.answers?.expectation >= 4).length;
}

/** "You said you were nervous about this on Tuesday." — from a saved U5 answer. */
export function expectationQuote(entries, milestoneId, now = new Date()) {
	const saved = expectationFor(entries, milestoneId);
	if (!saved?.answers?.feeling) return null;
	const when = isSameDay(saved.createdAt, now)
		? 'earlier today'
		: `on ${WEEKDAY_NAMES[weekday(saved.createdAt)]}`;
	return `You said you were ${saved.answers.feeling.toLowerCase()} about this ${when}.`;
}

const ORDINALS = ['', 'first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh'];
export function ordinal(n) {
	return ORDINALS[n] ?? `${n}th`;
}

// ---------------------------------------------------------------------------
// Prompts on Home (U1, and the before-the-event offer for U5)

/** "Not tonight" / "Not now" — remembered per milestone per day, in memory. */
const dismissed = new Set();

export function resetDismissals() {
	dismissed.clear();
}

function dismissKey(kind, milestoneId, now) {
	return `${kind}:${milestoneId}:${startOfDay(now).getTime() / DAY_MS}`;
}

export function dismissPrompt(kind, milestoneId, now = new Date()) {
	dismissed.add(dismissKey(kind, milestoneId, now));
}

/**
 * The one prompt Home should show now, or null. A reflection is offered on a
 * milestone's last day and the day after ("Steady will stop asking about this
 * one after tomorrow"), today's before yesterday's; otherwise an expectation is
 * offered the day before one starts.
 */
export function duePrompt(entries, now = new Date(), events = []) {
	const reflect = events.filter(
		(m) =>
			m.week != null && [0, 1].includes(daysSinceEnd(m, now)) &&
			!reflectionFor(entries, m.id) &&
			!dismissed.has(dismissKey('reflect', m.id, now)),
	).sort((a, b) => daysSinceEnd(a, now) - daysSinceEnd(b, now));
	if (reflect.length > 0) {
		const m = reflect[0];
		return { kind: 'reflect', milestone: m, lastChance: daysSinceEnd(m, now) === 1 };
	}
	for (const m of events) {
		if (
			daysUntil(m, now) === 1 &&
			!expectationFor(entries, m.id) &&
			!dismissed.has(dismissKey('expect', m.id, now))
		) {
			return { kind: 'expect', milestone: m };
		}
	}
	return null;
}
