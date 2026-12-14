import { api } from '@/lib/api';
import { useEffect, useRef, useState } from 'react';

const ROOT = '/api/commander';
const EMPTY = { unit: null, events: [], highkeys: [], codes: [], loading: true, error: null };

/** Load fresh permissions before requesting any scoped data. Never cache codes on disk. */
export async function loadDashboard(signal) {
	const { units, highkeys } = await api(`${ROOT}/scope`, { signal });
	const unit = units?.[0];
	if (!unit || !Number.isSafeInteger(unit.companyId)) {
		throw new Error('No staff assignment was found for this organisation.');
	}
	const { companyId } = unit;
	const [schedule, sections] = await Promise.all([
		api(`/api/events?companyId=${companyId}`, { signal }),
		api(`${ROOT}/companies/${companyId}/codes`, { signal }),
	]);
	if (schedule?.companyId !== companyId || ![schedule.events, sections?.codes, highkeys].every(Array.isArray)) {
		throw new Error('Could not read the company schedule. Try again.');
	}
	return { ...EMPTY, unit, events: schedule.events, codes: sections.codes, highkeys, loading: false };
}

export function useCommander() {
	const [data, setData] = useState(EMPTY);
	const [saving, setSaving] = useState(false);
	const [error, setError] = useState(null);
	const request = useRef(null);
	const writing = useRef(false);

	const [attempt, setAttempt] = useState(0);

	useEffect(() => {
		const controller = new AbortController();
		const { signal } = controller;
		request.current = controller;
		loadDashboard(signal).then((fresh) => {
			if (!signal.aborted) setData(fresh);
		}).catch((e) => {
			if (!signal.aborted) setData({ ...EMPTY, loading: false, error: e.message });
		});
		return () => controller.abort();
	}, [attempt]);

	function reload() {
		setData(EMPTY);
		setError(null);
		setAttempt((n) => n + 1);
	}

	async function save(path, method, body) {
		if (!data.unit || writing.current) return;
		writing.current = true;
		setSaving(true);
		setError(null);
		const signal = request.current?.signal;
		try {
			await api(`${ROOT}/companies/${data.unit.companyId}/${path}`, { method, body, signal });
			if (!signal?.aborted) reload();
		} catch (e) {
			if (!signal?.aborted) setError(e.message);
		} finally {
			writing.current = false;
			setSaving(false);
		}
	}
	return { ...data, reload, save, saving, saveError: error };
}
