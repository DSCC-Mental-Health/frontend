import ResourceState from '@/components/ResourceState';
import TextButton from '@/components/ui/TextButton';
import useScreenPadding from '@/components/ui/useScreenPadding';
import { useTool } from '@/data/tool-store';
import { useAuth } from '@clerk/expo';
import { Redirect, useRouter } from 'expo-router';
import { View } from 'react-native';

/** Only mount a player (and start the session clock) once the steps exist. */
export default function ToolLoader({ slug, player: Player }) {
	const { isLoaded, isSignedIn, sessionId } = useAuth();
	const router = useRouter();
	const padding = useScreenPadding();
	const resource = useTool(slug);
	if (!isLoaded) return null;
	if (!isSignedIn) return <Redirect href="/login" />;
	if (resource.data) {
		return <Player key={`${sessionId}/${slug}`} tool={resource.data} demo={resource.demo} />;
	}
	return (
		<View className="flex-1 gap-5 bg-canvas px-5" style={padding}>
			<TextButton label="Close" onPress={() => router.canGoBack() ? router.back() : router.replace('/tools')} />
			<ResourceState resource={resource} label="this technique" />
		</View>
	);
}
