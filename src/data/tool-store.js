import { api } from '@/lib/api';
import { getClerkInstance, useAuth } from '@clerk/expo';
import { useNavigation, useRouter } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useRecruitResource } from './recruit-resource';
import { DEMO_TOOLS, TOOL_SECTIONS, playerFromApi, sectionsFromApi } from './tools';

const DEMO_PLAYERS = new Map(DEMO_TOOLS.map((t) => [t.slug, playerFromApi(t)]));

export function useTools() {
	return useRecruitResource('/api/tools', sectionsFromApi, { demo: TOOL_SECTIONS });
}

export function useTool(slug) {
	const decode = useCallback((data) => {
		if (data?.slug !== slug) throw new Error('This technique is unavailable.');
		return playerFromApi(data);
	}, [slug]);
	return useRecruitResource(`/api/tools/${slug}`, decode, { demo: DEMO_PLAYERS.get(slug) });
}

// A finished or abandoned session may be posted only once. In particular,
// losing the response doesn't mean the server failed to save it.
export function makeRecorder(slug, post, now = Date.now) {
	let started = now();
	let elapsed = 0;
	let sent;
	function pause() {
		if (started === null) return;
		elapsed += now() - started;
		started = null;
	}
	return {
		pause,
		resume() { if (started === null) started = now(); },
		record(completed) {
			if (sent) return sent;
			pause();
			const durationSec = Math.min(7200, Math.max(0, Math.round(elapsed / 1000)));
			sent = post(`/api/tools/${slug}/sessions`, { method: 'POST', body: { completed, durationSec } });
			return sent;
		},
	};
}

export function useToolSession(slug, demo, done, running = true) {
	const { sessionId } = useAuth();
	const navigation = useNavigation();
	const router = useRouter();
	const [recorder] = useState(() => makeRecorder(slug, api));
	const [leaving, setLeaving] = useState(false);
	const [confirmed, setConfirmed] = useState(false);
	const [error, setError] = useState(null);
	const closeStarted = useRef(false);
	const saving = leaving || Boolean(done && !demo && !error && !confirmed);

	const record = useCallback((completed) => {
		if (demo || !sessionId || getClerkInstance()?.session?.id !== sessionId) return Promise.resolve();
		return recorder.record(completed);
	}, [recorder, demo, sessionId]);

	useEffect(() => {
		if (running && !done) recorder.resume();
		else recorder.pause();
	}, [running, done, recorder]);

	useEffect(() => {
		if (!done || demo) return;
		record(true).then(() => setConfirmed(true)).catch((e) => setError(e.message));
	}, [done, demo, record]);

	// Native swipe, system back or web history. Never post from effect cleanup
	// (Strict Mode replays it and a different account may already be active).
	useEffect(() => navigation.addListener('beforeRemove', () => {
		if (!closeStarted.current) record(done).catch(() => {});
	}), [navigation, done, record]);

	async function close() {
		if (saving || closeStarted.current) return;
		closeStarted.current = true;
		if (!done && !demo && !error) {
			setLeaving(true);
			try {
				await record(false);
			} catch (e) {
				setError(e.message);
				closeStarted.current = false;
				return;
			} finally {
				setLeaving(false);
			}
		}
		// A system back or account switch can finish while the POST is pending.
		if (!navigation.isFocused() || getClerkInstance()?.session?.id !== sessionId) return;
		if (router.canGoBack()) router.back();
		else router.replace('/tools');
	}

	const status = error ? `Couldn’t confirm the session was saved. ${error}`
		: saving ? 'Saving your session…'
			: demo ? 'Demo session. Nothing is saved.'
				: done ? 'Session complete.' : 'Steady saves the time spent and whether you finish.';
	return { close, saving, status, error };
}
