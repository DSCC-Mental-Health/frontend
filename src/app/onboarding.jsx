import { STEP_COMPONENTS } from '@/components/onboarding/Steps';
import Button from '@/components/ui/Button';
import { REMINDER_PROBLEMS, STEPS } from '@/data/onboarding';
import { loadOnboarding, refreshProfile, saveOnboarding, useProfile } from '@/data/profile-store';
import { applyReminder } from '@/lib/profile-reminder';
import { useAuth } from '@clerk/expo';
import { Redirect, useRouter } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { BackHandler, Text, View } from 'react-native';

function SetupStatus({ error, onRetry }) {
	const router = useRouter();
	return (
		<View className="flex-1 justify-center gap-4 bg-canvas px-5">
			<Text accessibilityRole={error ? 'alert' : undefined} className="font-inter text-body text-ink">
				{error || 'Loading your setup…'}
			</Text>
			{error ? <Button label="Try again" onPress={onRetry} /> : null}
			<Button tone="secondary" label="Urgent help" onPress={() => router.push('/urgent-help')} />
		</View>
	);
}

export default function OnboardingScreen() {
	const { isLoaded, isSignedIn } = useAuth();
	const { profile, error } = useProfile();
	if (!isLoaded) return null;
	if (!isSignedIn) return <Redirect href="/login" />;
	if (!profile) return <SetupStatus error={error} onRetry={refreshProfile} />;
	if (profile.role !== 'recruit' && profile.role !== 'unassigned') return <Redirect href="/home" />;
	return <Setup key={profile.id} profile={profile} />;
}

function Setup({ profile }) {
	const router = useRouter();
	const [index, setIndex] = useState(0);
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState(null);
	const [answers, setAnswers] = useState(null);
	const [retry, setRetry] = useState(0);

	useEffect(() => {
		if (profile.onboardingCompleted || answers) return;
		let active = true;
		loadOnboarding().then((data) => {
			if (!active) return;
			if (data.onboardingCompleted) {
				refreshProfile();
				return;
			}
			setAnswers({
				mood: null,
				coping: data.copingPreferences,
				reachOut: data.supportPreference,
				reminder: data.checkinTime,
			});
		}).catch((problem) => {
			if (!active) return;
			if (problem.code === 'NOT_ENROLLED') refreshProfile();
			else setError(problem.message || "Couldn't load your setup.");
		});
		return () => { active = false; };
	}, [profile.onboardingCompleted, profile.role, answers, retry]);

	const back = useCallback(() => {
		if (busy || profile.onboardingCompleted) return true;
		if (index === 0) return false;
		setError(null);
		setIndex((i) => i - 1);
		return true;
	}, [index, busy, profile.onboardingCompleted]);

	useEffect(() => {
		const sub = BackHandler.addEventListener('hardwareBackPress', back);
		return () => sub.remove();
	}, [back]);

	// Remain here until the local notification permission prompt has finished.
	if (profile.onboardingCompleted && !busy && !answers) return <Redirect href="/home" />;
	if (!answers) {
		return <SetupStatus error={error} onRetry={() => { setError(null); setRetry((n) => n + 1); }} />;
	}

	function setAnswer(key, value) {
		setAnswers((previous) => ({ ...previous, [key]: value }));
	}

	function enter() {
		router.replace(profile.role === 'unassigned' ? '/join?from=onboarding' : '/home');
	}

	async function finish() {
		if (busy) return;
		setBusy(true);
		setError(null);
		try {
			// The mood is a practice tap. Only the preferences go to the API.
			await saveOnboarding(answers);
			const status = await applyReminder(answers.reminder);
			if (REMINDER_PROBLEMS[status]) {
				setAnswers((prev) => ({ ...prev, reminderStatus: status }));
				setBusy(false);
				return;
			}
			enter();
		} catch (problem) {
			if (problem.code === 'NOT_ENROLLED') refreshProfile();
			setError(problem.message || "Couldn't save your setup. Check your connection and try again.");
			setBusy(false);
		}
	}

	const step = STEPS[index];
	const Step = STEP_COMPONENTS[index];
	const saved = profile.onboardingCompleted;
	return (
		<Step
			step={saved ? { ...step, title: 'Preferences saved', cta: 'Continue' } : step}
			answers={answers}
			setAnswer={setAnswer}
			busy={busy}
			error={error}
			onNext={saved ? enter : step.id === 'ready' ? finish : () => setIndex((i) => i + 1)}
			onBack={index === 0 || saved ? undefined : back}
		/>
	);
}
