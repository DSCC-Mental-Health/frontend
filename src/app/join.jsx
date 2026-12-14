import BackButton from '@/components/ui/BackButton';
import Button from '@/components/ui/Button';
import TextButton from '@/components/ui/TextButton';
import useScreenPadding from '@/components/ui/useScreenPadding';
import { GUTTER } from '@/constants/layout';
import {
	CODE_PARTS,
	joinPlatoon,
	platoonName,
	previewCode,
	splitCode,
} from '@/data/platoon-store';
import { useProfile } from '@/data/profile-store';
import { useAuth } from '@clerk/expo';
import { Redirect, useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, Text, TextInput, View } from 'react-native';

const EMPTY = CODE_PARTS.map(() => '');
/** Letters and digits in the shortest real code; fewer isn't worth asking about. */
const MIN_CHARACTERS = 8;
/** Problems with the code itself, as opposed to the connection. */
const CODE_PROBLEMS = ['CODE_NOT_FOUND', 'CODE_EXPIRED', 'INVALID_CODE'];
const FALLBACK = "Couldn't check the code. Check your connection and try again.";

/** One of Q4's four code boxes. Borders follow the auth Field. */
function CodeBox({ part, value, error, ref, onChangeText, onKeyPress, onSubmitEditing }) {
	const [focused, setFocused] = useState(false);

	let border = 'border border-hairline';
	if (error) border = 'border-2 border-danger';
	else if (focused) border = 'border-2 border-accent';

	return (
		<View className={`h-14 flex-1 items-center justify-center rounded-md bg-white ${border}`}>
			<TextInput
				ref={ref}
				accessibilityLabel={`Code, ${part.label.toLowerCase()}`}
				value={value}
				onChangeText={onChangeText}
				onKeyPress={onKeyPress}
				onSubmitEditing={onSubmitEditing}
				onFocus={() => setFocused(true)}
				onBlur={() => setFocused(false)}
				autoCapitalize="characters"
				autoCorrect={false}
				spellCheck={false}
				returnKeyType="next"
				textAlign="center"
				className="w-full p-0 font-inter-semibold text-body-lg text-ink"
			/>
		</View>
	);
}

/** Q5's two panels: what commanders see, and what they never see. */
function SeeList({ title, items, mark, tone }) {
	const calm = tone === 'calm';
	const strong = calm ? 'text-calm-strong' : 'text-accent-strong';

	return (
		<View
			className={`w-full gap-3 overflow-hidden rounded-lg px-4 py-4 ${
				calm ? 'bg-calm-surface' : 'border border-hairline bg-white'
			}`}
		>
			<Text accessibilityRole="header" className={`font-inter-semibold text-callout ${strong}`}>
				{title}
			</Text>
			{items.map((item) => (
				<View key={item} className="w-full flex-row items-start gap-3">
					<Text importantForAccessibility="no" className={`font-inter-bold text-subhead ${strong}`}>
						{mark}
					</Text>
					<Text className="flex-1 font-inter text-subhead text-ink">{item}</Text>
				</View>
			))}
		</View>
	);
}

/** "Join Platoon 3, Section 2" */
function joinLabel(link) {
	const group = [
		link.platoon ? `Platoon ${link.platoon}` : null,
		link.section ? `Section ${link.section}` : null,
	].filter(Boolean);
	return `Join ${group.length ? group.join(', ') : link.company}`;
}

/**
 * "Q4 Join your platoon — enter code" (node 315:69) and "Q5 Join — what
 * commanders see" (315:103), one route with the step in state.
 *
 * The code is a section's (BRAVO-P3-S2-7K2Q), so there are four boxes to
 * Figma's three. Once all four are filled the backend is asked what the code
 * leads to; nothing is joined until Q5's button.
 *
 * `from` says where it was opened: 'onboarding' (Skip goes to Home),
 * 'settings', or 'platoon' (Q6's "Changed platoon or section?").
 */
