import Sheet from '@/components/Sheet';
import Field from '@/components/auth/Field';
import { OptionGroup, OptionRow } from '@/components/onboarding/Options';
import Button from '@/components/ui/Button';
import ListRow from '@/components/ui/ListRow';
import { COPING, REACH_OUT, REMINDER_PROBLEMS } from '@/data/onboarding';
import { saveSettings } from '@/data/profile-store';
import { refreshSupport, resetSupport } from '@/data/support-store';
import { applyReminder } from '@/lib/profile-reminder';
import { useState } from 'react';
import { Text, View } from 'react-native';

const DISCLOSURE = [
	{ id: 'anonymous', label: 'Anonymous options only' },
	{ id: 'phone', label: 'Anonymous or phone number visible' },
	{ id: 'any', label: 'All options, including in person' },
];

function Label({ children }) {
	return <Text className="font-inter-semibold text-subhead text-ink">{children}</Text>;
}

function EditPreferences({ profile, onClose, onSaved }) {
	const [changes, setChanges] = useState({});
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState(null);
	const draft = { ...profile, ...changes };
	const { copingPreferences: choices } = draft;

	function edit(name, value) {
		if (busy) return;
		setError(null);
		setChanges((prev) => ({ ...prev, [name]: value }));
	}

	function toggle(id) {
		edit('copingPreferences', choices.includes(id) ? choices.filter((c) => c !== id) : [...choices, id]);
	}

	async function save() {
		if (busy) return;
		const patch = { ...changes };
		if ('displayName' in patch) patch.displayName = patch.displayName.trim() || null;
		if ('checkinTime' in patch) {
			patch.checkinTime = patch.checkinTime.trim() || null;
			if (patch.checkinTime && !/^([01]\d|2[0-3]):[0-5]\d$/.test(patch.checkinTime)) {
				setError('Use a 24-hour time like 07:30, or clear the time to turn reminders off.');
				return;
			}
		}
		setError(null);
		setBusy(true);
		try {
			const saved = await saveSettings(patch);
			if ('disclosurePreference' in patch) {
				// Discard a list still being fetched for the previous disclosure choice.
				resetSupport();
				refreshSupport();
			}
			const status = 'checkinTime' in patch ? await applyReminder(saved.checkinTime) : null;
			onSaved(REMINDER_PROBLEMS[status]);
		} catch (problem) {
			setError(problem.message || "Couldn't save your preferences. Try again.");
			setBusy(false);
		}
	}

	return (
		<Sheet visible onClose={onClose} dismissable={!busy}>
			<View className="w-full gap-4">
				<Text className="font-inter-bold text-title-sm text-ink">Your preferences</Text>
				<Field
					label="Display name"
					placeholder="Optional"
					value={draft.displayName ?? ''}
					onChangeText={(value) => edit('displayName', value)}
					maxLength={80}
					editable={!busy}
				/>
				<Field
					label="Daily reminder on this device"
					placeholder="HH:mm or blank to turn off"
					value={draft.checkinTime ?? ''}
					onChangeText={(value) => edit('checkinTime', value)}
					editable={!busy}
				/>
				<Text className="font-inter text-footnote text-ink-muted">
					The time is saved to your account. Edit it here to schedule a reminder on this
					device. Notifications need permission.
				</Text>
				<Label>What would help you cope?</Label>
				<OptionGroup multiple>
					{COPING.map(({ id, label }) => (
						<OptionRow
							key={id}
							role="checkbox"
							label={label}
							selected={choices.includes(id)}
							onPress={() => toggle(id)}
						/>
					))}
				</OptionGroup>
				<Label>How would you like to find support?</Label>
				<Text className="font-inter text-footnote text-ink-muted">
					Steady saves your choice. Automatic prompts aren&rsquo;t available yet.
				</Text>
				<OptionGroup>
					{REACH_OUT.map(({ id, title }) => (
						<OptionRow
							key={id}
							label={title}
							selected={draft.supportPreference === id}
							onPress={() => edit('supportPreference', id)}
						/>
					))}
				</OptionGroup>
				<Label>Which services should Support show?</Label>
				<Text className="font-inter text-footnote text-ink-muted">
					This filters online suggestions. Urgent services are always available. Check what
					each service reveals before using it.
				</Text>
				<OptionGroup>
					{DISCLOSURE.map(({ id, label }) => (
						<OptionRow
							key={id}
							label={label}
							selected={draft.disclosurePreference === id}
							onPress={() => edit('disclosurePreference', id)}
						/>
					))}
				</OptionGroup>
				{error ? (
					<Text accessibilityRole="alert" className="font-inter-semibold text-footnote text-danger">
						{error}
					</Text>
				) : null}
				<Button
					label="Save preferences"
					disabled={!Object.keys(changes).length}
					busy={busy}
					busyLabel="Saving…"
					onPress={save}
				/>
				<Button label="Cancel" tone="secondary" onPress={onClose} disabled={busy} />
			</View>
		</Sheet>
	);
}

export default function Preferences({ profile, disabled }) {
	const [editing, setEditing] = useState(false);
	const [notice, setNotice] = useState(null);

	return (
		<>
			<ListRow
				label="Edit preferences"
				detail="Display name, reminder, coping and support"
				disabled={disabled}
				onPress={() => { setNotice(null); setEditing(true); }}
			/>
			{notice ? (
				<Text accessibilityLiveRegion="polite" className="font-inter text-footnote text-ink">
					{notice}
				</Text>
			) : null}
			{editing ? (
				<EditPreferences
					profile={profile}
					onClose={() => setEditing(false)}
					onSaved={(warning) => {
						setEditing(false);
						setNotice(warning ? `Preferences saved. ${warning}` : 'Preferences saved.');
					}}
				/>
			) : null}
		</>
	);
}
