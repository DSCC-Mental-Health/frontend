import { saveSettings, useProfile } from '@/data/profile-store';
import { useState } from 'react';

/** Consent belongs to the server profile. Never use old Clerk metadata to opt someone in. */
export function useAiSummaries() {
	const { profile, saving } = useProfile();
	const [error, setError] = useState(null);

	async function set(value) {
		// Anyone signed in can change it, as on main. Summaries are only written for recruits.
		// Say why instead of letting the switch snap back with no explanation.
		if (saving) return;
		if (!profile) return setError('Your settings are still loading. Try again in a moment.');
		if (profile.isDemo) return setError('The demo account can’t change this. Log in with your own account.');
		setError(null);
		try {
			await saveSettings({ aiSummaries: value });
		} catch (problem) {
			setError(problem?.message ?? "Couldn't save that. Check your connection and try again.");
		}
	}

	return { enabled: profile?.aiSummaries === true, set, saving, error };
}
