import { useUser } from '@clerk/expo';
import { useState } from 'react';

/**
 * Whether to ask for an AI follow-up question after saving an entry.
 *
 * Consent is per entry (the backend's `aiFollowUpConsent`): the switch on the
 * check-in and free-write screens sets it for the entry being written. This
 * only remembers the last choice on the Clerk user, so the switch starts
 * where they left it. Off until they turn it on.
 */
export function useFollowUpChoice() {
	const { user } = useUser();
	const stored = user?.unsafeMetadata?.aiFollowUps === true;
	const [value, setValue] = useState(stored);

	function set(next) {
		setValue(next);
		if (!user || next === stored) return;
		// Deep-merges, so onboarding answers and other flags are left alone.
		// Best effort: if it fails, this entry still uses `next`.
		user.updateMetadata({ unsafeMetadata: { aiFollowUps: next } }).catch(() => {});
	}

	return [value, set];
}
