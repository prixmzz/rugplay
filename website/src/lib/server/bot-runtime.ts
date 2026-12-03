import { makeSignature } from 'better-auth/crypto';
import { dev } from '$app/environment';
import { CRATE_TIERS } from '$lib/data/shop-catalog';
import { twr_difficulty_config } from '$lib/utils';
import { auth } from '$lib/auth';
import { db } from '$lib/server/db';
import { FIXED_SUPPLY, MAX_FOLLOWING, MAX_WATCHLIST_COINS } from '$lib/data/constants';
import { formatTradeAmount, parseTradeAmount, quoteSwap, tradeAmountNumber } from '$lib/utils/swap';
import { botHash, botStyle, chooseBotTrade, MIN_BOT_TRADE, orderPressure, type BotPosition, type MarketSignal } from '$lib/server/bot-strategy';
import { getBlockedBySet, getBlockedSet } from '$lib/server/blocks';
import { redis } from '$lib/server/redis';
import {
	botActivityLog,
	botProfile,
	coin,
	priceHistory,
	stockTracker,
	transaction,
	user,
	userFollow,
	userInventory,
	userPortfolio,
	userWatchlist
} from '$lib/server/db/schema';
import { and, asc, desc, eq, gt, gte, inArray, isNull, lte, ne, or, sql } from 'drizzle-orm';
import { randomInt } from 'node:crypto';

const DAY = 24 * 60 * 60 * 1000;
const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const BOT_AVATAR_PATH = '/icons/bot-avatar.svg';
const STOCK_COIN_ICON_PATH = '/icons/stock-coin.svg';
const CASH_RESERVE = parseTradeAmount(100)!;
const MIN_TRADE_CASH = parseTradeAmount(1)!;

// --- Activity tuning -------------------------------------------------------
const BOT_COUNT = 200;
const MAX_BOTS_PER_TICK = 15;
const CONCURRENT_TURNS = 3;
/** Delay between a bot's turns. */
const MIN_ACTION_DELAY = 85_000;
const MAX_ACTION_DELAY = 320_000;
/** Minimum time between a bot's social actions (comment/follow). */
const SOCIAL_COOLDOWN = 50 * MINUTE;

/** Real-world logo for a company/asset, resolved from its domain. */
function iconForDomain(domain: string): string {
	return `https://www.google.com/s2/favicons?domain=${encodeURIComponent(domain.trim())}&sz=128`;
}

const BOT_SEEDS = [
	{ username: 'rugplay_bot_moxie', name: 'Moxie Bot', prefix: 'MOX' },
	{ username: 'rugplay_bot_chartgremlin', name: 'Chart Gremlin Bot', prefix: 'CHRT' },
	{ username: 'rugplay_bot_dipdonna', name: 'Dip Donna Bot', prefix: 'DIP' },
	{ username: 'rugplay_bot_candlejack', name: 'Candle Jack Bot', prefix: 'CNDL' },
	{ username: 'rugplay_bot_bullseye', name: 'Bullseye Bot', prefix: 'BULL' },
	{ username: 'rugplay_bot_bearish', name: 'Bearish Bot', prefix: 'BEAR' },
	{ username: 'rugplay_bot_exitliquidity', name: 'Exit Liquidity Bot', prefix: 'EXIT' },
	{ username: 'rugplay_bot_hodlharry', name: 'HODL Harry Bot', prefix: 'HODL' },
	{ username: 'rugplay_bot_coinflip', name: 'Coinflip Bot', prefix: 'FLIP' },
	{ username: 'rugplay_bot_wattson', name: 'Wattson Bot', prefix: 'WATT' },
	{ username: 'rugplay_bot_pennywise', name: 'Pennywise Bot', prefix: 'PENY' },
	{ username: 'rugplay_bot_stonks', name: 'Stonks Bot', prefix: 'STON' },
	{ username: 'rugplay_bot_wick', name: 'Wick Flip Bot', prefix: 'WICK' },
	{ username: 'rugplay_bot_bagholder', name: 'Bagholder Bot', prefix: 'BAGS' },
	{ username: 'rugplay_bot_moonshot', name: 'Moonshot Bot', prefix: 'MOON' },
	{ username: 'rugplay_bot_sourcandle', name: 'Sour Candle Bot', prefix: 'SOUR' },
	{ username: 'rugplay_bot_fomo', name: 'FOMO Bot', prefix: 'FOMO' },
	{ username: 'rugplay_bot_sidequest', name: 'Sidequest Bot', prefix: 'SIDE' },
	{ username: 'rugplay_bot_beancounter', name: 'Bean Counter Bot', prefix: 'BEAN' },
	{ username: 'rugplay_bot_sirscam', name: 'Sir Scams-a-Lot Bot', prefix: 'SCAM' },
	{ username: 'rugplay_bot_whale', name: 'Whale Watcher Bot', prefix: 'WHAL' },
	{ username: 'rugplay_bot_sniper', name: 'Sniper Bot', prefix: 'SNIP' },
	{ username: 'rugplay_bot_copycat', name: 'Copycat Bot', prefix: 'COPY' },
	{ username: 'rugplay_bot_degen', name: 'Full Degen Bot', prefix: 'DEGN' },
	{ username: 'rugplay_bot_boomer', name: 'Boomer Bot', prefix: 'BOOM' },
	{ username: 'rugplay_bot_quant', name: 'Quant Bot', prefix: 'QUNT' },
	{ username: 'rugplay_bot_intern', name: 'Unpaid Intern Bot', prefix: 'INTN' },
	{ username: 'rugplay_bot_influencer', name: 'Influencer Bot', prefix: 'INFL' },
	{ username: 'rugplay_bot_arbitrage', name: 'Arbitrage Annie Bot', prefix: 'ARBI' },
	{ username: 'rugplay_bot_paperhands', name: 'Paper Hands Bot', prefix: 'PAPR' },
	{ username: 'rugplay_bot_swing', name: 'Swing Scout Bot', prefix: 'SWNG' },
	{ username: 'rugplay_bot_checkers', name: 'Checkers Bot', prefix: 'CHEK' },
	{ username: 'rugplay_bot_bluechip', name: 'Blue Chip Bot', prefix: 'BLUE' },
	{ username: 'rugplay_bot_paddles', name: 'Paddles Bot', prefix: 'PADL' },
	{ username: 'rugplay_bot_tick', name: 'Tick Tock Bot', prefix: 'TICK' },
	{ username: 'rugplay_bot_sprout', name: 'Sprout Bot', prefix: 'SPRT' },
	{ username: 'rugplay_bot_signal', name: 'Signal Bot', prefix: 'SIGL' },
	{ username: 'rugplay_bot_atlas', name: 'Atlas Bot', prefix: 'ATLS' },
	{ username: 'rugplay_bot_harbor', name: 'Harbor Bot', prefix: 'HBR' },
	{ username: 'rugplay_bot_breakout', name: 'Breakout Bot', prefix: 'BRKO' },
	{ username: 'rugplay_bot_pivot', name: 'Pivot Bot', prefix: 'PIVT' },
	{ username: 'rugplay_bot_stash', name: 'Stash Bot', prefix: 'STSH' }
] as const;

