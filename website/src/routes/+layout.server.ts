import type { LayoutServerLoad } from './$types';

export const load: LayoutServerLoad = async (event) => {
    // Navigation data includes the current session, even when it is null.
    event.setHeaders({ 'Cache-Control': 'private, no-store' });

    // Use the user data already fetched and processed in hooks
    return {
        userSession: event.locals.userSession,
        url: event.url.pathname,
    };
};
