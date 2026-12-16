import Eyebrow from '@/components/ui/Eyebrow';
import SectionHeading from '@/components/ui/SectionHeading';
import TextButton from '@/components/ui/TextButton';
import useScreenPadding from '@/components/ui/useScreenPadding';
import { GUTTER } from '@/constants/layout';
import { summarize, useCheckins, useCheckinStatus } from '@/data/checkin-store';
import { useEventPatterns } from '@/data/insights-store';
import { refreshProfile, useProfile } from '@/data/profile-store';
import { refreshData } from '@/data/session';
import { useAiSummaries } from '@/lib/ai-summaries';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { Pressable, ScrollView, Text, useWindowDimensions, View } from 'react-native';

/** Text scale at which the three stat cards stack instead of sitting side by side. */
const LARGE_TEXT = 1.35;

// TODO: examples of what the insights API will produce. They're labelled as
// examples on screen until real summaries, drivers and patterns exist.
const EXAMPLE_SUMMARY = {
	headline: "You do better once things start than while you're waiting for them.",
	body: 'Before the 8 km march and live firing your entries were tense. Both evenings after, you logged "good".',
};

/** `strength` is how many of the five segments are filled. */
const EXAMPLE_DRIVERS = [
	{ label: 'Days you finish a milestone', effect: 'steadier', strength: 4 },
	{ label: 'Talking to someone in your section', effect: 'steadier', strength: 3 },
	{ label: 'Sunday book-in nights', effect: 'harder', strength: 4 },
	{ label: 'Waiting before a big event', effect: 'harder', strength: 3 },
];

const EXAMPLE_PATTERNS = [
	{
		label: 'YOUR SECTION',
		text: 'Wei Jie appears in 5 entries — nearly always on steadier days.',
	},
	{
		label: 'WEEKLY',
		text: '4 of your 5 "rough" check-ins were Sunday book-in nights.',
	},
];

const RANGES = [
	{ id: 'week', label: 'This Week' },
	{ id: 'bmt', label: 'All of BMT' },
];

const STRENGTH_WORDS = ['', 'slightly', 'somewhat', 'fairly', 'strongly', 'very strongly'];

/** "This Week" / "All of BMT" switch (node 175:6). */
function RangeToggle({ value, onChange }) {
	return (
		<View
			accessibilityRole="radiogroup"
			className="w-full flex-row gap-1 overflow-hidden rounded-md bg-surface-muted p-1"
		>
			{RANGES.map((range) => {
				const selected = value === range.id;
				return (
					<Pressable
						key={range.id}
						accessibilityRole="radio"
						accessibilityState={{ checked: selected }}
						onPress={() => onChange(range.id)}
						className={`min-h-11 flex-1 items-center justify-center overflow-hidden rounded-sm ${
							selected ? 'bg-white' : 'bg-surface-muted active:opacity-70'
						}`}
					>
						<Text
							className={
								selected
									? 'font-inter-semibold text-subhead text-ink'
									: 'font-inter-medium text-subhead text-ink-muted'
							}
						>
							{range.label}
						</Text>
					</Pressable>
				);
			})}
		</View>
	);
}

/** Real counts from the check-in store for the chosen range. */
function Stats({ range, stacked }) {
	const checkins = useCheckins();
	const { loaded, error, mode } = useCheckinStatus();
	if (error) return <Notice text={error} action="Try again" onPress={refreshData} />;
	if (!loaded) return <Notice text="Loading check-ins…" />;
	const counted = checkins.filter((c) => !c.pending && (mode !== 'remote' || !c.local));
	const counts = summarize(counted, range);
	if (counts.checkins === 0) return <Notice text="No check-ins to count for this period yet." />;
	const week = range === 'week';

	const stats = [
		{
			value: counts.steadier,
			label: week ? 'steadier days\nthis week' : 'steadier days\nso far',
			tone: 'text-calm-strong',
		},
		{
			value: counts.rough,
			label: week ? `rough days\n(${counts.lastWeekRough} last week)` : 'rough days\nso far',
			tone: 'text-accent-strong',
		},
		{
			value: counts.checkins,
			label: week ? 'check-ins\nthis week' : 'check-ins\nso far',
			tone: 'text-ink',
		},
	];

	return (
		<View className={`w-full gap-2 ${stacked ? 'flex-col' : 'flex-row'}`}>
			{stats.map((stat) => (
				<View
					key={stat.label}
					accessible
					accessibilityLabel={`${stat.value} ${stat.label.replace('\n', ' ')}`}
					className={`gap-1 overflow-hidden rounded-lg border border-hairline bg-white p-3 ${
						stacked ? 'w-full' : 'flex-1'
					}`}
				>
					<Text className={`font-inter-bold text-title ${stat.tone}`}>{stat.value}</Text>
					<Text className="w-full font-inter-medium text-caption text-ink-muted">
						{stacked ? stat.label.replace('\n', ' ') : stat.label}
					</Text>
				</View>
			))}
		</View>
	);
}