// [ticker, name, basePrice, domain used for the real-world icon]
const STOCK_TUPLES: ReadonlyArray<readonly [string, string, number, string]> = [
	// --- Original big tech / blue chips ---
	['AAPL', 'Apple', 180, 'apple.com'],
	['MSFT', 'Microsoft', 420, 'microsoft.com'],
	['NVDA', 'NVIDIA', 130, 'nvidia.com'],
	['GOOGL', 'Alphabet', 175, 'google.com'],
	['AMZN', 'Amazon', 190, 'amazon.com'],
	['TSLA', 'Tesla', 250, 'tesla.com'],
	['META', 'Meta Platforms', 600, 'meta.com'],
	['NFLX', 'Netflix', 650, 'netflix.com'],
	['AMD', 'AMD', 160, 'amd.com'],
	['INTC', 'Intel', 25, 'intel.com'],
	['ORCL', 'Oracle', 180, 'oracle.com'],
	['JPM', 'JPMorgan Chase', 280, 'jpmorganchase.com'],
	['V', 'Visa', 350, 'visa.com'],
	['WMT', 'Walmart', 95, 'walmart.com'],
	['COST', 'Costco', 900, 'costco.com'],
	['DIS', 'Disney', 110, 'disney.com'],
	['KO', 'Coca-Cola', 70, 'coca-colacompany.com'],
	['PEP', 'PepsiCo', 150, 'pepsico.com'],
	['BA', 'Boeing', 200, 'boeing.com'],
	['UBER', 'Uber', 80, 'uber.com'],
	['PLTR', 'Palantir', 100, 'palantir.com'],
	['SPOT', 'Spotify', 550, 'spotify.com'],
	['AIR', 'Airbus', 160, 'airbus.com'],
	['TSM', 'Taiwan Semiconductor', 180, 'tsmc.com'],
	['AVGO', 'Broadcom', 200, 'broadcom.com'],
	['QCOM', 'Qualcomm', 170, 'qualcomm.com'],
	['CRM', 'Salesforce', 300, 'salesforce.com'],
	['IBM', 'IBM', 220, 'ibm.com'],
	['SAP', 'SAP', 250, 'sap.com'],
	['CSCO', 'Cisco', 60, 'cisco.com'],
	['SHOP', 'Shopify', 100, 'shopify.com'],
	['CAT', 'Caterpillar', 350, 'caterpillar.com'],
	['DE', 'John Deere', 400, 'deere.com'],
	['F', 'Ford', 12, 'ford.com'],
	['GM', 'General Motors', 45, 'gm.com'],
	['TM', 'Toyota', 190, 'toyota.com'],
	['SONY', 'Sony', 90, 'sony.com'],
	['NKE', 'Nike', 75, 'nike.com'],
	['MCD', "McDonald's", 300, 'mcdonalds.com'],
	['SBUX', 'Starbucks', 100, 'starbucks.com'],
	['JNJ', 'Johnson & Johnson', 160, 'jnj.com'],
	['LLY', 'Eli Lilly', 800, 'lilly.com'],
	['PFE', 'Pfizer', 30, 'pfizer.com'],
	['UNH', 'UnitedHealth Group', 500, 'unitedhealthgroup.com'],
	['XOM', 'ExxonMobil', 120, 'exxonmobil.com'],
	['CVX', 'Chevron', 160, 'chevron.com'],
	['LMT', 'Lockheed Martin', 450, 'lockheedmartin.com'],
	['RTX', 'RTX', 125, 'rtx.com'],
	['NOC', 'Northrop Grumman', 480, 'northropgrumman.com'],
	['UPS', 'UPS', 140, 'ups.com'],
	['FDX', 'FedEx', 250, 'fedex.com'],
	['ABNB', 'Airbnb', 150, 'airbnb.com'],
	['BKNG', 'Booking Holdings', 4000, 'booking.com'],
	['PYPL', 'PayPal', 70, 'paypal.com'],
	['MA', 'Mastercard', 500, 'mastercard.com'],
	['BAC', 'Bank of America', 40, 'bankofamerica.com'],
	['GS', 'Goldman Sachs', 450, 'goldmansachs.com'],
	['MS', 'Morgan Stanley', 110, 'morganstanley.com'],
	['WFC', 'Wells Fargo', 80, 'wellsfargo.com'],
	['GE', 'GE Aerospace', 200, 'ge.com'],
	['T', 'AT&T', 18, 'att.com'],
	['VZ', 'Verizon', 40, 'verizon.com'],
	['ASML', 'ASML', 800, 'asml.com'],
	['ARM', 'Arm Holdings', 150, 'arm.com'],
	['ADBE', 'Adobe', 500, 'adobe.com'],
	['DELL', 'Dell Technologies', 120, 'dell.com'],
	['HPQ', 'HP', 35, 'hp.com'],
	['EBAY', 'eBay', 55, 'ebay.com'],
	['TGT', 'Target', 140, 'target.com'],
	['HD', 'Home Depot', 350, 'homedepot.com'],
	['LOW', "Lowe's", 250, 'lowes.com'],
	['MRK', 'Merck', 120, 'merck.com'],
	['ABBV', 'AbbVie', 200, 'abbvie.com'],
	['MRNA', 'Moderna', 100, 'modernatx.com'],
	['COP', 'ConocoPhillips', 120, 'conocophillips.com'],
	['BP', 'BP', 35, 'bp.com'],
	['SHEL', 'Shell', 70, 'shell.com'],
	['DAL', 'Delta Air Lines', 50, 'delta.com'],
	['MAR', 'Marriott', 250, 'marriott.com'],

	// --- Aerospace, defence & aviation ---
	['BAE', 'BAE Systems', 18, 'baesystems.com'],
	['RR', 'Rolls-Royce', 6, 'rolls-royce.com'],
	['SAF', 'Safran', 230, 'safran-group.com'],
	['HON', 'Honeywell', 210, 'honeywell.com'],
	['EMBR', 'Embraer', 35, 'embraer.com'],
	['GD', 'General Dynamics', 290, 'gd.com'],
	['HII', 'Huntington Ingalls', 230, 'hii.com'],
	['TXT', 'Textron', 80, 'textron.com'],
	['LHX', 'L3Harris', 230, 'l3harris.com'],
	['RHM', 'Rheinmetall', 600, 'rheinmetall.com'],
	['TDG', 'TransDigm', 1300, 'transdigm.com'],
	['UAL', 'United Airlines', 90, 'united.com'],
	['AAL', 'American Airlines', 15, 'aa.com'],
	['LUV', 'Southwest Airlines', 30, 'southwest.com'],
	['JBLU', 'JetBlue', 6, 'jetblue.com'],
	['RYA', 'Ryanair', 22, 'ryanair.com'],
	['EZJ', 'easyJet', 6, 'easyjet.com'],
	['IAG', 'International Airlines Group', 3, 'iairgroup.com'],
	['LHA', 'Lufthansa', 7, 'lufthansa.com'],
	['AF', 'Air France-KLM', 10, 'airfranceklm.com'],

	// --- Cars & transport ---
	['VOW', 'Volkswagen', 105, 'vw.com'],
	['BMW', 'BMW', 90, 'bmw.com'],
	['MBG', 'Mercedes-Benz', 60, 'mercedes-benz.com'],
	['POR', 'Porsche', 45, 'porsche.com'],
	['RACE', 'Ferrari', 450, 'ferrari.com'],
	['STLA', 'Stellantis', 14, 'stellantis.com'],
	['HMC', 'Honda', 32, 'honda.com'],
	['NSAN', 'Nissan', 4, 'nissan-global.com'],
	['HYUN', 'Hyundai', 55, 'hyundai.com'],
	['RIVN', 'Rivian', 14, 'rivian.com'],
	['LCID', 'Lucid', 3, 'lucidmotors.com'],
	['NIO', 'NIO', 5, 'nio.com'],
	['BYD', 'BYD', 60, 'byd.com'],
	['XPEV', 'XPeng', 15, 'xpeng.com'],
	['HOG', 'Harley-Davidson', 35, 'harley-davidson.com'],
	['LYFT', 'Lyft', 14, 'lyft.com'],
	['DASH', 'DoorDash', 160, 'doordash.com'],

	// --- Software, cloud & internet ---
	['SNOW', 'Snowflake', 150, 'snowflake.com'],
	['NET', 'Cloudflare', 110, 'cloudflare.com'],
	['DDOG', 'Datadog', 130, 'datadoghq.com'],
	['CRWD', 'CrowdStrike', 350, 'crowdstrike.com'],
	['PANW', 'Palo Alto Networks', 190, 'paloaltonetworks.com'],
	['ZS', 'Zscaler', 200, 'zscaler.com'],
	['OKTA', 'Okta', 95, 'okta.com'],
	['MDB', 'MongoDB', 280, 'mongodb.com'],
	['TEAM', 'Atlassian', 220, 'atlassian.com'],
	['NOW', 'ServiceNow', 900, 'servicenow.com'],
	['WDAY', 'Workday', 260, 'workday.com'],
	['INTU', 'Intuit', 650, 'intuit.com'],
	['ZM', 'Zoom', 80, 'zoom.us'],
	['DOCU', 'DocuSign', 80, 'docusign.com'],
	['TWLO', 'Twilio', 100, 'twilio.com'],
	['XYZ', 'Block', 75, 'block.xyz'],
	['COIN', 'Coinbase', 250, 'coinbase.com'],
	['HOOD', 'Robinhood', 40, 'robinhood.com'],
	['SOFI', 'SoFi', 15, 'sofi.com'],
	['AFRM', 'Affirm', 60, 'affirm.com'],
	['RBLX', 'Roblox', 55, 'roblox.com'],
	['U', 'Unity', 25, 'unity.com'],
	['SNAP', 'Snap', 11, 'snap.com'],
	['PINS', 'Pinterest', 35, 'pinterest.com'],
	['RDDT', 'Reddit', 150, 'reddit.com'],
	['DUOL', 'Duolingo', 350, 'duolingo.com'],
	['MTCH', 'Match Group', 33, 'mtch.com'],
	['ETSY', 'Etsy', 60, 'etsy.com'],
	['PTON', 'Peloton', 8, 'onepeloton.com'],
	['ROKU', 'Roku', 80, 'roku.com'],
	['TTD', 'The Trade Desk', 100, 'thetradedesk.com'],
	['APP', 'AppLovin', 350, 'applovin.com'],
	['X', 'X', 40, 'x.com'],
	['ZG', 'Zillow', 75, 'zillow.com'],
	['YELP', 'Yelp', 35, 'yelp.com'],
	['GRMN', 'Garmin', 200, 'garmin.com'],
	['ADSK', 'Autodesk', 300, 'autodesk.com'],
	['FTNT', 'Fortinet', 100, 'fortinet.com'],
	['PATH', 'UiPath', 13, 'uipath.com'],
	['GTLB', 'GitLab', 50, 'gitlab.com'],
	['VRSN', 'VeriSign', 220, 'verisign.com'],
	['GDDY', 'GoDaddy', 160, 'godaddy.com'],
	['WIX', 'Wix', 200, 'wix.com'],
	['SQSP', 'Squarespace', 45, 'squarespace.com'],

	// --- Semiconductors & hardware ---
	['MU', 'Micron', 110, 'micron.com'],
	['TXN', 'Texas Instruments', 190, 'ti.com'],
	['LRCX', 'Lam Research', 80, 'lamresearch.com'],
	['AMAT', 'Applied Materials', 190, 'appliedmaterials.com'],
	['KLAC', 'KLA', 750, 'kla.com'],
	['ADI', 'Analog Devices', 220, 'analog.com'],
	['NXPI', 'NXP', 230, 'nxp.com'],
	['ON', 'onsemi', 65, 'onsemi.com'],
	['MRVL', 'Marvell', 80, 'marvell.com'],
	['SMCI', 'Super Micro Computer', 40, 'supermicro.com'],
	['WDC', 'Western Digital', 60, 'westerndigital.com'],
	['STX', 'Seagate', 100, 'seagate.com'],
	['ANET', 'Arista Networks', 100, 'arista.com'],
	['LOGI', 'Logitech', 90, 'logitech.com'],
	['SSNL', 'Samsung', 55, 'samsung.com'],
	['SKH', 'SK Hynix', 150, 'skhynix.com'],
	['XIAO', 'Xiaomi', 5, 'mi.com'],
	['LNVO', 'Lenovo', 1, 'lenovo.com'],
	['ASUS', 'ASUS', 15, 'asus.com'],
	['CRSR', 'Corsair', 10, 'corsair.com'],
	['RZR', 'Razer', 4, 'razer.com'],
	['GPRO', 'GoPro', 2, 'gopro.com'],
	['SONO', 'Sonos', 15, 'sonos.com'],

	// --- Telecom, media & gaming ---
	['TMUS', 'T-Mobile', 220, 't-mobile.com'],
	['CMCSA', 'Comcast', 40, 'comcast.com'],
	['CHTR', 'Charter', 400, 'charter.com'],
	['WBD', 'Warner Bros. Discovery', 10, 'wbd.com'],
	['PARA', 'Paramount', 12, 'paramount.com'],
	['NYT', 'New York Times', 55, 'nytimes.com'],
	['NTDO', 'Nintendo', 14, 'nintendo.com'],
	['EA', 'Electronic Arts', 150, 'ea.com'],
	['TTWO', 'Take-Two', 200, 'take2games.com'],
	['UBI', 'Ubisoft', 10, 'ubisoft.com'],
	['ATVI', 'Activision', 95, 'activision.com'],
	['SEGA', 'Sega', 20, 'sega.com'],
	['CAPC', 'Capcom', 30, 'capcom.com'],
	['KONM', 'Konami', 90, 'konami.com'],
	['WMG', 'Warner Music Group', 30, 'wmg.com'],
	['UMG', 'Universal Music Group', 26, 'universalmusic.com'],
	['LYV', 'Live Nation', 130, 'livenation.com'],
	['VOD', 'Vodafone', 1, 'vodafone.com'],
	['BT', 'BT Group', 2, 'bt.com'],
	['ORAN', 'Orange', 12, 'orange.com'],
	['TEF', 'Telefonica', 4, 'telefonica.com'],
	['DTE', 'Deutsche Telekom', 30, 'telekom.com'],

	// --- Asia & emerging markets ---
	['BABA', 'Alibaba', 100, 'alibaba.com'],
	['TCNT', 'Tencent', 50, 'tencent.com'],
	['JD', 'JD.com', 35, 'jd.com'],
	['PDD', 'PDD Holdings', 120, 'pddholdings.com'],
	['BIDU', 'Baidu', 95, 'baidu.com'],
	['NTES', 'NetEase', 100, 'netease.com'],
	['BILI', 'Bilibili', 20, 'bilibili.com'],
	['SE', 'Sea Limited', 120, 'sea.com'],
	['GRAB', 'Grab', 5, 'grab.com'],
	['CPNG', 'Coupang', 25, 'coupang.com'],
	['MELI', 'MercadoLibre', 2000, 'mercadolibre.com'],
	['NU', 'Nu Holdings', 13, 'nubank.com.br'],
	['INFY', 'Infosys', 20, 'infosys.com'],
	['TCS', 'Tata Consultancy', 45, 'tcs.com'],
	['TTM', 'Tata Motors', 11, 'tatamotors.com'],
	['RELI', 'Reliance Industries', 35, 'ril.com'],
	['SFTB', 'SoftBank', 50, 'softbank.jp'],
	['HTCH', 'Hitachi', 25, 'hitachi.com'],
	['PANA', 'Panasonic', 11, 'panasonic.com'],
	['TOSH', 'Toshiba', 25, 'global.toshiba'],
	['CANN', 'Canon', 30, 'canon.com'],
	['UNIQ', 'Uniqlo (Fast Retailing)', 320, 'uniqlo.com'],
	['KIA', 'Kia', 80, 'kia.com'],
	['LGES', 'LG Energy Solution', 300, 'lgensol.com'],

	// --- Europe ---
	['SIE', 'Siemens', 190, 'siemens.com'],
	['ALV', 'Allianz', 300, 'allianz.com'],
	['NESN', 'Nestle', 95, 'nestle.com'],
	['ROG', 'Roche', 300, 'roche.com'],
	['NVS', 'Novartis', 105, 'novartis.com'],
	['AZN', 'AstraZeneca', 70, 'astrazeneca.com'],
	['GSK', 'GSK', 20, 'gsk.com'],
	['NVO', 'Novo Nordisk', 120, 'novonordisk.com'],
	['SNY', 'Sanofi', 50, 'sanofi.com'],
	['BAYN', 'Bayer', 25, 'bayer.com'],
	['UL', 'Unilever', 60, 'unilever.com'],
	['DEO', 'Diageo', 130, 'diageo.com'],
	['HSBC', 'HSBC', 45, 'hsbc.com'],
	['BARC', 'Barclays', 3, 'barclays.com'],
	['LLOY', 'Lloyds', 1, 'lloydsbank.com'],
	['UBS', 'UBS', 30, 'ubs.com'],
	['DB', 'Deutsche Bank', 18, 'db.com'],
	['BNP', 'BNP Paribas', 65, 'bnpparibas.com'],
	['SAN', 'Santander', 5, 'santander.com'],
	['ING', 'ING', 17, 'ing.com'],
	['TSCO', 'Tesco', 4, 'tesco.com'],
	['ADYN', 'Adyen', 1500, 'adyen.com'],
	['MC', 'LVMH', 700, 'lvmh.com'],
	['RMS', 'Hermes', 2500, 'hermes.com'],
	['KER', 'Kering', 250, 'kering.com'],
	['ADS', 'Adidas', 220, 'adidas.com'],
	['PUM', 'Puma', 25, 'puma.com'],
	['ITX', 'Inditex (Zara)', 50, 'inditex.com'],
	['HM', 'H&M', 14, 'hm.com'],
	['LOR', "L'Oreal", 400, 'loreal.com'],
	['DAN', 'Danone', 65, 'danone.com'],
	['HEIA', 'Heineken', 90, 'theheinekencompany.com'],
	['AIRP', 'Air Liquide', 190, 'airliquide.com'],
	['SCHN', 'Schneider Electric', 250, 'se.com'],
	['ABB', 'ABB', 55, 'abb.com'],
	['VOLV', 'Volvo', 28, 'volvogroup.com'],
	['ERIC', 'Ericsson', 8, 'ericsson.com'],
	['NOK', 'Nokia', 4, 'nokia.com'],
	['IKEA', 'IKEA (Ingka)', 100, 'ikea.com'],
	['LEGO', 'LEGO', 120, 'lego.com'],
	['SPAR', 'Spar', 12, 'spar.com'],
	['ZAL', 'Zalando', 30, 'zalando.com'],
	['DLVR', 'Deliveroo', 2, 'deliveroo.com'],

	// --- Finance & insurance ---
	['C', 'Citigroup', 70, 'citigroup.com'],
	['BLK', 'BlackRock', 950, 'blackrock.com'],
	['BX', 'Blackstone', 170, 'blackstone.com'],
	['KKR', 'KKR', 130, 'kkr.com'],
	['SCHW', 'Charles Schwab', 80, 'schwab.com'],
	['AXP', 'American Express', 280, 'americanexpress.com'],
	['COF', 'Capital One', 180, 'capitalone.com'],
	['USB', 'U.S. Bancorp', 45, 'usbank.com'],
	['PNC', 'PNC', 190, 'pnc.com'],
	['SPGI', 'S&P Global', 500, 'spglobal.com'],
	['MCO', "Moody's", 480, 'moodys.com'],
	['ICE', 'Intercontinental Exchange', 150, 'ice.com'],
	['CME', 'CME Group', 230, 'cmegroup.com'],
	['BRK', 'Berkshire Hathaway', 480, 'berkshirehathaway.com'],
	['AIG', 'AIG', 80, 'aig.com'],
	['MET', 'MetLife', 80, 'metlife.com'],
	['PGR', 'Progressive', 250, 'progressive.com'],
	['CB', 'Chubb', 280, 'chubb.com'],
	['RY', 'Royal Bank of Canada', 120, 'rbc.com'],
	['TD', 'TD Bank', 60, 'td.com'],
	['WISE', 'Wise', 10, 'wise.com'],
	['KLRN', 'Klarna', 30, 'klarna.com'],
	['STRP', 'Stripe', 90, 'stripe.com'],
	['RVLT', 'Revolut', 45, 'revolut.com'],

	// --- Consumer, food, retail & leisure ---
	['LULU', 'Lululemon', 300, 'lululemon.com'],
	['UA', 'Under Armour', 7, 'underarmour.com'],
	['TJX', 'TJX', 120, 'tjx.com'],
	['ULTA', 'Ulta Beauty', 400, 'ulta.com'],
	['EL', 'Estee Lauder', 80, 'elcompanies.com'],
	['PG', 'Procter & Gamble', 170, 'pg.com'],
	['CL', 'Colgate-Palmolive', 95, 'colgatepalmolive.com'],
	['KMB', 'Kimberly-Clark', 140, 'kimberly-clark.com'],
	['MDLZ', 'Mondelez', 65, 'mondelezinternational.com'],
	['HSY', 'Hershey', 170, 'thehersheycompany.com'],
	['GIS', 'General Mills', 65, 'generalmills.com'],
	['KHC', 'Kraft Heinz', 30, 'kraftheinzcompany.com'],
	['MNST', 'Monster Beverage', 55, 'monsterenergy.com'],
	['CELH', 'Celsius', 35, 'celsius.com'],
	['STZ', 'Constellation Brands', 230, 'cbrands.com'],
	['BUD', 'Anheuser-Busch InBev', 60, 'ab-inbev.com'],
	['PM', 'Philip Morris', 120, 'pmi.com'],
	['MO', 'Altria', 55, 'altria.com'],
	['CMG', 'Chipotle', 55, 'chipotle.com'],
	['YUM', 'Yum! Brands', 140, 'yum.com'],
	['DPZ', "Domino's", 450, 'dominos.com'],
	['QSR', 'Restaurant Brands (Burger King)', 70, 'rbi.com'],
	['WEN', "Wendy's", 17, 'wendys.com'],
	['KDP', 'Keurig Dr Pepper', 33, 'keurigdrpepper.com'],
	['KRSP', 'Krispy Kreme', 9, 'krispykreme.com'],
	['GME', 'GameStop', 25, 'gamestop.com'],
	['AMC', 'AMC Entertainment', 4, 'amctheatres.com'],
	['BBY', 'Best Buy', 85, 'bestbuy.com'],
	['KR', 'Kroger', 60, 'kroger.com'],
	['DG', 'Dollar General', 80, 'dollargeneral.com'],
	['CVS', 'CVS Health', 55, 'cvs.com'],
	['WBA', 'Walgreens', 10, 'walgreens.com'],
	['EXPE', 'Expedia', 150, 'expedia.com'],
	['TRIP', 'Tripadvisor', 15, 'tripadvisor.com'],
	['RCL', 'Royal Caribbean', 230, 'royalcaribbean.com'],
	['CCL', 'Carnival', 25, 'carnival.com'],
	['NCLH', 'Norwegian Cruise Line', 20, 'ncl.com'],
	['HLT', 'Hilton', 240, 'hilton.com'],
	['H', 'Hyatt', 150, 'hyatt.com'],
	['IHG', 'IHG Hotels', 110, 'ihg.com'],
	['LVS', 'Las Vegas Sands', 50, 'sands.com'],
	['MGM', 'MGM Resorts', 35, 'mgmresorts.com'],
	['DKNG', 'DraftKings', 40, 'draftkings.com'],
	['TPR', 'Tapestry (Coach)', 75, 'tapestry.com'],
	['RL', 'Ralph Lauren', 220, 'ralphlauren.com'],
	['HAS', 'Hasbro', 70, 'hasbro.com'],
	['MAT', 'Mattel', 20, 'mattel.com'],

	// --- Energy, industrials & materials ---
	['SLB', 'Schlumberger', 45, 'slb.com'],
	['OXY', 'Occidental', 50, 'oxy.com'],
	['EOG', 'EOG Resources', 125, 'eogresources.com'],
	['MPC', 'Marathon Petroleum', 160, 'marathonpetroleum.com'],
	['PSX', 'Phillips 66', 130, 'phillips66.com'],
	['TTE', 'TotalEnergies', 60, 'totalenergies.com'],
	['EQNR', 'Equinor', 26, 'equinor.com'],
	['NEE', 'NextEra Energy', 75, 'nexteraenergy.com'],
	['DUK', 'Duke Energy', 110, 'duke-energy.com'],
	['ENPH', 'Enphase', 70, 'enphase.com'],
	['FSLR', 'First Solar', 190, 'firstsolar.com'],
	['PLUG', 'Plug Power', 2, 'plugpower.com'],
	['MMM', '3M', 130, '3m.com'],
	['EMR', 'Emerson', 120, 'emerson.com'],
	['ITW', 'Illinois Tool Works', 260, 'itw.com'],
	['ETN', 'Eaton', 330, 'eaton.com'],
	['LIN', 'Linde', 450, 'linde.com'],
	['DOW', 'Dow', 45, 'dow.com'],
	['NUE', 'Nucor', 130, 'nucor.com'],
	['FCX', 'Freeport-McMoRan', 40, 'fcx.com'],
	['NEM', 'Newmont', 50, 'newmont.com'],
	['RIO', 'Rio Tinto', 60, 'riotinto.com'],
	['BHP', 'BHP', 55, 'bhp.com'],
	['VALE', 'Vale', 10, 'vale.com'],
	['CARR', 'Carrier', 65, 'carrier.com'],
	['OTIS', 'Otis', 95, 'otis.com'],
	['WM', 'Waste Management', 210, 'wm.com'],
	['ABT', 'Abbott', 120, 'abbott.com'],

	// --- Healthcare & biotech ---
	['TMO', 'Thermo Fisher', 530, 'thermofisher.com'],
	['DHR', 'Danaher', 230, 'danaher.com'],
	['MDT', 'Medtronic', 85, 'medtronic.com'],
	['ISRG', 'Intuitive Surgical', 550, 'intuitive.com'],
	['SYK', 'Stryker', 370, 'stryker.com'],
	['BSX', 'Boston Scientific', 90, 'bostonscientific.com'],
	['GILD', 'Gilead', 90, 'gilead.com'],
	['AMGN', 'Amgen', 290, 'amgen.com'],
	['REGN', 'Regeneron', 750, 'regeneron.com'],
	['VRTX', 'Vertex', 460, 'vrtx.com'],
	['BMY', 'Bristol Myers Squibb', 55, 'bms.com'],
	['BIIB', 'Biogen', 180, 'biogen.com'],
	['CI', 'Cigna', 320, 'cigna.com'],
	['ELV', 'Elevance Health', 400, 'elevancehealth.com'],
	['HUM', 'Humana', 280, 'humana.com'],
	['HCA', 'HCA Healthcare', 350, 'hcahealthcare.com'],
	['ZTS', 'Zoetis', 170, 'zoetis.com'],
	['NVAX', 'Novavax', 8, 'novavax.com'],
	['ILMN', 'Illumina', 120, 'illumina.com'],
	['TDOC', 'Teladoc', 9, 'teladoc.com'],

	// --- AI labs & hot private companies (for fun) ---
	['OPAI', 'OpenAI', 500, 'openai.com'],
	['ANTH', 'Anthropic', 450, 'anthropic.com'],
	['XAI', 'xAI', 300, 'x.ai'],
	['MSTL', 'Mistral AI', 80, 'mistral.ai'],
	['HGFC', 'Hugging Face', 60, 'huggingface.co'],
	['SPCX', 'SpaceX', 350, 'spacex.com'],
	['BLUE', 'Blue Origin', 150, 'blueorigin.com'],
	['BYTE', 'ByteDance (TikTok)', 200, 'bytedance.com'],
	['DSCD', 'Discord', 45, 'discord.com'],
	['VLVE', 'Valve (Steam)', 400, 'valvesoftware.com'],
	['EPIC', 'Epic Games', 90, 'epicgames.com'],
	['MOJG', 'Mojang (Minecraft)', 70, 'minecraft.net'],
	['TWCH', 'Twitch', 25, 'twitch.tv'],
	['YT', 'YouTube', 120, 'youtube.com'],
	['WIKI', 'Wikipedia', 5, 'wikipedia.org'],
	['LNKD', 'LinkedIn', 100, 'linkedin.com'],
	['WAPP', 'WhatsApp', 40, 'whatsapp.com'],
	['IG', 'Instagram', 90, 'instagram.com'],
	['MOZ', 'Mozilla', 12, 'mozilla.org'],
	['VCRL', 'Vercel', 55, 'vercel.com'],
	['SBLT', 'Supabase', 40, 'supabase.com'],
	['SVLT', 'Svelte', 15, 'svelte.dev'],

	// --- Crypto (real-world logos) ---
	['BTC', 'Bitcoin', 95000, 'bitcoin.org'],
	['ETH', 'Ethereum', 3500, 'ethereum.org'],
	['SOL', 'Solana', 200, 'solana.com'],
	['BNB', 'BNB', 650, 'bnbchain.org'],
	['XRP', 'XRP', 2.5, 'ripple.com'],
	['DOGE', 'Dogecoin', 0.4, 'dogecoin.com'],
	['ADA', 'Cardano', 0.9, 'cardano.org'],
	['AVAX', 'Avalanche', 40, 'avax.network'],
	['DOT', 'Polkadot', 7, 'polkadot.network'],
	['LINK', 'Chainlink', 20, 'chain.link'],
	['LTC', 'Litecoin', 100, 'litecoin.org'],
	['BCH', 'Bitcoin Cash', 450, 'bitcoincash.org'],
	['XLM', 'Stellar', 0.4, 'stellar.org'],
	['ATOM', 'Cosmos', 8, 'cosmos.network'],
	['UNI', 'Uniswap', 12, 'uniswap.org'],
	['SHIB', 'Shiba Inu', 0.00002, 'shibatoken.com'],
	['PEPE', 'Pepe', 0.00001, 'pepe.vip'],
	['TON', 'Toncoin', 5.5, 'ton.org'],
	['TRX', 'TRON', 0.25, 'tron.network'],
	['POL', 'Polygon', 0.5, 'polygon.technology'],
	['NEAR', 'NEAR Protocol', 5, 'near.org'],
	['APT', 'Aptos', 9, 'aptosfoundation.org'],
	['ARB', 'Arbitrum', 0.8, 'arbitrum.io'],
	['OP', 'Optimism', 1.8, 'optimism.io'],
	['FIL', 'Filecoin', 5, 'filecoin.io'],
	['ICP', 'Internet Computer', 10, 'internetcomputer.org'],
	['HBAR', 'Hedera', 0.3, 'hedera.com'],
	['AAVE', 'Aave', 300, 'aave.com'],
	['XMR', 'Monero', 200, 'getmonero.org'],
	['ETC', 'Ethereum Classic', 25, 'ethereumclassic.org'],
	['ALGO', 'Algorand', 0.4, 'algorand.co'],
	['SUI', 'Sui', 4, 'sui.io'],
	['INJ', 'Injective', 25, 'injective.com'],
	['BONK', 'Bonk', 0.00003, 'bonkcoin.com'],
	['FLOKI', 'Floki', 0.0002, 'floki.com'],
	['USDT', 'Tether', 1, 'tether.to'],
	['USDC', 'USD Coin', 1, 'circle.com'],
	['MKR', 'Maker', 1500, 'sky.money'],
	['CRO', 'Cronos', 0.2, 'cronos.org'],
	['VET', 'VeChain', 0.05, 'vechain.org'],
	['RNDR', 'Render', 7, 'rendernetwork.com'],

	// --- Commodities, indices & ETFs ---
	['XAU', 'Gold (per oz)', 2600, 'gold.org'],
	['XAG', 'Silver (per oz)', 30, 'silverinstitute.org'],
	['XPT', 'Platinum (per oz)', 950, 'platinuminvestment.com'],
	['WTI', 'Crude Oil (WTI)', 70, 'eia.gov'],
	['NG', 'Natural Gas', 3, 'cmegroup.com'],
	['CU', 'Copper', 4, 'copper.org'],
	['SPY', 'SPDR S&P 500 ETF', 600, 'ssga.com'],
	['QQQ', 'Invesco QQQ', 520, 'invesco.com'],
	['VOO', 'Vanguard S&P 500 ETF', 550, 'vanguard.com'],
	['VTI', 'Vanguard Total Market ETF', 290, 'vanguard.com'],
	['IWM', 'iShares Russell 2000', 220, 'ishares.com'],
	['DIA', 'SPDR Dow Jones ETF', 440, 'ssga.com'],
	['ARKK', 'ARK Innovation ETF', 55, 'ark-invest.com'],
	['GLD', 'SPDR Gold Shares', 240, 'spdrgoldshares.com'],
	['TLT', 'iShares 20+ Year Treasury', 90, 'ishares.com'],
	['VIX', 'Volatility Index', 15, 'cboe.com']
];

