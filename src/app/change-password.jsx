import AuthScreen, { ErrorBanner } from '@/components/auth/AuthScreen';
import Field from '@/components/auth/Field';
import Button from '@/components/ui/Button';
import Callout from '@/components/ui/Callout';
import { isDemoUser } from '@/constants/demo';
import { useAuth, useUser } from '@clerk/expo';
import { Redirect, useRouter } from 'expo-router';
import { useRef, useState } from 'react';
import { View } from 'react-native';

const FALLBACK = "Couldn't change your password. Check your connection and try again.";

// Clerk names the field a failure belongs to in `meta.paramName`.
const FIELD_FOR_PARAM = {
	current_password: 'current',
	password: 'next',
	new_password: 'next',
};

/** Splits a Clerk error into a message per field, or one for the banner. */
function readClerkError(error) {
	const first = error?.errors?.[0];
	const message = first?.longMessage ?? first?.message ?? FALLBACK;
	const field = FIELD_FOR_PARAM[first?.meta?.paramName];
	return field ? { [field]: message } : { banner: message };
}

/**
 * Change password, from Settings → Change password. No Figma frame yet, so it
 * reuses the W1 log in layout like the password reset screen.
 *
 * Clerk does the work (`user.updatePassword`); the Steady backend never sees a
 * password. Other phones and browsers are logged out, this one stays in.
 * An account with no password yet just sets one.
 */
export default function ChangePasswordScreen() {
	const router = useRouter();
	const { isLoaded: authLoaded, isSignedIn } = useAuth();
	const { isLoaded: userLoaded, user } = useUser();

	const nextRef = useRef(null);
	const confirmRef = useRef(null);
	const [current, setCurrent] = useState('');
	const [next, setNext] = useState('');
	const [confirm, setConfirm] = useState('');
	const [errors, setErrors] = useState({});
	const [busy, setBusy] = useState(false);
	const [done, setDone] = useState(false);

	if (!authLoaded || !userLoaded) return null;
	if (!isSignedIn) return <Redirect href="/login" />;
	// The shared demo account keeps its password (Settings hides the row).
	if (isDemoUser(user)) return <Redirect href="/settings" />;

	const hasPassword = user?.passwordEnabled !== false;

	function leave() {
		if (router.canGoBack()) router.back();
		else router.replace('/settings');
	}

	/** Wraps a setState so typing clears the last failure. */
	const edit = (setter) => (value) => {
		setter(value);
		setErrors({});
	};

	async function save() {
		if (busy) return;
		if (next !== confirm) {
			setErrors({ confirm: "The two new passwords don't match." });
			return;
		}
		if (hasPassword && next === current) {
			setErrors({ next: 'Choose a password different from your current one.' });
			return;
		}

		setBusy(true);
		setErrors({});
		try {
			await user.updatePassword({
				...(hasPassword ? { currentPassword: current } : {}),
				newPassword: next,
				signOutOfOtherSessions: true,
			});
			setDone(true);
		} catch (error) {
			setErrors(readClerkError(error));
		} finally {
			setBusy(false);
		}
	}

	if (done) {
		return (
			<AuthScreen
				onBack={leave}
				title="Password changed"
				body="Use your new password next time you log in."
			>
				<Callout
					title="Other devices logged out"
					body="Any other phone or browser using your account needs the new password to get back in. This phone stays logged in."
				/>

				<View className="h-7" />

				<Button label="Back to settings" onPress={leave} />
			</AuthScreen>
		);
	}

	const canSave = (!hasPassword || current) && next && confirm;

	return (
		<AuthScreen
			onBack={leave}
			title={hasPassword ? 'Change password' : 'Set a password'}
			body={
				hasPassword
					? 'Enter your current password, then choose a new one. Other devices will be logged out.'
					: 'Choose a password to log in with alongside your email.'
			}
		>
			{hasPassword ? (
				<>
					<Field
						label="Current password"
						secure
						value={current}
						onChangeText={edit(setCurrent)}
						error={errors.current}
						autoComplete="current-password"
						textContentType="password"
						returnKeyType="next"
						submitBehavior="submit"
						onSubmitEditing={() => nextRef.current?.focus()}
					/>
					<View className="h-5" />
				</>
			) : null}

			<Field
				ref={nextRef}
				label="New password"
				secure
				value={next}
				onChangeText={edit(setNext)}
				error={errors.next}
				placeholder="At least 8 characters"
				autoComplete="new-password"
				textContentType="newPassword"
				returnKeyType="next"
				submitBehavior="submit"
				onSubmitEditing={() => confirmRef.current?.focus()}
			/>

			<View className="h-5" />

			<Field
				ref={confirmRef}
				label="Confirm new password"
				secure
				value={confirm}
				onChangeText={edit(setConfirm)}
				error={errors.confirm}
				autoComplete="new-password"
				textContentType="newPassword"
				returnKeyType="go"
				onSubmitEditing={save}
			/>

			{errors.banner ? (
				<>
					<View className="h-3" />
					<ErrorBanner message={errors.banner} />
				</>
			) : null}

			<View className="h-7" />

			<Button
				label={hasPassword ? 'Change password' : 'Set password'}
				busyLabel="Saving…"
				busy={busy}
				disabled={!canSave}
				onPress={save}
			/>
		</AuthScreen>
	);
}
