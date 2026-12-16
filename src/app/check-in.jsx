import { withJournalSession } from '@/components/journal/withJournalSession';
import DiscardSheet from '@/components/DiscardSheet';
import FollowUpConsent from '@/components/journal/FollowUpConsent';
import FollowUpStep from '@/components/journal/FollowUpStep';
import AnswerBox from '@/components/ui/AnswerBox';
import Button from '@/components/ui/Button';
import Eyebrow from '@/components/ui/Eyebrow';
import StepDots from '@/components/ui/StepDots';
import TextButton from '@/components/ui/TextButton';
import useScreenPadding from '@/components/ui/useScreenPadding';
import { GUTTER } from '@/constants/layout';
import {
	FOLLOW_ON_TOOLS,
	MAX_CHARS,
	MOOD_CHIP_BG,
	MOOD_CHIP_TEXT,
	PROMPTS,
} from '@/data/check-in-prompts';
import {
	add as addCheckin,
	useCheckinStatus,
	get as getCheckin,
	whenSaved,
} from '@/data/checkin-store';
import { partOfDay } from '@/data/dates';
import {
	TEMPORARY_NOTICE,
	add as addJournalEntry,
	useJournalStatus,
} from '@/data/journal-store';
import { findTool } from '@/data/tools';
import { useFollowUpChoice } from '@/lib/ai-follow-ups';
import { Image } from 'expo-image';
import {
	Redirect,
	useLocalSearchParams,
	useNavigation,
	useRouter,
} from 'expo-router';
import { useEffect, useState } from 'react';
import {
	BackHandler,
	KeyboardAvoidingView,
	Platform,
	Pressable,
	ScrollView,
	Text,
	View,
} from 'react-native';

const breathingRings = require('@/assets/images/breathing-rings.svg');

/** The "A QUESTION FOR YOU" card (node 22:16). */
function QuestionCard({ question }) {
	return (
		<View className="w-full gap-3 overflow-hidden rounded-lg border border-hairline bg-white px-5 py-4">
			<Eyebrow>A QUESTION FOR YOU</Eyebrow>
			<Text className="w-full font-inter-semibold text-headline text-ink">
				{question}
			</Text>
		</View>
	);
}

/** L4 Saved (node 23:2). Scrolls so the tools and button survive large text. */
function Saved({ temporary, onDone, onOpenTool }) {
	const padding = useScreenPadding({
		top: 80,
		topGap: 36,
		bottom: 20,
		bottomGap: 8,
	});

	return (
		<ScrollView
			className="flex-1 bg-canvas"
			showsVerticalScrollIndicator={false}
			contentContainerStyle={{
				flexGrow: 1,
				paddingHorizontal: GUTTER,
				...padding,
			}}
		>
			{/* The frame's empty teal disc (node 23:4), given the welcome screen's rings. */}
			<Image
				source={breathingRings}
				style={{ width: 56, height: 56 }}
				contentFit="contain"
				accessibilityIgnoresInvertColors
			/>

			<View className="h-6" />

			<Text
				accessibilityRole="header"
				className="w-full font-inter-bold text-large-title text-ink"
			>
				{temporary ? 'Kept for this session.' : 'Saved.'}
			</Text>

			<View className="h-3" />

			<Text className="w-full font-inter text-body text-ink-muted">
				You can find this entry in your journal.
			</Text>

			<View className="h-7" />

			<View className="w-full gap-2 overflow-hidden rounded-lg bg-calm-surface px-5 py-4">
				<Text className="w-full font-inter-semibold text-subhead text-calm-strong">
					{temporary ? 'Temporary entry' : 'Private journal'}
				</Text>
				<Text className="w-full font-inter text-callout text-ink">
					{temporary
						? TEMPORARY_NOTICE
						: 'Your commanders and section mates cannot see this entry.'}
				</Text>
			</View>

			<View className="h-4" />

			<View className="w-full gap-3 overflow-hidden rounded-lg border border-hairline bg-white px-5 py-4">
				<Text className="w-full font-inter-semibold text-callout text-ink">
					Feeling like doing one more thing?
				</Text>
				{FOLLOW_ON_TOOLS.map(findTool).map((tool) => (
					<Button
						key={tool.id}
						label={`${tool.name}  ·  ${tool.duration}`}
						tone="secondary"
						onPress={() => onOpenTool(tool)}
					/>
				))}
			</View>

			<View className="min-h-6 flex-1" />

			<Button label="Back to home" tone="warn" onPress={onDone} />
		</ScrollView>
	);
}

