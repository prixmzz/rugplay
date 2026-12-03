import { auth } from '$lib/auth';
import { error, json } from '@sveltejs/kit';
import { db } from '$lib/server/db';
import { user, userPortfolio, coin, transaction, season, seasonParticipant } from '$lib/server/db/schema';
import { eq, and, inArray, asc } from 'drizzle-orm';
import { createNotification } from '$lib/server/notification';
import { publishHoldersUpdate } from '$lib/server/realtime';
import { formatValue } from '$lib/utils';
import { formatTradeAmount, MAX_TRADE_UNITS, parseTradeAmount, tradeAmountNumber } from '$lib/utils/swap';
import { checkAndAwardAchievements } from '$lib/server/achievements';
import { CASH_TRANSFER_FEE_RATE } from '$lib/data/constants';
import type { RequestHandler } from './$types';

interface TransferRequest {
    recipientUsername: string;
    type: 'CASH' | 'COIN';
    amount: number | string;
    coinSymbol?: string;
}

export const POST: RequestHandler = async ({ request }) => {
    const session = await auth.api.getSession({
        headers: request.headers
    });

    if (!session?.user) {
        throw error(401, 'Not authenticated');
    } try {
        const { recipientUsername, type, amount: requestedAmount, coinSymbol }: Partial<TransferRequest> =
            (await request.json().catch(() => null)) ?? {};

        if (typeof recipientUsername !== 'string' || !recipientUsername || (type !== 'CASH' && type !== 'COIN') ||
            (typeof requestedAmount !== 'number' && !(type === 'COIN' && typeof requestedAmount === 'string'))) {
            throw error(400, 'Invalid transfer parameters');
        }

        const amount = Number(requestedAmount);
        if (!Number.isFinite(amount) || amount <= 0) throw error(400, 'Invalid transfer amount');

        if (amount > Number.MAX_SAFE_INTEGER) {
            throw error(400, 'Transfer amount too large');
        }

        if (type === 'CASH' && amount < 10) {
            throw error(400, 'Cash transfers require a minimum of $10.00');
        }

        if (type === 'COIN' && (typeof coinSymbol !== 'string' || !coinSymbol)) {
            throw error(400, 'Coin symbol required for coin transfers');
        }

        const senderId = Number(session.user.id);

        const afterCommit: Array<() => Promise<unknown>> = [];
        const response = await db.transaction(async (tx) => {
            const [recipient] = await tx.select({ id: user.id }).from(user)
                .where(eq(user.username, recipientUsername)).limit(1);
            if (!recipient) throw error(404, 'Recipient not found');

            const participants = await tx.select({
                id: user.id, username: user.username, baseCurrencyBalance: user.baseCurrencyBalance
            }).from(user).where(inArray(user.id, [senderId, recipient.id]))
                .orderBy(asc(user.id)).for('update');
            const senderData = participants.find(participant => participant.id === senderId);
            const recipientData = participants.find(participant => participant.id === recipient.id);
            if (!senderData) throw error(404, 'Sender not found');
            if (!recipientData) throw error(404, 'Recipient not found');

            if (senderData.id === recipientData.id) {
                throw error(400, 'Cannot transfer to yourself');
            }

            const [recipientSeasonEntry] = await tx
                .select({ id: seasonParticipant.id })
                .from(seasonParticipant)
                .innerJoin(season, eq(season.id, seasonParticipant.seasonId))
                .where(and(
                    eq(seasonParticipant.userId, recipientData.id),
                    eq(season.status, 'ACTIVE')
                ))
                .limit(1);

            if (recipientSeasonEntry) {
                throw error(400, 'This player is competing in a season and cannot receive transfers');
            }

            if (type === 'CASH') {
                const senderBalance = Number(senderData.baseCurrencyBalance);
                if (senderBalance < amount) {
                    throw error(400, `Insufficient funds. You have $${senderBalance.toFixed(2)} but trying to send $${amount.toFixed(2)}`);
                }

                const recipientBalance = Number(recipientData.baseCurrencyBalance);

                const feeAmount = amount * CASH_TRANSFER_FEE_RATE;
                const amountReceived = amount - feeAmount;

                await tx
                    .update(user)
                    .set({
                        baseCurrencyBalance: (senderBalance - amount).toFixed(8),
                        updatedAt: new Date()
                    })
                    .where(eq(user.id, senderId));

                await tx
                    .update(user)
                    .set({
                        baseCurrencyBalance: (recipientBalance + amountReceived).toFixed(8),
                        updatedAt: new Date()
                    })
                    .where(eq(user.id, recipientData.id));

                await tx.insert(transaction).values({
                    userId: senderId,
                    coinId: 1,
                    type: 'TRANSFER_OUT',
                    quantity: '0',
                    pricePerCoin: '1',
                    totalBaseCurrencyAmount: amount.toString(),
                    timestamp: new Date(),
                    senderUserId: senderId,
                    recipientUserId: recipientData.id
                });

                await tx.insert(transaction).values({
                    userId: recipientData.id,
                    coinId: 1,
                    type: 'TRANSFER_IN',
                    quantity: '0',
                    pricePerCoin: '1',
                    totalBaseCurrencyAmount: amountReceived.toString(),
                    timestamp: new Date(),
                    senderUserId: senderId,
                    recipientUserId: recipientData.id
                });

                afterCommit.push(async () => {
                    await createNotification(
                        recipientData.id.toString(),
                        'TRANSFER',
                        'Money received!',
                        `You received ${formatValue(amountReceived)} from @${senderData.username}`,
                        `/user/${senderData.id}`
                    );
                });

                afterCommit.push(() => checkAndAwardAchievements(senderId, ['social']));

                return json({
                    success: true,
                    type: 'CASH',
                    amount,
                    feePaid: feeAmount,
                    feeRate: CASH_TRANSFER_FEE_RATE,
                    amountReceived,
                    recipient: recipientData.username,
                    newBalance: senderBalance - amount
                });

            } else {
                const transferQuantity = parseTradeAmount(requestedAmount);
                if (!transferQuantity) throw error(400, 'Invalid coin amount');
                const amountExact = formatTradeAmount(transferQuantity);
                const transferredAmount = tradeAmountNumber(transferQuantity);
                const normalizedSymbol = coinSymbol!.toUpperCase();

                const [coinData] = await tx
                    .select({ id: coin.id, symbol: coin.symbol, name: coin.name, currentPrice: coin.currentPrice, deletedAt: coin.deletedAt })
                    .from(coin)
                    .where(eq(coin.symbol, normalizedSymbol))
                    .for('no key update')
                    .limit(1);

                if (!coinData) {
                    throw error(404, 'Coin not found');
                }
                if (coinData.deletedAt) throw error(400, 'Deleted coins cannot be transferred');

                const coinPrice = Number(coinData.currentPrice) || 0;
                const estimatedValue = transferredAmount * coinPrice;

                if (estimatedValue < 10) {
                    throw error(400, `Coin transfers require a minimum estimated value of $10.00. ${amountExact} ${coinData.symbol} is worth approximately $${estimatedValue.toFixed(2)}`);
                }
                const valueUnits = parseTradeAmount(estimatedValue);
                if (valueUnits === null) throw error(400, 'Transfer value is outside the supported range');
                const totalValue = formatTradeAmount(valueUnits);

                const [senderHolding] = await tx
                    .select({
                        quantity: userPortfolio.quantity
                    })
                    .from(userPortfolio)
                    .where(and(
                        eq(userPortfolio.userId, senderId),
                        eq(userPortfolio.coinId, coinData.id)
                    ))
                    .for('update')
                    .limit(1);

                const availableQuantity = parseTradeAmount(senderHolding?.quantity ?? '0') ?? 0n;
                if (availableQuantity < transferQuantity) {
                    throw error(400, `Insufficient ${coinData.symbol}. You have ${formatTradeAmount(availableQuantity)} but are trying to send ${amountExact}`);
                }

                const [recipientHolding] = await tx
                    .select({ quantity: userPortfolio.quantity })
                    .from(userPortfolio)
                    .where(and(
                        eq(userPortfolio.userId, recipientData.id),
                        eq(userPortfolio.coinId, coinData.id)
                    ))
                    .for('update')
                    .limit(1);

                const recipientQuantity = parseTradeAmount(recipientHolding?.quantity ?? '0');
                if (recipientQuantity === null || recipientQuantity + transferQuantity > MAX_TRADE_UNITS) {
                    throw error(400, 'Transfer would exceed the supported coin balance');
                }
                const newRecipientQuantity = formatTradeAmount(recipientQuantity + transferQuantity);

                const remainingQuantity = availableQuantity - transferQuantity;
                if (remainingQuantity > 0n) {
                    await tx
                        .update(userPortfolio)
                        .set({
                            quantity: formatTradeAmount(remainingQuantity),
                            updatedAt: new Date()
                        })
                        .where(and(
                            eq(userPortfolio.userId, senderId),
                            eq(userPortfolio.coinId, coinData.id)
                        ));
                } else {
                    await tx
                        .delete(userPortfolio)
                        .where(and(
                            eq(userPortfolio.userId, senderId),
                            eq(userPortfolio.coinId, coinData.id)
                        ));
                }

                if (recipientHolding) {
                    await tx
                        .update(userPortfolio)
                        .set({
                            quantity: newRecipientQuantity,
                            updatedAt: new Date()
                        })
                        .where(and(
                            eq(userPortfolio.userId, recipientData.id),
                            eq(userPortfolio.coinId, coinData.id)
                        ));
                } else {
                    await tx
                        .insert(userPortfolio)
                        .values({
                            userId: recipientData.id,
                            coinId: coinData.id,
                            quantity: amountExact
                        });
                }

                await tx.insert(transaction).values({
                    userId: senderId,
                    coinId: coinData.id,
                    type: 'TRANSFER_OUT',
                    quantity: amountExact,
                    pricePerCoin: coinData.currentPrice,
                    totalBaseCurrencyAmount: totalValue,
                    timestamp: new Date(),
                    senderUserId: senderId,
                    recipientUserId: recipientData.id
                });

                await tx.insert(transaction).values({
                    userId: recipientData.id,
                    coinId: coinData.id,
                    type: 'TRANSFER_IN',
                    quantity: amountExact,
                    pricePerCoin: coinData.currentPrice,
                    totalBaseCurrencyAmount: totalValue,
                    timestamp: new Date(),
                    senderUserId: senderId,
                    recipientUserId: recipientData.id
                });

                afterCommit.push(async () => {
                    await createNotification(
                        recipientData.id.toString(),
                        'TRANSFER',
                        'Coins received!',
                        `You received ${amountExact} *${coinData.symbol} from @${senderData.username}`,
                        `/coin/${normalizedSymbol}`
                    );
                });
                afterCommit.push(async () => publishHoldersUpdate(normalizedSymbol));

                afterCommit.push(() => checkAndAwardAchievements(senderId, ['social']));

                return json({
                    success: true,
                    type: 'COIN',
                    amount: transferredAmount,
                    amountExact,
                    coinSymbol: coinData.symbol,
                    coinName: coinData.name,
                    recipient: recipientData.username,
                    newQuantity: tradeAmountNumber(remainingQuantity)
                });
            }
        });
        for (const notify of afterCommit) await notify().catch(console.error);
        return response;

    } catch (e) {
        console.error('Transfer error:', e);
        if (e && typeof e === 'object' && 'status' in e) {
            throw e;
        }
        return json({ error: 'Transfer failed' }, { status: 500 });
    }
};
