import { saveSettings, useProfile } from '@/data/profile-store';
import { useState } from 'react';

/** Consent belongs to the server profile. Never use old Clerk metadata to opt someone in. */
export function useAiSummaries() {
	const { profile, saving } = useProfile();
	const [error, setError] = useState(null);

	async function set(value) {
		// Someone who has left a company can still withdraw consent.
		if (!profile || profile.isDemo || saving || (value && profile.role !== 'recruit')) return;
		setError(null);
		try {
			await saveSettings({ aiSummaries: value });
		} catch (problem) {
			setError(problem?.message ?? "Couldn't save that. Check your connection and try again.");
		}
	}

	return { enabled: profile?.aiSummaries === true, set, saving, error };
}