const STOCK_SEEDS = STOCK_TUPLES.map(([ticker, name, seedPrice, domain]) => ({
	ticker,
	name,
	openingLiquidity: Math.round(45 + Math.sqrt(seedPrice) * (6 + botHash(ticker) % 9)),
	icon: iconForDomain(domain)
}));
let tickInProgress = false;
let botAccountsCache: { at: number; bots: BotMember[] } | null = null;
let stockCoinsInitialized = false;

interface BotSeed {
	username: string;
	name: string;
	prefix: string;
}
interface BotMember extends BotSeed {
	id: number;
}
interface BotAccount extends BotMember {
	nextCoinAt: Date;
	nextRugAt: Date;
	lastSocialAt: Date | null;
}

function randomBetween(min: number, max: number): number {
	return min + Math.random() * (max - min);
}

function randomDateInRange(minDelay: number, maxDelay: number): Date {
	return new Date(Date.now() + randomBetween(minDelay, maxDelay));
}

function pickRandom<T>(items: readonly T[]): T {
	return items[randomInt(items.length)];
}

const handleStarts = ['Quiet', 'Turbo', 'Velvet', 'Neon', 'Rusty', 'Solar', 'Bitter', 'Jitter', 'Lucky', 'Copper', 'Hazel', 'Smoky', 'Polar', 'Echo', 'Mint', 'Cosmic', 'Golden', 'Pocket'];
const handleEnds = ['Orchid', 'Badger', 'Circuit', 'Coyote', 'Pilot', 'Kite', 'Mantis', 'Otter', 'Pigeon', 'Lynx', 'Voltage', 'Rook', 'Quill', 'Clover', 'Guppy', 'Harrier'];
const extraSeeds = handleEnds.flatMap(end => handleStarts.map(start => ({
	username: `rugplay_bot_${(start + end).toLowerCase()}`,
	name: `${start} ${end} Bot`
}))).sort((a, b) => botHash(a.username) - botHash(b.username));
const allSeeds = [...BOT_SEEDS, ...extraSeeds];
const managedUsernames = new Set(allSeeds.map(seed => seed.username));
const prefixes = new Map<string, string>(BOT_SEEDS.map(seed => [seed.username, seed.prefix]));

