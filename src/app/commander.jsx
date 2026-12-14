import BackButton from '@/components/ui/BackButton';
import Button from '@/components/ui/Button';
import ChoiceChip, { ChoiceGroup } from '@/components/ui/ChoiceChip';
import useScreenPadding from '@/components/ui/useScreenPadding';
import { GUTTER } from '@/constants/layout';
import { useCommander } from '@/data/commander-store';
import { useProfile, refreshProfile } from '@/data/profile-store';
import { useAuth } from '@clerk/expo';
import { Redirect } from 'expo-router';
import { useState } from 'react';
import { ScrollView, Text, TextInput, View } from 'react-native';

function Caption({ children }) {
	return <Text className="font-inter text-callout text-ink-muted">{children}</Text>;
}

function Field({ label, value, onChange, fixed = false, date = false }) {
	return (
		<View className="flex-1 gap-2">
			<Caption>{label}</Caption>
			<TextInput
				accessibilityLabel={label}
				editable={!fixed}
				value={value}
				onChangeText={onChange}
				maxLength={date ? 10 : 2}
				keyboardType={date ? 'default' : 'number-pad'}
				placeholder={date ? 'YYYY-MM-DD' : '1–20'}
				className="rounded-md border border-hairline bg-white px-3 py-3 font-inter text-body text-ink"
			/>
		</View>
	);
}

function Confirm({ label, onConfirm, busy }) {
	const [asking, setAsking] = useState(false);
	if (!asking) return <Button tone="dangerOutline" label={label} onPress={() => setAsking(true)} disabled={busy} />;
	return (
		<View className="gap-2">
			<Caption>{label}? You cannot undo this action here.</Caption>
			<Button tone="danger" label="Confirm" onPress={onConfirm} busy={busy} />
			<Button tone="secondary" label="Cancel" onPress={() => setAsking(false)} disabled={busy} />
		</View>
	);
}

function Schedule({ store }) {
	const { events, highkeys, saving, unit, save } = store;
	const [selection, setSelection] = useState(null);
	const [week, setWeek] = useState('');
	const [date, setDate] = useState('');
	const available = highkeys.filter((h) => !events.some((e) => e.highkeyId === h.highkeyId));
	function select(event, editing) {
		setSelection({ ...event, editing });
		setWeek(String(event.weekNumber ?? ''));
		setDate(event.scheduledDate ?? '');
	}
	function submit() {
		const { highkeyId, editing } = selection;
		const fields = { weekNumber: week ? Number(week) : null, scheduledDate: date.trim() || null };
		if (editing) return save(`highkeys/${highkeyId}`, 'PATCH', fields);
		return save('highkeys', 'POST', { ...fields, highkeyId });
	}
	return (
		<>
			{!events.length && <Caption>No milestones have been scheduled.</Caption>}
			{events.map((event) => (
				<View key={event.highkeyId} className="gap-2 rounded-lg border border-hairline bg-white p-4">
					<Text className="font-inter-semibold text-body text-ink">{event.name}</Text>
					<Caption>{event.scheduledDate ?? 'Date pending'} · {event.weekNumber ? 'Week ' + event.weekNumber : 'Week pending'}</Caption>
					{unit.canEditHighkeys && (
						<>
							<Button label="Edit" tone="secondary" disabled={saving} onPress={() => select(event, true)} />
							<Confirm label="Remove milestone" busy={saving} onConfirm={() => save(`highkeys/${event.highkeyId}`, 'DELETE')} />
						</>
					)}
				</View>
			))}
			{unit.canEditHighkeys && available.length > 0 && (
				<>
					<Caption>Add a milestone</Caption>
					<ChoiceGroup>
						{available.map((h) => (
							<ChoiceChip key={h.highkeyId} label={h.name}
								selected={selection?.highkeyId === h.highkeyId} onPress={() => select(h, false)} />
						))}
					</ChoiceGroup>
				</>
			)}
			{selection && (
				<View className="gap-3 rounded-lg bg-calm-surface p-4">
					<Text className="font-inter-semibold text-body text-ink">{selection.name}</Text>
					<Field label="Week" value={week} onChange={setWeek} />
					<Field label="Singapore date" value={date} onChange={setDate} date />
					<Button label="Save milestone" busy={saving} disabled={!week && !date.trim()} onPress={submit} />
					<Button label="Cancel" disabled={saving} tone="secondary" onPress={() => setSelection(null)} />
				</View>
			)}
		</>
	);
}

