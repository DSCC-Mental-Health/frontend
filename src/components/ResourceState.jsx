import TextButton from '@/components/ui/TextButton';
import { useRouter } from 'expo-router';
import { Text, View } from 'react-native';

export default function ResourceState({ resource, label, empty }) {
	const router = useRouter();
	const { join, error, retry, loading } = resource;
	const message = join
		? `Join your platoon to see ${label}.`
		: error || (loading ? `Loading ${label}…` : empty);
	if (!message) return null;
	return (
		<View className="w-full gap-3 rounded-lg border border-hairline bg-white p-4">
			<Text accessibilityLiveRegion="polite" className="font-inter text-subhead text-ink-muted">
				{message}
			</Text>
			{join ? (
				<TextButton label="Join your platoon" variant="linkStrong" onPress={() => router.push('/join')} />
			) : error && retry ? (
				<TextButton label="Try again" variant="linkStrong" onPress={retry} />
			) : null}
		</View>
	);
}
