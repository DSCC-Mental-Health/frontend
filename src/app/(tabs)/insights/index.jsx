import Eyebrow from '@/components/ui/Eyebrow';
import SectionHeading from '@/components/ui/SectionHeading';
import TextButton from '@/components/ui/TextButton';
import useScreenPadding from '@/components/ui/useScreenPadding';
import { GUTTER } from '@/constants/layout';
import { summarize, useCheckins, useCheckinStatus } from '@/data/checkin-store';
import { useInsights } from '@/data/insights-store';
import { AI_EXPLANATION } from '@/data/onboarding';
import { refreshProfile, useProfile } from '@/data/profile-store';
import { refreshData } from '@/data/session';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { Pressable, ScrollView, Text, useWindowDimensions, View } from 'react-native';

/** Text scale at which the three stat cards stack instead of sitting side by side. */
const LARGE_TEXT = 1.35;

const RANGES = [
	{ id: 'week', label: 'This Week' },
	{ id: 'bmt', label: 'All of BMT' },
];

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

function Summaries({ profile }) {
	const { items, error, retry } = useInsights(profile, 'cards');
	if (error) return <Notice text={error} action="Try again" onPress={retry} />;
	if (!items) return <Notice text="Loading summaries…" />;
	if (!items.length) {
		return (
			<Notice
				text="No summary available yet. Steady needs at least five saved check-ins and an available AI service."
				action="Refresh"
				onPress={retry}
			/>
		);
	}
	return items.map((card) => (
		<View key={card.id} className="w-full gap-3 rounded-lg bg-calm-strong p-4">
			<Eyebrow className="text-white">AI SUMMARY</Eyebrow>
			<Text className="font-inter-bold text-headline text-white">{card.title}</Text>
			<Text className="font-inter text-subhead text-on-dark">{card.body}</Text>
		</View>
	));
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
	const { items, error, retry } = useInsights(profile, 'patterns');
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

function PersonalInsights({ profile }) {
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
			<SectionHeading title="AI summaries" action="Settings" onAction={() => router.push('/settings')} />
			{profile.aiSummaries ? <Summaries profile={profile} /> : (
				<Notice text={`AI summaries are off. ${AI_EXPLANATION}`} />
			)}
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

export default function InsightsScreen() {
	const padding = useScreenPadding();
	const { fontScale } = useWindowDimensions();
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
			{mode === 'remote' ? (
				<Text className="font-inter text-footnote text-ink-muted">
					Counts include saved check-ins only.
				</Text>
			) : null}
			<Stats range={hasStart ? range : 'week'} stacked={fontScale >= LARGE_TEXT} />
			{profile ? (
				<PersonalInsights key={`${profile.id}-${profile.company?.id}`} profile={profile} />
			) : (
				<Notice text={error || 'Loading preferences…'} action={error && 'Try again'} onPress={refreshProfile} />
			)}
		</ScrollView>
	);
}
