import { sql } from 'drizzle-orm';
import { coin, transaction, userPortfolio } from '$lib/server/db/schema';

const coinId = sql`${coin}.${sql.identifier(coin.id.name)}`;
const creatorId = sql`${coin}.${sql.identifier(coin.creatorId.name)}`;

export const isBotMarket = sql<boolean>`public.rugplay_is_bot_market(${coinId}, ${creatorId})`;

export const poolQuoteOnly = sql<boolean>`(${isBotMarket} AND NOT EXISTS (
	SELECT 1 FROM ${transaction} AS trade
	WHERE trade.coin_id = ${coinId} AND trade.type IN ('BUY', 'SELL') AND trade.total_base_currency_amount > 0
))`;

export const heldSupply = sql<string>`coalesce((
	SELECT sum(holding.quantity) FROM ${userPortfolio} AS holding
	WHERE holding.coin_id = ${coinId} AND holding.quantity > 0 AND holding.quantity < 'Infinity'::numeric
), 0)`;

export const holdingValue = sql<string>`CASE
	WHEN ${isBotMarket} THEN public.rugplay_pool_exit_value(${userPortfolio.quantity}, ${coin.poolCoinAmount}, ${coin.poolBaseCurrencyAmount})
	ELSE ${userPortfolio.quantity} * ${coin.currentPrice}
END`;
