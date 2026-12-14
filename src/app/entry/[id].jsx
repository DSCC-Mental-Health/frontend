import { withJournalSession } from '@/components/journal/withJournalSession';
import MoodMark from '@/components/MoodMark';
import Sheet from '@/components/Sheet';
import Button from '@/components/ui/Button';
import Eyebrow from '@/components/ui/Eyebrow';
import TextButton from '@/components/ui/TextButton';
import useScreenPadding from '@/components/ui/useScreenPadding';
import { INK_FAINT } from '@/constants/colors';
import { GUTTER } from '@/constants/layout';
import {
	TEMPORARY_NOTICE,
	bmtDay,
	dayLabel,
	kindLabel,
	remove,
	timeLabel,
	update,
	useJournal,
	useJournalStatus,
} from '@/data/journal-store';
import { refreshData } from '@/data/session';
import { Redirect, useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import {
	KeyboardAvoidingView,
	Platform,
	ScrollView,
	Text,
	TextInput,
	View,
} from 'react-native';

/** "YOU WERE ASKED" / "FOLLOW-UP" card (nodes 29:14, 29:20). */
function PromptCard({ label, prompt }) {
	return (
		<View className="w-full gap-2 overflow-hidden rounded-lg bg-surface-muted px-4 py-4">
			<Eyebrow>{label}</Eyebrow>
			<Text className="w-full font-inter-medium text-callout text-ink">
				{prompt}
			</Text>
		</View>
	);
}

/** M5 Delete confirm (node 29:54). */
function DeleteSheet({ visible, onConfirm, onCancel, deleting, error }) {
	return (
		<Sheet visible={visible} onClose={onCancel}>
			<Text className="w-full font-inter-bold text-title-sm text-ink">
				Delete this entry?
			</Text>

			<View className="h-3" />

			<Text className="w-full font-inter text-callout text-ink-muted">
				It&rsquo;ll be removed from your journal. Your mood check-in stays. This
				can&rsquo;t be undone.
			</Text>

			<View className="h-5" />

			{error ? (
				<>
					<Text accessibilityRole="alert" className="w-full font-inter-semibold text-footnote text-danger">
						{error}
					</Text>
					<View className="h-3" />
				</>
			) : null}

			<Button
				label="Delete entry"
				tone="danger"
				busy={deleting}
				busyLabel="Deleting…"
				onPress={onConfirm}
			/>

			<View className="h-3" />

			<Button label="Cancel" tone="secondary" onPress={onCancel} />
		</Sheet>
	);
}

/**
 * Entry detail — "M3 Entry detail" (node 29:2), with M5's delete sheet.
 *
 * Edit has no frame: it turns each answer into a text field in place, keeping
 * the questions as they were asked. Cancel drops the changes — that's what
 * people expect from Cancel, so it doesn't ask.
 *
 * A saved entry has one question and its answer, plus the AI follow-up
 * question if one was asked; an unanswered follow-up can be answered here
 * with Edit.
 */
function EntryScreen() {
	const padding = useScreenPadding({ bottom: 16, bottomGap: 8 });
	const router = useRouter();
	const { id } = useLocalSearchParams();
	const entries = useJournal();
	const { loaded, error: loadError } = useJournalStatus();

	const [confirming, setConfirming] = useState(false);
	const [leaving, setLeaving] = useState(false);
	// Draft answers while editing; null when not editing.
	const [draft, setDraft] = useState(null);
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState(null);


	const entry = entries.find((e) => e.id === id);

	function back() {
		if (router.canGoBack()) router.back();
		else router.replace('/journal');
	}

	// Mid-delete the entry vanishes before navigation finishes; render nothing
	// rather than bouncing through the not-found redirect.
	if (!entry && !loaded && !leaving) {
		return (
			<View style={padding} className="flex-1 bg-canvas px-5">
				<TextButton label="Back" onPress={back} />
				<Text accessibilityRole="alert" className="font-inter text-body text-ink">
					{loadError ?? 'Loading your journal…'}
				</Text>
				{loadError ? <TextButton label="Try again" onPress={refreshData} /> : null}
			</View>
		);
	}
	if (!entry) return leaving ? null : <Redirect href="/journal" />;

	const editing = draft !== null;
	// The entry's own text can't be emptied (delete it instead); a follow-up
	// answer can.
	const canSaveEdit = editing && draft[0].trim().length > 0 && !busy;

	async function handleDelete() {
		if (busy) return;
		setBusy(true);
		setError(null);
		try {
			// The mood check-in stays; only the entry pointed at it.
			await remove(entry.id);
			setLeaving(true);
			setConfirming(false);
			back();
		} catch (err) {
			setError(err?.message ?? "Couldn't delete it. Try again.");
		} finally {
			setBusy(false);
		}
	}

	async function saveEdit() {
		if (!canSaveEdit) return;
		setBusy(true);
		setError(null);
		try {
			await update(
				entry.id,
				draft.map((t) => t.trim()),
			);
			setDraft(null);
		} catch (err) {
			setError(err?.message ?? "Couldn't save your changes. Try again.");
		} finally {
			setBusy(false);
		}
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
					{editing ? (
						<>
							<TextButton
								label="Cancel"
								onPress={() => {
									setDraft(null);
									setError(null);
								}}
							/>
							<TextButton
								label={busy ? 'Saving…' : 'Save'}
								variant="navStrong"
								disabled={!canSaveEdit}
								onPress={saveEdit}
							/>
						</>
					) : (
						<>
							<TextButton label="Back" onPress={back} />
							<TextButton label="Edit" onPress={() => setDraft(entry.parts.map((p) => p.text))} />
						</>
					)}
				</View>

				<ScrollView
					className="flex-1"
					keyboardShouldPersistTaps="handled"
					keyboardDismissMode="interactive"
					showsVerticalScrollIndicator={false}
					contentContainerStyle={{ flexGrow: 1, paddingHorizontal: GUTTER, paddingTop: 24 }}
				>
					<View className="w-full flex-row items-center gap-3">
						{entry.mood ? (
							<MoodMark mood={entry.mood} size={14} />
						) : (
							<View className="size-3.5 rounded-full border-2 border-dashed border-ink-faint" />
						)}
						<Text accessibilityRole="header" className="font-inter-semibold text-body-lg text-ink">
							{entry.mood ?? kindLabel(entry.kind)}
						</Text>
					</View>

					<View className="h-2" />

					<Text className="w-full font-inter text-subhead text-ink-faint">
						{dayLabel(entry.createdAt)}, {timeLabel(entry.createdAt)}
						{bmtDay(entry.createdAt) ? ' · Day ' + bmtDay(entry.createdAt) + ' of BMT' : ''}
					</Text>

					<View className="h-6" />

					<View className="w-full gap-5">
						{entry.parts.map((part, i) => (
							<View key={i} className="w-full gap-4">
								{part.prompt ? (
									<PromptCard
										label={part.followUp || i > 0 ? 'FOLLOW-UP' : 'YOU WERE ASKED'}
										prompt={part.prompt}
									/>
								) : null}
								{editing ? (
									<View className="w-full overflow-hidden rounded-lg border-2 border-accent bg-white px-4 py-4">
										<TextInput
											value={draft[i]}
											editable={!busy}
											maxLength={part.followUp ? 2000 : 10000}
											onChangeText={(value) =>
												setDraft((prev) => prev.map((t, j) => (j === i ? value : t)))
											}
											accessibilityLabel={part.prompt ?? 'Your entry'}
											placeholder={part.followUp ? 'Type an answer, or leave it empty.' : 'Type here.'}
											placeholderTextColor={INK_FAINT}
											multiline
											autoFocus={i === 0}
											textAlignVertical="top"
											className="min-h-24 w-full p-0 font-inter text-body text-ink"
										/>
									</View>
								) : part.text ? (
									<Text className="w-full font-inter text-body text-ink">
										{part.text}
									</Text>
								) : (
									<Text className="w-full font-inter text-subhead text-ink-faint">
										Not answered. Tap Edit to answer it.
									</Text>
								)}
							</View>
						))}
					</View>

					{error && !confirming ? (
						<>
							<View className="h-4" />
							<Text accessibilityRole="alert" className="w-full font-inter-semibold text-footnote text-danger">
								{error}
							</Text>
						</>
					) : null}

					<View className="min-h-6 flex-1" />

					<View className="w-full gap-1 overflow-hidden rounded-lg bg-calm-surface px-4 py-4">
						<Text className="w-full font-inter-semibold text-footnote text-calm-strong">
							{entry.local ? 'Temporary entry' : 'Private journal'}
						</Text>
						<Text className="w-full font-inter text-footnote text-ink-muted">
							{entry.local ? TEMPORARY_NOTICE : 'Your commanders and section mates cannot see this entry.'}
						</Text>
					</View>

					{editing ? null : (
						<>
							<View className="h-3" />

							<Button
								label="Delete this entry"
								tone="dangerOutline"
								onPress={() => setConfirming(true)}
							/>
						</>
					)}
				</ScrollView>
			</View>

			<DeleteSheet
				visible={confirming}
				onConfirm={handleDelete}
				onCancel={() => {
					setConfirming(false);
					setError(null);
				}}
				deleting={busy}
				error={error}
			/>
		</KeyboardAvoidingView>
	);
}

export default withJournalSession(EntryScreen);
