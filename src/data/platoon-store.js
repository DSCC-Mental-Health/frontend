import { api, assertActive } from '@/lib/api';
import { membershipChanged } from './session';
import { refreshProfile } from './profile-store';
import { resetSupport, refreshSupport } from './support-store';
import { useEffect, useSyncExternalStore } from 'react';

/**
 * The recruit's link to their company, platoon and section (Q4–Q6), kept by
 * the backend (`/api/join`). It links them to group totals only: per Q0
 * (node 315:2), recruits are never Clerk organisation members, so nothing
 * about it is stored on the Clerk user.
 *
 * A link is `{ companyId, company, cohort, platoon, section, linkedAt,
 * endsOn }`. `platoon` and `section` are null for someone a commander
 * enrolled without saying; `endsOn` is the company's passing out parade.
 */

/** The four boxes on Q4. `flex` shares the row by how long each part runs. */
export const CODE_PARTS = [
	{ label: 'Company', maxLength: 8, flex: 9 },
	{ label: 'Platoon', maxLength: 3, flex: 5 },
	{ label: 'Section', maxLength: 3, flex: 5 },
	{ label: 'Code', maxLength: 4, flex: 7 },
];

/** Splits a pasted "BRAVO-P3-S2-7K2Q" into its four parts, or null. */
export function splitCode(text) {
	const parts = text.toUpperCase().split(/[^A-Z0-9]+/).filter(Boolean);
	return parts.length === CODE_PARTS.length ? parts : null;
}

/** "Bravo Company · Platoon 3 · Section 2" */
export function platoonName(link) {
	return [
		link.company,
		link.platoon ? `Platoon ${link.platoon}` : null,
		link.section ? `Section ${link.section}` : null,
	]
		.filter(Boolean)
		.join(' · ');
}

/** "Bravo · P3 S2", for a row with little room. */
export function shortPlatoonName(link) {
	const group = [link.platoon ? `P${link.platoon}` : null, link.section ? `S${link.section}` : null]
		.filter(Boolean)
		.join(' ');
	return [link.company.split(' ')[0], group].filter(Boolean).join(' · ');
}

function toLink(data) {
	if (!data) return null;
	return {
		companyId: data.companyId,
		company: data.company,
		cohort: data.cohort,
		platoon: data.platoon ?? null,
		section: data.section ?? null,
		linkedAt: data.linkedAt ? new Date(data.linkedAt) : null,
		// A calendar date ('2026-12-25'), read as local midnight.
		endsOn: data.endsOn ? new Date(`${data.endsOn}T00:00:00`) : null,
	};
}

/**
 * `loaded` turns true once the backend has answered. `error` is the message
 * from a failed load, for a screen that can't show anything without it.
 */
const EMPTY = { link: null, loaded: false, error: null };

let state = EMPTY;
let inFlight = null;
let scope = new AbortController();

export function resetPlatoon() {
	scope.abort();
	scope = new AbortController();
	inFlight = null;
	set(EMPTY);
}

function changed(link) {
	// A GET started before the write must never roll it back.
	inFlight = null;
	set({ link, loaded: true, error: null });
	resetSupport();
	membershipChanged(Boolean(link));
	refreshProfile();
	refreshSupport();
}
const listeners = new Set();

function set(next) {
	state = next;
	for (const listener of listeners) listener();
}

function subscribe(listener) {
	listeners.add(listener);
	return () => listeners.delete(listener);
}

/** Asks the backend who the recruit is linked to. Never throws. */
export function refreshPlatoon() {
	if (inFlight) return inFlight;
	const request = api('/api/join', { signal: scope.signal })
		.then((data) => {
			if (inFlight === request) set({ link: toLink(data.link), loaded: true, error: null });
		})
		.catch((error) => {
			if (inFlight !== request) return;
			// Signed out: forget the last person's link.
			if (error?.code === 'SIGNED_OUT') set(EMPTY);
			// Otherwise keep what was already loaded, and say why if nothing was.
			else if (!state.loaded) set({ ...state, error: error?.message ?? 'Something went wrong.' });
		})
		.finally(() => {
			if (inFlight === request) inFlight = null;
		});
	inFlight = request;
	return inFlight;
}

/**
 * What a code would join, without joining. Throws `ApiError`: CODE_NOT_FOUND,
 * CODE_EXPIRED, TOO_MANY_ATTEMPTS, or a connection problem.
 */
export async function previewCode(code, { signal } = {}) {
	const data = await api('/api/join/preview', { method: 'POST', body: { code }, signal });
	return toLink(data.link);
}

/** Joins that section (or moves to it). Throws `ApiError` like `previewCode`. */
export async function joinPlatoon(code) {
	const { signal } = scope;
	const data = await api('/api/join', { method: 'POST', body: { code }, signal });
	assertActive(signal);
	const link = toLink(data.link);
	changed(link);
	return link;
}

/** Stops counting toward group totals. Their own entries aren't touched. */
export async function leavePlatoon() {
	const { signal } = scope;
	await api('/api/join', { method: 'DELETE', signal });
	assertActive(signal);
	changed(null);
}

/** `{ link, loaded, error }`, refreshed each time a screen using it opens. */
export function usePlatoon() {
	const current = useSyncExternalStore(subscribe, () => state, () => EMPTY);
	useEffect(() => {
		refreshPlatoon();
	}, []);
	return current;
}
