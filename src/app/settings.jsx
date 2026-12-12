import Sheet from '@/components/Sheet';
import BackButton from '@/components/ui/BackButton';
import Button from '@/components/ui/Button';
import ListRow from '@/components/ui/ListRow';
import useScreenPadding from '@/components/ui/useScreenPadding';
import { CALM } from '@/constants/colors';
import { isDemoUser } from '@/constants/demo';
import { GUTTER } from '@/constants/layout';
import { shortPlatoonName, usePlatoon } from '@/data/platoon-store';
import { useAiSummaries } from '@/lib/ai-summaries';
import { api } from '@/lib/api';
import { cancelDailyReminder } from '@/lib/reminders';
import { useAuth, useUser } from '@clerk/expo';
import { Redirect, useRouter } from 'expo-router';
import { useState } from 'react';
import { ScrollView, Switch, Text, View } from 'react-native';

/**
 * Horizontal gutter for both the header and the scrolling body (nodes 274:3 and
 * 274:7 are both px-20). The ScrollView has to set its padding via
 * contentContainerStyle, so the header matches it from the same constant rather
 * than a parallel `px-5` class that could drift.
 */

/**
 * The AI summaries consent from Insights. Off until they say yes; never
 * "not asked yet" here, since this screen is where they change their mind.
 */
function AiSummariesRow() {
	const { enabled, set, saving, error } = useAiSummaries();

	return (
		<View className="w-full gap-2 overflow-hidden rounded-lg border border-hairline bg-white px-4 py-4">
			<View className="w-full flex-row items-center justify-between gap-3">
				<Text className="flex-1 font-inter-semibold text-body text-ink">
					AI weekly summaries
				</Text>
				<Switch
					accessibilityLabel="AI weekly summaries"
					value={enabled === true}
					disabled={saving}
					onValueChange={set}
					trackColor={{ true: CALM }}
				/>
			</View>
			<Text className="w-full font-inter text-footnote text-ink-muted">
				When on, your check-ins and journal entries are sent to an AI model
				(Claude) to write a short summary on Insights. Your unit never sees it.
			</Text>
			{error ? (
				<Text
					accessibilityRole="alert"
					className="w-full font-inter-semibold text-footnote text-danger"
				>
					{error}
				</Text>
			) : null}
		</View>
	);
}

function Section({ title, children }) {
	return (
		<View className="w-full gap-2">
			<Text className="font-inter-semibold text-caption text-ink-faint">
				{title}
			</Text>
			{children}
		</View>
	);
}

/**
 * X2 Log out confirm (node 274:44) — a bottom sheet over a scrim. It belongs to
 * this screen rather than a route of its own.
 */
function LogOutSheet({ visible, busy, onConfirm, onCancel }) {
	return (
		<Sheet visible={visible} onClose={onCancel} dismissable={!busy}>
			<Text className="font-inter-bold text-title-sm text-ink">
				Log out?
			</Text>

			<View className="h-3" />

			<Text className="w-full font-inter text-callout text-ink-muted">
				You&rsquo;ll need to log in again to see your check-ins and journal.
			</Text>

			<View className="h-5" />

			<View className="w-full gap-1 overflow-hidden rounded-lg border-2 border-calm bg-calm-surface px-4 py-4">
				<Text className="font-inter-semibold text-subhead text-ink">
					Nothing is deleted
				</Text>
				<Text className="w-full font-inter text-footnote text-ink-muted">
					Your entries stay saved. Everything will be exactly as you left it
					when you log back in.
				</Text>
			</View>

			<View className="h-5" />

			<Button
				label="Log out"
				busy={busy}
				busyLabel="Logging out…"
				onPress={onConfirm}
			/>

			<View className="h-3" />

			<Button
				label="Cancel"
				tone="secondary"
				disabled={busy}
				onPress={onCancel}
			/>
		</Sheet>
	);
}

/**
 * Delete account confirm. No Figma frame yet, so it follows the log-out sheet
 * (node 274:44) with the journal delete sheet's danger button.
 */
function DeleteAccountSheet({ visible, busy, error, onConfirm, onCancel }) {
	return (
		<Sheet visible={visible} onClose={onCancel} dismissable={!busy}>
			<Text className="font-inter-bold text-title-sm text-ink">
				Delete your account?
			</Text>

			<View className="h-3" />

			<Text className="w-full font-inter text-callout text-ink-muted">
				This deletes your check-ins, journal entries, reflections, tool
				history, insights and platoon link, then your login. It can&rsquo;t be
				undone.
			</Text>

			<View className="h-5" />

			<View className="w-full gap-1 overflow-hidden rounded-lg border-2 border-danger bg-danger-surface px-4 py-4">
				<Text className="font-inter-semibold text-subhead text-ink">
					Your unit isn&rsquo;t told
				</Text>
				<Text className="w-full font-inter text-footnote text-ink-muted">
					Nobody is notified. If you join Steady again later, you start fresh.
				</Text>
			</View>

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
				label="Delete account"
				tone="danger"
				busy={busy}
				busyLabel="Deleting…"
				onPress={onConfirm}
			/>

			<View className="h-3" />

			<Button
				label="Cancel"
				tone="secondary"
				disabled={busy}
				onPress={onCancel}
			/>
		</Sheet>
	);
}

