import ToolLoader from '@/components/tools/ToolLoader';
import AnswerBox from '@/components/ui/AnswerBox';
import Button from '@/components/ui/Button';
import TextButton from '@/components/ui/TextButton';
import useScreenPadding from '@/components/ui/useScreenPadding';
import { useToolSession } from '@/data/tool-store';
import { keepAwake, releaseAwake } from '@/lib/device';
import { Redirect, useLocalSearchParams } from 'expo-router';
import { useEffect, useReducer, useState } from 'react';
import { ScrollView, Text, View } from 'react-native';

export default function GuidedToolScreen() {
	const { slug } = useLocalSearchParams();
	if (slug !== 'body-scan' && slug !== 'worry-list') return <Redirect href="/tools" />;
	return <ToolLoader slug={slug} player={GuidedTool} />;
}

function advance({ index, left }, steps) {
	if (left > 1) return { index, left: left - 1 };
	return { index: index + 1, left: steps[index + 1]?.seconds };
}

function GuidedTool({ tool, demo }) {
	const padding = useScreenPadding({ bottom: 40, bottomGap: 16 });
	const { steps } = tool;
	const timed = tool.id === 'body-scan';
	const [{ index, left }, tick] = useReducer(advance, { index: 0, left: steps[0].seconds });
	const [running, setRunning] = useState(true);
	const [writing, setWriting] = useState('');
	const step = steps[index];
	const done = !step;
	const session = useToolSession(tool.slug, demo, done, running);

	useEffect(() => {
		if (!timed || !running || done) return;
		keepAwake('body-scan');
		const timer = setInterval(() => tick(steps), 1000);
		return () => {
			clearInterval(timer);
			releaseAwake('body-scan');
		};
	}, [timed, running, done, steps]);

	function close() {
		setRunning(false);
		session.close();
	}

	return (
		<ScrollView
			className="flex-1 bg-canvas"
			contentContainerStyle={{ flexGrow: 1, paddingHorizontal: 20, ...padding }}
			keyboardShouldPersistTaps="handled"
		>
			<View className="flex-row items-center justify-between">
				<TextButton label="Close" onPress={close} disabled={session.saving} />
				<Text className="font-inter-medium text-callout text-ink-muted">{tool.name}</Text>
			</View>
			<View className="flex-1 justify-center gap-4 py-8">
				{step ? (
					<Text className="font-inter-medium text-subhead text-calm-strong">
						Step {index + 1} of {steps.length}
					</Text>
				) : null}
				<Text accessibilityRole="header" accessibilityLiveRegion="polite" className="font-inter-bold text-large-title text-ink">
					{step?.label ?? 'Done.'}
				</Text>
				{step ? <Text className="font-inter text-body-lg text-ink-muted">{step.cue}</Text> : null}
				{step && timed ? (
					<Text className="font-inter-bold text-large-title text-calm-strong">{left}s</Text>
				) : null}
				{step && !timed ? (
					<>
						<AnswerBox value={writing} onChangeText={setWriting} placeholder="Write here if you like"
							accessibilityLabel={step.label} maxLength={2000} />
						<Text className="font-inter text-footnote text-ink-muted">
							Your notes stay here only during this exercise. They disappear when you leave.
						</Text>
					</>
				) : null}
			</View>
			<Text accessibilityLiveRegion="polite" className="mb-4 font-inter text-footnote text-ink-muted">
				{session.status}
			</Text>
			{done || session.error ? (
				<Button label="Close" tone="calm" onPress={close} busy={session.saving} busyLabel="Saving…" />
			) : timed ? (
				<Button label={running ? 'Pause' : 'Resume'} tone="calm"
					onPress={() => setRunning((active) => !active)} disabled={session.saving} />
			) : (
				<Button label={index === steps.length - 1 ? 'Finish' : 'Next'} tone="calm"
					onPress={() => tick(steps)} disabled={session.saving} />
			)}
		</ScrollView>
	);
}
