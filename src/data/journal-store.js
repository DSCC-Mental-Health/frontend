import { api } from '@/lib/api';
import { useSyncExternalStore } from 'react';
import { daysAgoAt, startOfDay } from './dates';
import { moodId, moodName } from './moods';

/**
 * Journal entries, shared by the Journal tab, the entry screen, free write
 * and the check-in flow.
 *
 * Where they live depends on the account (set by session.js), like the
 * check-in store: 'remote' is the backend (`/api/journal`), 'local' is
 * memory only and starts empty, 'demo' is memory only and starts with the
 * seed below.
 *
 * Milestone reflections and expectations (`kind: 'reflection'` and
 * `'expectation'`) are always kept in memory only: the API has no place for
 * their structured answers yet.
 *
 * Entry shape:
 *   { id, mood: 'Rough'|'Mixed'|'Okay'|'Good'|null, createdAt: Date,
 *     kind: 'prompted'|'free'|'reflection'|'expectation',
 *     parts: [{ prompt?: string, text: string, followUp?: true }],
 *     checkinId, aiFollowUpConsent, local? }
 * A saved entry has one prompt (or none, for a free write). If it has an AI
 * follow-up question, that is a second part with `followUp: true` and the
 * answer as its text ('' until answered).
 * Reflections and expectations also carry `milestoneId` and structured
 * `answers` (see data/milestones.js).
 */

const KIND_LABELS = {
	free: 'Free write',
	prompted: 'Prompted',
	reflection: 'Reflection',
	expectation: 'Before the event',
};

/** How an entry's kind reads on its card and detail screen. */
export function kindLabel(kind) {
	return KIND_LABELS[kind] ?? 'Prompted';
}

// Re-exported so existing screens keep importing date helpers from here.
export { BMT_START, bmtDay, dayLabel, timeLabel } from './dates';

const PAGE = 50; // GET /journal's largest page

/** Seeded with the four entries drawn in M1 (node 28:2); the first is M3's (29:2). */
function demoSeed() {
	return [
		{
			id: 'seed-1',
			mood: 'Rough',
			createdAt: daysAgoAt(0, 22, 14),
			kind: 'prompted',
			parts: [
				{
					prompt:
						'What was the hardest part of today — was it the training itself, or something else?',
					text: "Route march was fine. It's more that everyone else seems to already know each other and I don't really talk to anyone. Bunk is loud but I'm not part of it.\n\nProbably sounds stupid written down.",
				},
				{
					prompt: "Has there been anyone in your section you've spoken to, even briefly?",
					text: "Wei Jie, a bit. He's alright.",
					followUp: true,
				},
			],
		},
		{
			id: 'seed-2',
			mood: 'Good',
			createdAt: daysAgoAt(1, 21, 48),
			kind: 'prompted',
			parts: [
				{
					prompt: "What clicked today that hadn't before?",
					text: "Finally got the field pack packing down under time. Sergeant didn't say anything but I know he noticed.",
				},
			],
		},
		{
			id: 'seed-3',
			mood: 'Mixed',
			createdAt: daysAgoAt(1, 13, 2),
			kind: 'free',
			parts: [
				{
					text: "Booked out this weekend. Counting down already, which probably isn't the point but there it is.",
				},
			],
		},
		{
			id: 'seed-4',
			mood: 'Good',
			createdAt: daysAgoAt(3, 20, 30),
			kind: 'prompted',
			parts: [
				{
					prompt: 'Who or what made today more manageable?',
					text: 'Wei Jie shared his snacks during the break.',
				},
			],
		},
	];
}

const EMPTY = { mode: 'idle', entries: [], loaded: false, error: null };

let state = EMPTY;
let inFlight = null;
const listeners = new Set();

function set(patch) {
	state = { ...state, ...patch };
	for (const listener of listeners) listener();
}

function sortNewestFirst(list) {
	return [...list].sort((a, b) => b.createdAt - a.createdAt);
}

function subscribe(listener) {
	listeners.add(listener);
	return () => listeners.delete(listener);
}