function Notice({ text, action, onPress }) {
	return (
		<View className="w-full gap-2 rounded-lg border border-hairline bg-white p-4">
			<Text accessibilityLiveRegion="polite" className="font-inter text-subhead text-ink-muted">{text}</Text>
			{action ? (
				<TextButton label={action} variant="linkStrong" onPress={onPress} className="self-start" />
			) : null}
		</View>
	);
}

/** The dark summary card (node 175:12): asks first, then shows the summary. */
function SummaryCard({ enabled, set, saving, error, onSettings }) {
	if (enabled === null) {
		return (
			<View className="w-full gap-3 overflow-hidden rounded-lg bg-calm-strong px-4 py-4">
				<Text accessibilityRole="header" className="w-full font-inter-bold text-headline text-white">
					Want a weekly summary?
				</Text>
				<Text className="w-full font-inter text-subhead text-on-dark">
					Steady can send this week&rsquo;s check-ins and journal entries to an AI model
					(Claude) to write a short summary of your patterns. It describes; it
					doesn&rsquo;t diagnose. Your unit never sees it, and you can turn it off any time
					in Settings.
				</Text>
				{error ? (
					<Text accessibilityRole="alert" className="w-full font-inter-semibold text-subhead text-white">
						{error}
					</Text>
				) : null}
				<View className="w-full flex-row gap-2">
					<Pressable
						accessibilityRole="button"
						disabled={saving}
						onPress={() => set(true)}
						className="min-h-11 flex-1 items-center justify-center overflow-hidden rounded-md bg-white active:opacity-80"
					>
						<Text className="font-inter-bold text-callout text-calm-strong">
							{saving ? 'Saving…' : 'Turn on'}
						</Text>
					</Pressable>
					<Pressable
						accessibilityRole="button"
						disabled={saving}
						onPress={() => set(false)}
						className="min-h-11 flex-1 items-center justify-center overflow-hidden rounded-md border border-on-dark-muted active:opacity-80"
					>
						<Text className="font-inter-semibold text-callout text-white">Not now</Text>
					</Pressable>
				</View>
			</View>
		);
	}

	if (enabled === false) {
		return (
			<View className="w-full flex-row items-center gap-3 overflow-hidden rounded-lg border border-hairline bg-white px-4 py-4">
				<Text className="flex-1 font-inter text-subhead text-ink-muted">
					AI summaries are off. The counts below come only from your check-ins.
				</Text>
				<TextButton label="Settings" variant="linkStrong" role="link" onPress={onSettings} />
			</View>
		);
	}

	return (
		<View className="w-full gap-3 overflow-hidden rounded-lg bg-calm-strong px-4 py-4">
			<View className="self-start overflow-hidden rounded-sm bg-white/15 px-2 py-1">
				<Eyebrow className="text-white">EXAMPLE SUMMARY</Eyebrow>
			</View>
			<Text className="w-full font-inter-bold text-headline text-white">
				{EXAMPLE_SUMMARY.headline}
			</Text>
			<Text className="w-full font-inter text-subhead text-on-dark">
				{EXAMPLE_SUMMARY.body}
			</Text>
			<Text className="w-full font-inter text-caption text-on-dark-muted">
				Your own summary appears here after a week of check-ins. AI-written, describes
				patterns only.
			</Text>
		</View>
	);
}

/** One row of "What moves your days" (node 175:37). */
function Driver({ label, effect, strength }) {
	const steadier = effect === 'steadier';

	return (
		<View
			accessible
			accessibilityLabel={`${label}: ${STRENGTH_WORDS[strength]} ${effect}, ${strength} of 5`}
			className="w-full gap-2"
		>
			<View className="w-full flex-row items-center gap-2">
				<Text className="flex-1 font-inter-medium text-subhead text-ink">
					{label}
				</Text>
				<Text
					className={`font-inter-semibold text-caption ${
						steadier ? 'text-calm-strong' : 'text-accent-strong'
					}`}
				>
					{effect}
				</Text>
			</View>
			<View className="w-full flex-row gap-1">
				{[0, 1, 2, 3, 4].map((i) => (
					<View
						key={i}
						// Empty segments are outlined, not a pale fill, so they stay visible.
						className={`h-1 flex-1 rounded-full ${
							i < strength
								? steadier
									? 'bg-calm'
									: 'bg-accent'
								: 'border border-ink-faint bg-white'
						}`}
					/>
				))}
			</View>
		</View>
	);
}

function Average({ label, group }) {
	return (
		<View className="flex-1 gap-1">
			<Text className="font-inter-medium text-caption text-ink-muted">{label}</Text>
			<Text className="font-inter-semibold text-subhead text-ink">
				{group.n ? group.avg.toFixed(1) : '—'}
			</Text>
			<Text className="font-inter text-caption text-ink-muted">
				{group.n} {group.n === 1 ? 'entry' : 'entries'}
			</Text>
		</View>
	);
}

