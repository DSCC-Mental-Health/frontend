import { api } from '@/lib/api';
import { useSyncExternalStore } from 'react';
import {
	BMT_START,
	DAY_MS,
	WEEKDAY_NAMES,
	dayKey,
	daysAgoAt,
	isSameDay,
	startOfDay,
	timeLabel,
} from './dates';
import { get as getEntry } from './journal-store';
import { loadMoods, moodId, moodName } from './moods';

/**
 * Daily mood check-ins. One per day: the backend refuses a second one
 * (409 ALREADY_CHECKED_IN, one per Singapore calendar day), so `add` hands
 * back today's check-in when there already is one.
 *
 * Where they live depends on the account (set by session.js):
 *   'remote'  enrolled recruits: the backend (`/api/checkins`)
 *   'local'   signed in but not in a company yet, or no server configured:
 *             in memory until the app closes, starting empty
 *   'demo'    the shared demo account: in memory, starting with the seed
 *             below, so nothing anyone types there reaches the database
 *
 * Check-in shape: { id, mood: 'Rough'|'Mixed'|'Okay'|'Good', createdAt: Date,
 * pending? }. `pending` is true while a new one is on its way to the server.
 * A journal entry points at its check-in (`entry.checkinId`), not the other
 * way round.
 */

/** A check-in that shares its time and mood with a seeded journal entry. */
function fromEntry(id, entryId) {
	const entry = getEntry(entryId);
	return { id, mood: entry.mood, createdAt: entry.createdAt };
}

// The demo account's week. One a day, like the real thing, and nothing
// today, so the demo can still try checking in.
function demoSeed() {
	return [
		{ id: 'c-1', mood: 'Good', createdAt: daysAgoAt(5, 21, 30) },
		{ id: 'c-3', mood: 'Rough', createdAt: daysAgoAt(4, 21, 5) },
		fromEntry('c-4', 'seed-4'),
		{ id: 'c-7', mood: 'Mixed', createdAt: daysAgoAt(2, 21, 50) },
		fromEntry('c-9', 'seed-2'),
	].sort((a, b) => a.createdAt - b.createdAt);
}

/**
 * `loaded` is true once the list is known (always, outside 'remote').
 * `error` is a message to show when loading or saving failed.
 */
const EMPTY = { mode: 'idle', checkins: [], loaded: false, error: null };

let state = EMPTY;
let inFlight = null;
const listeners = new Set();
// Local id of an optimistic check-in → promise of the saved one (or null).
const saving = new Map();

function set(patch) {
	state = { ...state, ...patch };
	for (const listener of listeners) listener();
}

function subscribe(listener) {
	listeners.add(listener);
	return () => listeners.delete(listener);
}

function sortOldestFirst(list) {
	return [...list].sort((a, b) => a.createdAt - b.createdAt);
}

function fromApi(c) {
	return { id: c.id, mood: moodName(c.moodId), createdAt: new Date(c.createdAt) };
}

/** Called by session.js when someone signs in or out. */
export function reset(mode) {
	inFlight = null;
	saving.clear();
	if (mode === 'demo') set({ ...EMPTY, mode, checkins: demoSeed(), loaded: true });
	else if (mode === 'local') set({ ...EMPTY, mode, loaded: true });
	else set({ ...EMPTY, mode });
}

/**
 * Loads the last 90 days from the backend (BMT is nine weeks, plus the week
 * before for Insights' comparison). Throws the `ApiError` so session.js can
 * tell "not enrolled" from "offline"; keeps what was loaded before.
 */
export function load() {
	if (state.mode !== 'remote') return Promise.resolve();
	if (inFlight) return inFlight;
	const now = new Date();
	const from = new Date(Math.min(BMT_START.getTime(), now.getTime() - 90 * DAY_MS));
	inFlight = (async () => {
		await loadMoods();
		const data = await api(`/api/checkins?from=${dayKey(from)}&to=${dayKey(now)}`);
		const pending = state.checkins.filter((c) => c.pending);
		set({
			checkins: sortOldestFirst([...data.checkins.map(fromApi), ...pending]),
			loaded: true,
			error: null,
		});
	})()
		.catch((error) => {
			if (!state.loaded) set({ error: error?.message ?? 'Something went wrong.' });
			throw error;
		})
		.finally(() => {
			inFlight = null;
		});
	return inFlight;
}

function replace(localId, saved) {
	set({
		checkins: sortOldestFirst([
			...state.checkins.filter((c) => c.id !== localId && c.id !== saved.id),
			saved,
		]),
	});
}

let counter = 0;

/**
 * Records a mood now, or returns today's check-in if there already is one.
 * Returns straight away so the check-in screen can open; in 'remote' mode
 * the check-in is marked `pending` until the server answers, and
 * `whenSaved(id)` gives the saved one.
 */
