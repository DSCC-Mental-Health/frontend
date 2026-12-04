/**
 * The shared demo account, shown as a hint on the log in screen so anyone can
 * try Steady without signing up. Not a secret: everyone who opens the app
 * sees it.
 *
 * The account itself is made (or reset) in Clerk by the backend repo's
 * `npm run demo-user` (scripts/demo-user.js). Keep these values the same as
 * the DEMO object there. Set `enabled` to false to hide the hint.
 */
export const DEMO_ACCOUNT = {
	enabled: true,
	email: 'demo+clerk_test@example.com',
	password: 'Steady-Demo-7Kq2',
};

/**
 * True for the demo account. The flag is in Clerk publicMetadata, which only
 * the backend can write, so a signed-in user can't turn it off.
 */
export function isDemoUser(user) {
	return Boolean(user?.publicMetadata?.demo);
}