/**
 * Check-in journalling flow — L1 (node 22:2), L3 (22:115) and L4 (23:2).
 *
 * The mood is already logged when this opens (Home records it on tap and
 * passes `?checkin=<id>`). Everything here is optional writing: saving adds
 * one journal entry, with one prompt, linked to that check-in; closing keeps
 * the mood either way.
 *
 * The frames' second question (L2, node 22:33) is now the AI follow-up: with
 * "Ask me a follow-up question" on, saving asks the backend for one question
 * about what was written, which they can answer or skip.
 */
function CheckInScreen() {
	const padding = useScreenPadding({ bottom: 20, bottomGap: 8 });
	const router = useRouter();
	const navigation = useNavigation();
	const { checkin: checkinParam } = useLocalSearchParams();
	const { mode, loaded, error: checkinError } = useCheckinStatus();
	const { signal } = useJournalStatus();
	// Visiting a URL must not create a mood. Home records a deliberate tap.
	const [checkinId, setCheckinId] = useState(checkinParam);
	const checkin = getCheckin(checkinId);
	const [original] = useState(checkin);
	const mood = checkin?.mood ?? original?.mood;
	const bank = PROMPTS[mood] ?? [];

	const [step, setStep] = useState('write'); // write | followUp | saved
	const [confirmingClose, setConfirmingClose] = useState(false);
	const [answer, setAnswer] = useState('');
	const [promptIndex, setPromptIndex] = useState(0);
	const [saving, setSaving] = useState(false);
	const [saveError, setSaveError] = useState(null);
	const [entry, setEntry] = useState(null);
	const [followUp, setFollowUp] = useFollowUpChoice();

	// Follow-ups need the backend; the demo account and accounts not in a
	// company keep entries on the phone only.
	const temporary =
		mode !== 'remote' || Boolean(checkin?.local || original?.local);
	const canFollowUp = !temporary;
	const asksFollowUp = canFollowUp && followUp;

	const dirty = step === 'write' && answer.trim().length > 0;
	const question = bank[promptIndex % bank.length];

	// Once there's writing, swiping the sheet down would lose it, so that goes
	// through the same confirm as Close.
	useEffect(() => {
		navigation.setOptions({ gestureEnabled: !dirty && !saving });
	}, [navigation, dirty, saving]);

	useEffect(() => {
		if (!dirty) return undefined;
		const sub = BackHandler.addEventListener('hardwareBackPress', () => {
			setConfirmingClose(true);
			return true;
		});
		return () => sub.remove();
	}, [dirty]);

	if (mode === 'idle') return null;
	if (!checkin && !original)
		return loaded || checkinError ? <Redirect href="/home" /> : null;

	function dismiss() {
		setConfirmingClose(false);
		if (router.canGoBack()) router.back();
		else router.replace('/home');
	}

	function close() {
		if (saving) return;
		if (dirty) setConfirmingClose(true);
		else dismiss();
	}

	/** Saves what was written as one entry; with nothing written, just closes. */
	async function finish() {
		const text = answer.trim();
		setConfirmingClose(false);
		if (!text) return dismiss();
		if (saving) return;

		setSaving(true);
		setSaveError(null);
		try {
			// The check-in may still be on its way to the server.
			// If the mood save failed, a deliberate retry should keep the draft.
			const current = checkin ?? (temporary ? null : addCheckin(mood));
			if (current && current.id !== checkinId) setCheckinId(current.id);
			const saved = temporary ? null : await whenSaved(current?.id);
			if (!temporary && !saved) {
				setSaveError(
					"Your check-in couldn't be saved. Your writing is still here. Try again.",
				);
				return;
			}
			const created = await addJournalEntry(
				{
					kind: 'prompted',
					mood: saved?.mood ?? mood,
					local: temporary,
					parts: [{ prompt: question, text }],
					checkinId: saved?.id ?? null,
					aiFollowUpConsent: asksFollowUp,
				},
				signal,
			);
			setEntry(created);
			setStep(asksFollowUp && !created.local ? 'followUp' : 'saved');
		} catch (error) {
			setSaveError(error?.message ?? "Couldn't save your entry. Try again.");
		} finally {
			setSaving(false);
		}
	}

	if (step === 'saved') {
		return (
			<Saved
				temporary={Boolean(entry?.local)}
				onDone={dismiss}
				// Replace rather than push, so closing the tool lands on home instead
				// of back on this saved screen.
				onOpenTool={(tool) => router.replace(tool.href)}
			/>
		);
	}

	const header = (
		<>
			<View className="h-6" />

			{/* Names the task and keeps the mood in view on every step. */}
			<View className="w-full flex-row items-center justify-between gap-3">
				<Text
					accessibilityRole="header"
					className="flex-1 font-inter-semibold text-body text-ink"
				>
					{partOfDay(new Date())} check-in
				</Text>
				<View
					className={`overflow-hidden rounded-full px-3 py-2 ${MOOD_CHIP_BG[mood]}`}
				>
					{/* Bold: white on orange/teal only passes as bold text. */}
					<Text
						className={`font-inter-bold text-subhead ${MOOD_CHIP_TEXT[mood]}`}
					>
						Today: {mood}
					</Text>
				</View>
			</View>

			<View className="h-4" />
		</>
	);

	if (step === 'followUp') {
		return (
			<KeyboardAvoidingView
				className="flex-1 bg-canvas"
				behavior={Platform.OS === 'ios' ? 'padding' : undefined}
			>
				<View className="flex-1 px-5" style={padding}>
					<View className="w-full flex-row items-center justify-between">
						<TextButton label="Close" onPress={() => setStep('saved')} />
						<StepDots step={1} />
						<View className="w-11" />
					</View>
					<FollowUpStep
						entry={entry}
						header={header}
						onDone={() => setStep('saved')}
					/>
				</View>
			</KeyboardAvoidingView>
		);
	}

	return (
		<KeyboardAvoidingView
			className="flex-1 bg-canvas"
			behavior={Platform.OS === 'ios' ? 'padding' : undefined}
		>
			<View className="flex-1 px-5" style={padding}>
				<View className="w-full flex-row items-center justify-between">
					<TextButton label="Close" onPress={close} />

					{asksFollowUp ? <StepDots step={0} /> : null}

					{/* Nothing to skip to without a follow-up: Close does the same. */}
					<View className="w-11" />
				</View>

				<ScrollView
					className="flex-1"
					keyboardShouldPersistTaps="handled"
					keyboardDismissMode="interactive"
					showsVerticalScrollIndicator={false}
					contentContainerStyle={{ flexGrow: 1 }}
				>
					{header}

					<Text className="w-full font-inter text-body text-ink-muted">
						{temporary ? TEMPORARY_NOTICE : 'Want to say a bit more?'}
					</Text>

					{checkinError ? (
						<>
							<View className="h-3" />
							<Text
								accessibilityRole="alert"
								className="w-full font-inter-semibold text-footnote text-danger"
							>
								{checkinError}
							</Text>
						</>
					) : null}

					<View className="h-5" />

					<QuestionCard question={question} />

					{bank.length > 1 ? (
						<>
							<View className="h-3" />
							<Pressable
								accessibilityRole="button"
								onPress={() => setPromptIndex((i) => (i + 1) % bank.length)}
								className="min-h-11 justify-center self-start overflow-hidden rounded-full border border-hairline bg-white px-4 active:opacity-80"
							>
								<Text className="font-inter-medium text-subhead text-ink">
									Ask me something else
								</Text>
							</Pressable>
						</>
					) : null}

					<View className="h-4" />

					<AnswerBox
						value={answer}
						onChangeText={setAnswer}
						accessibilityLabel={question}
						placeholder="Type here. A sentence is enough."
						maxLength={MAX_CHARS}
					/>

					{canFollowUp ? (
						<>
							<View className="h-3" />
							<FollowUpConsent
								value={followUp}
								onChange={setFollowUp}
								disabled={saving}
							/>
						</>
					) : null}

					{saveError ? (
						<>
							<View className="h-3" />
							<Text
								accessibilityRole="alert"
								className="w-full font-inter-semibold text-footnote text-danger"
							>
								{saveError}
							</Text>
						</>
					) : null}

					<View className="min-h-4 flex-1" />
				</ScrollView>

				<Text className="w-full text-center font-inter text-footnote text-ink-muted">
					{temporary
						? 'This writing is temporary.'
						: 'You can delete this entry any time.'}
				</Text>

				<View className="h-3" />

				<Button
					label={temporary ? 'Save entry' : 'Save entry'}
					disabled={!dirty}
					busy={saving}
					busyLabel="Saving…"
					onPress={finish}
				/>
			</View>

			<DiscardSheet
				visible={confirmingClose}
				body="Your writing hasn’t been saved yet."
				onSave={finish}
				onDiscard={dismiss}
				onKeep={() => setConfirmingClose(false)}
			/>
		</KeyboardAvoidingView>
	);
}

export default withJournalSession(CheckInScreen);
