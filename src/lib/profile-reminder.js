import { cancelDailyReminder, scheduleDailyReminder } from '@/lib/reminders';

/** A saved preference and permission to display a reminder on this device are separate. */
export async function applyReminder(time) {
	if (!time) {
		await cancelDailyReminder();
		return null;
	}
	const [hour, minute] = time.split(':').map(Number);
	return scheduleDailyReminder({ hour, minute });
}
