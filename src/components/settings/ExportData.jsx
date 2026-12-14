import Sheet from '@/components/Sheet';
import Button from '@/components/ui/Button';
import ListRow from '@/components/ui/ListRow';
import { exportAccount } from '@/data/profile-store';
import { downloadExport } from '@/lib/download-export';
import { useState } from 'react';
import { Platform, Text, View } from 'react-native';

export default function ExportData() {
	const [visible, setVisible] = useState(false);
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState(null);
	const close = () => setVisible(false);
	const web = Platform.OS === 'web';

	async function confirm() {
		if (busy) return;
		setBusy(true);
		setError(null);
		try {
			const data = await exportAccount();
			await downloadExport(data);
			close();
		} catch {
			// The share sheet and device file APIs may include private paths in their errors.
			setError('Couldn’t export your data. Check your connection or try the web app.');
		} finally {
			setBusy(false);
		}
	}

	return (
		<>
			<ListRow label="Export my data" value="JSON" onPress={() => { setError(null); setVisible(true); }} />
			<Sheet visible={visible} onClose={close} dismissable={!busy}>
				<View className="gap-4">
					<Text className="font-inter-bold text-title-sm text-ink">Export your data?</Text>
					<Text className="font-inter text-callout text-ink-muted">
						This file includes private data saved to Steady, including your journal and check-ins.
						Temporary entries and your Clerk login details are excluded.
					</Text>
					<Text className="font-inter-semibold text-callout text-ink">
						{web
							? 'Only download this file on a private device. Anyone who can open it can read it.'
							: 'Choose a private destination on the share sheet. Anyone who receives this file can read it.'}
					</Text>
					{error ? (
						<Text accessibilityRole="alert" className="font-inter-semibold text-footnote text-danger">
							{error}
						</Text>
					) : null}
					<Button
						label={web ? 'Download JSON' : 'Open share sheet'}
						busy={busy}
						busyLabel="Preparing file…"
						onPress={confirm}
					/>
					<Button label="Cancel" tone="secondary" onPress={close} disabled={busy} />
				</View>
			</Sheet>
		</>
	);
}
