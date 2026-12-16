const assert = require('node:assert/strict');
const test = require('node:test');
const { Children } = require('react');
const loadSource = require('./load-source.cjs');

// Render the screen functions with fake auth, controls and navigation. No Clerk
// instance, demo credentials, contacts, API or native device are needed.
function screens() {
	const auth = { isLoaded: true, isSignedIn: false };
	const state = { profile: null, error: null };
	const navigation = { path: '/home', pushed: null, retries: 0 };
	const Tabs = Object.assign(() => null, { Screen: 'Screen' });
	const mocks = {
		react: { useState: (initial) => [initial, () => {}], useRef: () => ({}) },
		'react/jsx-runtime': require('react/jsx-runtime'),
		'@clerk/expo': { useAuth: () => auth, useSignIn: () => ({}), useUser: () => ({ isLoaded: true }) },
		'expo-router': {
			Tabs, Redirect: 'Redirect', usePathname: () => navigation.path,
			useLocalSearchParams: () => ({}),
			useRouter: () => ({ push: (path) => { navigation.pushed = path; } }),
		},
		'react-native': { Text: 'Text', View: 'View', ScrollView: 'ScrollView' },
		'react-native-safe-area-context': {},
		'expo-image': { Image: 'Image' },
		'@/constants/colors': {},
		'@/constants/layout': {},
		'@/constants/demo': { DEMO_ACCOUNT: { enabled: false }, isDemoUser: () => state.profile?.isDemo },
		'@/components/Sheet': 'Sheet',
		'@/components/ui/BackButton': 'BackButton',
		'@/components/ui/ListRow': 'ListRow',
		'@/components/settings/Preferences': 'Preferences',
		'@/data/onboarding': {},
		'@/data/platoon-store': {},
		'@/lib/ai-summaries': {},
		'@/lib/reminders': {},
		'@/components/auth/AuthScreen': { __esModule: true, default: 'AuthScreen', TextLink: 'TextLink' },
		'@/components/auth/Field': 'Field',
		'@/components/auth/useAuthErrors': () => ({ banner: () => null, field: () => null, edit: (fn) => fn }),
		'@/components/ui/Button': 'Button',
		'@/components/ui/TextButton': 'TextButton',
		'@/components/ui/useScreenPadding': () => ({}),
		'@/data/profile-store': {
			useProfile: () => state,
			refreshProfile: () => { navigation.retries++; },
		},
	};
	for (const name of ['breathing-rings', 'icon-home', 'icon-insights', 'icon-tools', 'icon-journal', 'icon-support']) {
		mocks['@/assets/images/' + name + '.svg'] = name;
	}
	const load = loadSource(mocks);
	return {
		auth, state, navigation, Tabs,
		welcome: load('@/app/index.jsx').default,
		login: load('@/app/login.jsx').default,
		tabs: load('@/app/(tabs)/_layout.jsx').default,
		settings: load('@/app/settings.jsx').default,
	};
}

function button(element, label) {
	if (!element?.props) return null;
	if (element.props.label === label) return element.props;
	for (const child of Children.toArray(element.props.children)) {
		const found = button(child, label);
		if (found) return found;
	}
	return null;
}

test('Welcome and Login open urgent help while signed out', () => {
	const { welcome, login, navigation, tabs } = screens();
	assert.equal(tabs().props.href, '/login');
	for (const render of [welcome, login]) {
		navigation.pushed = null;
		const link = button(render(), 'Urgent help');
		assert.equal(link.role, 'link');
		link.onPress();
		assert.equal(navigation.pushed, '/urgent-help');
	}
});

test('pending and failed profiles keep personal tabs closed, with urgent help and a retry after failure', () => {
	const { auth, state, tabs, navigation, Tabs } = screens();
	auth.isSignedIn = true;
	for (const error of [null, 'Unavailable']) {
		state.error = error;
		const view = tabs();
		assert.notEqual(view.type, Tabs);
		navigation.pushed = null;
		button(view, 'Urgent help').onPress();
		assert.equal(navigation.pushed, '/urgent-help');
		const retry = button(view, 'Try again');
		if (error) retry.onPress();
		else assert.equal(retry, null);
	}
	assert.equal(navigation.retries, 1);
	navigation.path = '/support';
	assert.equal(tabs().type, Tabs);
});

test('the recovered profile decides whether onboarding or tabs open', () => {
	const { auth, state, tabs, Tabs } = screens();
	auth.isSignedIn = true;
	state.profile = { role: 'unassigned', onboardingCompleted: false };
	assert.equal(tabs().props.href, '/onboarding');
	state.profile.onboardingCompleted = true;
	assert.equal(tabs().type, Tabs);
	state.profile = { role: 'commander', onboardingCompleted: false };
	assert.equal(tabs().type, Tabs);
});

test('Settings keeps account controls without a dashboard or data export', () => {
	const { auth, state, settings } = screens();
	auth.isSignedIn = true;
	for (const role of ['recruit', 'unassigned', 'commander', 'demo']) {
		state.profile = { role, isDemo: role === 'demo' };
		const view = settings();
		assert.equal(button(view, 'Commander dashboard'), null);
		assert.equal(button(view, 'Export my data'), null);
		assert.equal(Boolean(button(view, 'Delete account')), role !== 'demo');
		assert.equal(Boolean(button(view, 'Change password')), role !== 'demo');
		assert.ok(button(view, 'Log out'));
	}
});
