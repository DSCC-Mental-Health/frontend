const assert = require('node:assert/strict');
const test = require('node:test');
const loadSource = require('./load-source.cjs');

const turn = () => new Promise((resolve) => setImmediate(resolve));
const response = (body, status = 200) => ({ ok: status < 400, status, json: async () => body });
const entry = (id) => ({ id, entryType: 'free_write', content: 'fixture', createdAt: new Date().toISOString() });
const checkin = (id) => ({ id, moodId: 3, createdAt: new Date().toISOString() });
const draft = { kind: 'free', parts: [{ text: 'fixture' }] };
const enrolled = (path) => {
	if (path.startsWith('/api/journal?')) return response({ entries: [], total: 0 });
	if (path.startsWith('/api/checkins?')) return response({ checkins: [] });
	if (path === '/api/moods') return response({ moods: [] });
	throw new Error('Unexpected fake request');
};

function app(handle = enrolled) {
	let clerk = {};
	const load = loadSource({
		'@clerk/expo': { getClerkInstance: () => clerk },
		react: { useSyncExternalStore: (_, read) => read(), useEffect: () => {} },
		'./support': { BUNDLED_SUPPORT: { resources: [], urgent: [{ slug: 'fallback' }] } },
		'./profile-store': { refreshProfile: () => {} },
	}, {
		__DEV__: true,
		process: { env: {} },
		fetch: (url, { method, signal }) => handle(url.replace('http://localhost:3000', ''), method, signal),
	});
	const session = load('@/data/session');
	const platoon = load('@/data/platoon-store');
	const support = load('@/data/support-store');
	function signIn(id, demo = false) {
		clerk = { session: id ? { id, getToken: async () => true } : null };
		if (session.startSession({ userId: id, sessionId: id, demo })) {
			platoon.resetPlatoon();
			support.resetSupport();
		}
	}
	return {
		signIn, session, platoon, support, api: load('@/lib/api'),
		journal: load('@/data/journal-store'), checks: load('@/data/checkin-store'),
		dates: load('@/data/dates'),
	};
}

test('a delayed old journal page cannot enter a demo or trigger a second page request', async () => {
	const page = Promise.withResolvers();
	let reads = 0;
	const { signIn, journal } = app((path) => {
		if (!path.startsWith('/api/journal?')) return enrolled(path);
		reads++;
		return page.promise;
	});
	signIn('first');
	await turn();
	signIn(null);
	signIn('other', true);
	page.resolve(response({ entries: Array.from({ length: 50 }, (_, i) => entry(i)), total: 51 }));
	await turn();
	assert.equal(reads, 1);
	assert.equal(journal.mode(), 'demo');
	assert.equal(journal.useJournal().length, 4);
	assert.equal(journal.get(1), undefined);
});

test('late check-in, journal, support and platoon responses cannot repopulate new stores', async () => {
	const release = Promise.withResolvers();
	const { signIn, journal, checks, support, platoon } = app(async (path, method) => {
		if (method !== 'POST' && path !== '/api/join' && path !== '/api/support/resources') return enrolled(path);
		await release.promise; // Simulates a transport ignoring AbortController.
		return response({ entry: entry('old'), checkin: checkin('old'), link: { company: 'fixture' }, resources: [] });
	});
	signIn('first');
	await turn();
	const saved = assert.rejects(journal.add(draft), { code: 'ABORTED' });
	checks.add('Good');
	const reads = [platoon.refreshPlatoon(), support.refreshSupport()];
	await turn();
	signIn('second');
	release.resolve();
	await Promise.all([saved, ...reads]);
	await turn();
	assert.equal(journal.get('old'), undefined);
	assert.deepEqual(checks.useCheckins(), []);
	assert.equal(platoon.usePlatoon().loaded, false);
	assert.equal(support.useSupport().source, 'bundled');
});

test('no alternate session can receive a retried write after a 401', async () => {
	const { api } = app();
	let owner = 1;
	let sent = 0;
	const client = api.createApi({
		baseUrl: 'http://localhost',
		getSession: () => owner,
		getToken: async ({ fresh }) => { if (fresh) owner++; return true; },
		fetchImpl: async () => { sent++; return response({}, 401); },
	});
	await assert.rejects(client('/api/journal', { method: 'POST', body: {} }), { code: 'SIGNED_OUT' });
	assert.equal(sent, 1);
});

