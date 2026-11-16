import Sheet from '@/components/Sheet';
import Button from '@/components/ui/Button';
import Tag from '@/components/ui/Tag';
import useScreenPadding from '@/components/ui/useScreenPadding';
import { GUTTER } from '@/constants/layout';
import { PARACOUNSELLOR_SLUG } from '@/data/support';
import { useSupport } from '@/data/support-store';
import { call, openInApp } from '@/lib/support-links';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';

/** What an option reveals about you comes first, so it's what's noticed. */
function tagsFor(resource) {
	const reveals = resource.revealsLabel
		? [[resource.revealsLabel, resource.reveals === 'nothing' ? 'calm' : 'warn']]
		: [];
	return [...reveals, ...resource.tags.map((tag) => [tag])];
}

function OptionCard({ resource, onPress }) {
	const tags = tagsFor(resource);
	const { phone, url } = resource.contact;
	// The option that reveals nothing is the one to notice.
	const highlight = resource.reveals === 'nothing';

	return (
		<Pressable
			accessibilityRole={url ? 'link' : 'button'}
			accessibilityLabel={`${resource.name}. ${tags.map(([t]) => t).join(', ')}`}
			accessibilityHint={phone ? `Calls ${phone}` : resource.description}
			onPress={onPress}
			disabled={!onPress}
			className={`w-full gap-2 overflow-hidden rounded-lg px-4 py-4 active:opacity-80 ${
				highlight ? 'border-2 border-calm bg-calm-surface' : 'border border-hairline bg-white'
			}`}
		>
			<Text className="w-full font-inter-semibold text-body-lg text-ink">{resource.name}</Text>
			<Text className="w-full font-inter text-subhead text-ink-muted">{resource.description}</Text>
			<View className="w-full flex-row flex-wrap gap-2 pt-1">
				{tags.map(([label, tone]) => (
					<Tag key={label} label={label} tone={tone} />
				))}
			</View>
		</Pressable>
	);
}

/** No frame for this; the copy needs review before release. */
function ParaCounsellorSheet({ visible, person, onClose }) {
	return (
		<Sheet visible={visible} onClose={onClose}>
			<Text accessibilityRole="header" className="w-full font-inter-bold text-title-sm text-ink">
				{person ? 'Your paraCounsellor' : 'Finding your paraCounsellor'}
			</Text>
			<View className="h-3" />
			{/* Only when the backend knows who it is for this recruit's company. */}
			{person ? (
				<>
					<View className="w-full gap-1 overflow-hidden rounded-md bg-surface-muted px-4 py-3">
						<Text className="w-full font-inter-semibold text-body text-ink">{person.name}</Text>
						{person.details ? (
							<Text className="w-full font-inter text-subhead text-ink-muted">
								{person.details}
							</Text>
						) : null}
					</View>
					<View className="h-3" />
				</>
			) : (
				<>
					<Text className="w-full font-inter text-callout text-ink-muted">
						Every unit has trained peers you can talk to in person. Ask your section IC or PC
						who yours is — you don&rsquo;t have to say why.
					</Text>
					<View className="h-3" />
				</>
			)}
			<Text className="w-full font-inter text-callout text-ink-muted">
				When you find them, &ldquo;Can I talk to you for a bit?&rdquo; is enough. Steady
				doesn&rsquo;t contact them or tell anyone you asked.
			</Text>
			<View className="h-5" />
			<Button label="Got it" onPress={onClose} />
		</Sheet>
	);
}

/**
 * "T1 Support hub (handoff)" (node 181:2). The options come from the backend
 * (`GET /api/support/resources`), over a built-in copy that is shown first
 * and whenever the backend can't be reached.
 */
export default function SupportScreen() {
	const padding = useScreenPadding();
	const router = useRouter();
	const { resources } = useSupport();
	const [showPara, setShowPara] = useState(false);

	const paraCounsellor = resources.find((r) => r.slug === PARACOUNSELLOR_SLUG);

	function actionFor(resource) {
		if (resource.slug === PARACOUNSELLOR_SLUG) return () => setShowPara(true);
		if (resource.contact.url) return () => openInApp(resource.contact.url);
		if (resource.contact.phone) return () => call(resource.contact.phone);
		return undefined;
	}

	return (
		<View className="flex-1 bg-canvas">
			<View className="w-full" style={{ ...padding, paddingHorizontal: GUTTER, paddingBottom: 12 }}>
				<Text accessibilityRole="header" className="w-full font-inter-bold text-large-title text-ink">
					Support
				</Text>
				<Text className="w-full font-inter text-subhead text-ink-muted">
					Steady doesn&rsquo;t counsel you — it points you to people who do. Each option says
					what it reveals about you.
				</Text>
			</View>

			<ScrollView
				className="flex-1"
				showsVerticalScrollIndicator={false}
				contentContainerStyle={{ paddingHorizontal: GUTTER, paddingTop: 4, paddingBottom: 16 }}
			>
				<View className="w-full gap-3">
					{resources.map((resource) => (
						<OptionCard key={resource.slug} resource={resource} onPress={actionFor(resource)} />
					))}

					<View className="w-full gap-2 overflow-hidden rounded-lg bg-danger-surface px-4 py-4">
						<Text
							accessibilityRole="header"
							className="w-full font-inter-semibold text-body text-danger"
						>
							If you need help right now
						</Text>
						<Text className="w-full font-inter text-footnote text-ink">
							Steady is not an emergency service and nobody monitors it in real time.
						</Text>
						<View className="h-1" />
						<Button
							label="See urgent help options"
							tone="danger"
							role="link"
							onPress={() => router.push('/urgent-help')}
						/>
					</View>
				</View>
			</ScrollView>

			<ParaCounsellorSheet
				visible={showPara}
				person={paraCounsellor?.person ?? null}
				onClose={() => setShowPara(false)}
			/>
		</View>
	);
}
