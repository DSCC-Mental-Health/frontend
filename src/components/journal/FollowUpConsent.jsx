import { CALM } from '@/constants/colors';
import { Switch, Text, View } from 'react-native';

/**
 * "Ask me a follow-up question" switch, shown under the answer on the
 * check-in and free-write screens. Turning it on is this entry's consent for
 * its text to go to the AI model; off by default.
 */
export default function FollowUpConsent({ value, onChange, disabled = false }) {
	return (
		<View className="w-full gap-1 overflow-hidden rounded-lg border border-hairline bg-white px-4 py-3">
			<View className="w-full flex-row items-center justify-between gap-3">
				<Text className="flex-1 font-inter-semibold text-callout text-ink">
					Ask me a follow-up question
				</Text>
				<Switch
					accessibilityLabel="Ask me a follow-up question"
					accessibilityHint="Sends this entry to an AI model to write one question"
					value={value}
					disabled={disabled}
					onValueChange={onChange}
					trackColor={{ true: CALM }}
				/>
			</View>
			<Text className="w-full font-inter text-footnote text-ink-muted">
				If you turn this on, Claude receives this entry after you save and writes one
				question about it. You can skip it. Your unit never sees either.
			</Text>
		</View>
	);
}