test('valid refresh can retry once, network failure never replays a write', async () => {
	const { api } = app();
	let sent = 0;
	const client = api.createApi({
		baseUrl: 'http://localhost',
		getToken: async () => true,
		fetchImpl: async () => {
			sent++;
			if (sent === 1) return response({}, 401);
			if (sent === 2) return response({ ok: true });
			throw new Error('offline');
		},
	});
	assert.deepEqual(await client('/api/checkins'), { ok: true });
	await assert.rejects(client('/api/journal', { method: 'POST' }), { code: 'NETWORK' });
	assert.equal(sent, 3);
});

test('temporary writing stays separate across joining and leaving and is cleared at logout', async () => {
	let joined = false;
	const writes = [];
	const { signIn, session, journal, checks } = app((path, method) => {
		if (method !== 'GET') writes.push(path);
		if (!joined) return response({ error: { code: 'NOT_ENROLLED' } }, 403);
		return enrolled(path);
	});
	signIn('fixture');
	await turn();
	assert.equal(journal.mode(), 'local');
	assert.equal(session.useOwnsSession('fixture', 'fixture'), true);
	assert.equal(session.useOwnsSession('other', 'fixture'), false);
	const item = await journal.add(draft);
	const mood = checks.add('Good');
	joined = true;
	session.membershipChanged(true);
	await turn();
	assert.equal(journal.mode(), 'remote');
	assert.equal(journal.get(item.id).local, true);
	assert.equal(await checks.whenSaved(mood.id), null);
	await journal.update(item.id, ['fixture revision']);
	assert.equal(journal.get(item.id).parts[0].text, 'fixture revision');
	assert.equal((await journal.requestFollowUp(item.id)).question, null);
	assert.deepEqual(writes, []);
	session.membershipChanged(false);
	assert.equal(journal.get(item.id).local, true);
	signIn(null);
	assert.equal(journal.get(item.id), undefined);
	assert.deepEqual(checks.useCheckins(), []);
	await assert.rejects(journal.add(draft), { code: 'SIGNED_OUT' });
});

for (const conflict of [false, true]) {
	test('check-in links survive ' + (conflict ? '409 recovery' : 'a save') + ' and reload', async () => {
		const write = Promise.withResolvers();
		let saved = false;
		const record = checkin('server');
		const { signIn, checks } = app((path, method) => {
			if (method === 'POST') return write.promise;
			if (path === '/api/checkins/today') return response({ checkin: record });
			if (saved && path.startsWith('/api/checkins?')) return response({ checkins: [record] });
			return enrolled(path);
		});
		signIn('fixture');
		await turn();
		const created = checks.add('Good');
		const waiting = checks.whenSaved(created.id);
		write.resolve(conflict ? response({ error: { code: 'ALREADY_CHECKED_IN' } }, 409)
			: response({ checkin: record }, 201));
		assert.equal((await waiting).id, 'server');
		assert.equal((await checks.whenSaved(created.id)).id, 'server');
		saved = true;
		await checks.load();
		assert.equal((await checks.whenSaved(created.id)).id, 'server');
		assert.equal(checks.add('Good').mood, 'Okay');
		assert.equal(checks.useCheckins().length, 1);
	});
}

test('a concurrent refresh cannot resurrect deleted journal entries or remove new writing', async () => {
	const stale = Promise.withResolvers();
	let first = true;
	const { signIn, journal } = app((path, method) => {
		if (method === 'POST') return response({ entry: entry('new') }, 201);
		if (method === 'DELETE') return response(null, 204);
		if (!path.startsWith('/api/journal?')) return enrolled(path);
		if (!first) return stale.promise;
		first = false;
		return response({ entries: [entry('old')], total: 1 });
	});
	signIn('fixture');
	await turn();
	const refresh = journal.load();
	await journal.remove('old');
	await journal.add(draft);
	stale.resolve(response({ entries: [entry('old')], total: 1 }));
	await refresh;
	assert.equal(journal.get('old'), undefined);
	assert.equal(journal.get('new').id, 'new');
});

