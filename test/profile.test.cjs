const assert = require('node:assert/strict');
const test = require('node:test');
const loadSource = require('./load-source.cjs');

class ApiError extends Error {
	constructor(code, message) {
		super(message);
		this.code = code;
	}
}

const answers = {
	copingPreferences: ['calm'],
	supportPreference: 'ask_me_first',
	checkinTime: null,
	onboardingCompleted: false,
};
const settings = {
	...answers, displayName: null, disclosurePreference: 'any', aiSummaries: false,
};
const recruit = {
	...settings, id: 'one', role: 'recruit', company: { id: 1, startDate: '2026-09-01' },
};
const choices = { coping: ['write'], reachOut: 'menu_only', reminder: '07:30', mood: 'Mixed' };
const saved = {
	copingPreferences: ['write'],
	supportPreference: 'menu_only',
	checkinTime: '07:30',
	onboardingCompleted: true,
};

function setup(api) {
	const auth = { userId: 'one' };
	const dates = [];
	const load = loadSource({
		'@/lib/api': { api, ApiError },
		'@/data/dates': { setBmtStart: (value) => dates.push(value) },
		'@clerk/expo': { useAuth: () => auth },
		react: { useSyncExternalStore: (_, current) => current() },
		'expo-router': {},
	});
	return { auth, dates, store: load('@/data/profile-store'), insights: load('@/data/insights-store') };
}

test('recruit answers round-trip through GET and PUT, excluding the practice mood', async () => {
	const calls = [];
	const { store, dates } = setup(async (path, options) => {
		calls.push([path, options]);
		if (path === '/api/me') return recruit;
		return options ? saved : answers;
	});
	await store.startProfile({ userId: 'one' });
	assert.deepEqual(await store.loadOnboarding(), answers);
	await store.saveOnboarding(choices);
	assert.deepEqual(calls, [
		['/api/me', undefined], ['/api/me/onboarding', undefined],
		['/api/me/onboarding', { method: 'PUT', body: saved }],
	]);
	assert.deepEqual(store.useProfile().profile, { ...recruit, ...saved });
	assert.equal(dates.at(-1), '2026-09-01');
	store.startProfile({ userId: null });
	assert.equal(dates.at(-1), null);
	assert.equal(store.useProfile().profile, null);
});

test('unassigned users save setup via settings and never call a recruit route', async () => {
	const calls = [];
	const profile = { ...recruit, company: null, role: 'unassigned' };
	const { store } = setup(async (path, options) => {
		calls.push([path, options]);
		return options ? { ...settings, ...saved } : profile;
	});
	await store.startProfile({ userId: 'one' });
	assert.deepEqual(await store.loadOnboarding(), profile);
	await store.saveOnboarding(choices);
	assert.deepEqual(calls, [
		['/api/me', undefined], ['/api/me/settings', { method: 'PATCH', body: saved }],
	]);
	assert.equal(store.useProfile().profile.onboardingCompleted, true);
});

test('profile and demo never inherit a previous session or a late answer', async () => {
	const first = Promise.withResolvers();
	const second = { ...recruit, id: 'two', role: 'commander', company: null };
	let calls = 0;
	const { store, auth } = setup(() => (++calls === 1 ? first.promise : second));
	const request = store.startProfile({ userId: 'one' });
	auth.userId = 'two';
	await store.startProfile({ userId: 'two' });
	first.resolve({ ...recruit, aiSummaries: true });
	await request;
	assert.deepEqual(store.useProfile().profile, second);
	await assert.rejects(store.saveOnboarding(choices));
	auth.userId = 'demo';
	assert.equal(store.useProfile().profile, null);
	await store.startProfile({ userId: 'demo', demo: true });
	await store.refreshProfile();
	assert.equal(store.useProfile().profile.aiSummaries, false);
	await assert.rejects(store.saveSettings({ aiSummaries: true }));
	await assert.rejects(store.exportAccount());
	assert.equal(calls, 2);
});

