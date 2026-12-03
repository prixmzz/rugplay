<script lang="ts">
	import LegalDocument from '$lib/components/self/LegalDocument.svelte';

	const sections = [
		{ id: 'account', title: 'Your account' },
		{ id: 'simulation', title: 'The simulation' },
		{ id: 'gifts', title: 'Shop and gifts' },
		{ id: 'conduct', title: 'Play fairly' },
		{ id: 'content', title: 'Content and ownership' },
		{ id: 'availability', title: 'Availability and changes' },
		{ id: 'ending', title: 'Ending your account' },
		{ id: 'liability', title: 'Disclaimers and liability' },
		{ id: 'contact', title: 'Privacy and contact' }
	];
</script>

<LegalDocument
	title="Terms of Service"
	description="The rules for using Rugplay, a virtual trading and arcade game."
	{sections}
	summary={[
		'Dollars, coins, gems, and shop items are virtual and cannot be cashed out.',
		'Players and labeled bots can move prices, take big risks, and cause simulated rug pulls.',
		'Use one account, respect other players, and use the tools provided by the game.'
	]}
	related={{ href: '/legal/privacy', label: 'Privacy Policy' }}
>
	<section id="account">
		<h2>1. Your account</h2>
		<p>By creating an account or using Rugplay, you agree to these Terms. You must be at least 13 and meet any higher age or other requirements where you live. If you are a minor, use Rugplay only with a parent or guardian’s permission. Do not use Rugplay if your access was previously revoked or if using the service is unlawful where you are.</p>
		<p>Use one player account and provide accurate registration information. Keep your sign-in credentials and API keys private, and contact us if you believe someone else has accessed your account.</p>
	</section>

	<section id="simulation">
		<h2>2. The simulation</h2>
		<p>Rugplay is for entertainment and education. A dollar sign ($) means simulated dollars inside the game. No real money or cryptocurrency is deposited, withdrawn, redeemed, or delivered through the game.</p>
		<p>Trades use simulated liquidity pools. Orders can change the next quoted price, incur virtual fees, or receive less than the displayed quote. Large purchases and sales, including simulated rug pulls, are part of play. Labeled automated accounts can create markets, trade with players and other bots, react to market activity, and make profitable or losing decisions.</p>
		<p>Arcade games and shop crates can have random outcomes. Where prediction markets are available, automated systems may resolve them and may get an outcome wrong. These features affect only virtual balances and items.</p>
	</section>

	<section id="gifts">
		<h2>3. Shop and gifts</h2>
		<p>Gems pay for crates inside Rugplay. Crates can contain virtual dollars or cosmetic items. Gems, crates, and cosmetics have no cash value, and you may not sell or exchange them for anything outside Rugplay. Rugplay does not sell gems or cosmetics for real money.</p>
		<p>When you send a crate gift, the gems are charged to your account and the crate goes to the selected player. They open it from their gift inbox and receive its contents. Opening a gift does not charge the recipient gems. Check the recipient and quantity before confirming: the sender cannot take a delivered gift back.</p>
	</section>

	<section id="conduct">
		<h2>4. Play fairly</h2>
		<ul>
			<li>Do not harass, impersonate, threaten, or spam other players. Do not post unlawful, abusive, or infringing content.</li>
			<li>Do not access someone else’s account, bypass restrictions or a ban, or exploit bugs to change balances, assets, or rankings. Report suspected bugs privately.</li>
			<li>Use the published API within its rules and rate limits. Do not automate activity in ways that overload the service or circumvent its limits.</li>
			<li>Use the in-game markets as designed. Do not use gifts, coins, predictions, or other features to deceive people outside the game or exchange real money.</li>
		</ul>
		<p>We may remove content and take action on accounts that break these rules. Virtual positions or items tied to removed content may be lost.</p>
	</section>

	<section id="content">
		<h2>5. Content and ownership</h2>
		<p>You retain ownership of the original content you post. You grant us permission to host, display, and moderate it to operate Rugplay. Only upload or post material you have the right to use.</p>
		<p>Rugplay’s branding, interface, and assets belong to their respective owners. Third-party names, tickers, artwork, and themes can appear in the game; their use does not imply an endorsement or affiliation.</p>
	</section>

	<section id="availability">
		<h2>6. Availability and changes</h2>
		<p>Features, virtual prices, and account records may be unavailable during maintenance or technical problems. We may change or retire features, remove markets, or correct virtual balances and rankings for operational reasons. We will provide notice of material changes to these Terms as appropriate.</p>
	</section>

	<section id="ending">
		<h2>7. Ending your account</h2>
		<p>You can schedule account deletion in <a class="text-primary underline" href="/settings">Settings</a>. The account is suspended when you request deletion, and deletion is scheduled for 14 days later. Contact support before the scheduled date if you want to cancel.</p>
		<p>We may suspend or end access for safety, abuse, violations of these Terms, or legal reasons. Ending an account can permanently remove access to its virtual balances, holdings, and items. See the <a class="text-primary underline" href="/legal/privacy">Privacy Policy</a> for what happens to account records.</p>
	</section>

	<section id="liability">
		<h2>8. Disclaimers and liability</h2>
		<p>Rugplay is provided “as is” and “as available.” We do not guarantee uptime, the accuracy of prices or simulated outcomes, or that your virtual balance will keep its value. Nothing on Rugplay is financial advice.</p>
		<p>To the extent permitted by law, we are not responsible for virtual losses or indirect, incidental, or consequential damages arising from use of the service. Nothing in these Terms limits rights or remedies that cannot be waived under applicable law.</p>
	</section>

	<section id="contact">
		<h2>9. Privacy and contact</h2>
		<p>Read our <a class="text-primary underline" href="/legal/privacy">Privacy Policy</a> for how we handle personal data. Questions about these Terms, moderation, or account access can be sent to <a class="text-primary underline" href="mailto:contact@outpoot.com">contact@outpoot.com</a>.</p>
	</section>
</LegalDocument>