export function add(mood) {
	const existing = latestToday(state.checkins);
	if (existing) return existing;

	const created = {
		id: `local-checkin-${Date.now()}-${counter++}`,
		mood,
		createdAt: new Date(),
		pending: state.mode === 'remote',
	};
	set({ checkins: [...state.checkins, created], error: null });
	if (state.mode !== 'remote') return created;

	const promise = (async () => {
		try {
			const data = await api('/api/checkins', { method: 'POST', body: { moodId: moodId(mood) } });
			const saved = fromApi(data.checkin);
			replace(created.id, saved);
			return saved;
		} catch (error) {
			if (error?.code === 'ALREADY_CHECKED_IN') {
				// Checked in already (another phone, or a tap that got there first).
				try {
					const data = await api('/api/checkins/today');
					if (data.checkin) {
						const saved = fromApi(data.checkin);
						replace(created.id, saved);
						return saved;
					}
				} catch {
					// Fall through to the error below.
				}
			}
			set({
				checkins: state.checkins.filter((c) => c.id !== created.id),
				error: error?.message ?? "Couldn't save your check-in. Try again.",
			});
			return null;
		} finally {
			saving.delete(created.id);
		}
	})();
	saving.set(created.id, promise);
	return created;
}

/**
 * The saved check-in for an id `add` returned: itself once it's on the
 * server, null if saving failed or it's only kept on this phone.
 */
export async function whenSaved(id) {
	if (saving.has(id)) return saving.get(id);
	const found = state.checkins.find((c) => c.id === id);
	return found && !found.pending ? found : null;
}

export function get(id) {
	return state.checkins.find((c) => c.id === id);
}

/** Where check-ins are kept now: 'idle' | 'remote' | 'local' | 'demo'. */
export function mode() {
	return state.mode;
}

/** All check-ins, oldest first. */
export function useCheckins() {
	return useSyncExternalStore(
		subscribe,
		() => state.checkins,
		() => state.checkins,
	);
}

/** `{ mode, loaded, error }`. */
export function useCheckinStatus() {
	const current = useSyncExternalStore(subscribe, () => state, () => state);
	return { mode: current.mode, loaded: current.loaded, error: current.error };
}

/** The most recent check-in today, or null. */
export function latestToday(list, now = new Date()) {
	for (let i = list.length - 1; i >= 0; i--) {
		if (isSameDay(list[i].createdAt, now)) return list[i];
	}
	return null;
}

export function onDay(list, date) {
	return list.filter((c) => isSameDay(c.createdAt, date));
}

/**
 * Monday–Sunday of the week containing `now`, each with its check-ins
 * (oldest first) and whether it's today or still to come.
 */
export function weekOf(list, now = new Date()) {
	const today = startOfDay(now);
	const monday = new Date(today);
	monday.setDate(today.getDate() - ((today.getDay() + 6) % 7));

	return Array.from({ length: 7 }, (_, i) => {
		const date = new Date(monday);
		date.setDate(monday.getDate() + i);
		return {
			date,
			letter: WEEKDAY_NAMES[date.getDay()][0],
			name: WEEKDAY_NAMES[date.getDay()],
			isToday: date.getTime() === today.getTime(),
			isFuture: date > today,
			checkins: onDay(list, date),
		};
	});
}

/** "Rough at 13:10, Mixed at 21:05" — for VoiceOver and the journal day view. */
export function describe(dayCheckins) {
	return dayCheckins.map((c) => `${c.mood} at ${timeLabel(c.createdAt)}`).join(', ');
}

const STEADY = ['Okay', 'Good'];

function mondayOf(date) {
	const d = startOfDay(date);
	d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
	return d;
}

/**
 * Counts for the Insights stat cards, from real check-ins.
 * A day is "steadier" when its last check-in was Okay or Good, and "rough"
 * when any check-in that day was Rough — a day can be both.
 */
function countDays(list) {
	const byDay = new Map();
	for (const c of list) {
		const key = dayKey(c.createdAt);
		byDay.set(key, [...(byDay.get(key) ?? []), c]);
	}
	let steadier = 0;
	let rough = 0;
	for (const day of byDay.values()) {
		if (STEADY.includes(day[day.length - 1].mood)) steadier++;
		if (day.some((c) => c.mood === 'Rough')) rough++;
	}
	return { steadier, rough, checkins: list.length };
}

/** `range` is 'week' (Monday to now) or 'bmt' (since BMT_START). */
export function summarize(list, range, now = new Date()) {
	if (range === 'bmt') return countDays(list.filter((c) => c.createdAt >= BMT_START));

	const monday = mondayOf(now);
	const lastMonday = new Date(monday);
	lastMonday.setDate(monday.getDate() - 7);

	return {
		...countDays(list.filter((c) => c.createdAt >= monday)),
		lastWeekRough: countDays(
			list.filter((c) => c.createdAt >= lastMonday && c.createdAt < monday),
		).rough,
	};
}