function startingDollars(username: string) {
	const seed = botHash(`${username}:bankroll`);
	const size = (seed % 1000) / 1000;
	return Math.round(850 + size ** 2 * 7200 + (seed % 13 === 0 ? 16_000 : 0)).toString();
}

async function ensureBotAccounts(): Promise<BotMember[]> {
	if (botAccountsCache && Date.now() - botAccountsCache.at < 10 * MINUTE) return botAccountsCache.bots;
	const bots = await db.transaction(async tx => {
		await tx.execute(sql`select pg_advisory_xact_lock(hashtext('rugplay bot roster'))`);
		const columns = { id: user.id, username: user.username, name: user.name, image: user.image, banned: user.isBanned };
		const roster = await tx.select(columns).from(user).where(eq(user.isBot, true)).orderBy(user.id);
		const needed = BOT_COUNT - roster.length;
		if (needed > 0) {
			const occupied = await tx.select({ username: user.username, email: user.email }).from(user).where(or(
				inArray(user.username, allSeeds.map(seed => seed.username)),
				inArray(user.email, allSeeds.map(seed => `${seed.username}@bots.rugplay.invalid`))
			));
			const unavailable = new Set(occupied.flatMap(account => [account.username, account.email]));
			const available = allSeeds.filter(seed => !unavailable.has(seed.username) && !unavailable.has(`${seed.username}@bots.rugplay.invalid`));
			const missing = available.slice(0, needed);
			if (missing.length) {
				const created = await tx.insert(user).values(missing.map(seed => ({
					username: seed.username,
					name: seed.name,
					email: `${seed.username}@bots.rugplay.invalid`,
					bio: `${botStyle(seed.username).name}. Automated Rugplay player trading with simulated dollars.`,
					image: BOT_AVATAR_PATH,
					baseCurrencyBalance: startingDollars(seed.username),
					isBot: true
				}))).onConflictDoNothing().returning(columns);
				roster.push(...created);
			}
		}

		const active = roster.filter(member => !member.banned && managedUsernames.has(member.username));
		if (!active.length) return [];
		const missingImages = active.filter(member => !member.image).map(member => member.id);
		if (missingImages.length) {
			await tx.update(user).set({ image: BOT_AVATAR_PATH }).where(inArray(user.id, missingImages));
		}
		await tx.insert(botProfile).values(active.map(member => ({
			userId: member.id,
			nextActionAt: randomDateInRange(5_000, MAX_ACTION_DELAY),
			nextCoinAt: randomDateInRange(2 * DAY, 8 * DAY),
			nextRugAt: randomDateInRange(3 * HOUR, 2 * DAY)
		}))).onConflictDoNothing();
		await tx.update(botProfile).set({ nextRugAt: sql`now() + interval '6 hours' + random() * interval '36 hours'` })
			.where(and(inArray(botProfile.userId, active.map(member => member.id)), gt(botProfile.nextRugAt, new Date(Date.now() + 2 * DAY))));
		return active.map(({ id, name, username }) => ({
			id, name, username, prefix: prefixes.get(username) ?? `R${(botHash(username) % 1296).toString(36).toUpperCase().padStart(2, '0')}`
		}));
	});
	botAccountsCache = { at: Date.now(), bots };
	return bots;
}