export default function JoinScreen() {
	const padding = useScreenPadding({ bottom: 20, bottomGap: 8 });
	const router = useRouter();
	const { isLoaded, isSignedIn } = useAuth();
	const { profile } = useProfile();
	const { from } = useLocalSearchParams();
	const fromOnboarding = from === 'onboarding';

	const [parts, setParts] = useState(EMPTY);
	const [step, setStep] = useState(0);
	/** The backend's answer about one code: `{ code, link }` or `{ code, problem, message }`. */
	const [answer, setAnswer] = useState(null);
	const [joining, setJoining] = useState(false);
	const [joinError, setJoinError] = useState(null);
	const inputs = [useRef(null), useRef(null), useRef(null), useRef(null)];

	const complete = parts.every(Boolean) && parts.join('').length >= MIN_CHARACTERS;
	const code = complete ? parts.join('-') : null;

	// Ask once the typing pauses, and drop the answer to a code that's since changed.
	useEffect(() => {
		if (!code) return undefined;
		const controller = new AbortController();
		const timer = setTimeout(() => {
			previewCode(code, { signal: controller.signal })
				.then((link) => setAnswer({ code, link }))
				.catch((error) => {
					if (error?.code === 'ABORTED') return;
					setAnswer({ code, problem: error?.code ?? 'UNKNOWN', message: error?.message ?? FALLBACK });
				});
		}, 400);
		return () => {
			clearTimeout(timer);
			controller.abort();
		};
	}, [code]);

	if (!isLoaded) return null;
	if (!isSignedIn) return <Redirect href="/login" />;
	if (profile?.isDemo || profile?.role === 'commander') return <Redirect href="/settings" />;

	// Only an answer about the code on screen counts.
	const current = code && answer?.code === code ? answer : null;
	const found = current?.link ?? null;
	const checking = Boolean(code) && !current;
	const wrongCode = Boolean(current?.problem) && CODE_PROBLEMS.includes(current.problem);

	function leaveScreen() {
		if (fromOnboarding) router.replace('/home');
		else if (router.canGoBack()) router.back();
		else router.replace('/settings');
	}

	function change(i, text) {
		// A whole code pasted (or autofilled) into any box fills all four.
		const pasted = splitCode(text);
		if (pasted && text.length > CODE_PARTS[i].maxLength) {
			setParts(pasted.map((p, j) => p.slice(0, CODE_PARTS[j].maxLength)));
			inputs[CODE_PARTS.length - 1].current?.blur();
			return;
		}

		const value = text
			.toUpperCase()
			.replace(/[^A-Z0-9]/g, '')
			.slice(0, CODE_PARTS[i].maxLength);
		setParts((prev) => prev.map((p, j) => (j === i ? value : p)));

		// On to the next box when this one is full, or when a dash or space is
		// typed after it (company names vary in length).
		const full = value.length === CODE_PARTS[i].maxLength;
		const separated = value.length > 0 && /[^A-Za-z0-9]$/.test(text);
		if ((full || separated) && i < CODE_PARTS.length - 1) inputs[i + 1].current?.focus();
	}

	function keyPress(i, key) {
		// Backspace in an empty box goes back to the one before.
		if (key === 'Backspace' && !parts[i] && i > 0) inputs[i - 1].current?.focus();
	}

	async function confirm() {
		setJoining(true);
		setJoinError(null);
		try {
			await joinPlatoon(code);
		} catch (error) {
			// Stay on Q5 with the button live so they can retry.
			setJoinError(error?.message ?? "Couldn't join. Check your connection and try again.");
			setJoining(false);
			return;
		}
		if (fromOnboarding) router.replace('/home');
		else if (from === 'platoon') router.back();
		else router.replace('/platoon');
	}

	function reenter() {
		setParts(EMPTY);
		setJoinError(null);
		setStep(0);
	}

	return (
		<KeyboardAvoidingView
			className="flex-1 bg-canvas"
			behavior={Platform.OS === 'ios' ? 'padding' : undefined}
		>
			<View className="flex-1" style={{ paddingHorizontal: GUTTER, ...padding }}>
				<BackButton onPress={step === 1 ? () => setStep(0) : leaveScreen} />

				<ScrollView
					className="flex-1"
					keyboardShouldPersistTaps="handled"
					showsVerticalScrollIndicator={false}
					contentContainerStyle={{ flexGrow: 1 }}
				>
					<View className="h-6" />

					{step === 0 || !found ? (
						<>
							<Text
								accessibilityRole="header"
								className="w-full font-inter-bold text-large-title text-ink"
							>
								Join your platoon
							</Text>
							<View className="h-2" />
							<Text className="w-full font-inter text-callout text-ink-muted">
								Your section commander shares a code at your first briefing. It links your account to your company, platoon and section.
							</Text>

							<View className="h-8" />
							<Text className="w-full font-inter-semibold text-subhead text-ink">
								Code from your commander
							</Text>
							<View className="h-2" />
							<View className="w-full flex-row items-center gap-2">
								{CODE_PARTS.map((part, i) => (
									<View
										key={part.label}
										className="flex-row items-center gap-2"
										style={{ flex: part.flex }}
									>
										{i > 0 ? (
											<Text
												importantForAccessibility="no"
												className="font-inter text-body-lg text-ink-faint"
											>
												–
											</Text>
										) : null}
										<CodeBox
											ref={inputs[i]}
											part={part}
											value={parts[i]}
											error={wrongCode}
											onChangeText={(text) => change(i, text)}
											onKeyPress={({ nativeEvent }) => keyPress(i, nativeEvent.key)}
											onSubmitEditing={() => inputs[i + 1]?.current?.focus()}
										/>
									</View>
								))}
							</View>

							<View className="h-3" />
							{checking ? (
								<Text className="w-full font-inter text-subhead text-ink-muted">Checking…</Text>
							) : null}
							{found ? (
								<Text
									accessibilityLiveRegion="polite"
									className="w-full font-inter-medium text-subhead text-calm-strong"
								>
									✓ {platoonName(found)} found
								</Text>
							) : null}
							{current?.problem ? (
								<Text
									accessibilityRole="alert"
									className="w-full font-inter-semibold text-footnote text-danger"
								>
									{current.message}
								</Text>
							) : null}
						</>
					) : (
						<>
							<Text
								accessibilityRole="header"
								className="w-full font-inter-bold text-large-title text-ink"
							>
								Before you join
							</Text>
							<View className="h-2" />
							<Text className="w-full font-inter text-callout text-ink-muted">
								You&rsquo;re joining {platoonName(found)} · Cohort {found.cohort}.
							</Text>

							<View className="h-6" />
							<SeeList
								tone="calm"
								title="What commanders can do"
								mark="•"
								items={[
									'Manage section codes and training schedules within their assigned role.',
									'Group wellbeing reports are currently off.',
								]}
							/>
							<View className="h-3" />
							<SeeList
								title="The commander dashboard does not show"
								mark="✕"
								items={[
									'Names or lists of recruits',
									'Your check-ins, journal or mood',
									'Whether you contacted a support service',
								]}
							/>
							<View className="h-4" />
							<Text className="w-full font-inter text-footnote text-ink-muted">
								You can leave in Settings. Temporary entries are not uploaded when you join.
							</Text>
						</>
					)}

					<View className="min-h-6 flex-1" />
				</ScrollView>

				{step === 0 || !found ? (
					<>
						<Button label="Continue" disabled={!found} onPress={() => setStep(1)} />
						{fromOnboarding ? (
							<>
								<View className="h-4" />
								<TextButton
									label="Skip — use Steady on my own"
									variant="linkStrong"
									onPress={leaveScreen}
									className="self-center"
								/>
							</>
						) : null}
					</>
				) : (
					<>
						{joinError ? (
							<>
								<Text
									accessibilityRole="alert"
									className="w-full font-inter-semibold text-footnote text-danger"
								>
									{joinError}
								</Text>
								<View className="h-3" />
							</>
						) : null}
						<Button
							label={joinLabel(found)}
							busy={joining}
							busyLabel="Joining…"
							onPress={confirm}
						/>
						<View className="h-3" />
						<Button
							label="Not my section — re-enter code"
							tone="secondary"
							disabled={joining}
							onPress={reenter}
						/>
					</>
				)}
			</View>
		</KeyboardAvoidingView>
	);
}
