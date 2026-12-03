import type { PageServerLoad } from './$types';
import type { MarketFilters } from '$lib/types/market';
import { validateSearchParams } from '$lib/utils/validation';

export const load: PageServerLoad = async ({ url }): Promise<{ filters: MarketFilters }> => {
    const page = validateSearchParams(url.searchParams).getPositiveInt('page', 1);
    return {
        filters: {
            searchQuery: url.searchParams.get('search') || '',
            sortBy: url.searchParams.get('sortBy') || 'marketCap',
            sortOrder: url.searchParams.get('sortOrder') || 'desc',
            priceFilter: url.searchParams.get('priceFilter') || 'all',
            changeFilter: url.searchParams.get('changeFilter') || 'all',
            page: Number.isSafeInteger((page - 1) * 100) ? page : 1
        }
    };
};