async function ensureStockCoins(bots: BotMember[]): Promise<void> {
	if (stockCoinsInitialized) return;

	const tickers = STOCK_SEEDS.map((stock) => stock.ticker);
	const [markets, tracked] = await Promise.all([
		db.select({ id: coin.id, symbol: coin.symbol, name: coin.name, icon: coin.icon, creatorId: coin.creatorId, currentPrice: coin.currentPrice })
			.from(coin).where(inArray(coin.symbol, tickers)),
		db.select({ ticker: stockTracker.ticker, coinId: stockTracker.coinId }).from(stockTracker)
	]);
	const existingMarkets = new Map(markets.map((market) => [market.symbol, market]));
	const registered = new Map(tracked.map((stock) => [stock.ticker, stock.coinId]));
	const legacyIssuer = bots.find((bot) => bot.username === BOT_SEEDS[0].username)?.id;
	const supply = FIXED_SUPPLY.toString();

	for (const [index, stock] of STOCK_SEEDS.entries()) {
		try {
			const existingCoin = existingMarkets.get(stock.ticker);
			const registeredCoinId = registered.get(stock.ticker);

			if (existingCoin) {
				const legacyStock = existingCoin.creatorId === legacyIssuer && existingCoin.name === stock.name;
				if (!registeredCoinId && legacyStock) {
					const [firstPrice] = await db.select({ price: priceHistory.price }).from(priceHistory)
						.where(eq(priceHistory.coinId, existingCoin.id))
						.orderBy(asc(priceHistory.timestamp), asc(priceHistory.id)).limit(1);
					const reference = firstPrice?.price ?? existingCoin.currentPrice;
					await db.insert(stockTracker).values({
						ticker: stock.ticker, coinId: existingCoin.id, basePrice: reference, referencePrice: reference
					}).onConflictDoNothing();
				}
				if ((registeredCoinId === existingCoin.id || legacyStock) &&
					(!existingCoin.icon || existingCoin.icon === STOCK_COIN_ICON_PATH)) {
					await db.update(coin).set({ icon: stock.icon }).where(eq(coin.id, existingCoin.id));
				}
				continue;
			}
			if (registeredCoinId) continue;

			const issuerId = bots[index % bots.length].id;
			const now = new Date();
			await db.transaction(async (tx) => {
				const [issuer] = await tx.select({ balance: user.baseCurrencyBalance }).from(user)
					.where(and(eq(user.id, issuerId), eq(user.isBot, true), eq(user.isBanned, false)))
					.for('update');
				const balance = parseTradeAmount(issuer?.balance ?? '0') ?? 0n;
				const deposit = parseTradeAmount(stock.openingLiquidity)!;
				if (balance < deposit + CASH_RESERVE) return;
				const initialPrice = (stock.openingLiquidity / FIXED_SUPPLY).toFixed(8);

				const [newCoin] = await tx
					.insert(coin)
					.values({
						name: stock.name,
						symbol: stock.ticker,
						icon: stock.icon,
						creatorId: issuerId,
						initialSupply: supply,
						circulatingSupply: supply,
						currentPrice: initialPrice,
						marketCap: '0',
						poolCoinAmount: supply,
						poolBaseCurrencyAmount: stock.openingLiquidity.toString(),
						isListed: true,
						isLocked: false,
						tradingUnlocksAt: null,
						createdAt: now,
						updatedAt: now
					}).onConflictDoNothing({ target: coin.symbol })
					.returning({ id: coin.id });
				if (!newCoin) return;

				await tx.update(user).set({ baseCurrencyBalance: formatTradeAmount(balance - deposit), updatedAt: now })
					.where(eq(user.id, issuerId));
				await tx.insert(stockTracker).values({
					ticker: stock.ticker, coinId: newCoin.id, basePrice: initialPrice, referencePrice: initialPrice
				});
				await tx.insert(priceHistory).values({
					coinId: newCoin.id,
					price: initialPrice,
					timestamp: now
				});
			});
		} catch (seedError) {
			console.error(`Failed to seed real-world coin ${stock.ticker}:`, seedError);
		}
	}

	// Coins the bots invented themselves get a generated icon too.
	try {
		await db
			.update(coin)
			.set({ icon: sql`'https://api.dicebear.com/9.x/shapes/svg?seed=' || ${coin.symbol}` })
			.where(
				and(
					or(isNull(coin.icon), eq(coin.icon, STOCK_COIN_ICON_PATH)),
					inArray(
						coin.creatorId,
						db
							.select({ id: botProfile.userId })
							.from(botProfile)
					),
					sql`${coin.symbol} not in (${sql.join(
						STOCK_SEEDS.map((stock) => sql`${stock.ticker}`),
						sql`, `
					)})`
				)
			);
	} catch (iconError) {
		console.error('Failed to backfill icons for bot-created coins:', iconError);
	}

	stockCoinsInitialized = true;
}

