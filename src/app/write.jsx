import { withJournalSession } from '@/components/journal/withJournalSession';
import DiscardSheet from '@/components/DiscardSheet';
import FollowUpConsent from '@/components/journal/FollowUpConsent';
import FollowUpStep from '@/components/journal/FollowUpStep';
import Eyebrow from '@/components/ui/Eyebrow';
import TextButton from '@/components/ui/TextButton';
import useScreenPadding from '@/components/ui/useScreenPadding';
import { INK_FAINT } from '@/constants/colors';
import { GUTTER } from '@/constants/layout';
import { PROMPTS } from '@/data/check-in-prompts';
import { TEMPORARY_NOTICE, add, fetchPrompt, useJournalStatus } from '@/data/journal-store';
import { HOME_PROMPT } from '@/data/tools';
import { useFollowUpChoice } from '@/lib/ai-follow-ups';
import { useLocalSearchParams, useNavigation, useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import {
	BackHandler,
	KeyboardAvoidingView,
	Platform,
	Pressable,
	ScrollView,
	Text,
	TextInput,
	View,
} from 'react-native';

/** Every prompt in the L5 bank, for "Give me a question instead". */
const BANK = Object.values(PROMPTS).flat();

function SuggestionRow({ label, onPress, disabled = false }) {
	return (
		<Pressable
			accessibilityRole="button"
			accessibilityState={{ disabled }}
			disabled={disabled}
			onPress={onPress}
			className="min-h-11 w-full justify-center overflow-hidden rounded-md border border-hairline bg-white px-4 py-3 active:opacity-80"
		>
			<Text className="w-full font-inter-medium text-subhead text-ink">
				{label}
			</Text>
		</Pressable>
	);
}

/**
 * Free write — "M4 Free write" (node 29:32), presented as a modal.
 *
 * Picking a suggestion attaches it as the entry's prompt, which turns it into a
 * prompted entry; the frame doesn't specify this, so it's a stated assumption.
 * The Worry list and Three good things tools open it with `?prompt=` preset.
 * "Give me a question instead" asks the backend (`GET /journal/prompt`) when
 * entries are saved there, and falls back to the app's own bank.
 *
 * With "Ask me a follow-up question" on, saving shows the AI follow-up
 * (components/journal/FollowUpStep) before closing.
 */
function WriteScreen() {
	const padding = useScreenPadding({ bottom: 16, bottomGap: 8 });
	const router = useRouter();
	const navigation = useNavigation();
	const { prompt: promptParam } = useLocalSearchParams();

	const [text, setText] = useState('');
	const [prompt, setPrompt] = useState(
		typeof promptParam === 'string' && promptParam ? promptParam : null,
	);
	const [confirmingClose, setConfirmingClose] = useState(false);
	const [saving, setSaving] = useState(false);
	const [saveError, setSaveError] = useState(null);
	const [fetchingPrompt, setFetchingPrompt] = useState(false);
	// Set once saved with the follow-up on: shows the follow-up question.
	const [savedEntry, setSavedEntry] = useState(null);
	const [followUp, setFollowUp] = useFollowUpChoice();
	const { mode, signal } = useJournalStatus();
	// If membership changes during a draft, keep the promise made when typing began.
	const [startedLocal, setStartedLocal] = useState(false);
	const temporary = startedLocal || mode !== 'remote';
	const canFollowUp = !temporary;

	const canSave = text.trim().length > 0 && !savedEntry;

	// Swiping the sheet down or Android back would lose the writing, so both go
	// through the same "Keep what you wrote?" confirm as Cancel.
	useEffect(() => {
		navigation.setOptions({ gestureEnabled: !canSave && !saving });
	}, [navigation, canSave, saving]);

	useEffect(() => {
		if (!canSave) return undefined;
		const sub = BackHandler.addEventListener('hardwareBackPress', () => {
			setConfirmingClose(true);
			return true;
		});
		return () => sub.remove();
	}, [canSave]);

	if (mode === 'idle') return null;

	function dismiss() {
		setConfirmingClose(false);
		if (router.canGoBack()) router.back();
		else router.replace('/journal');
	}

	function cancel() {
		if (saving) return;
		if (canSave) setConfirmingClose(true);
		else dismiss();
	}

	async function save() {
		setConfirmingClose(false);
		if (!canSave || saving) return;
		const asksFollowUp = canFollowUp && followUp;
		setSaving(true);
		setSaveError(null);
		try {
			const entry = await add({
				kind: prompt ? 'prompted' : 'free',
				mood: null,
				parts: [prompt ? { prompt, text: text.trim() } : { text: text.trim() }],
				local: temporary,
				aiFollowUpConsent: asksFollowUp,
			}, signal);
			if (asksFollowUp && !entry.local) setSavedEntry(entry);
			else dismiss();
		} catch (error) {
			// Keep the writing on screen so nothing is lost.
			setSaveError(error?.message ?? "Couldn't save your entry. Try again.");
		} finally {
			setSaving(false);
		}
	}

	async function pickQuestion() {
		setFetchingPrompt(true);
		const fromServer = await fetchPrompt();
		setFetchingPrompt(false);
		if (fromServer && fromServer !== prompt) {
			setPrompt(fromServer);
			return;
		}
		const others = BANK.filter((q) => q !== prompt);
		setPrompt(others[Math.floor(Math.random() * others.length)]);
	}

	if (savedEntry) {
		return (
			<KeyboardAvoidingView
				className="flex-1 bg-canvas"
				behavior={Platform.OS === 'ios' ? 'padding' : undefined}
			>
				<View className="flex-1" style={{ ...padding, paddingHorizontal: GUTTER }}>
					<View className="w-full flex-row items-center justify-between">
						<TextButton label="Close" onPress={dismiss} />
					</View>
					<View className="h-6" />
					<FollowUpStep entry={savedEntry} onDone={dismiss} />
				</View>
			</KeyboardAvoidingView>
		);
	}

	return (
		<KeyboardAvoidingView
			className="flex-1 bg-canvas"
			behavior={Platform.OS === 'ios' ? 'padding' : undefined}
		>
			<View className="flex-1" style={padding}>
				<View
					className="w-full flex-row items-center justify-between"
					style={{ paddingHorizontal: GUTTER }}
				>
					<TextButton label="Cancel" onPress={cancel} />
					<TextButton
						label={saving ? 'Saving…' : temporary ? 'Keep for now' : 'Save'}
						variant="navStrong"
						disabled={!canSave || saving}
						onPress={save}
					/>
				</View>

				<ScrollView
					className="flex-1"
					keyboardShouldPersistTaps="handled"
					keyboardDismissMode="interactive"
					showsVerticalScrollIndicator={false}
					contentContainerStyle={{ flexGrow: 1, paddingHorizontal: GUTTER, paddingTop: 24 }}
				>
					<Text
						accessibilityRole="header"
						className="w-full font-inter-bold text-large-title text-ink"
					>
						What&rsquo;s on your mind?
					</Text>

					<View className="h-2" />

					<Text className="w-full font-inter text-callout text-ink-muted">
						{prompt
							? 'Answer the question below, or clear it and write whatever.'
							: 'No prompt, no structure. Write whatever.'}
					</Text>

					<View className="h-5" />

					{prompt ? (
						<>
							<View className="w-full gap-2 overflow-hidden rounded-lg bg-surface-muted px-4 py-4">
								<View className="w-full flex-row items-center justify-between">
									<Eyebrow>A QUESTION FOR YOU</Eyebrow>
									<TextButton
										label="Clear"
										variant="small"
										accessibilityLabel="Remove question"
										onPress={() => setPrompt(null)}
									/>
								</View>
								<Text className="w-full font-inter-medium text-callout text-ink">
									{prompt}
								</Text>
							</View>
							<View className="h-3" />
						</>
					) : null}

					{/* 200px tall (node 29:42) — not on Tailwind v3's spacing scale. */}
					<View
						className="w-full overflow-hidden rounded-lg border border-hairline bg-white px-4 py-4"
						style={{ height: 200 }}
					>
						<TextInput
							value={text}
							onChangeText={(value) => {
								if (mode !== 'remote') setStartedLocal(true);
								setText(value);
							}}
							maxLength={10000}
							editable={!saving}
							accessibilityLabel={prompt ?? 'Your entry'}
							placeholder="Start typing…"
							placeholderTextColor={INK_FAINT}
							multiline
							textAlignVertical="top"
							className="flex-1 p-0 font-inter text-body text-ink"
						/>
					</View>

					{canFollowUp ? (
						<>
							<View className="h-3" />
							<FollowUpConsent value={followUp} onChange={setFollowUp} disabled={saving} />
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

					<View className="h-4" />

					<Text
						accessibilityRole="header"
						className="w-full font-inter-semibold text-subhead text-ink"
					>
						Stuck?
					</Text>

					<View className="h-3" />

					<View className="w-full gap-2">
						<SuggestionRow
							label={fetchingPrompt ? 'Finding a question…' : 'Give me a question instead'}
							disabled={fetchingPrompt}
							onPress={pickQuestion}
						/>
						<SuggestionRow label={HOME_PROMPT} onPress={() => setPrompt(HOME_PROMPT)} />
					</View>

					<View className="min-h-6 flex-1" />

					<Text className="w-full text-center font-inter text-footnote text-ink-muted">
						{temporary ? TEMPORARY_NOTICE : 'Save to your private journal. You can delete the entry any time.'}
					</Text>
				</ScrollView>
			</View>

			<DiscardSheet
				visible={confirmingClose}
				onSave={save}
				onDiscard={dismiss}
				onKeep={() => setConfirmingClose(false)}
			/>
		</KeyboardAvoidingView>
	);
}

export default withJournalSession(WriteScreen);
