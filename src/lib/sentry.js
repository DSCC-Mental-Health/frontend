import * as Sentry from '@sentry/react-native';

/**
 * Crash and error reporting.
 *
 * Off unless EXPO_PUBLIC_SENTRY_DSN is set (in .env). Errors from a dev
 * session are tagged `development`, from a build `production`.
 *
 * This is a mental-health app: recruits write about how they feel, so Sentry
 * gets errors and nothing a recruit typed or saw.
 * - No Session Replay, screenshots or view hierarchy: those capture what's
 *   on screen, journal text included. Don't add them.
 * - No personal info (`sendDefaultPii: false`): no IP address, no user.
 * - Console messages and taps are left out of the trail of events before an
 *   error; they can carry text from the screen.
 * - Query strings are cut from every URL that is sent.
 * - No performance tracing (`tracesSampleRate: 0`), to stay inside the free
 *   plan. Raise it if you start using Sentry's Performance pages.
 */
const DSN = process.env.EXPO_PUBLIC_SENTRY_DSN;

/** "https://x.com/a?b=c#d" -> "https://x.com/a". Leaves anything else alone. */
export function withoutQuery(url) {
	return typeof url === 'string' ? url.replace(/[?#].*$/, '') : url;
}

const DROPPED_BREADCRUMBS = new Set(['console', 'touch', 'ui.input']);

export function scrubBreadcrumb(breadcrumb) {
	if (DROPPED_BREADCRUMBS.has(breadcrumb.category)) return null;
	if (breadcrumb.data) {
		for (const key of ['url', 'from', 'to']) {
			if (key in breadcrumb.data) breadcrumb.data[key] = withoutQuery(breadcrumb.data[key]);
		}
	}
	return breadcrumb;
}

export function scrubEvent(event) {
	delete event.user;
	delete event.extra;
	if (event.request) {
		event.request.url = withoutQuery(event.request.url);
		delete event.request.query_string;
		delete event.request.cookies;
		delete event.request.headers;
		delete event.request.data;
	}
	return event;
}

Sentry.init({
	dsn: DSN,
	enabled: Boolean(DSN),
	environment: __DEV__ ? 'development' : 'production',
	sendDefaultPii: false,
	attachScreenshot: false,
	attachViewHierarchy: false,
	tracesSampleRate: 0,
	beforeBreadcrumb: scrubBreadcrumb,
	beforeSend: scrubEvent,
});

export { Sentry };
