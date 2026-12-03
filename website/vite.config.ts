import { sveltekit } from '@sveltejs/kit/vite';
import { defineConfig } from 'vite';

export default defineConfig({
	plugins: [sveltekit()],
	ssr: {
		// Keep Better Auth and its adapters in the Node dependency graph.
		external: ['better-auth']
	},
	server: {
		allowedHosts: true
	}
});
