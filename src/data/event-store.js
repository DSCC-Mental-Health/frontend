import { useCallback, useEffect, useState } from 'react';
import { AppState } from 'react-native';
import { DAY_MS, dayKey, startOfDay } from './dates';
import { scheduleFromApi } from './milestones';
import { useProfile } from './profile-store';
import { useRecruitResource } from './recruit-resource';

// A phone can stay on the same tab overnight. Switch the upcoming window
// at Singapore midnight, including when a suspended app wakes the next day.
export function useEvents(upcoming = false) {
	const { profile } = useProfile();
	const company = profile?.company;
	const [day, setDay] = useState(() => dayKey(new Date()));
	useEffect(() => {
		const refresh = () => setDay(dayKey(new Date()));
		const now = new Date();
		const tomorrow = startOfDay(now).getTime() + DAY_MS;
		const id = setTimeout(refresh, tomorrow - now.getTime() + 100);
		const sub = AppState.addEventListener('change', (state) => {
			if (state === 'active') refresh();
		});
		return () => {
			clearTimeout(id);
			sub.remove();
		};
	}, [day]);

	const decode = useCallback((reply) => scheduleFromApi(reply, company?.id), [company?.id]);
	return useRecruitResource(upcoming ? '/api/events/upcoming' : '/api/events', decode, {
		scope: [day, company?.startDate],
		demo: [],
	});
}
