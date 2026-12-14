import { isDemoUser } from '@/constants/demo';
import { resetDismissals } from '@/data/milestones';
import { refreshProfile, startProfile } from '@/data/profile-store';
import { resetPlatoon } from '@/data/platoon-store';
import { refreshData, startSession } from '@/data/session';
import { resetSupport } from '@/data/support-store';
import { useAuth, useUser } from '@clerk/expo';
import { useEffect, useLayoutEffect } from 'react';
import { AppState } from 'react-native';

/**
 * Renders nothing. Tells data/session.js who is signed in, so check-ins and
 * the journal load from the backend (or stay in memory for the demo account
 * and accounts not in a company yet), and reloads them when the app comes
 * back to the front.
 */
export default function DataSync() {
	const { isLoaded, user } = useUser();
	const { isLoaded: authLoaded, userId, sessionId } = useAuth();
	const ready = authLoaded && isLoaded && (user?.id ?? null) === (userId ?? null);
	const demo = isDemoUser(user);

	// Clear personalized rows before painting another account on this device.
	useLayoutEffect(() => {
		if (!ready) return;
		if (startSession({ userId, sessionId, demo })) {
			resetPlatoon();
			resetSupport();
			resetDismissals();
			startProfile({ userId, demo });
		}
	}, [ready, userId, sessionId, demo]);

	useEffect(() => {
		const sub = AppState.addEventListener('change', (next) => {
			if (next === 'active') {
				refreshProfile();
				refreshData();
			}
		});
		return () => sub.remove();
	}, []);

	return null;
}