function getLocalOrigin(): string {
	const defaultPort = dev ? 5173 : 3000;
	const port = Number(process.env.PORT ?? defaultPort);
	if (!Number.isInteger(port) || port < 1 || port > 65535) {
		throw new Error(`Invalid PORT for the bot runtime: ${process.env.PORT}`);
	}
	return `http://127.0.0.1:${port}`;
}

async function withBotSession<T>(
	userId: number,
	action: (cookieHeader: string) => Promise<T>
): Promise<T> {
	const context = await auth.$context;
	const session = await context.internalAdapter.createSession(String(userId), false);
	const signedToken = `${session.token}.${await makeSignature(session.token, context.secret)}`;
	const cookieHeader = `${context.authCookies.sessionToken.name}=${encodeURIComponent(signedToken)}`;

	try {
		return await action(cookieHeader);
	} finally {
		try {
			await context.internalAdapter.deleteSession(session.token);
		} catch (cleanupError) {
			console.error(`Failed to remove temporary bot session for user ${userId}:`, cleanupError);
		}
	}
}

function getBotActionField(body: unknown, key: string): string | undefined {
	if (body instanceof FormData) {
		const value = body.get(key);
		return typeof value === 'string' ? value : undefined;
	}
	if (typeof body !== 'object' || body === null || !(key in body)) return undefined;
	const value = (body as Record<string, unknown>)[key];
	return typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean'
		? String(value)
		: undefined;
}

function describeBotAction(
	path: string,
	method: string,
	body: unknown
): { action: string; summary: string } {
	const parts = path.split('?')[0].split('/').filter(Boolean).map(decodeURIComponent);
	const amount = getBotActionField(body, 'amount') ?? getBotActionField(body, 'betAmount');
	const methodLabel = method.toLowerCase();

	if (parts[1] === 'coin' && parts[2] === 'create') {
		const symbol = getBotActionField(body, 'symbol');
		const name = getBotActionField(body, 'name');
		if (method === 'GET') {
			return { action: 'coin_creation_quote', summary: 'Checked coin creation cost' };
		}
		return {
			action: 'coin_create',
			summary: `Created ${symbol ?? 'a coin'}${name ? ` (${name})` : ''}`
		};
	}
	if (parts[1] === 'coin' && parts[3] === 'trade') {
		const type = getBotActionField(body, 'type')?.toUpperCase() ?? 'TRADE';
		const amountDescription =
			amount === undefined ? '' : type === 'BUY' ? ` for $${amount}` : ` (${amount} units)`;
		return {
			action: 'coin_trade',
			summary: `${type} ${parts[2]}${amountDescription}`
		};
	}
	if (parts[1] === 'coin' && parts[3] === 'comments') {
		const content = getBotActionField(body, 'content');
		return {
			action: 'coin_comment',
			summary: `Commented on ${parts[2]}${content ? `: ${content.slice(0, 240)}` : ''}`
		};
	}
	if (parts[1] === 'arcade') {
		const game = parts[2] ?? 'game';
		const detail = parts[3] ? ` (${parts[3]})` : '';
		const tile = getBotActionField(body, 'tileIndex');
		const summaryParts = [`Arcade ${game}${detail}`];
		if (amount) summaryParts.push(`wager $${amount}`);
		if (tile) summaryParts.push(`selected tile ${tile}`);
		return {
			action: `arcade_${game}`,
			summary: summaryParts.join(', ')
		};
	}
	if (parts[1] === 'user' && parts[3] === 'follow') {
		return {
			action: method === 'DELETE' ? 'unfollow_user' : 'follow_user',
			summary: `${method === 'DELETE' ? 'Unfollowed' : 'Followed'} @${parts[2]}`
		};
	}
	if (parts[1] === 'watchlist') {
		return {
			action: method === 'DELETE' ? 'watchlist_remove' : 'watchlist_add',
			summary: `${method === 'DELETE' ? 'Removed' : 'Added'} ${parts[2]} ${
				method === 'DELETE' ? 'from' : 'to'
			} watchlist`
		};
	}
	if (parts[1] === 'shop') {
		const item = getBotActionField(body, 'tier') ?? getBotActionField(body, 'itemKey') ?? '';
		return {
			action: 'shop',
			summary: `${methodLabel === 'delete' ? 'Changed' : 'Used'} shop item${item ? `: ${item}` : ''}`
		};
	}
	return { action: 'api_action', summary: `${method} ${path}` };
}

async function writeBotActivity(
	bot: BotAccount,
	activity: { action: string; summary: string },
	success: boolean,
	result?: string
): Promise<void> {
	try {
		await db.insert(botActivityLog).values({
			botUserId: bot.id,
			botUsername: bot.username,
			botName: bot.name,
			action: activity.action,
			summary: result ? `${activity.summary} — ${result}` : activity.summary,
			success
		});
	} catch (logError) {
		console.error(`Failed to write bot activity log for @${bot.username}:`, logError);
	}
}

async function botApi<T = Record<string, unknown>>(
	bot: BotAccount,
	cookieHeader: string,
	path: string,
	options: {
		method?: string;
		body?: unknown;
		activity?: { action: string; summary: string };
	} = {}
): Promise<T> {
	if (!path.startsWith('/api/') || path.startsWith('//')) {
		throw new Error(`Bot API path must be a local API route: ${path}`);
	}

	const origin = getLocalOrigin();
	const url = new URL(path, origin);
	if (url.origin !== origin) {
		throw new Error(`Bot API request cannot leave the local application: ${path}`);
	}

	// The adapter sees the configured public origin even for loopback requests.
	const requestOrigin = process.env.ORIGIN ? new URL(process.env.ORIGIN).origin : origin;
	const headers = new Headers({ cookie: cookieHeader, origin: requestOrigin });
	let body: BodyInit | undefined;
	if (options.body instanceof FormData) {
		body = options.body;
	} else if (options.body !== undefined) {
		headers.set('content-type', 'application/json');
		body = JSON.stringify(options.body);
	}

	const method = options.method ?? 'GET';
	const activity = options.activity ?? describeBotAction(path, method, options.body);
	let response: Response;
	try {
		response = await fetch(url, {
			method,
			headers,
			body,
			signal: AbortSignal.timeout(30_000)
		});
	} catch (requestError) {
		await writeBotActivity(bot, activity, false, 'Request failed before receiving a response');
		throw requestError;
	}
	const responseText = await response.text();
	let result: unknown = null;
	if (responseText) {
		try {
			result = JSON.parse(responseText);
		} catch {
			if (response.ok) {
				await writeBotActivity(bot, activity, false, 'The API returned an invalid response');
				throw new Error(`Bot API ${method} ${path} returned a non-JSON response`);
			}
			result = responseText;
		}
	}

	if (!response.ok) {
		const errorMessage =
			typeof result === 'object' && result !== null && 'error' in result
				? String(result.error)
				: typeof result === 'object' && result !== null && 'message' in result
					? String(result.message)
					: String(result).slice(0, 200);
		await writeBotActivity(bot, activity, false, `Request failed with HTTP ${response.status}`);
		throw new Error(`Bot API ${method} ${path} failed (${response.status}): ${errorMessage}`);
	}

	await writeBotActivity(bot, activity, true);
	return result as T;
}

async function getBotBalance(userId: number): Promise<bigint> {
	const [account] = await db
		.select({ balance: user.baseCurrencyBalance })
		.from(user)
		.where(eq(user.id, userId))
		.limit(1);
	if (!account) throw new Error(`Bot account ${userId} no longer exists`);
	return parseTradeAmount(account.balance) ?? 0n;
}

async function createCoin(bot: BotAccount, cookieHeader: string): Promise<boolean> {
	if (bot.nextCoinAt.getTime() > Date.now()) return false;

	await db.update(botProfile).set({ nextCoinAt: randomDateInRange(5 * DAY, 15 * DAY) })
		.where(eq(botProfile.userId, bot.id));
	const costs = await botApi<{ totalCost: number }>(bot, cookieHeader, '/api/coin/create');
	const balance = await getBotBalance(bot.id);
	const cost = parseTradeAmount(costs.totalCost);
	if (cost === null || cost === 0n || cost * 4n > balance) return false;
	if (!(await redis.set('bots:market-launch', '1', { NX: true, EX: 2 * 3600 }))) return false;

	const suffix = randomInt(1000, 10000).toString();
	const formData = new FormData();
	formData.set('name', `${bot.prefix}Token${suffix}`);
	formData.set('symbol', `${bot.prefix}${suffix}`);
	const launch = await botApi<{ coin: { symbol: string }; liquidityDeposited: number }>(bot, cookieHeader, '/api/coin/create', {
		method: 'POST',
		body: formData
	});
	const amount = Math.min(tradeAmountNumber(balance - cost) * 0.12, launch.liquidityDeposited * randomBetween(0.06, 0.42));
	await botApi(bot, cookieHeader, `/api/coin/${encodeURIComponent(launch.coin.symbol)}/trade`, {
		method: 'POST',
		body: { type: 'BUY', amount }
	});
	return true;
}

function tradableMarkets(now: Date) {
	return and(
		eq(coin.isListed, true),
		isNull(coin.deletedAt),
		or(eq(coin.isLocked, false), lte(coin.tradingUnlocksAt, now)),
		gt(coin.poolCoinAmount, '0'),
		gt(coin.poolBaseCurrencyAmount, '0')
	);
}

