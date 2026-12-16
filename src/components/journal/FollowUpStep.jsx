import AnswerBox from '@/components/ui/AnswerBox';
import Button from '@/components/ui/Button';
import Eyebrow from '@/components/ui/Eyebrow';
import { answerFollowUp, requestFollowUp } from '@/data/journal-store';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, ScrollView, Text, View } from 'react-native';

const ANSWER_MAX = 2000; // the backend's follow-up answer limit

const NOTES = {
	limit: "You've used today's AI questions. Your entry is saved; try again tomorrow.",
	unavailable: "Couldn't think of a question this time. Your entry is saved.",
};

/**
 * Shown right after saving an entry with the follow-up switch on: asks the
 * backend for one AI question about it, then lets them answer or skip. The
 * entry is already saved, so nothing here can lose it.
 *
 * `onDone()` is called when they're finished (answered, skipped, or there was
 * no question). `entry` is the saved entry (its first part is shown as
 * "YOU WROTE").
 */
export default function FollowUpStep({ entry, onDone, header = null }) {
	const [phase, setPhase] = useState('loading'); // loading | asking | saving | note
	const [question, setQuestion] = useState(null);
	const [note, setNote] = useState(null);
	const [answer, setAnswer] = useState('');
	const [error, setError] = useState(null);
	const done = useRef(onDone);
	useEffect(() => {
		done.current = onDone;
	}, [onDone]);

	useEffect(() => {
		let live = true;
		requestFollowUp(entry.id).then((result) => {
			if (!live) return;
			if (result.question) {
				setQuestion(result.question);
				setPhase('asking');
			} else if (result.reason === 'consent') {
				// Consent was turned off meanwhile: nothing to say.
				done.current();
			} else {
				setNote(NOTES[result.reason] ?? NOTES.unavailable);
				setPhase('note');
			}
		});
		return () => {
			live = false;
		};
	}, [entry.id]);

	async function save() {
		if (!answer.trim()) return onDone();
		setPhase('saving');
		setError(null);
		try {
			await answerFollowUp(entry.id, answer.trim());
			onDone();
		} catch (err) {
			setError(err?.message ?? "Couldn't save that. Try again.");
			setPhase('asking');
		}
	}

	return (
		<View className="flex-1">
			<ScrollView
				className="flex-1"
				keyboardShouldPersistTaps="handled"
				keyboardDismissMode="interactive"
				showsVerticalScrollIndicator={false}
				contentContainerStyle={{ flexGrow: 1 }}
			>
				{header}

				<View className="w-full gap-2 overflow-hidden rounded-md bg-surface-muted px-4 py-3">
					<Eyebrow>YOU WROTE</Eyebrow>
					<Text numberOfLines={6} className="w-full font-inter text-subhead text-ink-muted">
						{entry.parts[0]?.text || '—'}
					</Text>
				</View>

				<View className="h-5" />

				{phase === 'loading' ? (
					<View
						accessible
						accessibilityLabel="Thinking of a follow-up question"
						className="w-full flex-row items-center gap-3 overflow-hidden rounded-lg border border-hairline bg-white px-5 py-4"
					>
						<ActivityIndicator />
						<Text className="flex-1 font-inter text-callout text-ink-muted">
							Thinking of a question&hellip;
						</Text>
					</View>
				) : null}

				{phase === 'note' ? (
					<View className="w-full overflow-hidden rounded-lg bg-calm-surface px-5 py-4">
						<Text accessibilityRole="alert" className="w-full font-inter text-callout text-ink">
							{note}
						</Text>
					</View>
				) : null}

				{phase === 'asking' || phase === 'saving' ? (
					<>
						<View className="w-full gap-3 overflow-hidden rounded-lg border border-hairline bg-white px-5 py-4">
							<Eyebrow>FOLLOW-UP</Eyebrow>
							<Text className="w-full font-inter-semibold text-headline text-ink">{question}</Text>
						</View>
						<View className="h-4" />
						<AnswerBox
							value={answer}
							onChangeText={setAnswer}
							accessibilityLabel={question}
							placeholder="Type here, or skip this one."
							maxLength={ANSWER_MAX}
						/>
						{error ? (
							<>
								<View className="h-2" />
								<Text
									accessibilityRole="alert"
									className="w-full font-inter-semibold text-footnote text-danger"
								>
									{error}
								</Text>
							</>
						) : null}
					</>
				) : null}

				<View className="min-h-4 flex-1" />
			</ScrollView>

			<Text className="w-full text-center font-inter text-footnote text-ink-muted">
				Written by AI from your entry. Only you can read it.
			</Text>

			<View className="h-3" />

			{phase === 'asking' || phase === 'saving' ? (
				<>
					<Button
						label={phase === 'saving' ? 'Saving…' : 'Save answer'}
						disabled={!answer.trim() || phase === 'saving'}
						onPress={save}
					/>
					<View className="h-3" />
					<Button
						label="Skip"
						tone="secondary"
						disabled={phase === 'saving'}
						onPress={() => onDone()}
					/>
				</>
			) : (
				<Button
					label={phase === 'loading' ? 'Skip' : 'Done'}
					tone={phase === 'loading' ? 'secondary' : undefined}
					onPress={() => onDone()}
				/>
			)}
		</View>
	);
}
