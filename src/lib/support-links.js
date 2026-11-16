import * as WebBrowser from 'expo-web-browser';
import { Alert, Linking } from 'react-native';

/**
 * Leaving Steady for a call, WhatsApp or a support service's site. A failure
 * always shows the number or address, so someone who needs it is never left
 * with a dead button.
 */

export async function call(number) {
	try {
		await Linking.openURL(`tel:${number.replace(/[^\d+]/g, '')}`);
	} catch {
		// iPads, simulators and some tablets can't place calls.
		Alert.alert("This device can't make calls", `Call ${number} from a phone.`);
	}
}

/**
 * wa.me needs the full international number. The services' numbers are
 * written the local way ("9151 1767"), so eight digits get Singapore's 65.
 */
export function whatsAppNumber(number) {
	const digits = number.replace(/\D/g, '');
	return digits.length === 8 ? `65${digits}` : digits;
}

export async function openWhatsApp(number) {
	try {
		// wa.me opens the app, or WhatsApp's web page if it isn't installed.
		await Linking.openURL(`https://wa.me/${whatsAppNumber(number)}`);
	} catch {
		Alert.alert("Couldn't open WhatsApp", `Message ${number} on WhatsApp.`);
	}
}

/** T3: a service's site in the in-app browser, which has its own Done button. */
export async function openInApp(url) {
	try {
		await WebBrowser.openBrowserAsync(url);
	} catch {
		Alert.alert("Couldn't open the page", `Go to ${url} in your browser.`);
	}
}
