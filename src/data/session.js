import { api, setApiSession } from '@/lib/api';
import { useSyncExternalStore } from 'react';
import * as checkins from './checkin-store';
import { setBmtStart } from './dates';
import * as journal from './journal-store';
import { resetMoods } from './moods';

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

let state = { mode: 'idle', userId: null, sessionId: null };
const listeners = new Set();

function setMode(mode, keepLocal = false) {
	state = { ...state, mode };
	// Journal first: the demo check-ins borrow times from the demo entries.
	journal.reset(mode, keepLocal);
	checkins.reset(mode, keepLocal);
	for (const listener of listeners) listener();
}

async function loadRemote() {
	const owner = state;
	// Either call may establish that this account is outside a company.
	const onFailure = (error) => {
		if (state === owner && NOT_HERE.has(error?.code)) setMode('local', true);
		// Transport errors stay visible on the relevant screen.
	};
	await Promise.all([checkins.load().catch(onFailure), journal.load().catch(onFailure)]);
}

/** Returns true when other account-specific stores must also be cleared. */
export function startSession({ userId = null, sessionId = null, demo = false }) {
	if (state.userId === userId && state.sessionId === sessionId &&
		(state.mode === 'demo') === demo) return false;
	setApiSession(sessionId);
	setBmtStart(null);
	resetMoods();
	state = { userId, sessionId };
	setMode(!userId ? 'idle' : demo ? 'demo' : 'remote');
	if (state.mode === 'remote') loadRemote();
	return true;
}

/** A confirmed change in membership invalidates old requests immediately. */
export function membershipChanged(joined) {
	if (!state.userId || state.mode === 'demo') return;
	setMode(joined ? 'remote' : 'local', true);
	if (joined) loadRemote();
}

/**
 * Loads again: when the app comes back to the front, and after joining or
 * leaving a company (which changes whether the backend keeps entries).
 */
export async function refreshData() {
	const owner = state;
	const { mode, userId } = owner;
	if (!userId || mode === 'demo') return;
	if (mode === 'local') {
		// Joining on another device keeps this session's temporary entries
		// separate from server records. Never upload them automatically.
		try {
			await api('/api/checkins/today');
		} catch {
			return;
		}
		if (state !== owner) return;
		setMode('remote', true);
	}
	await loadRemote();
}

/** During a new account's first render the previous layout effect may still own the stores. */
export function useOwnsSession(sessionId, userId) {
	return useSyncExternalStore(
		subscribe,
		() => Boolean(sessionId && userId) && state.sessionId === sessionId && state.userId === userId,
		() => false,
	);
}

function subscribe(listener) {
	listeners.add(listener);
	return () => listeners.delete(listener);
}

/** 'idle' | 'remote' | 'local' | 'demo'. */
export function useDataMode() {
	return useSyncExternalStore(subscribe, () => state.mode, () => state.mode);
}
