import { refreshProfile } from '@/data/profile-store';
import { api, ApiError } from '@/lib/api';
import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';

/**
 * "Mood around BMT events" from GET /api/insights/patterns. Computed in SQL,
 * no AI, so it needs no AI consent. The app doesn't call GET /api/insights
 * (AI summary cards): Insights shows placeholder examples instead.
 */
export async function loadEventPatterns(profile, signal) {
	if (profile?.role !== 'recruit') return [];
	const result = await api('/api/insights/patterns', { signal });
	const list = result?.highkeys;
	if (!Array.isArray(list) || !list.every(isPattern)) {
		throw new ApiError('BAD_RESPONSE', 'Steady could not read these insights. Try again.');
	}
	return list;
}

function isPattern(item) {
	return typeof item?.name === 'string' && [item.before, item.during, item.after].every(
		(group) => Number.isInteger(group?.n) && (group.n === 0 || Number.isFinite(group.avg)),
	);
}

/** The owning screen is keyed by account and company. Cancel on blur or role change. */
export function useEventPatterns({ role }) {
	const [result, setResult] = useState(null);
	const [attempt, setAttempt] = useState(0);
	const retry = useCallback(() => setAttempt((n) => n + 1), []);
	useFocusEffect(useCallback(() => {
		const controller = new AbortController();
		const { signal } = controller;
		setResult(null);
		loadEventPatterns({ role }, signal).then((items) => {
			if (!signal.aborted) setResult({ items, attempt });
		}).catch((problem) => {
			if (signal.aborted) return;
			if (['NOT_ENROLLED', 'RECRUITS_ONLY', 'SIGNED_OUT'].includes(problem.code)) refreshProfile();
			setResult({ error: problem.message || "Couldn't load insights.", attempt });
		});
		return () => controller.abort();
	}, [role, attempt]));
	return { ...result, retry };
}