/** The API's entry → the app's. */
function fromApi(e) {
	const parts = [e.prompt ? { prompt: e.prompt, text: e.content } : { text: e.content }];
	if (e.followUpQuestion) {
		parts.push({ prompt: e.followUpQuestion, text: e.followUpAnswer ?? '', followUp: true });
	}
	return {
		id: e.id,
		mood: moodName(e.moodId),
		createdAt: new Date(e.createdAt),
		kind: e.entryType === 'free_write' ? 'free' : 'prompted',
		parts,
		checkinId: e.checkinId ?? null,
		aiFollowUpConsent: Boolean(e.aiFollowUpConsent),
	};
}

function put(entry) {
	set({ entries: sortNewestFirst([entry, ...state.entries.filter((e) => e.id !== entry.id)]) });
}

/** Called by session.js when someone signs in or out. */
export function reset(mode) {
	inFlight = null;
	if (mode === 'demo') {
		set({ ...EMPTY, mode, entries: sortNewestFirst(demoSeed()), loaded: true });
	} else if (mode === 'local') {
		set({ ...EMPTY, mode, loaded: true });
	} else {
		set({ ...EMPTY, mode });
	}
}

/**
 * Loads every entry from the backend, 50 at a time. Throws the `ApiError`
 * (session.js tells "not enrolled" from "offline"); keeps what was loaded
 * before, and the in-memory reflections either way.
 */
