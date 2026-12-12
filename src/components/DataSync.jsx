import { isDemoUser } from '@/constants/demo';
import { refreshData, startSession } from '@/data/session';
import { useUser } from '@clerk/expo';
import { useEffect } from 'react';
import { AppState } from 'react-native';

/**
 * Renders nothing. Tells data/session.js who is signed in, so check-ins and
 * the journal load from the backend (or stay in memory for the demo account
 * and accounts not in a company yet), and reloads them when the app comes
 * back to the front.
 */
export default function DataSync() {
	const { isLoaded, user } = useUser();
	const userId = user?.id ?? null;
	const demo = isDemoUser(user);

	useEffect(() => {
		if (!isLoaded) return;
		startSession({ userId, demo });
	}, [isLoaded, userId, demo]);

	useEffect(() => {
		const sub = AppState.addEventListener('change', (next) => {
			if (next === 'active') refreshData();
		});
		return () => sub.remove();
	}, []);

	return null;
}
