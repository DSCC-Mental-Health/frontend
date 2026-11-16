import Sheet from '@/components/Sheet';
import BackButton from '@/components/ui/BackButton';
import Button from '@/components/ui/Button';
import ListRow from '@/components/ui/ListRow';
import useScreenPadding from '@/components/ui/useScreenPadding';
import { GUTTER } from '@/constants/layout';
import { leavePlatoon, platoonName, refreshPlatoon, usePlatoon } from '@/data/platoon-store';
import { useAuth } from '@clerk/expo';
import { Redirect, useRouter } from 'expo-router';
import { useRef, useState } from 'react';
import { ScrollView, Text, View } from 'react-native';

function shortDate(date) {
	return date.toLocaleDateString('en-SG', { day: 'numeric', month: 'short' });
}

/** "Linked 6 Oct · unlinks at POP (25 Dec)", with whichever dates are known. */
function datesLine(link) {
	return [
		link.linkedAt ? `Linked ${shortDate(link.linkedAt)}` : null,
		link.endsOn ? `unlinks at POP (${shortDate(link.endsOn)})` : 'unlinks at POP',
	]
		.filter(Boolean)
		.join(' · ');
}

/** Not in Figma: leaving changes what commanders' totals include, so it's confirmed. */
function LeaveSheet({ visible, busy, error, onLeave, onCancel }) {
	return (
		<Sheet visible={visible} onClose={onCancel} dismissable={!busy}>
			<Text accessibilityRole="header" className="w-full font-inter-bold text-title-sm text-ink">
				Leave your platoon?
			</Text>
			<View className="h-3" />
			<Text className="w-full font-inter text-callout text-ink-muted">
				Your check-ins stop counting toward its totals. Nothing you&rsquo;ve written is deleted,
				and you can join again with the code.
			</Text>
			{error ? (
				<>
					<View className="h-3" />
					<Text
						accessibilityRole="alert"
						className="w-full font-inter-semibold text-footnote text-danger"
					>
						{error}
					</Text>
				</>
			) : null}
			<View className="h-5" />
			<Button
				label="Leave platoon"
				tone="dangerOutline"
				busy={busy}
				busyLabel="Leaving…"
				onPress={onLeave}
			/>
			<View className="h-3" />
			<Button label="Cancel" tone="secondary" disabled={busy} onPress={onCancel} />
		</Sheet>
	);
}

/** The title and back button, shared by the screen and its couldn't-load state. */
function Header({ paddingTop }) {
	return (
		<View className="w-full gap-2" style={{ paddingTop, paddingHorizontal: GUTTER, paddingBottom: 16 }}>
			<BackButton fallback="/settings" />
			<Text accessibilityRole="header" className="w-full font-inter-bold text-large-title text-ink">
				Your platoon
			</Text>
		</View>
	);
}

/** "Q6 Settings — your platoon" (node 315:138). The link is kept by the backend. */
export default function PlatoonScreen() {
	const padding = useScreenPadding({ bottom: 20, bottomGap: 8 });
	const router = useRouter();
	const { isLoaded, isSignedIn } = useAuth();
	const { link, loaded, error } = usePlatoon();
	const [confirming, setConfirming] = useState(false);
	const [leaveBusy, setLeaveBusy] = useState(false);
	const [leaveError, setLeaveError] = useState(null);
	// Leaving empties the store while this screen is still animating away;
	// without this it would redirect to Q4 on the way out.
	const leaving = useRef(false);

	if (!isLoaded) return null;
	if (!isSignedIn) return <Redirect href="/login" />;

	// The backend hasn't answered yet, or couldn't be reached.
	if (!loaded) {
		return (
			<View className="flex-1 bg-canvas">
				{error ? (
					<>
						<Header paddingTop={padding.paddingTop} />
						<View className="w-full" style={{ paddingHorizontal: GUTTER }}>
							<Text accessibilityRole="alert" className="w-full font-inter text-callout text-ink-muted">
								{error}
							</Text>
							<View className="h-5" />
							<Button label="Try again" tone="secondary" onPress={refreshPlatoon} />
						</View>
					</>
				) : null}
			</View>
		);
	}

	if (!link) return leaving.current ? null : <Redirect href="/join?from=settings" />;

	async function handleLeave() {
		setLeaveBusy(true);
		setLeaveError(null);
		leaving.current = true;
		try {
			await leavePlatoon();
		} catch (failure) {
			// Stay on the sheet with the button live so they can retry.
			leaving.current = false;
			setLeaveError(failure?.message ?? "Couldn't leave. Check your connection and try again.");
			setLeaveBusy(false);
			return;
		}
		setConfirming(false);
		if (router.canGoBack()) router.back();
		else router.replace('/settings');
	}

	return (
		<View className="flex-1 bg-canvas">
			<Header paddingTop={padding.paddingTop} />

			<ScrollView
				className="flex-1"
				showsVerticalScrollIndicator={false}
				contentContainerStyle={{
					paddingHorizontal: GUTTER,
					paddingTop: 4,
					paddingBottom: padding.paddingBottom,
				}}
			>
				<View className="w-full flex-row items-center gap-3 overflow-hidden rounded-lg border border-hairline bg-white px-4 py-4">
					<View
						importantForAccessibility="no-hide-descendants"
						className="size-11 items-center justify-center rounded-md bg-calm"
					>
						<Text className="font-inter-bold text-headline text-white">
							{link.company.charAt(0)}
						</Text>
					</View>
					<View className="flex-1 gap-1">
						<Text className="w-full font-inter-semibold text-body text-ink">
							{platoonName(link)}
						</Text>
						<Text className="w-full font-inter text-footnote text-ink-muted">
							{datesLine(link)}
						</Text>
					</View>
				</View>

				<View className="h-3" />
				<View className="w-full gap-1 overflow-hidden rounded-md bg-surface-muted px-4 py-4">
					<Text className="w-full font-inter-semibold text-subhead text-ink">What this adds</Text>
					<Text className="w-full font-inter text-subhead text-ink">
						Your check-ins count toward your platoon&rsquo;s and section&rsquo;s totals. Your
						commander can&rsquo;t see that you&rsquo;re one of them.
					</Text>
				</View>

				<View className="h-6" />
				<View className="w-full gap-2">
					<ListRow
						label="Changed platoon or section?"
						detail="Enter your new section’s code"
						onPress={() => router.push('/join?from=platoon')}
					/>
					<ListRow
						label="Leave platoon"
						tone="accent"
						detail="Stop counting toward platoon totals. Nothing you’ve written is deleted."
						onPress={() => {
							setLeaveError(null);
							setConfirming(true);
						}}
					/>
				</View>
			</ScrollView>

			<LeaveSheet
				visible={confirming}
				busy={leaveBusy}
				error={leaveError}
				onLeave={handleLeave}
				onCancel={() => setConfirming(false)}
			/>
		</View>
	);
}
