export { MOODS } from './check-in-prompts';

export const COPING = [
	{ id: 'sleep', label: 'Getting to sleep faster', toolId: 'worry' },
	{ id: 'calm', label: 'Calming down quickly', toolId: 'box' },
	{ id: 'write', label: 'Writing things out', toolId: 'good-things' },
	{ id: 'home', label: 'Staying connected to home', toolId: 'home' },
];

export const REACH_OUT = [
	{
		id: 'ask_me_first',
		title: 'Ask me first',
		body: 'I’m open to being asked if I want to see support options.',
	},
	{
		id: 'menu_only',
		title: 'Just keep it in the menu',
		body: 'I prefer to find support myself in the Support tab.',
	},
];

export const REMINDERS = [
	{
		id: '07:30',
		label: 'After breakfast  ·  07:30',
	},
	{
		id: '22:00',
		label: 'Before lights out  ·  22:00',
	},
];

export const REMINDER_PROBLEMS = {
	denied:
		"Reminders are off because notifications aren't allowed. You can turn them on in your phone's Settings.",
	unavailable: "Couldn't set the reminder on this device. You can still check in any time.",
};

export const AI_EXPLANATION =
	'With your permission, Steady sends grouped check-in and tool statistics plus event details to Claude to write insight cards. Your journal text, notes and name stay out of these summaries. You can turn them off in Settings.';

export const PRIVACY_PANELS = [
	{
		tone: 'sand',
		title: 'Your account',
		body: 'Steady uses your account ID to connect your profile, check-ins and journal entries.',
	},
	{
		tone: 'teal',
		title: 'Your entries',
		body: 'Once you join a company, you can save entries to your account. Until then, entries are temporary. Logging out, reloading or closing the app clears temporary entries.',
	},
	{
		tone: 'sand',
		title: 'AI summaries are optional',
		body: AI_EXPLANATION,
	},
	{
		tone: 'white',
		title: 'What your unit sees',
		body: 'The commander dashboard is designed for group statistics. It does not show individual check-ins or journal entries.',
	},
];

export const STEPS = [
	{
		id: 'welcome',
		node: '16:2',
		progress: null,
		title: 'Steady',
		paragraphs: [
			"The first weeks of BMT move fast. It's easy to miss the early signs of stress until they've already built up.",
			'Steady helps you notice them sooner.',
		],
		cta: 'Show me how',
	},
	{
		id: 'privacy',
		node: '16:12',
		progress: 15,
		title: 'Who can see what',
		cta: 'Continue',
	},
	{
		id: 'notice',
		node: '16:34',
		progress: 32,
		eyebrow: 'NOTICE',
		title: "Notice how you're doing",
		body: "Try a practice check-in. How’s today been?",
		footnote:
			"This practice choice is not saved. You can record your first check-in after setup.",
		cta: 'Continue',
	},
	{
		id: 'cope',
		node: '17:2',
		progress: 50,
		eyebrow: 'COPE',
		title: 'Build ways to cope',
		body: "Pick what you'd find useful. We'll put those on your home screen — you can change this anytime.",
		footnote: 'These are preferences, not an assessment.',
		cta: 'Continue',
	},
	{
		id: 'reach-out',
		node: '17:26',
		progress: 68,
		eyebrow: 'REACH OUT',
		title: 'Reaching out, on your terms',
		body: 'How would you like to find support?',
		footnote: 'We’ll save your preference. Automatic prompts aren’t available yet.',
		cta: 'Continue',
	},
	{
		id: 'reminder',
		node: '17:48',
		progress: 85,
		title: 'When should we check in?',
		body: 'Choose a daily reminder or leave all times unselected. Notifications need permission on this device.',
		cta: 'Continue',
	},
	{
		id: 'ready',
		node: '17:68',
		progress: 100,
		title: "Review your setup",
		body: "Save these preferences to your account. You can change them in Settings.",
		cta: 'Save and continue',
	},
];

export const ALWAYS_ON_TOOL = {
	name: 'Talk to someone',
	detail: 'Check what each service shares in Support.',
};