test('a failed consent change leaves the saved value, a successful change beats an older GET', async () => {
	const late = Promise.withResolvers();
	let first = true;
	let attempts = 0;
	const { store } = setup((path, options) => {
		if (path === '/api/me/settings') {
			assert.deepEqual(options, { method: 'PATCH', body: { aiSummaries: true } });
			if (++attempts === 1) throw new ApiError('NETWORK', 'Try again.');
			return { ...settings, aiSummaries: true };
		}
		if (first) {
			first = false;
			return recruit;
		}
		return late.promise;
	});
	await store.startProfile({ userId: 'one' });
	await assert.rejects(store.saveSettings({ aiSummaries: true }), { code: 'NETWORK' });
	assert.equal(store.useProfile().profile.aiSummaries, false);
	assert.equal(store.useProfile().saving, false);
	const request = store.refreshProfile();
	await store.saveSettings({ aiSummaries: true });
	late.resolve(recruit);
	await request;
	assert.equal(store.useProfile().profile.aiSummaries, true);
});

test('only the active account can receive an export and signed-out errors reset profile', async () => {
	const data = { id: 'one', data: {}, exportedAt: '2026-12-14T00:00:00Z' };
	let request = 0;
	const { store } = setup((path) => {
		if (path === '/api/me') return recruit;
		assert.equal(path, '/api/me/export');
		if (++request === 1) return data;
		if (request === 2) return { ...data, id: 'two' };
		throw new ApiError('SIGNED_OUT', 'Log in again.');
	});
	await store.startProfile({ userId: 'one' });
	assert.deepEqual(await store.exportAccount(), data);
	await assert.rejects(store.exportAccount(), { code: 'BAD_RESPONSE' });
	await assert.rejects(store.exportAccount(), { code: 'SIGNED_OUT' });
	assert.equal(store.useProfile().profile, null);
});

test('numeric patterns work without AI and cards are requested only after recruit consent', async () => {
	const calls = [];
	const cards = [{ id: 'card', title: 'Example', body: 'Example.' }];
	const { insights } = setup(async (path) => {
		calls.push(path);
		return path.endsWith('/patterns') ? { highkeys: [] } : { cards };
	});
	await insights.loadInsights(recruit, 'cards');
	await insights.loadInsights({ ...recruit, role: 'commander', aiSummaries: true }, 'cards');
	await insights.loadInsights({ ...recruit, role: 'unassigned' }, 'patterns');
	assert.deepEqual(calls, []);
	assert.deepEqual(await insights.loadInsights(recruit, 'patterns'), []);
	assert.deepEqual(await insights.loadInsights({ ...recruit, aiSummaries: true }, 'cards'), cards);
	assert.deepEqual(calls, ['/api/insights/patterns', '/api/insights']);
});

test('native JSON export cleans its temporary copy even after a failed share', async () => {
	let copy;
	class File {
		constructor(path, name) {
			assert.equal(path, 'cache');
			assert.match(name, /\.json$/);
		}
		create() { this.exists = true; }
		write(text) { copy = text; }
		delete() { copy = null; }
	}
	const load = loadSource({
		'expo-file-system': { File, Paths: { cache: 'cache' } },
		'expo-sharing': {
			isAvailableAsync: async () => true,
			shareAsync: async () => {
				assert.deepEqual(JSON.parse(copy), { data: {} });
				throw new Error('Share failed.');
			},
		},
	});
	await assert.rejects(load('@/lib/download-export').downloadExport({ data: {} }), /Share failed/);
	assert.equal(copy, null);
});

test('web export provides a JSON download and releases its URL', async () => {
	let clicked = false;
	let released = false;
	let file;
	const link = { click() { clicked = true; } };
	const load = loadSource({}, {
		document: { createElement: () => link },
		URL: {
			createObjectURL(blob) { file = blob; return 'blob:download'; },
			revokeObjectURL(url) { released = url === 'blob:download'; },
		},
		setTimeout: (fn) => fn(),
	});
	await load('@/lib/download-export.web').downloadExport({ data: {} });
	assert.equal(clicked && released, true);
	assert.equal(link.download, 'steady-export.json');
	assert.equal(file.type, 'application/json');
	assert.deepEqual(JSON.parse(await file.text()), { data: {} });
});

test('staff roles share the commander route without granting edit rights', async () => {
	for (const role of ['CO', 'OC', 'PC', 'PS', 'SC', 'commander']) {
		const { store } = setup(async () => ({ ...recruit, company: null, role }));
		const profile = await store.startProfile({ userId: 'one' });
		assert.equal(profile.role, 'commander');
		assert.equal(profile.staffRole, role === 'commander' ? undefined : role);
		assert.equal(profile.canEditHighkeys, undefined);
	}
});
