import { setBmtStart } from '@/data/dates';
import { api, ApiError } from '@/lib/api';
import { useAuth } from '@clerk/expo';
import { useSyncExternalStore } from 'react';

const EMPTY = { profile: null, loaded: false, error: null, saving: false };
let state = EMPTY;
let session = null;
let revision = 0;
const listeners = new Set();

function subscribe(listener) {
	listeners.add(listener);
	return () => listeners.delete(listener);
}

function update(next) {
	if (next.profile !== state.profile) setBmtStart(next.profile?.company?.startDate ?? null);
	state = next;
	for (const listener of listeners) listener();
}

function badResponse() {
	return new ApiError('BAD_RESPONSE', "Couldn't read your account details. Try again.");
}

function validAnswers(data) {
	return Array.isArray(data?.copingPreferences)
		&& data.copingPreferences.every((choice) => typeof choice === 'string')
		&& ['ask_me_first', 'menu_only'].includes(data.supportPreference)
		&& (data.checkinTime === null || /^([01]\d|2[0-3]):[0-5]\d$/.test(data.checkinTime))
		&& typeof data.onboardingCompleted === 'boolean';
}

function validSettings(data) {
	return validAnswers(data)
		&& (data.displayName === null || typeof data.displayName === 'string')
		&& ['anonymous', 'phone', 'any'].includes(data.disclosurePreference)
		&& typeof data.aiSummaries === 'boolean';
}

/** Do not carry a profile or its consent across sessions, including a new login to the same account. */
export function startProfile({ userId, demo }) {
	revision++;
	session = userId ? { userId, demo } : null;
	update(EMPTY);
	if (!session) return;
	if (demo) {
		update({
			...EMPTY,
			loaded: true,
			profile: {
				id: userId, role: 'demo', isDemo: true, company: null, displayName: null,
				onboardingCompleted: true, aiSummaries: false, copingPreferences: ['calm', 'write'],
			},
		});
		return;
	}
	return refreshProfile();
}

export async function refreshProfile() {
	if (!session || session.demo) return state.profile;
	const request = ++revision;
	if (state.error) update({ ...state, error: null });
	try {
		const me = await api('/api/me');
		if (request !== revision) return null;
		// Route all five staff roles to the same dashboard. Only a fresh scope
		// response may grant editing controls for the active organisation.
		const profile = ['CO', 'OC', 'PC', 'PS', 'SC'].includes(me?.role)
			? { ...me, role: 'commander', staffRole: me.role }
			: me;
		if (profile?.id !== session.userId || !validSettings(profile)
			|| !['recruit', 'commander', 'unassigned'].includes(profile.role)) {
			throw badResponse();
		}
		update({ ...state, profile, loaded: true, error: null });
		return profile;
	} catch (error) {
		if (request === revision) {
			update({ ...EMPTY, error: error?.message ?? "Couldn't load your account. Try again." });
		}
		return null;
	}
}

/** Hide the previous account even during the render before the session effect runs. */
export function useProfile() {
	const { userId } = useAuth();
	const current = useSyncExternalStore(subscribe, () => state, () => EMPTY);
	return session?.userId === userId ? current : EMPTY;
}

async function requestAccount(path, options) {
	const owner = session;
	if (!owner || owner.demo) throw new ApiError('SIGNED_OUT', 'Log in with your own account to continue.');
	try {
		const result = await api(path, options);
		if (owner !== session) throw new ApiError('ABORTED', 'Cancelled.');
		return result;
	} catch (error) {
		if (error?.code === 'SIGNED_OUT' && owner === session) {
			revision++;
			update({ ...EMPTY, error: error.message });
		}
		throw error;
	}
}

/** Only enrolled recruits can use the dedicated onboarding endpoints. */
export async function loadOnboarding() {
	const profile = state.profile;
	if (profile?.role === 'unassigned') return profile;
	if (profile?.role !== 'recruit') throw badResponse();
	const answers = await requestAccount('/api/me/onboarding');
	if (!validAnswers(answers)) throw badResponse();
	return answers;
}

async function save(body, onboarding) {
	const owner = session;
	if (!state.loaded || state.saving) throw new ApiError('BUSY', 'Please wait and try again.');
	update({ ...state, saving: true });
	try {
		const result = onboarding
			? await requestAccount('/api/me/onboarding', { method: 'PUT', body })
			: await requestAccount('/api/me/settings', { method: 'PATCH', body });
		if (!(onboarding ? validAnswers(result) : validSettings(result))) throw badResponse();
		if (owner !== session || !state.profile) throw new ApiError('ABORTED', 'Cancelled.');
		// A GET started before this save cannot put old answers or consent back.
		revision++;
		update({ ...state, profile: { ...state.profile, ...result }, saving: false });
		return result;
	} finally {
		if (owner === session && state.saving) update({ ...state, saving: false });
	}
}

export function saveSettings(body) {
	return save(body, false);
}

export async function saveOnboarding(answers) {
	if (!['recruit', 'unassigned'].includes(state.profile?.role)) throw badResponse();
	const { coping, reminder, reachOut } = answers;
	return save({
		copingPreferences: coping,
		supportPreference: reachOut,
		checkinTime: reminder,
		onboardingCompleted: true,
	}, state.profile?.role === 'recruit');
}

export async function exportAccount() {
	const result = await requestAccount('/api/me/export');
	if (!session || result?.id !== session.userId || !result.data || !result.exportedAt) throw badResponse();
	return result;
}

export function deleteAccount() {
	return requestAccount('/api/me', { method: 'DELETE' });
}
