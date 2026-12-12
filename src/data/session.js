import { api } from '@/lib/api';
import { useSyncExternalStore } from 'react';
import * as checkins from './checkin-store';
import * as journal from './journal-store';

/**
 * Decides where check-ins and journal entries live for whoever is signed in,
 * and loads them. Driven by components/DataSync.jsx in the root layout.
 *
 *   'demo'    the shared demo account (Clerk publicMetadata.demo): in memory
 *             with sample data, so nothing typed there reaches the database
 *   'remote'  an enrolled recruit: the backend
 *   'local'   anyone the backend won't keep entries for yet (not in a
 *             company, a commander, or a build with no server address): in
 *             memory until the app closes
 *   'idle'    nobody signed in
 *
 * A network failure doesn't switch to 'local': the stores stay 'remote' with
 * an error, and the next `refreshData()` tries again.
 */

// Answers from the backend that mean "this account can't keep entries there".
const NOT_HERE = new Set(['NOT_ENROLLED', 'RECRUITS_ONLY', 'NOT_CONFIGURED']);

let state = { mode: 'idle', userId: null };
const listeners = new Set();

function setMode(mode, userId) {
	state = { mode, userId };
	// Journal first: the demo check-ins borrow times from the demo entries.
	journal.reset(mode);
	checkins.reset(mode);
	for (const listener of listeners) listener();
}

async function loadRemote() {
	try {
		await Promise.all([checkins.load(), journal.load()]);
	} catch (error) {
		if (NOT_HERE.has(error?.code) && state.mode === 'remote') setMode('local', state.userId);
		// Anything else (offline, timeout, server error) is shown by the screens
		// from the stores' `error`, and retried on the next refresh.
	}
}

/** Sets up the stores for this user; call again when the user changes. */
export function startSession({ userId, demo }) {
	if (!userId) {
		if (state.mode !== 'idle') setMode('idle', null);
		return;
	}
	if (state.userId === userId && state.mode !== 'idle') return;
	if (demo) {
		setMode('demo', userId);
		return;
	}
	setMode('remote', userId);
	loadRemote();
}

/**
 * Loads again: when the app comes back to the front, and after joining or
 * leaving a company (which changes whether the backend keeps entries).
 */
export async function refreshData() {
	const { mode, userId } = state;
	if (!userId || mode === 'demo') return;
	if (mode === 'local') {
		// Ask before switching, so what's kept in memory isn't thrown away
		// while the backend still says no. Once it says yes, the backend's
		// list replaces the in-memory one.
		try {
			await api('/api/checkins/today');
		} catch {
			return;
		}
		if (state.userId !== userId || state.mode !== 'local') return;
		setMode('remote', userId);
	}
	await loadRemote();
}

function subscribe(listener) {
	listeners.add(listener);
	return () => listeners.delete(listener);
}

/** 'idle' | 'remote' | 'local' | 'demo'. */
export function useDataMode() {
	return useSyncExternalStore(subscribe, () => state.mode, () => state.mode);
}
