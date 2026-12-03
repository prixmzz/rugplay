<script lang="ts">
	import LegalDocument from '$lib/components/self/LegalDocument.svelte';

	const sections = [
		{ id: 'collect', title: 'What we collect' },
		{ id: 'use', title: 'How we use data' },
		{ id: 'visibility', title: 'What others can see' },
		{ id: 'providers', title: 'Who handles data' },
		{ id: 'preferences', title: 'Cookies and analytics' },
		{ id: 'deletion', title: 'Account deletion' },
		{ id: 'rights', title: 'Your choices and rights' },
		{ id: 'contact', title: 'Contact and changes' }
	];
</script>

<LegalDocument
	title="Privacy Policy"
	description="What Rugplay collects, what is visible to other players, and how to manage your data."
	{sections}
	summary={[
		'Profiles, simulated trading activity, and rankings can be public. Your email and sign-in details are private.',
		'Shop gift details are available to the people involved and to Rugplay for operating the service.',
		'You can download a copy of your data or request account deletion from Settings.'
	]}
	related={{ href: '/legal/terms', label: 'Terms of Service' }}
>
	<section id="collect">
		<h2>1. What we collect</h2>
		<ul>
			<li><strong>Account:</strong> Your email, username, display name, picture, bio, preferences, and information associated with sign-in through Discord.</li>
			<li><strong>Game activity:</strong> Simulated balances and holdings, orders, transfers, predictions, arcade results, inventory, reward claims, and shop gift records. Gift records include which accounts sent and received the crates, their tier and quantity, and when they were sent or opened.</li>
			<li><strong>Social activity:</strong> Coins you make, comments, reactions, follows, blocks, and watchlists.</li>
			<li><strong>Technical activity:</strong> Login sessions, IP addresses and browser details associated with sessions, access logs, and site usage measurements.</li>
		</ul>
		<p>Game balances and transactions represent virtual dollars, coins, or gems. They are not bank or real cryptocurrency records.</p>
	</section>

	<section id="use">
		<h2>2. How we use data</h2>
		<p>We use this information to sign you in, run markets and games, maintain balances and rankings, deliver gifts and notifications, and enforce our rules. We also use it to diagnose problems, keep the service secure, understand how people use Rugplay, and respond to requests.</p>
		<p>Automated accounts use in-game signals, such as recent trades and publicly visible market activity, to choose actions. Where available, automated prediction resolution uses the question and relevant information to settle a virtual outcome. These activities do not decide your eligibility for real financial products.</p>
		<p>Depending on the activity and applicable law, we process information to provide the service you request, pursue legitimate interests such as security and improvement, comply with legal obligations, or act with your consent where required.</p>
	</section>

	<section id="visibility">
		<h2>3. What others can see</h2>
		<p>Public pages and feeds can show your name, username, avatar, bio, holdings, simulated balances, trades, created markets, achievements, and rankings. Comments and public interactions can be visible to other players. Do not post information you want to keep private.</p>
		<p>Gift records are not public leaderboard activity. The recipient can see which player sent their gift. Your email, authentication credentials, and session details are not posted to your profile or included in market feeds.</p>
	</section>

	<section id="providers">
		<h2>4. Who handles data</h2>
		<p>We do not sell personal information. Service providers may process information for sign-in, hosting, storage, analytics, or automated features. Discord handles sign-in under its own privacy policy. Some in-game assets load from external image services, which receive the information needed to serve the request.</p>
		<p>We may disclose information when legally required or to protect the service and its users. Providers can process data in other countries. We apply safeguards where required by applicable law and limit access to information needed to operate the service.</p>
	</section>

	<section id="preferences">
		<h2>5. Cookies and analytics</h2>
		<p>Sign-in uses cookies for sessions. Rugplay also stores local preferences, such as appearance, sidebar state, and chart intervals. Disabling storage can affect sign-in or keep those preferences from being saved.</p>
		<p>The site loads Outpoot’s analytics script to measure visits and activity such as outbound link clicks. We use those measurements to understand and improve Rugplay.</p>
	</section>

	<section id="deletion">
		<h2>6. Account deletion</h2>
		<p>Request deletion in <a class="text-primary underline" href="/settings">Settings</a>. Access is suspended when you submit the request. Deletion is scheduled for 14 days later. Email support before then if you want to cancel.</p>
		<p>Deleting your account removes your profile record, sessions, sign-in connections, and account-linked virtual holdings. Records needed for the game, including past trades and created markets, can remain without your account link. Deleted comments are marked as deleted and their text is replaced. A gift already sent to someone else can remain in their inbox without a link to your account.</p>
		<p>Some information can be retained for security, legal obligations, or in operational backups. Previously public information can also have been copied by others.</p>
	</section>

	<section id="rights">
		<h2>7. Your choices and rights</h2>
		<p>In Settings you can update your profile, control mention notifications and blocks, and download a copy of your data. Depending on where you live, you can ask to access, correct, or delete personal information; receive a portable copy; restrict or object to processing; or withdraw consent when processing is based on consent.</p>
		<p>You can contact us about these rights or a privacy concern. You may also have the right to complain to your local data protection authority.</p>
	</section>

	<section id="contact">
		<h2>8. Contact and changes</h2>
		<p>Email <a class="text-primary underline" href="mailto:contact@outpoot.com">contact@outpoot.com</a> for privacy requests, questions, or to cancel a pending deletion. We update the date on this page when the policy changes and provide notice of material changes as appropriate.</p>
	</section>
</LegalDocument>
