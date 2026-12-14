export const WORRY_PROMPT =
	"What's on your mind for tomorrow? For each worry, write one next step.";
export const GOOD_THINGS_PROMPT =
	'What are three things that went okay today, and why did they?';
export const HOME_PROMPT = "What's one thing about today I'd tell someone at home?";

// Demo only. Same five techniques and step data as migration 003.
export const DEMO_TOOLS = [
	{
		slug: "box-breathing",
		name: "Box breathing",
		summary: "In for four, hold four, out for four, hold four. The one instructors teach.",
		category: "Wound up right now",
		cycles: 11,
		durationSec: 180,
		steps: [
			{ label: "Breathe in", cue: "In through your nose. Let your shoulders drop.", seconds: 4 },
			{ label: "Hold", cue: "Stay still. No need to force it.", seconds: 4 },
			{ label: "Breathe out", cue: "Slowly out through your mouth.", seconds: 4 },
			{ label: "Hold", cue: "Rest before the next breath.", seconds: 4 },
		],
	},
	{
		slug: "longer-exhale",
		name: "Longer exhale breathing",
		summary: "In for four, out for six. Making the out-breath longer is what actually settles the body.",
		category: "Wound up right now",
		cycles: 12,
		durationSec: 120,
		steps: [
			{ label: "Breathe in", cue: "In through your nose for four.", seconds: 4 },
			{ label: "Breathe out", cue: "Out slowly for six, like fogging a mirror.", seconds: 6 },
		],
	},
	{
		slug: "grounding-54321",
		name: "5-4-3-2-1 grounding",
		summary: "Name five things you can see, four you can feel, three you can hear. Pulls you out of your head and back into the room.",
		category: "Wound up right now",
		cycles: 1,
		durationSec: 180,
		steps: [
			{ label: "things you can see", count: 5, cue: "Look around slowly. The light, a locker, a boot, the ceiling. Name them in your head." },
			{ label: "things you can feel", count: 4, cue: "Your boots. The bunk frame. Fabric on your arms. Air on your face. Name them in your head, one at a time." },
			{ label: "things you can hear", count: 3, cue: "Fans, footsteps, someone talking further away." },
			{ label: "things you can smell", count: 2, cue: "Fabric, soap, the air outside. Anything counts." },
			{ label: "thing you can taste", count: 1, cue: "Or one slow breath if nothing comes." },
		],
	},
	{
		slug: "worry-list",
		name: "Worry list",
		summary: "Write down tomorrow's worries and one next step for each, so they stop circling once you're lying down.",
		category: "Can't get to sleep",
		cycles: 1,
		durationSec: 360,
		steps: [
			{ label: "List the worries", cue: "Everything about tomorrow that's on your mind. Short is fine." },
			{ label: "One next step each", cue: "For each one, the smallest thing you could do about it. \"Ask my section mate\" counts." },
			{ label: "Park it", cue: "It's written down. You don't need to hold it in your head tonight." },
		],
	},
	{
		slug: "body-scan",
		name: "Wind-down body scan",
		summary: "Move your attention slowly from feet to head and let each part go heavy. Works lying in a bunk.",
		category: "End of a hard day",
		cycles: 1,
		durationSec: 300,
		steps: [
			{ label: "Feet and legs", cue: "Notice your feet, then calves, then thighs. Let them go heavy.", seconds: 60 },
			{ label: "Back and shoulders", cue: "Let your back sink into the bunk. Drop your shoulders.", seconds: 60 },
			{ label: "Arms and hands", cue: "Unclench your hands. Let your arms rest.", seconds: 60 },
			{ label: "Face and jaw", cue: "Soften your jaw and forehead.", seconds: 60 },
			{ label: "Whole body", cue: "Notice your whole body at once, breathing.", seconds: 60 },
		],
	},
];

// Routes and icons are app concerns. Titles, timings and cues come from the API.
const PLAYERS = new Map([
	['box-breathing', { id: 'box', icon: 'wind', href: '/breathe?pattern=box' }],
	['longer-exhale', { id: 'exhale', icon: 'lungs', href: '/breathe?pattern=exhale' }],
	['grounding-54321', { id: 'grounding', icon: 'hand.raised', href: '/grounding' }],
	['worry-list', { id: 'worry', icon: 'list.bullet', href: '/guided-tool?slug=worry-list' }],
	['body-scan', { id: 'body-scan', icon: 'figure.mind.and.body', href: '/guided-tool?slug=body-scan' }],
]);

// Writing shortcuts from onboarding are separate from the technique library.
const WRITING = [
	{ id: 'good-things', name: 'Three good things', icon: 'sun.max', prompt: GOOD_THINGS_PROMPT },
	{ id: 'home', name: 'Message home', icon: 'house', prompt: HOME_PROMPT },
].map(({ prompt, ...link }) => ({
	...link, duration: 'Free write', href: { pathname: '/write', params: { prompt } },
}));

function unavailable() {
	throw new Error('This technique is unavailable. Try again later.');
}

export function toolCard(tool) {
	const player = PLAYERS.get(tool?.slug);
	if (!player || !tool.name || !tool.category || !Number.isInteger(tool.durationSec)) unavailable();
	return {
		...player, slug: tool.slug, name: tool.name, body: tool.summary,
		duration: `${Math.ceil(tool.durationSec / 60)} min`,
	};
}

export function sectionsFromApi(data) {
	if (!Array.isArray(data?.tools)) unavailable();
	const groups = new Map();
	for (const tool of data.tools) {
		const card = toolCard(tool);
		if (!groups.has(tool.category)) groups.set(tool.category, { title: tool.category, tools: [] });
		groups.get(tool.category).tools.push(card);
	}
	return [...groups.values()];
}

export const TOOL_SECTIONS = sectionsFromApi({ tools: DEMO_TOOLS });

export function findTool(id) {
	return findInLibrary(id, TOOL_SECTIONS);
}

export function findInLibrary(id, sections) {
	return WRITING.find((tool) => tool.id === id)
		?? sections?.flatMap((section) => section.tools).find((tool) => tool.id === id);
}

export function playerFromApi(tool) {
	const card = toolCard(tool);
	const { steps, cycles } = tool;
	if (!Array.isArray(steps) || !steps.length || !steps.every((s) => s?.label && s?.cue)) unavailable();
	const timed = steps.every((s) => Number.isInteger(s.seconds) && s.seconds > 0);
	if (card.id === 'box' || card.id === 'exhale') {
		if (!timed || !Number.isInteger(cycles) || cycles <= 0) unavailable();
		const phases = steps.map((step, i) => ({
			...step,
			guide: step.cue,
			scale: i < steps.length / 2 ? 1 : 0.72,
		}));
		return { ...card, phases, cycles };
	}
	if (card.id === 'grounding') {
		if (!steps.every((s) => Number.isInteger(s.count) && s.count > 0 && s.count <= 5)) unavailable();
		return { ...card, steps: steps.map((s) => ({ count: s.count, title: s.label, body: s.cue })) };
	}
	if (card.id === 'body-scan' && !timed) unavailable();
	return { ...card, steps };
}