/** What to show when DELETE /api/me fails. */
function deleteErrorMessage(error) {
	// The server is older than this screen (no such route yet).
	if (error?.code === 'NOT_FOUND') {
		return "Account deletion isn't available yet. Try again later.";
	}
	return error?.message ?? "Couldn't delete your account. Check your connection and try again.";
}

export default function SettingsScreen() {
	const padding = useScreenPadding({ bottom: 20, bottomGap: 8 });
	const router = useRouter();
	const { isLoaded: authLoaded, isSignedIn, signOut } = useAuth();
	const { isLoaded: userLoaded, user } = useUser();

	const { link: platoon, loaded: platoonLoaded } = usePlatoon();
	const [confirming, setConfirming] = useState(false);
	const [busy, setBusy] = useState(false);
	const [deleting, setDeleting] = useState(false);
	const [deleteBusy, setDeleteBusy] = useState(false);
	const [deleteError, setDeleteError] = useState(null);

	if (!authLoaded || !userLoaded) return null;
	if (!isSignedIn) return <Redirect href="/login" />;

	// Everyone trying the app shares the demo account, so nobody can lock the
	// others out of it or delete it. The backend refuses DELETE /api/me too.
	const demo = isDemoUser(user);

	async function handleLogOut() {
		setBusy(true);
		try {
			// Await before navigating so the session is actually gone by the time
			// the login screen mounts and its guards run.
			await signOut();
			setConfirming(false);
			router.replace('/login?loggedOut=1');
		} catch {
			// Keep them on the sheet with the button live rather than stranding
			// them in a half-signed-out state.
			setBusy(false);
		}
	}

	async function handleDelete() {
		setDeleteBusy(true);
		setDeleteError(null);
		try {
			// The backend deletes every row of theirs, then their Clerk user.
			// Calling Clerk's user.delete() here instead would leave the rows.
			await api('/api/me', { method: 'DELETE' });
		} catch (error) {
			// Safe to tap again: a retry deletes whatever is left.
			setDeleteError(deleteErrorMessage(error));
			setDeleteBusy(false);
			return;
		}

		// The account is gone. Tidy up this phone; a failure here changes nothing.
		await cancelDailyReminder().catch(() => {});
		// The Clerk user no longer exists, so this may fail; it still clears the
		// session stored on the phone.
		await signOut().catch(() => {});
		setDeleting(false);
		router.replace('/');
	}

	return (
		<View className="flex-1 bg-canvas">
			<View
				className="w-full gap-2 overflow-hidden"
				style={{
					paddingTop: padding.paddingTop,
					paddingHorizontal: GUTTER,
					paddingBottom: 16,
				}}
			>
				<BackButton fallback="/home" />

				<Text className="w-full font-inter-bold text-large-title text-ink">
					Settings
				</Text>

				<Text className="w-full font-inter text-subhead text-ink-muted">
					Your account and how Steady works for you.
				</Text>
			</View>

			<ScrollView
				className="flex-1"
				showsVerticalScrollIndicator={false}
				contentContainerStyle={{
					flexGrow: 1,
					paddingHorizontal: GUTTER,
					paddingTop: 4,
					paddingBottom: padding.paddingBottom,
					gap: 24,
				}}
			>
				{/* Email has no frame yet, so it does nothing. */}
				<Section title="ACCOUNT">
					<ListRow
						label="Email"
						value={user?.primaryEmailAddress?.emailAddress}
						onPress={() => {}}
					/>
					{demo ? null : (
						<ListRow
							label="Change password"
							onPress={() => router.push('/change-password')}
						/>
					)}
				</Section>

				<Section title="PLATOON">
					<ListRow
						label="Your platoon"
						// Blank until the backend has answered.
						value={platoonLoaded ? (platoon ? shortPlatoonName(platoon) : 'Not joined') : undefined}
						// Q6 handles "still loading" and "couldn't load"; only a known
						// "not joined" goes straight to Q4.
						onPress={() => router.push(platoonLoaded && !platoon ? '/join?from=settings' : '/platoon')}
					/>
				</Section>

				<Section title="PRIVACY">
					<AiSummariesRow />
				</Section>

				<View className="flex-1" />

				<View className="w-full gap-3">
					<Button
						label="Log out"
						tone="secondary"
						onPress={() => setConfirming(true)}
					/>
					{demo ? (
						<Text className="w-full text-center font-inter text-footnote text-ink-muted">
							This is the shared demo account, so its password can&rsquo;t be
							changed and it can&rsquo;t be deleted.
						</Text>
					) : (
						<Button
							label="Delete account"
							tone="dangerOutline"
							onPress={() => {
								setDeleteError(null);
								setDeleting(true);
							}}
						/>
					)}
				</View>
			</ScrollView>

			<LogOutSheet
				visible={confirming}
				busy={busy}
				onConfirm={handleLogOut}
				onCancel={() => setConfirming(false)}
			/>

			<DeleteAccountSheet
				visible={deleting}
				busy={deleteBusy}
				error={deleteError}
				onConfirm={handleDelete}
				onCancel={() => setDeleting(false)}
			/>
		</View>
	);
}
