import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';

/** Only a temporary copy in the app cache, even if the share sheet is cancelled. */
export async function downloadExport(data) {
	if (!(await Sharing.isAvailableAsync())) throw new Error('Sharing is unavailable.');
	const file = new File(Paths.cache, `steady-export-${Date.now()}.json`);
	try {
		file.create();
		file.write(JSON.stringify(data, null, 2));
		await Sharing.shareAsync(file.uri, {
			mimeType: 'application/json',
			UTI: 'public.json',
			dialogTitle: 'Save your Steady data privately',
		});
	} finally {
		if (file.exists) file.delete();
	}
}
