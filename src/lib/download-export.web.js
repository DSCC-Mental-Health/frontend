export async function downloadExport(data) {
	const file = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
	const url = URL.createObjectURL(file);
	try {
		const link = document.createElement('a');
		link.href = url;
		link.download = 'steady-export.json';
		link.click();
	} finally {
		// Allow the browser to start the download before releasing the data.
		setTimeout(() => URL.revokeObjectURL(url), 1000);
	}
}
