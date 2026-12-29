import { getClerkInstance } from '@clerk/expo';

/**
 * Calls the Steady backend (Express + Supabase) as the signed-in user.
 *
 * Every request carries the Clerk session token as `Authorization: Bearer`;
 * the backend verifies it and runs the query as that user. Failures are
 * thrown as `ApiError` with the backend's `code` and a message that can be
 * shown as is.
 *
 * The address comes from EXPO_PUBLIC_API_URL. In development it falls back
 * to this computer, which the iOS simulator and the web build can both
 * reach; a real phone needs the computer's LAN address in .env.
 */
const DEV_URL = 'http://localhost:3000';
const BASE_URL = (process.env.EXPO_PUBLIC_API_URL || (__DEV__ ? DEV_URL : '')).replace(/\/+$/, '');

const TIMEOUT_MS = 15000;
const OFFLINE = "Couldn't reach Steady. Check your connection and try again.";

/**
 * `code` is the backend's (UNAUTHENTICATED, NOT_ENROLLED, DATABASE_ERROR…)
 * or one of ours: SIGNED_OUT, ABORTED, NETWORK, TIMEOUT, BAD_RESPONSE, NOT_CONFIGURED.
 * `status` is the HTTP status, or 0 when no response arrived.
 */
export class ApiError extends Error {
	constructor(code, message, status = 0) {
		super(message);
		this.name = 'ApiError';
		this.code = code;
		this.status = status;
	}
}

// A new identity invalidates even a request waiting for Clerk or parsing JSON.
// A session reference is intentionally never a credential.
let activeSession = null;

export function setApiSession(id) {
	activeSession?.controller.abort();
	activeSession = id ? { id, controller: new AbortController() } : null;
}

function clerkSession() {
	try {
		return getClerkInstance()?.session;
	} catch {
		return null;
	}
}

function currentSession() {
	return activeSession && clerkSession()?.id === activeSession.id ? activeSession : null;
}

export function assertActive(signal) {
	if (signal?.aborted) throw new ApiError('ABORTED', 'Cancelled.');
}

/**
 * Builds the `api` function. Exported so the pieces can be swapped in
 * tests; the app uses the ready-made `api` below.
 */
export function createApi({
	baseUrl, getToken, getSession = () => true, fetchImpl = fetch, timeoutMs = TIMEOUT_MS,
}) {
	async function send(path, { method, body, token, signal, sessionSignal }) {
		const controller = new AbortController();
		let timedOut = false;
		const timer = setTimeout(() => {
			timedOut = true;
			controller.abort();
		}, timeoutMs);
		const cancel = () => controller.abort();
		signal?.addEventListener('abort', cancel);
		sessionSignal?.addEventListener('abort', cancel);

		try {
			return await fetchImpl(`${baseUrl}${path}`, {
				method,
				headers: {
					Accept: 'application/json',
					Authorization: `Bearer ${token}`,
					...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
				},
				body: body === undefined ? undefined : JSON.stringify(body),
				signal: controller.signal,
			});
		} catch {
			assertActive(signal);
			assertActive(sessionSignal);
			throw timedOut ? new ApiError('TIMEOUT', OFFLINE) : new ApiError('NETWORK', OFFLINE);
		} finally {
			clearTimeout(timer);
			signal?.removeEventListener('abort', cancel);
			sessionSignal?.removeEventListener('abort', cancel);
		}
	}

	return async function api(path, { method = 'GET', body, signal } = {}) {
		const session = getSession();
		const sessionSignal = session?.controller?.signal;
		function checkSession() {
			assertActive(signal);
			assertActive(sessionSignal);
			if (!session || getSession() !== session) {
				throw new ApiError('SIGNED_OUT', 'Log in to continue.', 401);
			}
		}
		checkSession();
		if (!baseUrl) {
			throw new ApiError('NOT_CONFIGURED', "This build doesn't know where the Steady server is.");
		}

		async function readToken(fresh) {
			checkSession();
			let token;
			try {
				token = await getToken({ fresh });
			} catch {
				checkSession();
				throw new ApiError('NETWORK', OFFLINE);
			}
			checkSession();
			if (!token) throw new ApiError('SIGNED_OUT', 'Log in to continue.', 401);
			return token;
		}

		async function attempt(token) {
			checkSession();
			const response = await send(path, { method, body, token, signal, sessionSignal });
			checkSession();
			return response;
		}

		const token = await readToken(false);
		let response;
		try {
			response = await attempt(token);
		} catch (error) {
			// One more try for reads only: repeating a write could save it twice.
			if (method !== 'GET' || !['NETWORK', 'TIMEOUT'].includes(error.code)) throw error;
			response = await attempt(token);
		}

		// The backend refused the token (expired between fetch and arrival, or
		// the session was renewed): try once with a new one.
		if (response.status === 401) {
			response = await attempt(await readToken(true));
		}

		if (response.status === 204) return null;

		let data = null;
		try {
			data = await response.json();
		} catch {
			// Not JSON: a proxy's error page, or the server's last-resort handler.
		}
		checkSession();
		if (!response.ok) {
			throw new ApiError(
				data?.error?.code ?? 'SERVER_ERROR',
				data?.error?.message ?? 'Something went wrong. Try again in a moment.',
				response.status,
			);
		}
		if (data === null) {
			throw new ApiError('BAD_RESPONSE', 'Something went wrong. Try again in a moment.', response.status);
		}
		return data;
	};
}

/**
 * `await api('/api/tools')`, `await api('/api/checkins', { method: 'POST', body })`.
 * Typed from the API spec: see api-client.d.ts.
 * @type {import('./api-client').ApiFn}
 */
export const api = createApi({
	baseUrl: BASE_URL,
	getSession: currentSession,
	getToken: ({ fresh }) => clerkSession()?.getToken(fresh ? { skipCache: true } : undefined),
});
