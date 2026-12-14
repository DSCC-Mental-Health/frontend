import { useState } from 'react';

/** Each entry needs its own choice. A previous entry cannot grant consent. */
export function useFollowUpChoice() {
	return useState(false);
}
