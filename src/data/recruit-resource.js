import { api } from '@/lib/api';
import { useAuth } from '@clerk/expo';
import { useEffect, useReducer, useState } from 'react';
import { refreshProfile, useProfile } from './profile-store';
import { useDataMode } from './session';

/**
 * Bind each request to its account, enrolment and path. Never reuse a result
 * across accounts, even for a render before the effect's cleanup runs.
 */
export function useRecruitResource(path, decode, { demo = null, scope = '', enabled = true } = {}) {
	const { sessionId } = useAuth();
	const mode = useDataMode();
	const { profile, error } = useProfile();
	const [attempt, retry] = useReducer((n) => n + 1, 0);
	const [response, setResponse] = useState(null);
	const key = JSON.stringify([sessionId, mode, profile?.company?.id, path, scope, attempt]);
	const remote = enabled && mode === 'remote' && profile?.role === 'recruit' && Boolean(sessionId);
	useEffect(() => {
		if (!remote) return;
		const controller = new AbortController();
		const { signal } = controller;
		api(path, { signal })
			.then((data) => {
				if (!signal.aborted) setResponse({ key, data: decode(data) });
			})
			.catch((error) => {
				if (!signal.aborted) setResponse({ key, error });
			});
		return () => controller.abort();
	}, [key, path, remote, decode]);

	const current = response?.key === key ? response : null;
	if (mode === 'demo') return { data: demo, demo: true };
	if (error) return { error, retry: refreshProfile };
	if (profile?.role === 'commander') return { error: 'This feature is for recruits.' };
	if (profile?.role === 'unassigned' || current?.error?.code === 'NOT_ENROLLED') return { join: true };
	if (mode === 'local') return { error: 'Couldn’t confirm your enrolment.', retry: refreshProfile };
	if (current?.error) return { error: current.error.message, retry };
	if (!remote || !current) return { loading: true };
	return { data: current.data };
}