function Patterns({ profile }) {
	const { items, error, retry } = useEventPatterns(profile);
	if (error) return <Notice text={error} action="Try again" onPress={retry} />;
	if (!items) return <Notice text="Loading event patterns…" />;
	if (!items.length) return <Notice text="There are no event patterns to show yet." />;
	return (
		<>
			<Text className="font-inter text-footnote text-ink-muted">
				Your average mood from 1 (Rough) to 4 (Good) in the three days before each
				event, on the day and in the three days after. A dash means no check-in.
			</Text>
			{items.map((item) => (
				<View key={item.highkeyId} className="w-full gap-3 rounded-lg border border-hairline bg-white p-4">
					<Text className="font-inter-semibold text-callout text-ink">
						{item.name}{item.scheduledDate ? ` · ${item.scheduledDate}` : ''}
					</Text>
					<View className="flex-row gap-2">
						<Average label="Before" group={item.before} />
						<Average label="During" group={item.during} />
						<Average label="After" group={item.after} />
					</View>
				</View>
			))}
		</>
	);
}


/** "Mood around BMT events" and the timeline link. Counts only, no AI. */
function EventInsights({ profile }) {
	const router = useRouter();
	if (profile.role === 'unassigned') {
		return (
			<Notice
				text="Join a company to save future check-ins and see event patterns. Temporary entries aren’t uploaded."
				action="Join your platoon"
				onPress={() => router.push('/join?from=settings')}
			/>
		);
	}
	if (profile.role !== 'recruit') return null;

	return (
		<>
			<SectionHeading title="Mood around BMT events" />
			<Patterns profile={profile} />
			<SectionHeading
				title="Your BMT timeline"
				action="Open"
				onAction={() => router.push('/insights/timeline')}
			/>
		</>
	);
}

/** Insights — "R2 Insights" (node 175:2). */
export default function InsightsScreen() {
	const padding = useScreenPadding();
	const router = useRouter();
	const { fontScale } = useWindowDimensions();
	const ai = useAiSummaries();
	const { profile, error } = useProfile();
	const { mode } = useCheckinStatus();
	const [range, setRange] = useState('week');
	const hasStart = Boolean(profile?.company?.startDate);
	return (
		<ScrollView
			className="flex-1 bg-canvas"
			showsVerticalScrollIndicator={false}
			contentContainerStyle={{ ...padding, paddingHorizontal: GUTTER, paddingBottom: 24, gap: 16 }}
		>
			<Text accessibilityRole="header" className="font-inter-bold text-large-title text-ink">
				Insights
			</Text>
			{mode === 'demo' || mode === 'local' ? (
				<Notice text={mode === 'demo'
					? 'Demo counts include sample check-ins. Changes last only for this session.'
					: 'These check-ins are temporary. Logging out, reloading or closing the app clears them.'}
				/>
			) : null}
			{hasStart ? <RangeToggle value={range} onChange={setRange} /> : null}

			<SummaryCard {...ai} onSettings={() => router.push('/settings')} />

			{mode === 'remote' ? (
				<Text className="font-inter text-footnote text-ink-muted">
					Counts include saved check-ins only.
				</Text>
			) : null}
			<Stats range={hasStart ? range : 'week'} stacked={fontScale >= LARGE_TEXT} />

			<View className="w-full gap-2">
				<SectionHeading title="What moves your days" />
				<View className="w-full gap-3 overflow-hidden rounded-lg border border-hairline bg-white px-4 py-4">
					{EXAMPLE_DRIVERS.map((driver) => (
						<Driver key={driver.label} {...driver} />
					))}
				</View>
				<Text className="w-full font-inter text-caption text-ink-muted">
					Examples. Yours appear after a few weeks of check-ins, and show associations in
					your own logs — not proof of cause.
				</Text>
			</View>

			{/* Patterns come from what people write, so they need the AI consent too. */}
			{ai.enabled ? (
				<View className="w-full gap-2">
					<SectionHeading title="Patterns noticed" />
					{EXAMPLE_PATTERNS.map((pattern) => (
						<View
							key={pattern.label}
							className="w-full gap-2 overflow-hidden rounded-lg border border-hairline bg-white px-4 py-4"
						>
							<Eyebrow>EXAMPLE · {pattern.label}</Eyebrow>
							<Text className="w-full font-inter-medium text-callout text-ink">
								{pattern.text}
							</Text>
						</View>
					))}
				</View>
			) : null}

			{profile ? (
				<EventInsights key={`${profile.id}-${profile.company?.id}`} profile={profile} />
			) : (
				<Notice text={error || 'Loading preferences…'} action={error && 'Try again'} onPress={refreshProfile} />
			)}
		</ScrollView>
	);
}
