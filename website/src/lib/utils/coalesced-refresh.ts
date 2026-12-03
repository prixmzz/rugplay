/** Coalesce bursts without postponing a refresh every time a new event arrives. */
export function coalescedRefresh(refresh: () => Promise<unknown> | void, delay = 500) {
	let timer: ReturnType<typeof setTimeout> | undefined;
	let running = false;
	let queued = false;
	let stopped = false;

	function request() {
		if (stopped) return;
		queued = true;
		if (!timer && !running) timer = setTimeout(() => void run(), delay);
	}

	async function run() {
		timer = undefined;
		queued = false;
		running = true;
		try {
			await refresh();
		} catch (error) {
			if (!stopped) console.error('Could not refresh live data:', error);
		} finally {
			running = false;
			if (queued) request();
		}
	}

	return {
		request,
		stop() {
			stopped = true;
			clearTimeout(timer);
		}
	};
}
