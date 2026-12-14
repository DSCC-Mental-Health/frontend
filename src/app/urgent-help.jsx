import Sheet from '@/components/Sheet';
import BackButton from '@/components/ui/BackButton';
import Button from '@/components/ui/Button';
import Callout from '@/components/ui/Callout';
import TextButton from '@/components/ui/TextButton';
import useScreenPadding from '@/components/ui/useScreenPadding';
import { GUTTER } from '@/constants/layout';
import { useSupport } from '@/data/support-store';
import { call, openInApp, openWhatsApp } from '@/lib/support-links';
import { useState } from 'react';
import { ScrollView, Text, View } from 'react-native';

function LineCard({ resource, urgent, onWhatsApp }) {
	const { phone, whatsapp } = resource.contact;

	return (
		<View
			className={`w-full gap-3 overflow-hidden rounded-lg px-4 py-4 ${
				urgent ? 'bg-danger-surface' : 'border border-hairline bg-white'
			}`}
		>
			<View className="w-full gap-1">
				<Text accessibilityRole="header" className="w-full font-inter-semibold text-body-lg text-ink">
					{resource.name}
				</Text>
				<Text className="w-full font-inter text-subhead text-ink-muted">
					{resource.description}
				</Text>
			</View>
			{phone ? (
				<Button
					label={`Call ${phone}`}
					tone={urgent ? 'danger' : 'calm'}
					onPress={() => call(phone)}
				/>
			) : null}
			{whatsapp ? (
				<TextButton
					label="Text on WhatsApp instead"
					variant="linkStrong"
					onPress={onWhatsApp}
					className="self-center"
				/>
			) : null}
		</View>
	);
}

/** One line of what leaving Steady reveals: warn = revealed, calm = not. */
function Point({ tone, children }) {
	return (
		<View className="w-full flex-row items-start gap-3">
			<View className={`mt-0.5 size-4 rounded-full ${tone === 'warn' ? 'bg-warn' : 'bg-calm'}`} />
			<Text className="flex-1 font-inter text-subhead text-ink">{children}</Text>
		</View>
	);
}

/**
 * "T2 Handoff — before you leave" (node 182:2), before a service's WhatsApp
 * chat opens. `anonymous` is the option that reveals nothing (mindline.sg),
 * offered as the way to stay unnamed.
 */
function HandoffSheet({ resource, anonymous, onClose }) {
	if (!resource) return null;

	function go(open) {
		onClose();
		// iOS won't present the in-app browser while this sheet is still sliding away.
		setTimeout(open, 400);
	}

	return (
		<Sheet visible onClose={onClose}>
			<Text accessibilityRole="header" className="w-full font-inter-bold text-title-sm text-ink">
				This opens WhatsApp
			</Text>
			<View className="h-2" />
			<Text className="w-full font-inter text-callout text-ink-muted">
				{resource.name} runs this chat outside Steady. Worth knowing before you tap through:
			</Text>
			<View className="h-4" />
			<View className="w-full gap-3 overflow-hidden rounded-lg border border-hairline bg-white px-4 py-4">
				<Point tone="warn">They&rsquo;ll see your phone number.</Point>
				<Point tone="warn">
					The chat stays in your WhatsApp list, where someone glancing at your phone could see it.
				</Point>
				<Point tone="calm">
					Nothing from Steady goes with you — not your check-ins, journal, or insights.
				</Point>
				<Point tone="calm">Nothing is shared with your unit either way.</Point>
			</View>
			{anonymous ? (
				<>
					<View className="h-4" />
					<Callout
						title="Want to stay anonymous?"
						body={`${anonymous.name} opens inside Steady and asks for nothing.`}
					/>
				</>
			) : null}
			<View className="h-5" />
			<Button
				label="Open WhatsApp"
				onPress={() => go(() => openWhatsApp(resource.contact.whatsapp))}
			/>
			{anonymous ? (
				<>
					<View className="h-3" />
					<Button
						label={`Use ${anonymous.name} instead`}
						tone="secondary"
						onPress={() => go(() => openInApp(anonymous.contact.url))}
					/>
				</>
			) : null}
			<View className="h-3" />
			<Button label="Go back" tone="secondary" onPress={onClose} />
		</Sheet>
	);
}

/**
 * "O3 Urgent help" (node 35:2). No sign-in check: nothing here is personal,
 * and these numbers should be reachable whatever state the app is in. Signed
 * out or offline, it shows the built-in copy.
 */
export default function UrgentHelpScreen({ standalone = false }) {
	const padding = useScreenPadding();
	const { resources, urgent } = useSupport();
	const [handoff, setHandoff] = useState(null);

	// After the urgent lines, the everyday ones you can also ring (the SAF hotline).
	const otherLines = resources.filter((r) => r.contact.phone);
	const anonymous = resources.find((r) => r.reveals === 'nothing' && r.contact.url) ?? null;

	return (
		<View className="flex-1 bg-canvas">
			<View className="w-full" style={{ ...padding, paddingHorizontal: GUTTER, paddingBottom: 12 }}>
				{standalone ? (
					<Text accessibilityRole="alert" className="font-inter text-subhead text-ink-muted">
						Sign-in is unavailable in this build. You can still reach support below.
					</Text>
				) : (
					<BackButton fallback="/support" />
				)}
				<View className="h-4" />
				<Text accessibilityRole="header" className="w-full font-inter-bold text-large-title text-ink">
					Help right now
				</Text>
				<Text className="w-full font-inter text-subhead text-ink-muted">
					These lines are staffed by people trained for this. You don&rsquo;t have to be in
					crisis to call.
				</Text>
			</View>

			<ScrollView
				className="flex-1"
				showsVerticalScrollIndicator={false}
				contentContainerStyle={{ paddingHorizontal: GUTTER, paddingTop: 8, paddingBottom: 20 }}
			>
				<View className="w-full gap-3">
					{urgent.map((resource) => (
						<LineCard
							key={resource.slug}
							urgent
							resource={resource}
							onWhatsApp={() => setHandoff(resource)}
						/>
					))}
					{otherLines.map((resource) => (
						<LineCard
							key={resource.slug}
							resource={resource}
							onWhatsApp={() => setHandoff(resource)}
						/>
					))}
				</View>

				<View className="h-5" />
				<View className="w-full gap-2 overflow-hidden rounded-lg bg-surface-muted px-4 py-4">
					<Text className="w-full font-inter-semibold text-callout text-ink">
						If you can&rsquo;t make a call
					</Text>
					<Text className="w-full font-inter text-subhead text-ink-muted">
						Tell your buddy, your section IC, or any medic on duty. You don&rsquo;t need to
						explain everything — saying &ldquo;I&rsquo;m not okay&rdquo; is enough to start.
					</Text>
				</View>

				<View className="h-4" />
				<Text className="w-full text-center font-inter text-footnote text-ink-faint">
					Steady is not an emergency service. No one monitors this app in real time.
				</Text>
			</ScrollView>

			<HandoffSheet resource={handoff} anonymous={anonymous} onClose={() => setHandoff(null)} />
		</View>
	);
}
