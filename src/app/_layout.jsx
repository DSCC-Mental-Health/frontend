import '@/global.css';
// First, so errors from everything below are reported.
import { Sentry } from '@/lib/sentry';

import UrgentHelpScreen from './urgent-help';
import DataSync from '@/components/DataSync';
import { ClerkProvider, useAuth } from '@clerk/expo';
import { tokenCache } from '@clerk/expo/token-cache';

// Imported per weight, not from the package barrel: the barrel `require`s all 18
// Inter faces, and Metro cannot tree-shake asset requires (~6MB vs ~1MB bundled).
import { Inter_400Regular } from '@expo-google-fonts/inter/400Regular';
import { Inter_500Medium } from '@expo-google-fonts/inter/500Medium';
import { Inter_600SemiBold } from '@expo-google-fonts/inter/600SemiBold';
import { Inter_700Bold } from '@expo-google-fonts/inter/700Bold';
import { useFonts } from 'expo-font';
import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';

// Discard mounted drafts and navigation state when the signed-in session changes.
function SessionStack() {
	const { sessionId } = useAuth();
	return (
		<Stack key={sessionId ?? 'signed-out'} screenOptions={{ headerShown: false }}>
			<Stack.Screen name="check-in" options={{ presentation: 'modal' }} />
			<Stack.Screen name="write" options={{ presentation: 'modal' }} />
			<Stack.Screen name="reflect/[id]" options={{ presentation: 'modal' }} />
			<Stack.Screen name="expect/[id]" options={{ presentation: 'modal' }} />
			<Stack.Screen
				name="breathe"
				options={{ presentation: 'fullScreenModal' }}
			/>
			<Stack.Screen
				name="grounding"
				options={{ presentation: 'fullScreenModal' }}
			/>
		</Stack>
	);
}

function RootLayout() {
	const [fontsLoaded, fontError] = useFonts({
		Inter_400Regular,
		Inter_500Medium,
		Inter_600SemiBold,
		Inter_700Bold,
	});

	useEffect(() => {
		if (fontsLoaded || fontError) {
			SplashScreen.hideAsync().catch(() => {});
		}
	}, [fontsLoaded, fontError]);

	if (!fontsLoaded && !fontError) {
		return null;
	}

	// Keep the bundled urgent contacts available even if a build lacks Clerk.
	if (!process.env.EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY) {
		return (
			<SafeAreaProvider>
				<UrgentHelpScreen standalone />
			</SafeAreaProvider>
		);
	}

	return (
		<ClerkProvider
			publishableKey={process.env.EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY}
			tokenCache={tokenCache}
		>
			<DataSync />
			<SafeAreaProvider>
				<SessionStack />
				{/* Onboarding sits on a light warm background in both system themes. */}
				<StatusBar style="dark" />
			</SafeAreaProvider>
		</ClerkProvider>
	);
}

export default Sentry.wrap(RootLayout);
