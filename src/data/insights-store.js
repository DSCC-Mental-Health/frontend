import { refreshProfile } from '@/data/profile-store';
import { api, ApiError } from '@/lib/api';
import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';

/** Patterns are computed in SQL and remain available without AI consent. */
export async function loadInsights(profile, kind, signal) {
	if (profile?.role !== 'recruit') return [];
	if (kind === 'cards' && profile.aiSummaries !== true) return [];
	const path = kind === 'cards' ? '/api/insights' : '/api/insights/patterns';
	const result = await api(path, { signal });
	const list = kind === 'cards' ? result?.cards : result?.highkeys;
	if (!Array.isArray(list) || !list.every(kind === 'cards' ? isCard : isPattern)) {
		throw new ApiError('BAD_RESPONSE', 'Steady could not read these insights. Try again.');
	}
	return list;
}

function isCard(item) {
	return typeof item?.title === 'string' && typeof item.body === 'string';
}

function isPattern(item) {
	return typeof item?.name === 'string' && [item.before, item.during, item.after].every(
		(group) => Number.isInteger(group?.n) && (group.n === 0 || Number.isFinite(group.avg)),
	);
}

/** The owning screen is keyed by account and company. Cancel on blur or preference change. */
export function useInsights({ role, aiSummaries }, kind) {
	const [result, setResult] = useState(null);
	const [attempt, setAttempt] = useState(0);
	const retry = useCallback(() => setAttempt((n) => n + 1), []);
	useFocusEffect(useCallback(() => {
		const controller = new AbortController();
		const { signal } = controller;
		setResult(null);
		loadInsights({ role, aiSummaries }, kind, signal).then((items) => {
			if (!signal.aborted) setResult({ items, attempt });
		}).catch((problem) => {
			if (signal.aborted) return;
			if (['NOT_ENROLLED', 'RECRUITS_ONLY', 'SIGNED_OUT'].includes(problem.code)) refreshProfile();
			setResult({ error: problem.message || "Couldn't load insights.", attempt });
		});
		return () => controller.abort();
	}, [role, aiSummaries, kind, attempt]));
	return { ...result, retry };
}