async function loadMarketSignals() {
	const now = new Date();
	const recent = new Date(now.getTime() - 30 * MINUTE);
	const hot = new Date(now.getTime() - 8 * MINUTE).toISOString();
	const weightedDollars = sql`case when ${transaction.timestamp} >= ${hot}::timestamptz
		then ${transaction.totalBaseCurrencyAmount} * 3 else ${transaction.totalBaseCurrencyAmount} end`;
	const [markets, activity] = await Promise.all([
		db.select({
			id: coin.id, symbol: coin.symbol, creatorId: coin.creatorId,
			coins: coin.poolCoinAmount, cash: coin.poolBaseCurrencyAmount, change24h: coin.change24h
		}).from(coin).where(tradableMarkets(now)),
		db.select({
			coinId: transaction.coinId,
			playerBuys: sql<number>`coalesce(sum(${weightedDollars}) filter (where not ${user.isBot} and ${transaction.type} = 'BUY'), 0)`.mapWith(Number),
			playerSells: sql<number>`coalesce(sum(${weightedDollars}) filter (where not ${user.isBot} and ${transaction.type} = 'SELL'), 0)`.mapWith(Number),
			botBuys: sql<number>`coalesce(sum(${weightedDollars}) filter (where ${user.isBot} and ${transaction.type} = 'BUY'), 0)`.mapWith(Number),
			botSells: sql<number>`coalesce(sum(${weightedDollars}) filter (where ${user.isBot} and ${transaction.type} = 'SELL'), 0)`.mapWith(Number),
			players: sql<number>`count(distinct ${transaction.userId}) filter (where not ${user.isBot})`.mapWith(Number),
			bots: sql<number>`count(distinct ${transaction.userId}) filter (where ${user.isBot})`.mapWith(Number)
		}).from(transaction).innerJoin(user, eq(user.id, transaction.userId))
			.where(and(gte(transaction.timestamp, recent), inArray(transaction.type, ['BUY', 'SELL'])))
			.groupBy(transaction.coinId)
	]);
	const byCoin = new Map(activity.map(flow => [flow.coinId, flow]));
	const signals: MarketSignal[] = markets.map(market => {
		const flow = byCoin.get(market.id);
		const depth = Number(market.cash);
		const volume = flow ? flow.playerBuys + flow.playerSells + flow.botBuys + flow.botSells : 0;
		return {
			id: market.id,
			symbol: market.symbol,
			creatorId: market.creatorId,
			pool: { coins: parseTradeAmount(market.coins) ?? 0n, cash: parseTradeAmount(market.cash) ?? 0n },
			trend: (Number(market.change24h) || 0) / 100 * (volume ? 1 : 0.2),
			playerPressure: flow ? orderPressure(flow.playerBuys, flow.playerSells, flow.players, depth) : 0,
			botPressure: flow ? orderPressure(flow.botBuys, flow.botSells, flow.bots, depth) : 0,
			playerCount: flow?.players ?? 0,
			volume
		};
	});
	return { signals, byId: new Map(signals.map(market => [market.id, market])) };
}

type MarketSnapshot = Awaited<ReturnType<typeof loadMarketSignals>>;

async function getPositions(userId: number, markets: MarketSnapshot): Promise<BotPosition[]> {
	const holdings = await db.select({
		coinId: userPortfolio.coinId,
		quantity: userPortfolio.quantity,
		lastBuyPrice: sql<string | null>`(
			select ${transaction.totalBaseCurrencyAmount} / nullif(${transaction.quantity}, 0) from ${transaction}
			where ${transaction.userId} = ${userId} and ${transaction.coinId} = ${userPortfolio.coinId}
				and ${transaction.type} = 'BUY'
			order by ${transaction.timestamp} desc, ${transaction.id} desc limit 1
		)`
	}).from(userPortfolio)
		.where(and(eq(userPortfolio.userId, userId), gt(userPortfolio.quantity, '0')));
	return holdings.flatMap(holding => {
		const market = markets.byId.get(holding.coinId);
		const quantity = parseTradeAmount(holding.quantity);
		return market && quantity ? [{ market, quantity, entryPrice: Number(holding.lastBuyPrice) || 0 }] : [];
	});
}

async function attemptRugPull(bot: BotAccount, cookieHeader: string, markets: MarketSnapshot): Promise<boolean> {
	if (bot.nextRugAt.getTime() > Date.now()) return false;
	const positions = await getPositions(bot.id, markets);
	const candidates = positions.flatMap(position => {
		const quote = quoteSwap('SELL', position.quantity, position.market.pool);
		if (!quote || quote.priceImpact > -20 || quote.cashAmount < CASH_RESERVE) return [];
		const exitPrice = Number(quote.cashAmount) / Number(position.quantity);
		const profitable = position.entryPrice === 0 || exitPrice >= position.entryPrice * 1.08;
		return profitable || Math.random() < botStyle(bot.username).gamble * 2 ? [{ ...position, proceeds: quote.cashAmount }] : [];
	}).sort((a, b) => a.proceeds > b.proceeds ? -1 : a.proceeds < b.proceeds ? 1 : 0);

	for (const { market, quantity } of candidates) {
		const [otherHolder] = await db.select({ userId: userPortfolio.userId }).from(userPortfolio).where(and(
			eq(userPortfolio.coinId, market.id), ne(userPortfolio.userId, bot.id), gt(userPortfolio.quantity, '0')
		)).limit(1);
		if (!otherHolder) continue;
		await db.update(botProfile).set({ nextRugAt: randomDateInRange(12 * HOUR, 3 * DAY) }).where(eq(botProfile.userId, bot.id));
		await botApi(bot, cookieHeader, `/api/coin/${encodeURIComponent(market.symbol)}/trade`, {
			method: 'POST',
			body: { type: 'SELL', amount: formatTradeAmount(quantity) },
			activity: { action: 'rug_pull', summary: `Dumped the entire *${market.symbol} position into the market` }
		});
		return true;
	}
	await db.update(botProfile).set({ nextRugAt: randomDateInRange(2 * HOUR, 10 * HOUR) }).where(eq(botProfile.userId, bot.id));
	return false;
}

async function tradeCoin(bot: BotAccount, cookieHeader: string, markets: MarketSnapshot): Promise<void> {
	const [cash, positions] = await Promise.all([getBotBalance(bot.id), getPositions(bot.id, markets)]);
	const trade = chooseBotTrade(bot.username, bot.id, cash, positions, markets.signals);
	if (!trade) {
		if (cash < MIN_BOT_TRADE && Math.random() < 0.15) {
			const status = await botApi<{ canClaim: boolean }>(bot, cookieHeader, '/api/rewards/claim');
			if (status.canClaim) await botApi(bot, cookieHeader, '/api/rewards/claim', { method: 'POST' });
		}
		return;
	}
	const amount = formatTradeAmount(trade.amount);
	await botApi(bot, cookieHeader, `/api/coin/${encodeURIComponent(trade.symbol)}/trade`, {
		method: 'POST',
		body: { type: trade.side, amount },
		activity: trade.allIn ? { action: 'all_in_buy', summary: `Went all-in on *${trade.symbol} with $${amount}` } : undefined
	});
}

async function playArcade(bot: BotAccount, cookieHeader: string): Promise<void> {
	const balance = await getBotBalance(bot.id);
	const budget = (balance - CASH_RESERVE) / 100n;
	if (budget < MIN_TRADE_CASH) return;
	const amount = Math.min(10, tradeAmountNumber(budget));
	const game = randomInt(5);

	if (game === 0) {
		await botApi(bot, cookieHeader, '/api/arcade/slots', { method: 'POST', body: { amount } });
		return;
	}
	if (game === 1) {
		await botApi(bot, cookieHeader, '/api/arcade/dice', {
			method: 'POST',
			body: { selectedNumber: randomInt(1, 7), amount }
		});
		return;
	}
	if (game === 2) {
		await botApi(bot, cookieHeader, '/api/arcade/coinflip', {
			method: 'POST',
			body: { side: Math.random() < 0.5 ? 'heads' : 'tails', amount }
		});
		return;
	}
	if (game === 3) {
		const started = await botApi<{ sessionToken: string }>(
			bot,
			cookieHeader,
			'/api/arcade/mines/start',
			{
				method: 'POST',
				body: { betAmount: amount, mineCount: randomInt(3, 7) }
			}
		);
		const revealed = await botApi<{ hitMine: boolean }>(
			bot,
			cookieHeader,
			'/api/arcade/mines/reveal',
			{
				method: 'POST',
				body: { sessionToken: started.sessionToken, tileIndex: randomInt(0, 25) }
			}
		);
		if (!revealed.hitMine) {
			await botApi(bot, cookieHeader, '/api/arcade/mines/cashout', {
				method: 'POST',
				body: { sessionToken: started.sessionToken }
			});
		}
		return;
	}

	const started = await botApi<{ sessionToken: string }>(
		bot,
		cookieHeader,
		'/api/arcade/tower/start',
		{
			method: 'POST',
			body: { betAmount: amount, difficulty: 'easy' }
		}
	);
	const stepped = await botApi<{ hitBomb: boolean; status?: string }>(
		bot,
		cookieHeader,
		'/api/arcade/tower/step',
		{
			method: 'POST',
			body: {
				sessionToken: started.sessionToken,
				tileIndex: randomInt(0, twr_difficulty_config.easy.tiles)
			}
		}
	);
	if (!stepped.hitBomb && stepped.status !== 'won') {
		await botApi(bot, cookieHeader, '/api/arcade/tower/cashout', {
			method: 'POST',
			body: { sessionToken: started.sessionToken }
		});
	}
}

function canPostSocial(lastSocialAt: Date | null): boolean {
	return !lastSocialAt || Date.now() - lastSocialAt.getTime() >= SOCIAL_COOLDOWN;
}

