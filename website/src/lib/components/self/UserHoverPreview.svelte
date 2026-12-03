<script lang="ts">
	import { afterNavigate } from '$app/navigation';
	import { onMount } from 'svelte';
	import UserProfilePreview from './UserProfilePreview.svelte';

	let preview = $state<{ key: string; x: number; y: number } | null>(null);
	let trigger: Element | null = null;
	let timer: ReturnType<typeof setTimeout> | undefined;
	function close() {
		clearTimeout(timer);
		trigger = null;
		preview = null;
	}
	afterNavigate(close);

	function show(target: EventTarget | null) {
		if (!(target instanceof Element)) return;
		const candidate = target.closest('[data-user-preview], a[href^="/user/"]');
		if (!candidate || candidate === trigger || candidate.closest('[data-hover-card-trigger]')) return;
		const pathname = candidate.getAttribute('href');
		let key = candidate.getAttribute('data-user-preview') ?? pathname?.split(/[/?#]/)[2];
		if (!key) return;
		try { key = decodeURIComponent(key); } catch { return; }
		if (!key || key.length > 80) return;
		close();
		trigger = candidate;
		const userKey = key;
		timer = setTimeout(() => {
			if (trigger !== candidate || !candidate.isConnected) return;
			const box = candidate.getBoundingClientRect();
			const width = Math.min(352, window.innerWidth - 20);
			const x = Math.max(10, Math.min(box.left, window.innerWidth - width - 10));
			const y = box.bottom + 275 <= window.innerHeight ? box.bottom + 8 : Math.max(10, box.top - 275);
			preview = { key: userKey, x, y };
		}, 240);
	}

	onMount(() => {
		const enter = (event: PointerEvent) => { if (event.pointerType !== 'touch') show(event.target); };
		const leave = (event: MouseEvent | FocusEvent) => {
			if (trigger && event.target instanceof Node && trigger.contains(event.target) && !(event.relatedTarget instanceof Node && trigger.contains(event.relatedTarget))) close();
		};
		const focus = (event: FocusEvent) => show(event.target);
		const key = (event: KeyboardEvent) => { if (event.key === 'Escape') close(); };
		document.addEventListener('pointerover', enter);
		document.addEventListener('pointerout', leave);
		document.addEventListener('focusin', focus);
		document.addEventListener('focusout', leave);
		document.addEventListener('keydown', key);
		window.addEventListener('scroll', close, true);
		return () => {
			close();
			document.removeEventListener('pointerover', enter);
			document.removeEventListener('pointerout', leave);
			document.removeEventListener('focusin', focus);
			document.removeEventListener('focusout', leave);
			document.removeEventListener('keydown', key);
			window.removeEventListener('scroll', close, true);
		};
	});
</script>

{#if preview}
	<aside aria-label="Profile preview" class="bg-popover text-popover-foreground pointer-events-none fixed z-[100] max-h-[min(270px,90vh)] w-[min(22rem,calc(100vw-1.25rem))] overflow-hidden rounded-xl border shadow-lg" style:left={`${preview.x}px`} style:top={`${preview.y}px`}>
		{#key preview.key}<UserProfilePreview userId={preview.key} showBio={false} />{/key}
	</aside>
{/if}
