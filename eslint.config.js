const { defineConfig } = require('eslint/config');
const expo = require('eslint-config-expo/flat');

module.exports = defineConfig([
	expo,
	{
		settings: {
			'import/resolver': {
				typescript: { project: './jsconfig.json', extensions: ['.js', '.jsx', '.json', '.svg'] },
			},
		},
	},
	{ ignores: ['dist/**', '.expo/**'] },
]);