function Codes({ store }) {
	const { codes, unit, save, saving } = store;
	const [platoon, setPlatoon] = useState(String(unit.platoon ?? ''));
	const [section, setSection] = useState(String(unit.section ?? ''));
	const editable = unit.role !== 'CO';
	return (
		<>
			<Caption>Share each code only with recruits in that section.</Caption>
			{codes.length === 0 && <Caption>No codes in your assignment yet.</Caption>}
			{codes.map((code) => (
				<View key={code.id} className="gap-2 rounded-lg border border-hairline bg-white p-4">
					<Caption>Platoon {code.platoon} · Section {code.section}</Caption>
					{code.active ? (
						<>
							<Text selectable className="font-inter-semibold text-body text-ink">{code.code}</Text>
							{code.expiresAt && <Caption>Expires {new Date(code.expiresAt).toLocaleDateString('en-SG', { timeZone: 'Asia/Singapore' })}</Caption>}
							{editable && <Confirm label="Switch off code" busy={saving} onConfirm={() => save(`codes/${code.id}`, 'PATCH', { active: false })} />}
						</>
					) : <Caption>Switched off</Caption>}
				</View>
			))}
			{editable && (
				<>
					<View className="flex-row gap-3">
						<Field label="Platoon" value={platoon} onChange={setPlatoon} fixed={unit.platoon != null} />
						<Field label="Section" value={section} onChange={setSection} fixed={unit.section != null} />
					</View>
					<Button label="Create section code" busy={saving} disabled={!platoon || !section}
						onPress={() => save('codes', 'POST', { platoon: Number(platoon), section: Number(section) })} />
				</>
			)}
		</>
	);
}

function Dashboard() {
	const store = useCommander();
	const [tab, setTab] = useState('Schedule');
	const { unit, loading, error, reload, saveError } = store;
	if (loading) return <Caption>Loading your assignment…</Caption>;
	if (error || !unit) return <><Caption>{error ?? 'No assignment available.'}</Caption><Button label="Try again" onPress={reload} /></>;
	return (
		<>
			<View className="gap-2 rounded-lg bg-calm-surface p-4">
				<Text className="font-inter-semibold text-body text-ink">{unit.name} · {unit.role}</Text>
				<Caption>{[unit.platoon && 'Platoon ' + unit.platoon, unit.section && 'Section ' + unit.section].filter(Boolean).join(' · ') || 'Company'}</Caption>
				{unit.children.length > 0 && <Caption>{unit.children.map((child) => child.name).join(' · ')}</Caption>}
				<Caption>Group wellbeing reports are off. This dashboard contains no individual check-ins or journal entries.</Caption>
			</View>
			<ChoiceGroup>
				{['Schedule', 'Section codes'].map((name) => (
					<ChoiceChip key={name} label={name} selected={name === tab} onPress={() => setTab(name)} />
				))}
			</ChoiceGroup>
			{tab === 'Schedule' ? <Schedule store={store} /> : <Codes store={store} />}
			{saveError && <Text accessibilityRole="alert" className="font-inter text-body text-danger">{saveError}</Text>}
		</>
	);
}

export default function CommanderScreen() {
	const { profile, error } = useProfile();
	const { isLoaded, isSignedIn, orgId } = useAuth();
	const padding = useScreenPadding({ bottom: 24, bottomGap: 12 });
	if (!isLoaded) return null;
	if (!isSignedIn) return <Redirect href="/login" />;
	if (profile && profile.role !== 'commander') return <Redirect href="/settings" />;
	return (
		<ScrollView className="flex-1 bg-canvas" keyboardShouldPersistTaps="handled"
			contentContainerStyle={{ paddingHorizontal: GUTTER, gap: 16, ...padding }}>
			<BackButton fallback="/settings" />
			<Text accessibilityRole="header" className="font-inter-bold text-title text-ink">Commander dashboard</Text>
			{profile ? <Dashboard key={orgId ?? 'unassigned'} /> : error ? (
				<><Caption>{error}</Caption><Button label="Retry" onPress={refreshProfile} /></>
			) : <Caption>Loading your account…</Caption>}
		</ScrollView>
	);
}
