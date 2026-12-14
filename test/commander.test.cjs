const test = require('node:test');
const assert = require('node:assert/strict');
const loadSource = require('./load-source.cjs');

function dashboard(api) {
	return loadSource({ react: {}, '@/lib/api': { api } })('@/data/commander-store').loadDashboard;
}

test('no staff assignment means no schedule or code request', async () => {
	const paths = [];
	const load = dashboard(async (path) => { paths.push(path); return { units: [] }; });
	await assert.rejects(load(), /assignment/);
	assert.deepEqual(paths, ['/api/commander/scope']);
});

test('dashboard uses verified scope and refuses a mismatched schedule', async () => {
	let companyId = 3;
	const paths = [];
	const load = dashboard(async (path) => {
		paths.push(path);
		if (path.endsWith('/scope')) return { units: [{ companyId: 3 }], highkeys: [] };
		if (path.endsWith('/codes')) return { codes: [] };
		return { events: [], companyId };
	});
	assert.equal((await load()).unit.companyId, 3);
	assert.deepEqual(paths, ['/api/commander/scope', '/api/events?companyId=3', '/api/commander/companies/3/codes']);
	companyId = 4;
	await assert.rejects(load(), /schedule/);
});
