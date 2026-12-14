const test = require('node:test');
const assert = require('node:assert/strict');
const loadSource = require('./load-source.cjs');

const load = loadSource({
	'@/lib/api': {}, '@clerk/expo': {}, 'expo-router': {}, react: {}, './recruit-resource': {},
});
const { DEMO_TOOLS, sectionsFromApi, playerFromApi, findInLibrary } = load('@/data/tools');
const { makeRecorder } = load('@/data/tool-store');

test('five API techniques open the right players and follow the server cues', () => {
	const tools = DEMO_TOOLS.map((t) => ({ ...t, name: 'Updated' }));
	const library = sectionsFromApi({ tools });
	assert.deepEqual(library.map((group) => group.tools.length), [3, 1, 1]);
	const players = tools.map(playerFromApi);
	assert.deepEqual(players.map((p) => p.id), ['box', 'exhale', 'grounding', 'worry', 'body-scan']);
	for (const player of players) {
		assert.equal(findInLibrary(player.id, library).name, 'Updated');
		assert.ok(player.href);
	}
	assert.equal(players[0].phases[2].guide, tools[0].steps[2].cue);
	assert.equal(players[1].cycles, tools[1].cycles);
	assert.deepEqual(players[2].steps.map((s) => s.count), [5, 4, 3, 2, 1]);
	assert.equal(players[3].steps.length, 3);
	assert.equal(players[4].steps.reduce((total, step) => total + step.seconds, 0), 300);
	assert.deepEqual(sectionsFromApi({ tools: [] }), []);
	assert.throws(() => playerFromApi({ ...tools[0], steps: [] }));
	assert.throws(() => playerFromApi({ ...tools[2], steps: [{ count: 100000 }] }));
});

test('completion and exit cannot double-submit a session, pauses are excluded', async () => {
	const calls = [];
	let now = 0;
	const recorder = makeRecorder('box-breathing', async (...args) => calls.push(args), () => now);
	now += 3100;
	recorder.pause();
	now += 15000;
	recorder.resume();
	now += 5000;
	await Promise.all([recorder.record(true), recorder.record(false)]);
	assert.deepEqual(calls, [['/api/tools/box-breathing/sessions', {
		method: 'POST', body: { completed: true, durationSec: 8 },
	}]]);
});

test('abandonment clamps the elapsed time and never retries a failed write', async () => {
	let count = 0;
	let now = 0;
	const recorder = makeRecorder('worry-list', async (path, { body }) => {
		count++;
		assert.deepEqual(body, { completed: false, durationSec: 7200 });
		throw new Error('offline');
	}, () => now);
	now += 8000000;
	await assert.rejects(recorder.record(false), /offline/);
	await assert.rejects(recorder.record(false), /offline/);
	assert.equal(count, 1);
});

const { setBmtStart } = load('@/data/dates');
const {
	scheduleFromApi, getMilestone, duePrompt, trainingProgress, relativeLabel, dismissPrompt, resetDismissals,
} = load('@/data/milestones');

test('event order, company boundary, Singapore day and no invented event dates', () => {
	setBmtStart('2026-12-01');
	const now = new Date('2026-12-14T16:01:00Z');
	const reply = { companyId: 8, events: [
		{ highkeyId: 1, name: 'A', scheduledDate: '2026-12-15', weekNumber: 3 },
		{ highkeyId: 2, name: 'B', scheduledDate: '2026-12-16', weekNumber: null },
		{ highkeyId: 3, name: 'C', scheduledDate: null, weekNumber: 6 },
	] };
	const events = scheduleFromApi(reply, 8);
	assert.deepEqual(events.map((e) => e.day), [15, 16, null]);
	assert.deepEqual(events.map((e) => e.week), [3, 3, 6]);
	assert.equal(getMilestone('8-1', events), events[0]);
	assert.equal(relativeLabel(events[0], now), 'Today');
	assert.equal(relativeLabel(events[2], now), 'Date to be confirmed');
	assert.equal(duePrompt([], now, [events[2]]), null);
	assert.equal(duePrompt([], now, events).kind, 'reflect');
	dismissPrompt('reflect', events[0].id, now);
	assert.equal(duePrompt([], now, events).kind, 'expect');
	resetDismissals();
	assert.equal(duePrompt([], now, events).kind, 'reflect');
	assert.throws(() => scheduleFromApi(reply, 9));
	assert.deepEqual(scheduleFromApi({ ...reply, events: [] }, 8), []);
	assert.throws(() => scheduleFromApi({ ...reply, events: [
		{ highkeyId: 1, name: 'A', scheduledDate: '2026-13-01' },
	] }, 8));
});

test('company dates determine progress and missing schedules never fabricate a BMT day', () => {
	const company = { startDate: '2026-12-01', endDate: '2026-12-28' };
	assert.equal(trainingProgress(null), null);
	assert.equal(trainingProgress(company, new Date('2026-11-29T04:00:00Z')).elapsed, 0);
	assert.equal(trainingProgress(company, new Date('2026-12-29T04:00:00Z')).elapsed, 28);
	assert.deepEqual(trainingProgress(company, new Date('2026-12-14T16:00:00Z')),
		{ label: 'Day 15 · Week 3 of 4', elapsed: 15, days: 28 });
});

test('tool detail, library and event requests respect enrolment and discard late responses', async () => {
	const calls = [];
	const pending = [];
	const published = [];
	const cleanups = [];
	let mode = 'remote';
	const profile = { role: 'recruit', company: { id: 4 } };
	const isolated = loadSource({
		'@/lib/api': {
			api: (path, { signal }) => {
				calls.push(path);
				return new Promise((resolve) => pending.push({ resolve, signal }));
			},
		},
		'@clerk/expo': { useAuth: () => ({ sessionId: 'test' }) },
		'./profile-store': { useProfile: () => ({ profile }) },
		'./session': { useDataMode: () => mode },
		'expo-router': {},
		'react-native': { AppState: { addEventListener: () => ({ remove() {} }) } },
		react: {
			useCallback: (fn) => fn,
			useReducer: (_, initial) => [initial, () => {}],
			useState: (initial) => [typeof initial === 'function' ? initial() : initial, (value) => published.push(value)],
			useEffect: (effect) => cleanups.push(effect()),
		},
	});
	const { useTool, useTools } = isolated('@/data/tool-store');
	const { useEvents } = isolated('@/data/event-store');
	try {
		assert.equal(useTools().loading, true);
		assert.equal(useTool('box-breathing').loading, true);
		assert.equal(useEvents().loading, true);
		assert.equal(useEvents(true).loading, true);
		assert.deepEqual(calls, ['/api/tools', '/api/tools/box-breathing', '/api/events', '/api/events/upcoming']);
		for (const cleanup of cleanups.splice(0)) cleanup?.();
		for (const request of pending) {
			assert.ok(request.signal.aborted);
			request.resolve({});
		}
		await new Promise((resolve) => setImmediate(resolve));
		assert.equal(published.length, 0);
		mode = 'local';
		profile.role = 'unassigned';
		assert.equal(useTools().join, true);
		assert.equal(useEvents().join, true);
		mode = 'demo';
		assert.equal(useTool('body-scan').data.steps.length, 5);
		assert.deepEqual(useEvents().data, []);
		assert.equal(calls.length, 4);
	} finally {
		for (const cleanup of cleanups) cleanup?.();
	}
});