export function load() {
	if (state.mode !== 'remote') return Promise.resolve();
	if (inFlight) return inFlight;
	inFlight = (async () => {
		const loaded = [];
		for (let offset = 0; ; offset += PAGE) {
			const data = await api(`/api/journal?limit=${PAGE}&offset=${offset}`);
			loaded.push(...data.entries.map(fromApi));
			if (data.entries.length < PAGE || loaded.length >= data.total) break;
		}
		const local = state.entries.filter((e) => e.local);
		set({ entries: sortNewestFirst([...loaded, ...local]), loaded: true, error: null });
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

let counter = 0;

function addLocal(entry) {
	const created = {
		id: `entry-${Date.now()}-${counter++}`,
		createdAt: new Date(),
		mood: null,
		checkinId: null,
		aiFollowUpConsent: false,
		local: true,
		...entry,
	};
	put(created);
	return created;
}

/**
 * Saves an entry and resolves to it. `entry` is { kind, mood, parts,
 * checkinId?, aiFollowUpConsent? } with one part (a prompt is optional);
 * reflections and expectations may have more and are kept in memory.
 * Throws `ApiError` if the backend refuses, so the screen can keep the
 * writing and say why.
 */
export async function add(entry) {
	const isMilestone = entry.kind === 'reflection' || entry.kind === 'expectation';
	if (state.mode !== 'remote' || isMilestone) {
		return addLocal({ ...entry, aiFollowUpConsent: false });
	}
	const [part] = entry.parts;
	const prompted = entry.kind === 'prompted' && Boolean(part.prompt);
	const data = await api('/api/journal', {
		method: 'POST',
		body: {
			entryType: prompted ? 'prompted' : 'free_write',
			prompt: prompted ? part.prompt : null,
			content: part.text,
			moodId: moodId(entry.mood),
			checkinId: entry.checkinId ?? null,
			aiFollowUpConsent: Boolean(entry.aiFollowUpConsent),
		},
	});
	const saved = fromApi(data.entry);
	put(saved);
	return saved;
}

/**
 * Replaces an entry's answers (M3 edit), one text per part, in order.
 * Prompts stay as they were asked. For a saved entry the first part is the
 * entry's text and a follow-up part is the follow-up answer. Throws
 * `ApiError`.
 */
export async function update(id, texts) {
	const entry = get(id);
	if (!entry) return;
	const next = entry.parts.map((part, i) => ({ ...part, text: texts[i] ?? part.text }));
	if (entry.local || state.mode !== 'remote') {
		put({ ...entry, parts: next });
		return;
	}
	const body = {};
	if (next[0].text !== entry.parts[0].text) body.content = next[0].text;
	const followUp = next.findIndex((p) => p.followUp);
	if (followUp !== -1 && next[followUp].text !== entry.parts[followUp].text) {
		body.followUpAnswer = next[followUp].text.trim() ? next[followUp].text : null;
	}
	if (Object.keys(body).length === 0) return;
	const data = await api(`/api/journal/${id}`, { method: 'PATCH', body });
	put(fromApi(data.entry));
}

/** Deletes an entry for good. Throws `ApiError` (the entry stays). */
export async function remove(id) {
	const entry = get(id);
	if (entry && !entry.local && state.mode === 'remote') {
		try {
			await api(`/api/journal/${id}`, { method: 'DELETE' });
		} catch (error) {
			// Already gone on the server: carry on and drop it here too.
			if (error?.code !== 'ENTRY_NOT_FOUND') throw error;
		}
	}
	set({ entries: state.entries.filter((e) => e.id !== id) });
}

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Asks the backend for the entry's one AI follow-up question. Only for a
 * saved entry with `aiFollowUpConsent` on. Never throws; resolves to
 *   { question }                   show it, with a way to skip
 *   { question: null, reason }     'consent' (say nothing), 'limit' (20 a
 *                                  day used up) or 'unavailable'
 */
export async function requestFollowUp(id) {
	const entry = get(id);
	if (!entry || entry.local || state.mode !== 'remote') {
		return { question: null, reason: 'unavailable' };
	}
	for (let attempt = 0; attempt < 2; attempt++) {
		try {
			const { followUpQuestion } = await api(`/api/journal/${id}/follow-up`, { method: 'POST' });
			const current = get(id) ?? entry;
			put({
				...current,
				parts: [
					current.parts[0],
					{ prompt: followUpQuestion, text: current.parts[1]?.text ?? '', followUp: true },
				],
			});
			return { question: followUpQuestion };
		} catch (error) {
			// Another request is writing it (a double tap): wait, then ask again,
			// which returns the saved question.
			if (error?.code === 'FOLLOW_UP_IN_PROGRESS' && attempt === 0) {
				await wait(2500);
				continue;
			}
			if (error?.code === 'CONSENT_REQUIRED') return { question: null, reason: 'consent' };
			if (error?.code === 'AI_LIMIT_REACHED') return { question: null, reason: 'limit' };
			return { question: null, reason: 'unavailable' };
		}
	}
	return { question: null, reason: 'unavailable' };
}

/** Saves the answer to an entry's follow-up question. Throws `ApiError`. */
export async function answerFollowUp(id, answer) {
	const entry = get(id);
	if (!entry) return;
	const texts = entry.parts.map((p) => (p.followUp ? answer : p.text));
	await update(id, texts);
}

/**
 * A journal prompt from the backend (`GET /api/journal/prompt`): written by
 * AI when it can, otherwise from the backend's fixed list. Null outside
 * 'remote' or when the server can't be reached, so the caller uses its own
 * bank.
 */
export async function fetchPrompt() {
	if (state.mode !== 'remote') return null;
	try {
		const data = await api('/api/journal/prompt?type=daily');
		return data.prompt || null;
	} catch {
		return null;
	}
}

export function get(id) {
	return state.entries.find((e) => e.id === id);
}

/** Where entries are kept now: 'idle' | 'remote' | 'local' | 'demo'. */
export function mode() {
	return state.mode;
}

export function useJournal() {
	return useSyncExternalStore(
		subscribe,
		() => state.entries,
		() => state.entries,
	);
}

/** `{ mode, loaded, error }`. */
export function useJournalStatus() {
	const current = useSyncExternalStore(subscribe, () => state, () => state);
	return { mode: current.mode, loaded: current.loaded, error: current.error };
}

/** Group entries under their day, newest day first. */
export function groupByDay(list) {
	const groups = [];
	for (const entry of list) {
		const key = startOfDay(entry.createdAt).getTime();
		const last = groups[groups.length - 1];
		if (last && last.key === key) last.entries.push(entry);
		else groups.push({ key, date: entry.createdAt, entries: [entry] });
	}
	return groups;
}
