import { api } from '@/lib/api';
import { useEffect, useSyncExternalStore } from 'react';
import { BUNDLED_SUPPORT } from './support';

/**
 * The support services both screens show (T1, O3): the built-in copy at
 * first, replaced by the backend's list once it answers.
 *
 * A failed or refused request changes nothing on screen. There is no loading
 * or error state on purpose: the built-in numbers are always usable.
 *
 * `source` is 'bundled' or 'api'.
 */
const BUNDLED = { ...BUNDLED_SUPPORT, source: 'bundled' };

let state = BUNDLED;
let inFlight = null;
const listeners = new Set();

export function resetSupport() {
	inFlight = null;
	state = BUNDLED;
	emit();
}

function emit() {
	for (const listener of listeners) listener();
}

function subscribe(listener) {
	listeners.add(listener);
	return () => listeners.delete(listener);
}

const text = (value) => (typeof value === 'string' ? value.trim() : '');

/**
 * Keeps only what the screens use, in the types they expect. The list comes
 * over the network, so a link is only kept if it's https, and an entry with
 * no name is dropped.
 */
export function cleanResources(list) {
	if (!Array.isArray(list)) return [];
	return list
		.map((item) => {
			const contact = item?.contact ?? {};
			const url = text(contact.url);
			const person = item?.person;
			return {
				slug: text(item?.slug),
				name: text(item?.name),
				description: text(item?.description),
				channel: text(item?.channel),
				reveals: text(item?.reveals),
				revealsLabel: text(item?.revealsLabel),
				tags: Array.isArray(item?.tags) ? item.tags.map(text).filter(Boolean) : [],
				contact: {
					...(text(contact.phone) ? { phone: text(contact.phone) } : {}),
					...(text(contact.whatsapp) ? { whatsapp: text(contact.whatsapp) } : {}),
					...(url.startsWith('https://') ? { url } : {}),
				},
				person: text(person?.name)
					? { name: text(person.name), details: text(person.details) || null }
					: null,
			};
		})
		.filter((item) => item.slug && item.name);
}

/** What to show for a backend response. Never an empty urgent list. */
export function fromResponse(data) {
	const urgent = cleanResources(data?.urgent);
	return {
		resources: cleanResources(data?.resources),
		urgent: urgent.length > 0 ? urgent : BUNDLED_SUPPORT.urgent,
		source: 'api',
	};
}

/** Asks the backend for the list. Safe to call often; never throws. */
export function refreshSupport() {
	if (inFlight) return inFlight;
	const request = api('/api/support/resources')
		.then((data) => {
			if (inFlight !== request) return;
			state = fromResponse(data);
			emit();
		})
		.catch((error) => {
			// The backend's list is filtered for one person (their support
			// preference, their unit's paraCounsellor): don't keep showing it
			// once they've signed out.
			if (inFlight === request && error?.code === 'SIGNED_OUT' && state !== BUNDLED) {
				state = BUNDLED;
				emit();
			}
		})
		.finally(() => {
			if (inFlight === request) inFlight = null;
		});
	inFlight = request;
	return inFlight;
}

/** `{ resources, urgent, source }`, refreshed each time a screen opens. */
export function useSupport() {
	const current = useSyncExternalStore(subscribe, () => state, () => BUNDLED);
	useEffect(() => {
		refreshSupport();
	}, []);
	return current;
}
