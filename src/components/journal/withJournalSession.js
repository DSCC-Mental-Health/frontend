import { useOwnsSession } from '@/data/session';
import { useAuth, useUser } from '@clerk/expo';
import { Redirect } from 'expo-router';
import { createElement } from 'react';

// Mount no journal content or draft until Clerk and DataSync agree. The key
// also discards draft state on a direct switch between two ready accounts.
export function withJournalSession(Screen) {
	return function JournalSession() {
		const { isLoaded, isSignedIn, userId, sessionId } = useAuth();
		const { isLoaded: userLoaded, user } = useUser();
		const ownsStores = useOwnsSession(sessionId, userId);
		if (!isLoaded) return null;
		if (!isSignedIn) return createElement(Redirect, { href: '/login' });
		if (!userLoaded || user?.id !== userId || !ownsStores) return null;
		return createElement(Screen, { key: sessionId + '/' + userId });
	};
}
