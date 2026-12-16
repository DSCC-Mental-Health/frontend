import { api } from '@/lib/api';

/**
 * The backend's moods (`GET /api/moods`, table `moods`) and the app's names
 * for them. The app only ever shows the four names in check-in-prompts.js;
 * the backend stores a `moodId`. The defaults match migration 001's seed
 * (1 Rough, 2 Mixed, 3 Okay, 4 Good), and `loadMoods` replaces them with
 * whatever the server says, matched by name.
 */
const DEFAULT_IDS = { Rough: 1, Mixed: 2, Okay: 3, Good: 4 };
let idByName = DEFAULT_IDS;
let nameById = invert(idByName);
let loaded = false;
let generation = 0;

export function resetMoods() {
	generation++;
	loaded = false;
	idByName = DEFAULT_IDS;
	nameById = invert(idByName);
}

function invert(map) {
	return Object.fromEntries(Object.entries(map).map(([name, id]) => [id, name]));
}

/** Fetches the mood list once per session. Never throws: the defaults stay. */
export async function loadMoods(signal) {
	if (loaded) return;
	const version = generation;
	try {
		const { moods } = await api('/api/moods', { signal });
		if (version !== generation || signal?.aborted) return;
		const next = {};
		for (const m of moods ?? []) {
			if (m.name in idByName) next[m.name] = m.id;
		}
		if (Object.keys(next).length === Object.keys(idByName).length) {
			idByName = next;
			nameById = invert(next);
		}
		loaded = true;
	} catch {
		// Keep the defaults; the next load tries again.
	}
}

/** 'Good' → 4. Null for no mood or a name the server doesn't know. */
export function moodId(name) {
	return name ? (idByName[name] ?? null) : null;
}

/** 4 → 'Good'. Null for no mood. */
export function moodName(id) {
	return id == null ? null : (nameById[id] ?? null);
}