async function commentOnCoin(bot: BotAccount, cookieHeader: string, markets: MarketSnapshot): Promise<void> {
	if (!canPostSocial(bot.lastSocialAt)) return;
	const [blockedBy, blocked] = await Promise.all([getBlockedBySet(bot.id), getBlockedSet(bot.id)]);
	const targets = markets.signals.filter(market => market.volume > 0 && market.creatorId !== bot.id
		&& (!market.creatorId || (!blocked.has(market.creatorId) && !blockedBy.has(market.creatorId))))
		.sort((a, b) => (b.playerCount - a.playerCount) || b.volume - a.volume).slice(0, 30);
	for (let attempt = 0; attempt < 3 && targets.length; attempt++) {
		const [target] = targets.splice(randomInt(targets.length), 1);
		if (!(await redis.set(`bots:comment:${target.id}`, '1', { NX: true, EX: 20 * 60 }))) continue;
		const ticker = `*${target.symbol}`;
		const content = target.playerPressure > 0.25 ? pickRandom([
			`Player buys are leading on ${ticker}. Watching what happens on the next dip.`,
			`There's more player demand for ${ticker} right now. I'm watching whether it lasts.`,
			`The buys on ${ticker} have my attention. Is anyone waiting for a pullback?`
		]) : target.playerPressure < -0.25 ? pickRandom([
			`The last stretch of ${ticker} has been sell-heavy. Let's see how deep the next bid goes.`,
			`Sells are ahead on ${ticker}. A cheap chart doesn't always mean a cheap exit.`,
			`Would you buy this ${ticker} dip or wait for the selling to cool off?`
		]) : pickRandom([
			`${ticker} is getting orders on both sides. I'm keeping an eye on the cash reserve.`,
			`Keeping ${ticker} on the watchlist. I want to see which side keeps trading after the last move.`,
			`There's fresh activity in ${ticker}. What are you looking at before your next trade?`
		]);
		await botApi(bot, cookieHeader, `/api/coin/${encodeURIComponent(target.symbol)}/comments`, {
			method: 'POST', body: { content }
		});
		await db.update(botProfile).set({ lastSocialAt: new Date() }).where(eq(botProfile.userId, bot.id));
		return;
	}
}

async function followActiveTrader(bot: BotAccount, cookieHeader: string): Promise<void> {
	if (!canPostSocial(bot.lastSocialAt)) return;
	const [followedRows, blockedBy, blocked] = await Promise.all([
		db.select({ id: userFollow.followingId }).from(userFollow).where(eq(userFollow.followerId, bot.id)),
		getBlockedBySet(bot.id), getBlockedSet(bot.id)
	]);
	if (followedRows.length >= MAX_FOLLOWING) return;
	const excluded = new Set([bot.id, ...followedRows.map(row => row.id), ...blockedBy, ...blocked]);
	const preferPlayers = Math.random() < 0.8;
	const candidates = await db.select({ id: user.id, username: user.username, isBot: user.isBot })
		.from(transaction).innerJoin(user, eq(user.id, transaction.userId))
		.where(and(gte(transaction.timestamp, new Date(Date.now() - DAY)),
			inArray(transaction.type, ['BUY', 'SELL']), sql`${user.isBanned} is not true`))
		.groupBy(user.id)
		.orderBy(preferPlayers ? asc(user.isBot) : desc(user.isBot), desc(sql`max(${transaction.timestamp})`))
		.limit(80);
	const available = candidates.filter(account => !excluded.has(account.id));
	const preferred = available.filter(account => account.isBot !== preferPlayers);
	const shortlist = (preferred.length ? preferred : available).slice(0, 25);
	if (!shortlist.length) return;
	for (let attempt = 0; attempt < 3 && shortlist.length; attempt++) {
		const [target] = shortlist.splice(randomInt(shortlist.length), 1);
		if (!target.isBot && !(await redis.set(`bots:follow:${target.id}`, '1', { NX: true, EX: 20 * 60 }))) continue;
		await botApi(bot, cookieHeader, `/api/user/${encodeURIComponent(target.username)}/follow`, { method: 'POST' });
		await db.update(botProfile).set({ lastSocialAt: new Date() }).where(eq(botProfile.userId, bot.id));
		return;
	}
}

async function updateWatchlist(bot: BotAccount, cookieHeader: string, markets: MarketSnapshot): Promise<void> {
	const coins = markets.signals.filter(market => market.volume > 0)
		.sort((a, b) => b.playerCount - a.playerCount || b.volume - a.volume).slice(0, 40);
	if (coins.length === 0) return;

	const entries = await db
		.select({ coinId: userWatchlist.coinId, symbol: coin.symbol })
		.from(userWatchlist)
		.innerJoin(coin, eq(coin.id, userWatchlist.coinId))
		.where(eq(userWatchlist.userId, bot.id));
	if (entries.length >= MAX_WATCHLIST_COINS) {
		const watched = entries[randomInt(entries.length)];
		await botApi(bot, cookieHeader, `/api/watchlist/${encodeURIComponent(watched.symbol)}`, {
			method: 'DELETE'
		});
		return;
	}

	const target = coins[randomInt(coins.length)];
	const [entry] = await db
		.select({ coinId: userWatchlist.coinId })
		.from(userWatchlist)
		.where(and(eq(userWatchlist.userId, bot.id), eq(userWatchlist.coinId, target.id)))
		.limit(1);
	await botApi(bot, cookieHeader, `/api/watchlist/${encodeURIComponent(target.symbol)}`, {
		method: entry ? 'DELETE' : 'POST'
	});
}

async function useShop(bot: BotAccount, cookieHeader: string): Promise<void> {
	const [account] = await db
		.select({ gems: user.gems, nameColor: user.nameColor })
		.from(user)
		.where(eq(user.id, bot.id))
		.limit(1);
	if (!account) throw new Error(`Bot account ${bot.id} no longer exists`);

	if (account.gems >= CRATE_TIERS.standard.cost) {
		await botApi(bot, cookieHeader, '/api/shop/crate', {
			method: 'POST',
			body: { tier: 'standard' }
		});
		return;
	}

	const inventory = await db
		.select({ itemKey: userInventory.itemKey })
		.from(userInventory)
		.where(and(eq(userInventory.userId, bot.id), eq(userInventory.itemType, 'namecolor')))
		.limit(20);
	const color = inventory.find((item) => item.itemKey !== account.nameColor);
	if (color) {
		await botApi(bot, cookieHeader, '/api/shop/equip', {
			method: 'POST',
			body: { itemType: 'namecolor', itemKey: color.itemKey }
		});
	}
}

type BotAction = (bot: BotAccount, cookieHeader: string, markets: MarketSnapshot) => Promise<void>;

// [weight, action]. Trading dominates so the markets stay busy.
const NORMAL_ACTIONS: ReadonlyArray<readonly [number, BotAction]> = [
	[36, tradeCoin],
	[1, playArcade],
	[3, commentOnCoin],
	[3, followActiveTrader],
	[1, updateWatchlist],
	[1, useShop]
];
const TOTAL_ACTION_WEIGHT = NORMAL_ACTIONS.reduce((sum, [weight]) => sum + weight, 0);

function pickNormalAction(): BotAction {
	let roll = randomInt(TOTAL_ACTION_WEIGHT);
	for (const [weight, action] of NORMAL_ACTIONS) {
		if (roll < weight) return action;
		roll -= weight;
	}
	return tradeCoin;
}

async function runBot(member: BotMember, dueBot: {
	nextCoinAt: Date;
	nextRugAt: Date;
	lastSocialAt: Date | null;
}, markets: MarketSnapshot): Promise<void> {
	const bot: BotAccount = { ...member, ...dueBot };
	const speed = 0.75 + botHash(`${bot.username}:cadence`) % 65 / 100;

	const [turn] = await db
		.update(botProfile)
		.set({ nextActionAt: randomDateInRange(MIN_ACTION_DELAY * speed, MAX_ACTION_DELAY * speed) })
		.where(and(eq(botProfile.userId, bot.id), lte(botProfile.nextActionAt, new Date())))
		.returning({ userId: botProfile.userId });
	if (!turn) return;

	try {
		await withBotSession(bot.id, async (cookieHeader) => {
			if (await attemptRugPull(bot, cookieHeader, markets)) return;
			if (await createCoin(bot, cookieHeader)) return;
			const action = pickNormalAction();
			const unavailable = (action === followActiveTrader || action === commentOnCoin) && !canPostSocial(bot.lastSocialAt);
			const avoidsArcade = action === playArcade && botStyle(bot.username).gamble < 0.015;
			await (unavailable || avoidsArcade ? tradeCoin : action)(bot, cookieHeader, markets);
		});
		await writeBotActivity(
			bot,
			{ action: 'scheduled_turn', summary: 'Completed a scheduled bot activity cycle' },
			true
		);
		await db
			.update(botProfile)
			.set({ actionCount: sql`${botProfile.actionCount} + 1` })
			.where(eq(botProfile.userId, bot.id));
	} catch (actionError) {
		await writeBotActivity(
			bot,
			{ action: 'scheduled_turn', summary: 'Scheduled bot activity cycle failed' },
			false,
			actionError instanceof Error ? actionError.message.slice(0, 200) : 'Unknown error'
		);
		throw actionError;
	}
}

export async function runBotTick(): Promise<void> {
	if (tickInProgress) return;
	tickInProgress = true;

	try {
		const bots = await ensureBotAccounts();
		if (bots.length === 0) return;
		await ensureStockCoins(bots);

		const dueBots = await db
			.select({
				id: user.id,
				username: user.username,
				nextCoinAt: botProfile.nextCoinAt,
				nextRugAt: botProfile.nextRugAt,
				lastSocialAt: botProfile.lastSocialAt
			})
			.from(botProfile)
			.innerJoin(user, eq(user.id, botProfile.userId))
			.where(and(
				inArray(user.id, bots.map((bot) => bot.id)),
				eq(user.isBot, true),
				sql`${user.isBanned} is not true`,
				lte(botProfile.nextActionAt, new Date())
			))
			.orderBy(asc(botProfile.nextActionAt))
			.limit(MAX_BOTS_PER_TICK);

		if (!dueBots.length) return;
		const markets = await loadMarketSignals();
		const roster = new Map(bots.map(bot => [bot.id, bot]));
		for (let offset = 0; offset < dueBots.length; offset += CONCURRENT_TURNS) {
			await Promise.all(dueBots.slice(offset, offset + CONCURRENT_TURNS).map(async dueBot => {
				const member = roster.get(dueBot.id);
				if (!member) return;
				try {
					await runBot(member, dueBot, markets);
				} catch (botError) {
					console.error(`Bot @${dueBot.username} failed its turn:`, botError);
				}
			}));
		}
	} finally {
		tickInProgress = false;
	}
}