test('failed reads stay remote, allow retry and never silently switch to temporary saves', async () => {
	let offline = true;
	const { signIn, journal, session, checks } = app((path) => {
		if (offline) throw new Error('offline');
		return enrolled(path);
	});
	signIn('fixture');
	await turn();
	assert.equal(journal.mode(), 'remote');
	assert.ok(journal.useJournalStatus().error);
	assert.ok(checks.useCheckinStatus().error);
	await assert.rejects(journal.add(draft), { code: 'NETWORK' });
	assert.deepEqual(journal.useJournal(), []);
	offline = false;
	await session.refreshData();
	assert.equal(journal.useJournalStatus().error, null);
	assert.equal(checks.useCheckinStatus().loaded, true);
});

test('Singapore midnight determines Monday, today, grouping and BMT day', () => {
	const { dates, checks, journal } = app();
	const before = new Date('2026-12-13T15:59:59Z');
	const after = new Date('2026-12-13T16:00:00Z');
	assert.equal(dates.dayKey(before), '2026-12-13');
	assert.equal(dates.timeLabel(after), '00:00');
	assert.equal(dates.dayKey(after), '2026-12-14');
	assert.equal(dates.parseDay('2026-12-14').getTime(), after.getTime());
	assert.equal(dates.parseDay('2026-02-30'), null);
	const rows = [{ createdAt: before }, { createdAt: after }];
	assert.equal(journal.groupByDay(rows).length, 2);
	assert.equal(checks.weekOf(rows, after)[0].isToday, true);
	assert.equal(checks.weekOf(rows, after)[0].name, 'Monday');
	assert.equal(checks.summarize(rows, 'week', after).checkins, 1);
	assert.equal(dates.bmtDay(after), null);
	dates.setBmtStart('2026-12-13');
	assert.equal(dates.bmtDay(after), 2);
	dates.setBmtStart(null);
	assert.equal(dates.bmtWeek(after), null);
});

test('joining leaves the daily server slot free and never uploads the earlier mood', async () => {
	let joined = false;
	let writes = 0;
	const { signIn, session, checks } = app((path, method) => {
		if (!joined) return response({ error: { code: 'NOT_ENROLLED' } }, 403);
		if (method === 'POST' && path === '/api/checkins') {
			writes++;
			return response({ checkin: checkin('saved') }, 201);
		}
		return enrolled(path);
	});
	signIn('before');
	await turn();
	const temporary = checks.add('Rough');
	assert.equal(checks.latestToday(checks.useCheckins()).id, temporary.id);
	joined = true;
	session.membershipChanged(true);
	await turn();
	assert.equal(writes, 0);
	assert.equal(checks.latestToday(checks.useCheckins()), null);
	const permanent = checks.add('Okay');
	assert.equal((await checks.whenSaved(permanent.id)).id, 'saved');
	assert.equal(checks.latestToday(checks.useCheckins()).local, undefined);
	assert.equal(checks.add('Good').id, 'saved');
	assert.equal(writes, 1);
	session.membershipChanged(false);
	assert.equal(checks.latestToday(checks.useCheckins()).id, temporary.id);
	signIn(null);
	joined = false;
	signIn('other');
	await turn();
	assert.equal(checks.latestToday(checks.useCheckins()), null);
});

test('private screens unmount until both Clerk hooks and DataSync match the new account', () => {
	let auth = { isLoaded: true, isSignedIn: true, userId: 'first', sessionId: 'session-a' };
	let profile = { isLoaded: true, user: { id: 'first' } };
	const load = loadSource({
		'@clerk/expo': { useAuth: () => auth, useUser: () => profile },
		'expo-router': { Redirect: 'redirect' },
		react: { useSyncExternalStore: (_, read) => read(), createElement: (type, props) => ({ type, ...props }) },
	}, { __DEV__: true, process: { env: {} }, fetch: () => { throw new Error('Unexpected request'); } });
	const { startSession } = load('@/data/session');
	const screen = load('@/components/journal/withJournalSession').withJournalSession('editor');
	assert.equal(screen(), null);
	startSession({ ...auth, demo: true });
	const initial = screen();
	assert.equal(initial.type, 'editor');
	auth = { ...auth, sessionId: 'session-b' };
	assert.equal(screen(), null);
	auth = { ...auth, userId: 'second' };
	profile = { ...profile, user: { id: 'second' } };
	assert.equal(screen(), null);
	startSession({ ...auth, demo: true });
	assert.notEqual(screen().key, initial.key);
	profile = { ...profile, user: { id: 'first' } };
	assert.equal(screen(), null);
	auth = { ...auth, isSignedIn: false };
	assert.equal(screen().href, '/login');
});
