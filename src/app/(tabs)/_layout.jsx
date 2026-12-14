import Button from '@/components/ui/Button';
import useScreenPadding from '@/components/ui/useScreenPadding';
import { ACCENT, INK_FAINT } from '@/constants/colors';
import { refreshProfile, useProfile } from '@/data/profile-store';
import { useAuth } from '@clerk/expo';
import { Image } from 'expo-image';
import { Redirect, Tabs, usePathname, useRouter } from 'expo-router';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

// Each icon exports as a single-stroke SVG, so one asset per tab is enough —
// expo-image tints it for the active state.
const ICONS = {
	home: require('@/assets/images/icon-home.svg'),
	insights: require('@/assets/images/icon-insights.svg'),
	tools: require('@/assets/images/icon-tools.svg'),
	journal: require('@/assets/images/icon-journal.svg'),
	support: require('@/assets/images/icon-support.svg'),
};

const TABS = [
	{ name: 'home', label: 'Home' },
	{ name: 'insights', label: 'Insights' },
	{ name: 'tools', label: 'Tools' },
	{ name: 'journal', label: 'Journal' },
	{ name: 'support', label: 'Support' },
];

/** Tab bar from node 178:93. */
function TabBar({ state, navigation }) {
	const insets = useSafeAreaInsets();

	return (
		<View
			className="w-full flex-row items-start justify-between border-t border-hairline bg-white px-1 pt-2"
			// The frame draws its own home indicator (178:116); the OS draws the real
			// one, so we pad for it instead of rendering a second bar.
			style={{ paddingBottom: Math.max(5, insets.bottom) }}
		>
			{state.routes.map((route, index) => {
				const tab = TABS.find((t) => t.name === route.name);
				if (!tab) return null;

				const focused = state.index === index;

				return (
					<Pressable
						key={route.key}
						accessibilityRole="button"
						accessibilityState={{ selected: focused }}
						accessibilityLabel={tab.label}
						onPress={() => {
							const event = navigation.emit({
								type: 'tabPress',
								target: route.key,
								canPreventDefault: true,
							});
							if (!focused && !event.defaultPrevented)
								navigation.navigate(route.name);
						}}
						className="flex-col items-center gap-1 px-2 active:opacity-60"
					>
						<Image
							source={ICONS[tab.name]}
							style={{ width: 22, height: 22 }}
							contentFit="contain"
							tintColor={focused ? ACCENT : INK_FAINT}
							accessibilityIgnoresInvertColors
						/>
						<Text
							className={
								focused
									? 'font-inter-semibold text-caption text-ink'
									: 'font-inter-medium text-caption text-ink-muted'
							}
						>
							{tab.label}
						</Text>
					</Pressable>
				);
			})}
		</View>
	);
}

export default function TabsLayout() {
	const { isLoaded, isSignedIn } = useAuth();
	const { profile, error } = useProfile();
	const path = usePathname();
	const router = useRouter();
	const padding = useScreenPadding({ bottom: 24, bottomGap: 8 });

	// Wait for Clerk to restore the cached session — redirecting before it loads
	// would bounce signed-in users to login on every cold start.
	if (!isLoaded) return null;
	if (!isSignedIn) return <Redirect href="/login" />;

	// Single source of truth for the first-run flow: login and the welcome screen
	// both send people to /home, and this sends them on to onboarding if they
	// have not finished it.
	if (path !== '/support') {
		if (!profile || error) {
			return (
				<ScrollView
					className="flex-1 bg-canvas"
					contentContainerStyle={{ flexGrow: 1, justifyContent: 'center', ...padding }}
				>
					<View className="gap-4 px-5">
						<Text accessibilityRole={error ? 'alert' : undefined} className="font-inter text-body text-ink">
							{error || 'Loading your profile…'}
						</Text>
						{error ? <Button label="Try again" onPress={refreshProfile} /> : null}
						<Button tone="secondary" role="link" label="Urgent help" onPress={() => router.push('/urgent-help')} />
					</View>
				</ScrollView>
			);
		}
		if (profile.role !== 'commander' && !profile.onboardingCompleted) {
			return <Redirect href="/onboarding" />;
		}
	}

	return (
		<Tabs
			screenOptions={{ headerShown: false }}
			tabBar={(props) => <TabBar {...props} />}
		>
			{TABS.map((tab) => (
				<Tabs.Screen
					key={tab.name}
					name={tab.name}
					options={{ title: tab.label }}
				/>
			))}
		</Tabs>
	);
}
