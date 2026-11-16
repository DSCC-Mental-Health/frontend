/**
 * The built-in copy of the support services, shown until the backend answers
 * and whenever it can't be reached. Crisis numbers must never depend on a
 * connection.
 *
 * Same shape as `GET /api/support/resources`: `resources` for the Support tab
 * (T1), `urgent` for Urgent help (O3). A copy of the backend's
 * `support_resources` table as of 2026-11-14; when that table changes,
 * change this too.
 *
 * ⚠ Checked against public listings on 2026-10-05, not with the services
 * themselves. Confirm every line directly with SOS, mindline 1771 and SAF
 * before this is shown to a real NSF (Figma's "⚠ VERIFY SERVICES" note).
 *
 * - SOS: 1767 and CareText (WhatsApp 9151 1767), both 24h — sos.org.sg
 * - national mindline 1771: call, WhatsApp (6669 1771) or webchat at
 *   mindline.sg, 24h. O3 in Figma calls 1771 the "IMH Mental Health
 *   Helpline"; 1771 is mindline's number.
 * - SAF Counselling Hotline: 1800-278-0022, 24h, can stay anonymous —
 *   cmpb.gov.sg "Where to seek help"
 */
export const BUNDLED_SUPPORT = {
	resources: [
		{
			slug: 'mindline-sg',
			name: 'mindline.sg',
			description:
				'Opens inside Steady. Anonymous self-help tools and an AI chat. No sign-up, no phone number.',
			channel: 'in_app',
			reveals: 'nothing',
			revealsLabel: 'Nothing revealed',
			tags: ['In-app', '24/7', 'Free'],
			contact: { url: 'https://mindline.sg' },
		},
		{
			slug: 'saf-counselling-hotline',
			name: 'SAF Counselling Hotline',
			description: 'Phone. Counsellors who know NS. You choose how much to say about who you are.',
			channel: 'phone',
			reveals: 'number',
			revealsLabel: 'Shows your number',
			tags: ['Phone', 'NS-specific', '24/7'],
			contact: { phone: '1800-278-0022' },
		},
		{
			slug: 'unit-paracounsellor',
			name: 'Your unit paraCounsellor',
			description:
				"A trained peer inside your unit. Steady shows you who they are and how to approach them — it doesn't message them for you.",
			channel: 'in_person',
			reveals: 'identity',
			revealsLabel: "They'll know it's you",
			tags: ['In person', 'Free'],
			contact: {},
			person: null,
		},
	],
	urgent: [
		{
			slug: 'national-mindline-1771',
			name: 'national mindline 1771',
			description: "Singapore's national mental health helpline. Call or WhatsApp, any time.",
			channel: 'phone',
			reveals: 'number',
			revealsLabel: 'Shows your number',
			tags: ['Phone', 'WhatsApp', '24/7'],
			contact: { phone: '1771', whatsapp: '6669 1771' },
		},
		{
			slug: 'sos-1767',
			name: 'Samaritans of Singapore (SOS)',
			description: "If you're thinking about suicide or in crisis. Call or text, any time.",
			channel: 'phone',
			reveals: 'number',
			revealsLabel: 'Shows your number',
			tags: ['Phone', 'WhatsApp', '24/7'],
			contact: { phone: '1767', whatsapp: '9151 1767' },
		},
		{
			slug: 'emergency-995',
			name: 'Emergency — ambulance 995',
			description:
				'If someone is in immediate danger. Also tell the nearest commander or duty staff.',
			channel: 'phone',
			reveals: 'identity',
			revealsLabel: "They'll know it's you",
			tags: ['Phone', 'Emergency'],
			contact: { phone: '995' },
		},
	],
};

/** The one option that isn't a call, a chat or a link (see T1's sheet). */
export const PARACOUNSELLOR_SLUG = 'unit-paracounsellor';
