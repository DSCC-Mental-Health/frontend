/* global __dirname */
// Run the actual Expo modules under node:test. Each loader gets fresh stores.
// Only relative source files and explicitly supplied platform doubles resolve.
const path = require('node:path');
const { transformFileSync } = require('@babel/core');
const src = path.resolve(__dirname, '..', 'src');
const compiled = new Map();

module.exports = function loadSource(mocks = {}, globals = {}) {
	const modules = new Map();
	function load(name, from = src) {
		if (Object.hasOwn(mocks, name)) return mocks[name];
		if (!name.startsWith('@/') && !name.startsWith('.')) {
			throw new Error('Missing platform double for ' + name);
		}
		const file = require.resolve(name.startsWith('@/') ? path.join(src, name.slice(2)) : path.resolve(from, name));
		if (modules.has(file)) return modules.get(file).exports;
		if (!compiled.has(file)) {
			const { code } = transformFileSync(file, {
				configFile: false,
				babelrc: false,
				plugins: [
					...(file.endsWith('.jsx') ? [['@babel/plugin-transform-react-jsx', { runtime: 'automatic' }]] : []),
					'@babel/plugin-transform-modules-commonjs',
				],
			});
			compiled.set(file, code);
		}
		const mod = { exports: {} };
		modules.set(file, mod);
		const execute = new Function('module', 'exports', 'require', ...Object.keys(globals), compiled.get(file));
		execute(mod, mod.exports, (dependency) => load(dependency, path.dirname(file)), ...Object.values(globals));
		return mod.exports;
	}
	return load;
};
