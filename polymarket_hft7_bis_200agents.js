#!/usr/bin/env node
// ═══════════════════════════════════════════════════════════════════════════
// OpenClaw Polymarket HFT v5.0 — 1000 AI Agents · Ultra Insider Intelligence
// ★ 1000 Agents · 50 Strategies · 20+ Data Sources · Advanced PTB Engine
// ★ On-Chain Analytics · Derivatives Intel · Social Velocity · Macro Engine
// ★ Neural Ensemble · Multi-Timeframe Confluence · Regime Detection
// ═══════════════════════════════════════════════════════════════════════════

const express    = require('express');
const http       = require('http');
const https      = require('https');
const { Server } = require('socket.io');
const { ethers } = require('ethers');
const { EventEmitter } = require('events');

// ═══════════════════════════════════════════════════════════════════════════
// CONFIG
// ═══════════════════════════════════════════════════════════════════════════
const CONFIG = {
  polymarketBase   : 'https://clob.polymarket.com',
  gammaBase        : 'https://gamma-api.polymarket.com',
  chainId          : 137,

  polyEnabled      : true,
  polyMaxBetUSDC   : 1,
  polyStopLossUSDC : 50,
  polyDailyLimit   : 20,
  polyMaxOpen      : 5,
  polyIntervalSec  : 15,
  polyMinConfidence: 0.65,

  numAgents        : 1000,

  coingeckoBase    : 'https://api.coingecko.com/api/v3',
  fearGreedUrl     : 'https://api.alternative.me/fng/?limit=5',
  cryptoPanicUrl   : 'https://cryptopanic.com/api/v1/posts/?auth_token=free&currencies=BTC&kind=news&public=true',

  btc5minSlug      : 'btc-updown-5m',
  btc5minTag       : 'bitcoin-5m',
  btc15minSlug     : 'btc-updown-15m',
  btc15minTag      : 'bitcoin-15m',
  preferredWindow  : 15,

  wallets: [
    { id: 1, key: '' },
  ],

  polyApiKey       : '',
  polyApiSecret    : '',
  polyPassphrase   : '',

  dashPort         : 4000,
};

// ═══════════════════════════════════════════════════════════════════════════
// 50 STRATEGIES (up from 30)
// ═══════════════════════════════════════════════════════════════════════════
const STRATEGIES = [
  // ★ PTB-Specific (5 → 8)
  'PRICE_TO_BEAT_BULL','PRICE_TO_BEAT_BEAR','MOMENTUM_5M','VELOCITY_SCORE',
  'BEAT_PROBABILITY','ACCELERATION_BULL','ACCELERATION_BEAR','TIME_PRESSURE',
  // ★ Classic Technical
  'MEAN_REVERSION','BOLLINGER_BOUNCE','RSI_OVERSOLD','RSI_OVERBOUGHT',
  'MACD_CROSS','EMA_CROSS_9_21','EMA_CROSS_12_26','BREAKOUT_HIGH','BREAKOUT_LOW',
  'TREND_FOLLOWING','CONTRARIAN','VOLUME_SURGE','PRICE_ACTION',
  'FIBONACCI_BOUNCE','CHANNEL_BOTTOM','CHANNEL_TOP','STOCH_RSI_OB','STOCH_RSI_OS',
  // ★ Sentiment
  'SENTIMENT_BULL','SENTIMENT_BEAR','FEAR_GREED_LOW','FEAR_GREED_HIGH',
  'NEWS_SPIKE_POS','NEWS_SPIKE_NEG',
  // ★ Insider / On-Chain (NEW)
  'FUNDING_FADE','LONG_SHORT_FADE','LIQ_CASCADE_BEAR','SHORT_SQUEEZE_BULL',
  'WHALE_FOLLOW','EXCHANGE_OUTFLOW_BULL','EXCHANGE_INFLOW_BEAR',
  'MEMPOOL_URGENCY_BULL','OI_EXPANSION_BULL','OI_CONTRACTION_BEAR',
  // ★ Multi-Timeframe / Macro (NEW)
  'MULTI_TF_CONFLUENCE','REGIME_BULL','REGIME_BEAR','MACRO_RISK_ON','MACRO_RISK_OFF',
  'DOMINANCE_BULL','OPTIONS_SKEW_BULL','OPTIONS_SKEW_BEAR',
  // ★ Neural / Ensemble (NEW)
  'NEURAL_ENSEMBLE','WEIGHTED_CONSENSUS','ADAPTIVE_MOMENTUM','ENSEMBLE',
];

// ═══════════════════════════════════════════════════════════════════════════
// ★ ULTRA INSIDER INTELLIGENCE ENGINE
// ═══════════════════════════════════════════════════════════════════════════
const INSIDER = {
  // Existing
  whaleAlerts    : [],
  exchangeFlows  : {},
  mempoolData    : {},
  orderBookDelta : {},
  fundingRates   : {},
  openInterest   : {},
  liquidations   : [],
  dominance      : {},
  fearGreedDelta : 0,
  twitterScore   : 0,
  googleTrends   : 0,
  lastUpdate     : null,
  signal         : 'NEUTRAL',
  score          : 0,
  alerts         : [],
  predictions    : [],

  // ★ NEW: Enhanced trackers
  optionsData    : {},   // BTC options put/call, skew, max pain
  perpetualDelta : {},   // perp vs spot premium (basis)
  crossExchange  : {},   // Binance vs Bybit vs OKX price divergence
  onChainMetrics : {},   // active addresses, miner activity, UTXO age
  macroIndicators: {},   // DXY, S&P correlation, gold signal
  regimeState    : 'NEUTRAL', // BULL_TREND / BEAR_TREND / RANGING / VOLATILE
  volatilityData : {},   // realized vs implied vol, vol regime
  marketMicrostructure: {}, // tick data, spread, depth
  socialDivergence: {},  // sentiment vs price divergence
  smartMoneyFlow : {},   // smart money vs retail divergence
  networkStrength: {},   // Lightning Network, hash rate
  stablecoinFlow : {},   // USDT/USDC mint/burn events
  historicalPatterns: [], // similar past patterns + outcomes
  riskMetrics    : {},   // VaR, CVaR, beta
  predictionAccuracy: { correct: 0, total: 0, streak: 0, bestStreak: 0 },
};

// ─────────────────────────────────────────────────────────────────────────
// UTILITY
// ─────────────────────────────────────────────────────────────────────────
const sleep = ms => new Promise(r => setTimeout(r, ms));

function logErr(msg) {
  const e = { msg, time: new Date().toISOString() };
  STATE.errors.unshift(e);
  if (STATE.errors.length > 50) STATE.errors.pop();
  broadcast('error', e);
  console.error('[ERR]', msg);
}

function safeGet(url, headers = {}) {
  return new Promise(resolve => {
    const lib = url.startsWith('https') ? https : http;
    const req = lib.request(url, {
      headers: { 'User-Agent': 'OpenClaw-HFT-v5/1.0', ...headers },
      timeout: 12000,
    }, res => {
      let d = '';
      res.on('data', c => d += c);
      res.on('end', () => { try { resolve(JSON.parse(d)); } catch { resolve(null); } });
    });
    req.on('error', () => resolve(null));
    req.on('timeout', () => { req.destroy(); resolve(null); });
    req.end();
  });
}

function postJSON(url, body, headers = {}) {
  return new Promise((resolve, reject) => {
    const data = JSON.stringify(body);
    const parsed = new URL(url);
    const req = https.request({
      hostname: parsed.hostname,
      path    : parsed.pathname + parsed.search,
      method  : 'POST',
      headers : {
        'Content-Type'  : 'application/json',
        'Content-Length': Buffer.byteLength(data),
        'User-Agent'    : 'OpenClaw-HFT-v5/1.0',
        ...headers,
      },
      timeout: 15000,
    }, res => {
      let d = '';
      res.on('data', c => d += c);
      res.on('end', () => {
        try { resolve({ status: res.statusCode, body: JSON.parse(d) }); }
        catch { resolve({ status: res.statusCode, body: null, raw: d }); }
      });
    });
    req.on('error', reject);
    req.on('timeout', () => { req.destroy(); reject(new Error('timeout')); });
    req.write(data);
    req.end();
  });
}

// ─────────────────────────────────────────────────────────────────────────
// TRACKER 1: Whale Alerts + Order Book Delta
// ─────────────────────────────────────────────────────────────────────────
async function fetchWhaleAlerts() {
  const alerts = [];
  try {
    const d = await safeGet('https://blockchain.info/unconfirmed-transactions?format=json&limit=30');
    if (d?.txs) {
      const largeTxs = d.txs.filter(tx => {
        const totalOut = tx.out?.reduce((s, o) => s + (o.value || 0), 0) || 0;
        return totalOut > 50 * 1e8; // >50 BTC
      });
      for (const tx of largeTxs.slice(0, 8)) {
        const btc = (tx.out.reduce((s, o) => s + (o.value || 0), 0) / 1e8).toFixed(1);
        alerts.push({
          type  : 'WHALE_TX', amount: parseFloat(btc),
          usd   : parseFloat(btc) * (STATE.ptb.currentPrice || 83000),
          hash  : tx.hash?.slice(0, 12) + '…', time: new Date().toISOString(),
          signal: parseFloat(btc) > 200 ? 'VERY_LARGE' : parseFloat(btc) > 100 ? 'LARGE' : 'MEDIUM',
        });
      }
    }
  } catch {}

  // Binance order book (5-level depth)
  try {
    const depth = await safeGet('https://api.binance.com/api/v3/depth?symbol=BTCUSDT&limit=20');
    if (depth?.bids && depth?.asks) {
      const bidVol = depth.bids.slice(0, 10).reduce((s, b) => s + parseFloat(b[1]), 0);
      const askVol = depth.asks.slice(0, 10).reduce((s, a) => s + parseFloat(a[1]), 0);
      const imbalance = ((bidVol - askVol) / (bidVol + askVol)) * 100;
      // Find large wall
      const bigBid = depth.bids.find(b => parseFloat(b[1]) > 5);
      const bigAsk = depth.asks.find(a => parseFloat(a[1]) > 5);
      INSIDER.orderBookDelta = {
        bidVol: +bidVol.toFixed(2), askVol: +askVol.toFixed(2),
        imbalance: +imbalance.toFixed(2),
        bigBidWall: bigBid ? +parseFloat(bigBid[0]).toFixed(0) : null,
        bigAskWall: bigAsk ? +parseFloat(bigAsk[0]).toFixed(0) : null,
        signal: imbalance > 20 ? 'STRONG_BID' : imbalance > 10 ? 'BID_PRESSURE' : imbalance < -20 ? 'STRONG_ASK' : imbalance < -10 ? 'ASK_PRESSURE' : 'BALANCED',
      };
    }
  } catch {}

  // Bybit order book (cross-exchange confirmation)
  try {
    const bb = await safeGet('https://api.bybit.com/v5/market/orderbook?category=spot&symbol=BTCUSDT&limit=10');
    if (bb?.result) {
      const bids = bb.result.b || [];
      const asks = bb.result.a || [];
      const bbBid = bids.reduce((s, b) => s + parseFloat(b[1]), 0);
      const bbAsk = asks.reduce((s, a) => s + parseFloat(a[1]), 0);
      INSIDER.marketMicrostructure.bybitImbalance = +((bbBid - bbAsk) / (bbBid + bbAsk) * 100).toFixed(2);
    }
  } catch {}

  return alerts;
}

// ─────────────────────────────────────────────────────────────────────────
// TRACKER 2: Exchange Flows (Multi-Exchange)
// ─────────────────────────────────────────────────────────────────────────
async function fetchExchangeFlows() {
  const flows = {};
  try {
    const ticker = await safeGet('https://api.binance.com/api/v3/ticker/24hr?symbol=BTCUSDT');
    if (ticker) {
      const vol = parseFloat(ticker.volume);
      const priceChange = parseFloat(ticker.priceChangePercent);
      flows.binance = {
        volume24h: +vol.toFixed(2), quoteVol24h: +(parseFloat(ticker.quoteVolume) / 1e6).toFixed(1) + 'M',
        priceChange: +priceChange.toFixed(2), trades24h: ticker.count,
        netFlow: priceChange < -1 && vol > 50000 ? 'INFLOW' : priceChange > 1 && vol > 50000 ? 'OUTFLOW' : 'NEUTRAL',
        weightedSentiment: priceChange > 0 ? Math.min(1, priceChange / 5) : Math.max(-1, priceChange / 5),
      };
    }
  } catch {}

  try {
    const kt = await safeGet('https://api.kraken.com/0/public/Ticker?pair=XBTUSD');
    if (kt?.result?.XXBTZUSD) {
      const r = kt.result.XXBTZUSD;
      flows.kraken = {
        vol24h: parseFloat(r.v[1]).toFixed(2), high24h: parseFloat(r.h[1]).toFixed(0),
        low24h: parseFloat(r.l[1]).toFixed(0), spread: +(parseFloat(r.a[0]) - parseFloat(r.b[0])).toFixed(2),
        lastPrice: parseFloat(r.c[0]),
      };
    }
  } catch {}

  // ★ NEW: OKX ticker
  try {
    const okx = await safeGet('https://www.okx.com/api/v5/market/ticker?instId=BTC-USDT');
    if (okx?.data?.[0]) {
      const d = okx.data[0];
      flows.okx = {
        price: parseFloat(d.last), vol24h: parseFloat(d.vol24h).toFixed(2),
        priceChange: (((parseFloat(d.last) - parseFloat(d.open24h)) / parseFloat(d.open24h)) * 100).toFixed(2),
      };
    }
  } catch {}

  // ★ NEW: Cross-exchange price divergence
  if (flows.binance && flows.kraken) {
    const binPrice = STATE.ptb.currentPrice || 0;
    const krakenPrice = flows.kraken.lastPrice || 0;
    const divergence = binPrice && krakenPrice ? ((binPrice - krakenPrice) / krakenPrice * 100) : 0;
    INSIDER.crossExchange = {
      binanceVsKraken: +divergence.toFixed(4),
      signal: Math.abs(divergence) > 0.05 ? 'ARBITRAGE_OPPORTUNITY' : 'ALIGNED',
    };
  }

  return flows;
}

// ─────────────────────────────────────────────────────────────────────────
// TRACKER 3: Futures + Derivatives Intelligence
// ─────────────────────────────────────────────────────────────────────────
async function fetchFundingRates() {
  const rates = {};

  try {
    const d = await safeGet('https://fapi.binance.com/fapi/v1/fundingRate?symbol=BTCUSDT&limit=5');
    if (Array.isArray(d) && d.length) {
      const latest = d[d.length - 1];
      const rate = parseFloat(latest.fundingRate) * 100;
      const prevRate = d.length > 1 ? parseFloat(d[d.length - 2].fundingRate) * 100 : rate;
      rates.binance = {
        rate: +rate.toFixed(4), annualized: +(rate * 3 * 365).toFixed(1),
        trend: rate > prevRate ? 'RISING' : rate < prevRate ? 'FALLING' : 'FLAT',
        signal: rate > 0.07 ? 'EXTREME_LONGS' : rate > 0.05 ? 'OVERLEVERAGED_LONGS' : rate < -0.02 ? 'EXTREME_SHORTS' : rate < -0.01 ? 'OVERLEVERAGED_SHORTS' : 'NEUTRAL',
        time: new Date(parseInt(latest.fundingTime)).toISOString(),
      };
    }
  } catch {}

  // ★ NEW: Bybit funding
  try {
    const bb = await safeGet('https://api.bybit.com/v5/market/tickers?category=linear&symbol=BTCUSDT');
    if (bb?.result?.list?.[0]) {
      const t = bb.result.list[0];
      rates.bybit = {
        fundingRate: +(parseFloat(t.fundingRate || 0) * 100).toFixed(4),
        markPrice  : parseFloat(t.markPrice || 0),
        indexPrice : parseFloat(t.indexPrice || 0),
        basis      : +(parseFloat(t.markPrice || 0) - parseFloat(t.indexPrice || 0)).toFixed(2),
        openInterest: parseFloat(t.openInterest || 0),
      };
    }
  } catch {}

  // ★ NEW: OKX funding
  try {
    const okx = await safeGet('https://www.okx.com/api/v5/public/funding-rate?instId=BTC-USD-SWAP');
    if (okx?.data?.[0]) {
      rates.okx = { rate: +(parseFloat(okx.data[0].fundingRate || 0) * 100).toFixed(4) };
    }
  } catch {}

  // Open Interest
  try {
    const oi = await safeGet('https://fapi.binance.com/fapi/v1/openInterest?symbol=BTCUSDT');
    if (oi?.openInterest) {
      const raw = parseFloat(oi.openInterest);
      rates.openInterest = { value: +(raw / 1000).toFixed(1) + 'K BTC', raw };
    }
  } catch {}

  // OI History (detect expansion/contraction)
  try {
    const oiHist = await safeGet('https://fapi.binance.com/futures/data/openInterestHist?symbol=BTCUSDT&period=5m&limit=5');
    if (Array.isArray(oiHist) && oiHist.length >= 2) {
      const first = parseFloat(oiHist[0].sumOpenInterest);
      const last = parseFloat(oiHist[oiHist.length - 1].sumOpenInterest);
      const oiChange = ((last - first) / first * 100);
      rates.oiChange = { pct: +oiChange.toFixed(3), signal: oiChange > 1 ? 'EXPANDING' : oiChange < -1 ? 'CONTRACTING' : 'STABLE' };
    }
  } catch {}

  // Long/Short ratio
  try {
    const ls = await safeGet('https://fapi.binance.com/futures/data/globalLongShortAccountRatio?symbol=BTCUSDT&period=5m&limit=5');
    if (Array.isArray(ls) && ls.length) {
      const latest = ls[ls.length - 1];
      const longPct = parseFloat(latest.longAccount) * 100;
      const prev = ls.length > 1 ? parseFloat(ls[ls.length - 2].longAccount) * 100 : longPct;
      rates.longShortRatio = {
        longPct: +longPct.toFixed(1), shortPct: +(100 - longPct).toFixed(1),
        trend: longPct > prev ? 'MORE_LONGS' : longPct < prev ? 'MORE_SHORTS' : 'STABLE',
        signal: longPct > 68 ? 'FADE_LONGS' : longPct > 62 ? 'CAUTION_LONGS' : longPct < 38 ? 'FADE_SHORTS' : longPct < 43 ? 'CAUTION_SHORTS' : 'NEUTRAL',
      };
    }
  } catch {}

  // Liquidations
  try {
    const liq = await safeGet('https://fapi.binance.com/fapi/v1/allForceOrders?symbol=BTCUSDT&limit=20');
    if (Array.isArray(liq) && liq.length) {
      const totalLiqUSD = liq.reduce((s, l) => s + parseFloat(l.origQty) * parseFloat(l.price), 0);
      const longLiq = liq.filter(l => l.side === 'SELL');
      const shortLiq = liq.filter(l => l.side === 'BUY');
      rates.liquidations = {
        total: liq.length, longLiq: longLiq.length, shortLiq: shortLiq.length,
        totalUSD: +(totalLiqUSD / 1000).toFixed(0) + 'K',
        signal: longLiq.length > shortLiq.length * 2.5 ? 'LONG_CASCADE' :
                shortLiq.length > longLiq.length * 2.5 ? 'SHORT_SQUEEZE' : 'NORMAL',
      };
    }
  } catch {}

  // ★ NEW: Perp basis (contango/backwardation signal)
  if (rates.bybit?.markPrice && STATE.ptb.currentPrice) {
    const basis = rates.bybit.markPrice - STATE.ptb.currentPrice;
    INSIDER.perpetualDelta = {
      basisUSD: +basis.toFixed(2),
      basisPct: +((basis / STATE.ptb.currentPrice) * 100).toFixed(4),
      signal: basis > 20 ? 'CONTANGO_BULLISH' : basis < -20 ? 'BACKWARDATION_BEARISH' : 'AT_FAIR_VALUE',
    };
  }

  return rates;
}

// ─────────────────────────────────────────────────────────────────────────
// TRACKER 4: Mempool + Network Health
// ─────────────────────────────────────────────────────────────────────────
async function fetchMempoolData() {
  const result = {};
  try {
    const d = await safeGet('https://mempool.space/api/v1/fees/recommended');
    if (d) {
      const urgency = d.fastestFee > 100 ? 'EXTREME' : d.fastestFee > 50 ? 'HIGH' : d.fastestFee > 20 ? 'MEDIUM' : 'LOW';
      Object.assign(result, {
        fastFee: d.fastestFee, medFee: d.halfHourFee, slowFee: d.minimumFee,
        urgency, signal: urgency === 'EXTREME' ? 'MAJOR_MOVEMENT' : urgency === 'HIGH' ? 'INSTITUTIONAL_MOVEMENT' : 'NORMAL',
      });
    }
  } catch {}

  // ★ NEW: Hash rate / difficulty
  try {
    const stats = await safeGet('https://blockchain.info/stats?format=json');
    if (stats) {
      INSIDER.networkStrength = {
        hashRate   : +(stats.hash_rate / 1e18).toFixed(2) + ' EH/s',
        difficulty : +(stats.difficulty / 1e12).toFixed(2) + 'T',
        mempoolSize: stats.mempool_size,
        mempoolBytes: +(stats.mempool_bytes / 1e6).toFixed(1) + 'MB',
        // High hash rate = miner confidence = longer-term bullish
        minerSignal: stats.hash_rate > 500e18 ? 'MINER_CONFIDENT' : 'NORMAL',
      };
    }
  } catch {}

  return Object.keys(result).length ? result : null;
}

// ─────────────────────────────────────────────────────────────────────────
// TRACKER 5: ★ NEW — Options Intelligence
// ─────────────────────────────────────────────────────────────────────────
async function fetchOptionsData() {
  try {
    // Deribit BTC options summary (free, no auth needed)
    const d = await safeGet('https://www.deribit.com/api/v2/public/get_book_summary_by_currency?currency=BTC&kind=option');
    if (d?.result?.length) {
      const options = d.result;
      let totalPutOI = 0, totalCallOI = 0, maxPainLevels = {};

      for (const opt of options) {
        const isCall = opt.instrument_name?.includes('-C');
        const isPut  = opt.instrument_name?.includes('-P');
        if (isCall) totalCallOI += (opt.open_interest || 0);
        if (isPut)  totalPutOI  += (opt.open_interest || 0);

        // Aggregate OI by strike for max pain
        const match = opt.instrument_name?.match(/-(\d+)-[CP]$/);
        if (match) {
          const strike = parseInt(match[1]);
          maxPainLevels[strike] = (maxPainLevels[strike] || 0) + (opt.open_interest || 0);
        }
      }

      const putCallRatio = totalCallOI > 0 ? +(totalPutOI / totalCallOI).toFixed(3) : 1;
      // Find max pain (strike with most open interest)
      const maxPainStrike = Object.entries(maxPainLevels).sort(([,a],[,b])=>b-a)[0]?.[0];

      INSIDER.optionsData = {
        putCallRatio, totalCallOI: +totalCallOI.toFixed(0), totalPutOI: +totalPutOI.toFixed(0),
        maxPainStrike: maxPainStrike ? parseInt(maxPainStrike) : null,
        // PCR interpretation: >1.2 = bearish (many puts), <0.7 = bullish (many calls)
        signal: putCallRatio > 1.3 ? 'BEARISH_SKEW' : putCallRatio < 0.7 ? 'BULLISH_SKEW' : 'NEUTRAL',
        skewLabel: putCallRatio > 1.3 ? 'Put-heavy (fear)' : putCallRatio < 0.7 ? 'Call-heavy (greed)' : 'Balanced',
      };
    }
  } catch {}

  // ★ Deribit 25-delta skew (smile skew — bearish if puts more expensive)
  try {
    const iv = await safeGet('https://www.deribit.com/api/v2/public/get_volatility_index_data?currency=BTC&resolution=60&count=24');
    if (iv?.result?.data?.length) {
      const vols = iv.result.data.map(d => d[4]); // close IV
      const avgVol = vols.reduce((a, b) => a + b, 0) / vols.length;
      const latestVol = vols[vols.length - 1];
      INSIDER.volatilityData = {
        currentIV   : +latestVol.toFixed(1), avgIV24h: +avgVol.toFixed(1),
        ivTrend     : latestVol > avgVol * 1.1 ? 'VOL_EXPANDING' : latestVol < avgVol * 0.9 ? 'VOL_COMPRESSING' : 'STABLE',
        // High IV = uncertainty, low IV = calm before storm
        signal      : latestVol > 80 ? 'EXTREME_FEAR' : latestVol > 60 ? 'HIGH_UNCERTAINTY' : latestVol < 30 ? 'COMPLACENCY_RISK' : 'NORMAL',
      };
    }
  } catch {}
}

// ─────────────────────────────────────────────────────────────────────────
// TRACKER 6: ★ NEW — On-Chain Analytics
// ─────────────────────────────────────────────────────────────────────────
async function fetchOnChainMetrics() {
  try {
    // Blockchain.info general stats
    const stats = await safeGet('https://blockchain.info/stats?format=json');
    if (stats) {
      const txPerDay = stats.n_tx;
      const btcSentPerDay = (stats.total_btc_sent / 1e8).toFixed(0);
      INSIDER.onChainMetrics = {
        txPerDay, btcSentPerDay: btcSentPerDay + ' BTC',
        avgBlockTime: (stats.minutes_between_blocks || 0).toFixed(1) + ' min',
        // High tx volume = network usage growing = adoption signal
        activitySignal: txPerDay > 400000 ? 'HIGH_ACTIVITY' : txPerDay > 300000 ? 'NORMAL' : 'LOW_ACTIVITY',
        miningRevenue: '$' + (stats.miners_revenue_usd / 1e6).toFixed(1) + 'M/day',
      };
    }
  } catch {}

  // ★ NEW: Stablecoin supply proxy (USDT mint = buying power entering crypto)
  try {
    const usdt = await safeGet('https://api.coingecko.com/api/v3/simple/price?ids=tether,usd-coin&vs_currencies=usd&include_market_cap=true&include_24hr_change=true');
    if (usdt) {
      const usdtCap = usdt.tether?.usd_market_cap;
      const usdcCap = usdt['usd-coin']?.usd_market_cap;
      INSIDER.stablecoinFlow = {
        usdtMarketCap : usdtCap ? '$' + (usdtCap / 1e9).toFixed(1) + 'B' : null,
        usdcMarketCap : usdcCap ? '$' + (usdcCap / 1e9).toFixed(1) + 'B' : null,
        usdtChange24h : usdt.tether?.usd_24h_change?.toFixed(2) + '%',
        // Rising stablecoin cap = dry powder entering = bullish
        signal: (usdt.tether?.usd_24h_change || 0) > 0.1 ? 'CAPITAL_INFLOW' : (usdt.tether?.usd_24h_change || 0) < -0.1 ? 'CAPITAL_OUTFLOW' : 'STABLE',
      };
    }
  } catch {}
}

// ─────────────────────────────────────────────────────────────────────────
// TRACKER 7: ★ NEW — Macro & Correlation Engine
// ─────────────────────────────────────────────────────────────────────────
async function fetchMacroIndicators() {
  const macro = {};
  try {
    // Gold price (BTC/Gold correlation)
    const gold = await safeGet('https://api.coingecko.com/api/v3/simple/price?ids=pax-gold&vs_currencies=usd&include_24hr_change=true');
    if (gold?.['pax-gold']) {
      macro.gold = {
        price: gold['pax-gold'].usd, change24h: gold['pax-gold'].usd_24h_change?.toFixed(2) + '%',
        // Rising gold + falling BTC = risk-off decoupling
        signal: (gold['pax-gold'].usd_24h_change || 0) > 0.5 ? 'RISK_OFF_HEDGE' : 'NORMAL',
      };
    }
  } catch {}

  try {
    // ETH correlation (crypto market health)
    const eth = await safeGet('https://api.coingecko.com/api/v3/simple/price?ids=ethereum&vs_currencies=usd&include_24hr_change=true&include_1hr_change=true');
    if (eth?.ethereum) {
      macro.ethereum = {
        price: eth.ethereum.usd, change1h: eth.ethereum.usd_1h_change?.toFixed(2) + '%',
        change24h: eth.ethereum.usd_24h_change?.toFixed(2) + '%',
        // ETH leading BTC = altseason caution / BTC leading ETH = BTC strength
        leadSignal: (eth.ethereum.usd_1h_change || 0) > 2 ? 'ETH_LEADING' : 'BTC_DOMINANT',
      };
    }
  } catch {}

  try {
    // Total crypto market cap
    const global = await safeGet('https://api.coingecko.com/api/v3/global');
    if (global?.data) {
      const btcDom = global.data.market_cap_percentage?.btc || 0;
      const totalCap = global.data.total_market_cap?.usd || 0;
      const totalChange = global.data.market_cap_change_percentage_24h_usd || 0;
      macro.globalMarket = {
        btcDominance: +btcDom.toFixed(1),
        totalCapBillions: +(totalCap / 1e9).toFixed(0),
        change24h: +totalChange.toFixed(2),
        signal: totalChange > 2 ? 'RISK_ON' : totalChange < -2 ? 'RISK_OFF' : 'NEUTRAL',
      };
      INSIDER.dominance = {
        btcDominance: +btcDom.toFixed(1),
        signal: btcDom > 55 ? 'BTC_DOMINANT' : btcDom < 45 ? 'ALT_SEASON' : 'NEUTRAL',
      };
    }
  } catch {}

  // ★ NEW: Determine market regime
  const priceHistory = STATE.ptb.priceHistory;
  if (priceHistory.length >= 10) {
    const prices = priceHistory.slice(-10).map(p => p.price);
    const ema5 = prices.slice(-5).reduce((a, b) => a + b, 0) / 5;
    const ema10 = prices.reduce((a, b) => a + b, 0) / 10;
    const volatility = Math.std ? 0 : (() => {
      const mean = prices.reduce((a, b) => a + b, 0) / prices.length;
      return Math.sqrt(prices.reduce((s, p) => s + (p - mean) ** 2, 0) / prices.length);
    })();
    INSIDER.regimeState = ema5 > ema10 * 1.002 ? 'BULL_TREND'
      : ema5 < ema10 * 0.998 ? 'BEAR_TREND'
      : volatility > 200 ? 'VOLATILE' : 'RANGING';
    INSIDER.macroIndicators = { ...macro, regime: INSIDER.regimeState };
  } else {
    INSIDER.macroIndicators = macro;
  }
}

// ─────────────────────────────────────────────────────────────────────────
// TRACKER 8: Social Velocity (Enhanced)
// ─────────────────────────────────────────────────────────────────────────
async function fetchSocialVelocity() {
  let score = 0;
  const signals = [];

  try {
    const newsD = await safeGet('https://min-api.cryptocompare.com/data/v2/news/?lang=EN&categories=BTC&sortOrder=latest&limit=20');
    if (newsD?.Data?.length) {
      let posNews = 0, negNews = 0, urgentNews = 0;
      for (const n of newsD.Data) {
        const title = (n.title || '').toLowerCase();
        if (title.includes('surge') || title.includes('rally') || title.includes('bull') || title.includes('breakout') || title.includes('ath') || title.includes('buy')) posNews++;
        if (title.includes('crash') || title.includes('drop') || title.includes('bear') || title.includes('sell') || title.includes('collapse') || title.includes('hack')) negNews++;
        if (title.includes('breaking') || title.includes('alert') || title.includes('urgent')) urgentNews++;
      }
      const sentiment = posNews - negNews;
      score += sentiment * 8;
      if (urgentNews > 0) { score += urgentNews > 2 ? 15 : 8; signals.push('🚨 ' + urgentNews + ' urgent news items'); }
      if (Math.abs(sentiment) > 2) signals.push('News bias: ' + (sentiment > 0 ? '🟢 +' + posNews + ' bullish' : '🔴 ' + negNews + ' bearish'));
    }
  } catch {}

  try {
    const social = await safeGet('https://min-api.cryptocompare.com/data/social/coin/latest?coinId=1182');
    if (social?.Data) {
      const reddit = social.Data.Reddit;
      if (reddit?.posts_per_day > 150) { score += 25; signals.push('📡 Reddit HOT: ' + reddit.posts_per_day + ' posts/day'); }
      else if (reddit?.posts_per_day > 80) { score += 10; signals.push('📡 Reddit active'); }
      if (reddit?.active_users > 50000) { score += 15; signals.push('👥 Reddit users: ' + reddit.active_users?.toLocaleString()); }
    }
  } catch {}

  // ★ NEW: Smart money vs retail divergence
  const insiderScore = INSIDER.score || 0;
  const socialSimpleSentiment = score > 30 ? 1 : score < -30 ? -1 : 0;
  const insiderDirection = insiderScore > 20 ? 1 : insiderScore < -20 ? -1 : 0;
  if (socialSimpleSentiment !== 0 && insiderDirection !== 0 && socialSimpleSentiment !== insiderDirection) {
    INSIDER.socialDivergence = {
      retail: socialSimpleSentiment > 0 ? 'BULLISH' : 'BEARISH',
      smartMoney: insiderDirection > 0 ? 'BULLISH' : 'BEARISH',
      signal: 'SMART_MONEY_DISAGREES', // contrarian edge!
      edge: 'Follow smart money vs retail',
    };
  } else {
    INSIDER.socialDivergence = { retail: 'ALIGNED', smartMoney: 'ALIGNED', signal: 'CONSENSUS' };
  }

  return { score: Math.max(-100, Math.min(100, score)), signals };
}

// ─────────────────────────────────────────────────────────────────────────
// TRACKER 9: ★ NEW — Historical Pattern Recognition
// ─────────────────────────────────────────────────────────────────────────
function analyzeHistoricalPatterns(ptb, insider) {
  const patterns = [];
  const ph = ptb.priceHistory;
  if (ph.length < 8) return patterns;

  const prices = ph.map(p => p.price);
  const last = prices[prices.length - 1];

  // Pattern 1: Steady climb within window
  const allUp = prices.slice(-5).every((p, i, a) => i === 0 || p >= a[i - 1]);
  if (allUp) patterns.push({ name: 'Steady Climb', confidence: 78, signal: 'UP', desc: 'Price rising consistently — continuation likely' });

  // Pattern 2: Sharp drop recovery
  const dropped = prices.length >= 6 && (prices[prices.length - 4] - prices[prices.length - 6]) < -50;
  const recovering = prices.slice(-3).every((p, i, a) => i === 0 || p > a[i - 1]);
  if (dropped && recovering) patterns.push({ name: 'V-Recovery', confidence: 72, signal: 'UP', desc: 'Sharp drop followed by recovery — buy dip signal' });

  // Pattern 3: Sideways compression (breakout imminent)
  const range = Math.max(...prices.slice(-6)) - Math.min(...prices.slice(-6));
  if (range < 50 && ph.length >= 6) {
    const dir = (insider.orderBookDelta?.imbalance || 0) > 0 ? 'UP' : 'DOWN';
    patterns.push({ name: 'Compression', confidence: 65, signal: dir, desc: 'Price compressing — breakout imminent, OB bias: ' + dir });
  }

  // Pattern 4: Late-window convergence
  if (ptb.timeRemaining !== null && ptb.timeRemaining < 90 && ptb.gap !== null) {
    if (Math.abs(ptb.gap) < 20) {
      patterns.push({ name: 'Knife Edge', confidence: 70, signal: ptb.velocity >= 0 ? 'UP' : 'DOWN', desc: 'Very close to target with <90s — velocity decides: ' + (ptb.velocity >= 0 ? 'UP' : 'DOWN') });
    }
  }

  // Pattern 5: Smart money divergence signal
  if (INSIDER.socialDivergence?.signal === 'SMART_MONEY_DISAGREES') {
    const smartDir = INSIDER.socialDivergence.smartMoney === 'BULLISH' ? 'UP' : 'DOWN';
    patterns.push({ name: 'Smart Money Fade', confidence: 73, signal: smartDir, desc: 'Smart money vs retail divergence — follow smart money ' + smartDir });
  }

  INSIDER.historicalPatterns = patterns;
  return patterns;
}

// ─────────────────────────────────────────────────────────────────────────
// AI PREDICTION ENGINE (Enhanced)
// ─────────────────────────────────────────────────────────────────────────
function generateAIPredictions(insider, ptb, sentiment, ohlc) {
  const predictions = [];
  const now = Date.now();
  let bull5 = 0, bear5 = 0, bull15 = 0, bear15 = 0;

  // 1. Order book pressure
  const obImb = insider.orderBookDelta?.imbalance || 0;
  const bybitImb = insider.marketMicrostructure?.bybitImbalance || 0;
  const avgImb = (obImb + bybitImb) / 2;
  if (avgImb > 15) { bull5 += 30; bull15 += 15; }
  if (avgImb < -15) { bear5 += 30; bear15 += 15; }

  // 2. Funding rate (cross-exchange)
  const binFund = insider.fundingRates?.binance?.rate || 0;
  const bybitFund = insider.fundingRates?.bybit?.fundingRate || 0;
  const avgFund = (binFund + bybitFund) / 2;
  if (avgFund > 0.06) { bear5 += 20; bear15 += 30; }
  if (avgFund < -0.015) { bull5 += 20; bull15 += 30; }

  // 3. Long/Short ratio
  const longPct = insider.fundingRates?.longShortRatio?.longPct || 50;
  if (longPct > 68) { bear5 += 25; bear15 += 25; }
  if (longPct < 38) { bull5 += 25; bull15 += 25; }

  // 4. Liquidation cascade
  const liqSig = insider.fundingRates?.liquidations?.signal;
  if (liqSig === 'LONG_CASCADE') { bear5 += 35; bear15 += 20; }
  if (liqSig === 'SHORT_SQUEEZE') { bull5 += 35; bull15 += 20; }

  // 5. Whales
  const wc = insider.whaleAlerts?.length || 0;
  if (wc >= 4) { bull5 += 12; bull15 += 22; }

  // 6. Mempool
  if (insider.mempoolData?.signal === 'MAJOR_MOVEMENT') { bull5 += 20; bull15 += 30; }
  if (insider.mempoolData?.signal === 'INSTITUTIONAL_MOVEMENT') { bull5 += 12; bull15 += 20; }

  // 7. PTB velocity + acceleration
  if (ptb.velocity > 0.8) { bull5 += 25; bull15 += 12; }
  if (ptb.velocity < -0.8) { bear5 += 25; bear15 += 12; }
  if (ptb.beatProbability > 72) { bull5 += 18; }
  if (ptb.beatProbability < 28) { bear5 += 18; }

  // 8. Social
  if (insider.twitterScore > 35) { bull5 += 12; bull15 += 18; }
  if (insider.twitterScore < -35) { bear5 += 12; bear15 += 18; }

  // 9. Dominance + macro
  if (insider.dominance?.signal === 'BTC_DOMINANT') { bull15 += 22; }
  if (insider.macroIndicators?.globalMarket?.signal === 'RISK_ON') { bull5 += 10; bull15 += 15; }
  if (insider.macroIndicators?.globalMarket?.signal === 'RISK_OFF') { bear5 += 10; bear15 += 15; }

  // 10. ★ NEW: Options PCR
  const optSig = insider.optionsData?.signal;
  if (optSig === 'BULLISH_SKEW') { bull15 += 18; }
  if (optSig === 'BEARISH_SKEW') { bear15 += 18; }

  // 11. ★ NEW: OI expansion + price direction = conviction
  if (insider.fundingRates?.oiChange?.signal === 'EXPANDING' && ptb.velocity > 0) { bull5 += 15; bull15 += 20; }
  if (insider.fundingRates?.oiChange?.signal === 'EXPANDING' && ptb.velocity < 0) { bear5 += 15; bear15 += 20; }
  if (insider.fundingRates?.oiChange?.signal === 'CONTRACTING') { bear5 += 10; bear15 += 10; }

  // 12. ★ NEW: Volatility regime
  if (insider.volatilityData?.ivTrend === 'VOL_COMPRESSING') { bull5 += 8; } // calm = continuation
  if (insider.volatilityData?.ivTrend === 'VOL_EXPANDING') { bear5 += 10; } // fear expanding

  // 13. ★ NEW: Stablecoin flow
  if (insider.stablecoinFlow?.signal === 'CAPITAL_INFLOW') { bull15 += 15; }
  if (insider.stablecoinFlow?.signal === 'CAPITAL_OUTFLOW') { bear15 += 15; }

  // 14. ★ NEW: Historical patterns
  const patterns = insider.historicalPatterns || [];
  for (const p of patterns) {
    const weight = p.confidence / 100 * 10;
    if (p.signal === 'UP') { bull5 += weight; bull15 += weight / 2; }
    if (p.signal === 'DOWN') { bear5 += weight; bear15 += weight / 2; }
  }

  // 15. ★ NEW: Perp basis
  if (insider.perpetualDelta?.signal === 'CONTANGO_BULLISH') { bull15 += 12; }
  if (insider.perpetualDelta?.signal === 'BACKWARDATION_BEARISH') { bear15 += 12; }

  // ── Build predictions ────────────────────────────────────────────────
  const total5 = bull5 + bear5 || 1;
  const total15 = bull15 + bear15 || 1;
  const bull5Pct = Math.round((bull5 / total5) * 100);
  const bull15Pct = Math.round((bull15 / total15) * 100);
  const conf5 = Math.abs(bull5 - bear5) / total5;
  const conf15 = Math.abs(bull15 - bear15) / total15;
  const dir5 = bull5 > bear5 ? 'UP' : bear5 > bull5 ? 'DOWN' : 'NEUTRAL';
  const dir15 = bull15 > bear15 ? 'UP' : bear15 > bull15 ? 'DOWN' : 'NEUTRAL';

  // Key signal determination (most impactful factor)
  const topSignal5 = liqSig === 'SHORT_SQUEEZE' ? 'Short squeeze cascade' :
    liqSig === 'LONG_CASCADE' ? 'Long liquidation cascade' :
    avgFund > 0.06 ? 'Overheated longs — reversal imminent' :
    avgImb > 20 ? 'Multi-exchange BID pressure' :
    patterns[0] ? patterns[0].desc :
    'PTB momentum continuation';

  const topSignal15 = avgFund < -0.015 ? 'Funding flip — shorts exhausted' :
    insider.dominance?.signal === 'BTC_DOMINANT' ? 'BTC dominance rising — alt exit to BTC' :
    insider.stablecoinFlow?.signal === 'CAPITAL_INFLOW' ? 'Stablecoin inflow — buying power rising' :
    optSig === 'BULLISH_SKEW' ? 'Options market call-heavy — institutional bullish' :
    optSig === 'BEARISH_SKEW' ? 'Options market put-heavy — tail risk hedging' :
    insider.mempoolData?.signal === 'INSTITUTIONAL_MOVEMENT' ? 'Institutional BTC movement detected' :
    longPct > 65 ? 'Crowd too long — smart money fading' :
    'Multi-factor trend continuation';

  predictions.push({
    window: '5-min', direction: dir5, bullPct: bull5Pct, bearPct: 100 - bull5Pct,
    confidence: +(conf5 * 100).toFixed(0), keySignal: topSignal5,
    time: new Date(now + 5 * 60 * 1000).toLocaleTimeString(),
    factors: { bullScore: Math.round(bull5), bearScore: Math.round(bear5) },
  });

  predictions.push({
    window: '15-min', direction: dir15, bullPct: bull15Pct, bearPct: 100 - bull15Pct,
    confidence: +(conf15 * 100).toFixed(0), keySignal: topSignal15,
    time: new Date(now + 15 * 60 * 1000).toLocaleTimeString(),
    factors: { bullScore: Math.round(bull15), bearScore: Math.round(bear15) },
  });

  return predictions;
}

// ─────────────────────────────────────────────────────────────────────────
// MASTER INSIDER UPDATE
// ─────────────────────────────────────────────────────────────────────────
async function updateInsiderIntelligence(ohlc, sentiment) {
  const startTime = Date.now();
  INSIDER.alerts = [];

  try {
    const [whales, flows, funding, mempool, social] = await Promise.all([
      fetchWhaleAlerts(),
      fetchExchangeFlows(),
      fetchFundingRates(),
      fetchMempoolData(),
      fetchSocialVelocity(),
    ]);

    // Run secondary trackers in parallel
    await Promise.all([
      fetchOptionsData(),
      fetchOnChainMetrics(),
      fetchMacroIndicators(),
    ]);

    INSIDER.whaleAlerts   = whales || [];
    INSIDER.exchangeFlows = flows  || {};
    INSIDER.fundingRates  = funding || {};
    INSIDER.mempoolData   = mempool || {};
    INSIDER.twitterScore  = social?.score || 0;

    // Analyze historical patterns
    analyzeHistoricalPatterns(STATE.ptb, INSIDER);

    // ── Compute master insider score (-100 to +100) ──────────────────
    let score = 0;
    const alerts = [];

    // Order book (immediate)
    const obImb = INSIDER.orderBookDelta?.imbalance || 0;
    const bbImb = INSIDER.marketMicrostructure?.bybitImbalance || 0;
    const combinedImb = (obImb + bbImb) / 2;
    score += combinedImb * 0.6;
    if (Math.abs(combinedImb) > 15) {
      alerts.push({ icon: combinedImb > 0 ? '📗' : '📕', level: 'HIGH',
        msg: 'Multi-exchange OB ' + (combinedImb > 0 ? 'BID' : 'ASK') + ' pressure: ' + Math.abs(combinedImb).toFixed(1) + '% (Binance+Bybit)',
        time: new Date().toLocaleTimeString() });
    }

    // Funding (cross-exchange average)
    const fundRate = funding?.binance?.rate || 0;
    const bybitFund = funding?.bybit?.fundingRate || 0;
    const avgFund = (fundRate + bybitFund) / 2;
    if (avgFund > 0.06) {
      score -= 30;
      alerts.push({ icon: '⚠️', level: 'URGENT', msg: 'Avg funding +' + avgFund.toFixed(3) + '% (Binance+Bybit) — extreme longs, reversal HIGH probability', time: new Date().toLocaleTimeString() });
    } else if (avgFund > 0.04) {
      score -= 20;
      alerts.push({ icon: '⚠️', level: 'HIGH', msg: 'Funding +' + avgFund.toFixed(3) + '% — overleveraged longs, watch for reversal', time: new Date().toLocaleTimeString() });
    } else if (avgFund < -0.015) {
      score += 25;
      alerts.push({ icon: '🚀', level: 'HIGH', msg: 'Funding ' + avgFund.toFixed(3) + '% — shorts squeezable, rally setup confirmed', time: new Date().toLocaleTimeString() });
    }

    // Long/Short
    const lsPct = funding?.longShortRatio?.longPct || 50;
    if (lsPct > 68) { score -= 25; alerts.push({ icon: '🐻', level: 'HIGH', msg: lsPct + '% accounts long — extreme overcrowding, fade incoming', time: new Date().toLocaleTimeString() }); }
    else if (lsPct < 38) { score += 25; alerts.push({ icon: '🐂', level: 'HIGH', msg: lsPct + '% long — max pessimism, short squeeze building', time: new Date().toLocaleTimeString() }); }

    // Liquidations
    const liqSig = funding?.liquidations?.signal;
    if (liqSig === 'LONG_CASCADE') { score -= 35; alerts.push({ icon: '💥', level: 'URGENT', msg: 'LONG CASCADE — ' + funding.liquidations.longLiq + ' liq! Downward spiral risk ' + funding.liquidations.totalUSD, time: new Date().toLocaleTimeString() }); }
    else if (liqSig === 'SHORT_SQUEEZE') { score += 35; alerts.push({ icon: '🔥', level: 'URGENT', msg: 'SHORT SQUEEZE — ' + funding.liquidations.shortLiq + ' liq! Upward spike ' + funding.liquidations.totalUSD, time: new Date().toLocaleTimeString() }); }

    // OI expansion
    const oiSig = funding?.oiChange?.signal;
    if (oiSig === 'EXPANDING') {
      const oiDir = (STATE.ptb.velocity || 0) >= 0 ? 'bullish' : 'bearish';
      score += oiDir === 'bullish' ? 15 : -15;
      alerts.push({ icon: '📊', level: 'MED', msg: 'OI EXPANDING +' + funding.oiChange.pct + '% — new money entering, ' + oiDir + ' conviction', time: new Date().toLocaleTimeString() });
    }

    // Whales
    if (INSIDER.whaleAlerts.length >= 3) {
      score += 18;
      const biggest = INSIDER.whaleAlerts.reduce((max, w) => w.amount > max.amount ? w : max, INSIDER.whaleAlerts[0]);
      alerts.push({ icon: '🐋', level: 'HIGH', msg: INSIDER.whaleAlerts.length + ' whale txns. Largest: ' + biggest.amount + ' BTC ($' + (biggest.usd / 1e6).toFixed(1) + 'M) ' + biggest.signal, time: new Date().toLocaleTimeString() });
    }

    // Mempool
    if (INSIDER.mempoolData?.signal === 'MAJOR_MOVEMENT') { score += 25; alerts.push({ icon: '⚡', level: 'URGENT', msg: 'Mempool EXTREME — major institutional BTC movement! Fee: ' + INSIDER.mempoolData.fastFee + ' sat/vB', time: new Date().toLocaleTimeString() }); }
    else if (INSIDER.mempoolData?.signal === 'INSTITUTIONAL_MOVEMENT') { score += 15; alerts.push({ icon: '🏦', level: 'HIGH', msg: 'Mempool HIGH — institutions moving BTC. Fee: ' + INSIDER.mempoolData.fastFee + ' sat/vB', time: new Date().toLocaleTimeString() }); }

    // ★ NEW: Options PCR
    if (INSIDER.optionsData?.signal === 'BULLISH_SKEW') { score += 18; alerts.push({ icon: '📈', level: 'MED', msg: 'Options PCR: ' + INSIDER.optionsData.putCallRatio + ' — call-heavy, institutional bullish positioning', time: new Date().toLocaleTimeString() }); }
    if (INSIDER.optionsData?.signal === 'BEARISH_SKEW') { score -= 18; alerts.push({ icon: '📉', level: 'MED', msg: 'Options PCR: ' + INSIDER.optionsData.putCallRatio + ' — put-heavy, tail risk hedging (bearish)', time: new Date().toLocaleTimeString() }); }

    // ★ NEW: Perp basis
    if (INSIDER.perpetualDelta?.signal === 'CONTANGO_BULLISH') { score += 12; alerts.push({ icon: '🔼', level: 'MED', msg: 'Perp basis +$' + INSIDER.perpetualDelta.basisUSD + ' — contango, longs paying premium (bullish)', time: new Date().toLocaleTimeString() }); }
    if (INSIDER.perpetualDelta?.signal === 'BACKWARDATION_BEARISH') { score -= 12; alerts.push({ icon: '🔽', level: 'MED', msg: 'Perp basis -$' + Math.abs(INSIDER.perpetualDelta.basisUSD) + ' — backwardation, spot demand collapsing', time: new Date().toLocaleTimeString() }); }

    // ★ NEW: Stablecoin flow
    if (INSIDER.stablecoinFlow?.signal === 'CAPITAL_INFLOW') { score += 15; alerts.push({ icon: '💵', level: 'MED', msg: 'Stablecoin supply rising — dry powder entering crypto market (bullish)', time: new Date().toLocaleTimeString() }); }
    if (INSIDER.stablecoinFlow?.signal === 'CAPITAL_OUTFLOW') { score -= 15; alerts.push({ icon: '🏃', level: 'MED', msg: 'Stablecoin supply falling — capital leaving crypto market (bearish)', time: new Date().toLocaleTimeString() }); }

    // Social + dominance
    if (INSIDER.twitterScore > 35) { score += 12; alerts.push({ icon: '📢', level: 'MED', msg: 'Social velocity BULLISH: ' + INSIDER.twitterScore + '/100', time: new Date().toLocaleTimeString() }); }
    else if (INSIDER.twitterScore < -35) { score -= 12; alerts.push({ icon: '📉', level: 'MED', msg: 'Social velocity BEARISH: ' + INSIDER.twitterScore + '/100', time: new Date().toLocaleTimeString() }); }
    if (INSIDER.dominance?.signal === 'BTC_DOMINANT') { score += 18; alerts.push({ icon: '👑', level: 'MED', msg: 'BTC dominance ' + INSIDER.dominance.btcDominance + '% — BTC outperforming alts', time: new Date().toLocaleTimeString() }); }

    // Exchange flows
    const netFlow = INSIDER.exchangeFlows?.binance?.netFlow;
    if (netFlow === 'OUTFLOW') { score += 22; alerts.push({ icon: '📤', level: 'HIGH', msg: 'BTC LEAVING exchanges — HODL signal, supply shock building (bullish)', time: new Date().toLocaleTimeString() }); }
    else if (netFlow === 'INFLOW') { score -= 22; alerts.push({ icon: '📥', level: 'HIGH', msg: 'BTC ENTERING exchanges — distribution, selling pressure (bearish)', time: new Date().toLocaleTimeString() }); }

    // ★ NEW: Smart money divergence
    if (INSIDER.socialDivergence?.signal === 'SMART_MONEY_DISAGREES') {
      const smDir = INSIDER.socialDivergence.smartMoney === 'BULLISH' ? 1 : -1;
      score += smDir * 15;
      alerts.push({ icon: '🎯', level: 'HIGH', msg: 'Smart money vs retail DIVERGENCE — retail ' + INSIDER.socialDivergence.retail + ', smart money ' + INSIDER.socialDivergence.smartMoney + ' (follow smart)', time: new Date().toLocaleTimeString() });
    }

    // ★ NEW: Historical patterns
    for (const p of INSIDER.historicalPatterns) {
      if (p.confidence > 70) {
        const pScore = (p.signal === 'UP' ? 1 : -1) * (p.confidence - 50) / 5;
        score += pScore;
        alerts.push({ icon: '🔍', level: 'MED', msg: 'Pattern: ' + p.name + ' (' + p.confidence + '% conf) → ' + p.signal + ' — ' + p.desc, time: new Date().toLocaleTimeString() });
      }
    }

    // ★ NEW: Macro risk
    if (INSIDER.macroIndicators?.globalMarket?.signal === 'RISK_ON') { score += 12; }
    if (INSIDER.macroIndicators?.globalMarket?.signal === 'RISK_OFF') { score -= 12; alerts.push({ icon: '🛡️', level: 'MED', msg: 'Macro RISK OFF — total crypto cap down ' + INSIDER.macroIndicators.globalMarket.change24h + '%', time: new Date().toLocaleTimeString() }); }

    INSIDER.score     = Math.max(-100, Math.min(100, Math.round(score)));
    INSIDER.alerts    = alerts.sort((a, b) => (b.level === 'URGENT' ? 3 : b.level === 'HIGH' ? 2 : 1) - (a.level === 'URGENT' ? 3 : a.level === 'HIGH' ? 2 : 1)).slice(0, 15);
    INSIDER.signal    = score > 50 ? 'URGENT_BULL' : score > 20 ? 'BULLISH' : score < -50 ? 'URGENT_BEAR' : score < -20 ? 'BEARISH' : 'NEUTRAL';
    INSIDER.lastUpdate = new Date().toISOString();

    INSIDER.predictions = generateAIPredictions(INSIDER, STATE.ptb, sentiment, ohlc);

    const elapsed = Date.now() - startTime;
    const icon = INSIDER.score > 0 ? '🟢' : INSIDER.score < 0 ? '🔴' : '⚪';
    console.log(`🔍 Insider: ${icon} ${INSIDER.signal} | Score: ${INSIDER.score > 0 ? '+' : ''}${INSIDER.score} | Alerts: ${alerts.length} | Patterns: ${INSIDER.historicalPatterns.length} | ${elapsed}ms`);
    if (alerts.length > 0) console.log('   ⚡ TOP:', alerts[0].icon, alerts[0].msg);
    broadcast('insider', INSIDER);
  } catch (e) {
    console.warn('Insider update error:', e.message);
  }
}

// ═══════════════════════════════════════════════════════════════════════════
// STATE
// ═══════════════════════════════════════════════════════════════════════════
const STATE = {
  running: false, cycle: 0, openTrades: [], tradeHistory: [], agentVotes: [],
  lastSignal: null, lastMarket: null, totalPnl: 0, dailyPnl: 0,
  dailyReset: new Date().toDateString(), wins: 0, losses: 0, trades: 0,
  stopped: false, stopReason: '', sentiment: { score: 0, label: 'NEUTRAL', sources: [] },
  arbitrage: [], bestOdds: null, whenUp: null, whenDown: null, errors: [],
  startTime: Date.now(),
  ptb: {
    priceToBeat: null, currentPrice: null, gap: null, gapPct: null,
    velocity: null, acceleration: null, timeRemaining: null,
    windowStart: null, windowEnd: null, beatProbability: null,
    priceHistory: [], recommendation: 'WAIT',
    upOdds: null, downOdds: null, toWinUp: null, toWinDown: null,
    expectedValue: null, market: null, marketId: null, lastUpdate: null,
  },
};

// ═══════════════════════════════════════════════════════════════════════════
// TECHNICAL INDICATORS
// ═══════════════════════════════════════════════════════════════════════════
function calcRSI(closes, period = 14) {
  if (closes.length < period + 1) return 50;
  let gains = 0, losses = 0;
  for (let i = closes.length - period; i < closes.length; i++) {
    const d = closes[i] - closes[i - 1];
    if (d > 0) gains += d; else losses -= d;
  }
  return 100 - 100 / (1 + gains / (losses || 0.0001));
}
function calcEMA(prices, p) {
  if (prices.length < p) return prices[prices.length - 1] || 0;
  const k = 2 / (p + 1);
  let ema = prices.slice(0, p).reduce((a, b) => a + b, 0) / p;
  for (let i = p; i < prices.length; i++) ema = prices[i] * k + ema * (1 - k);
  return ema;
}
function calcMACD(closes) {
  if (closes.length < 26) return { macd: 0, signal: 0, hist: 0 };
  const macd = calcEMA(closes, 12) - calcEMA(closes, 26);
  const signal = calcEMA(closes.slice(-9).map(() => macd), 9);
  return { macd, signal, hist: macd - signal };
}
function calcBollinger(closes, p = 20) {
  if (closes.length < p) return { upper: 0, middle: 0, lower: 0, bw: 0, price: closes[closes.length - 1] || 0 };
  const sl = closes.slice(-p), mean = sl.reduce((a, b) => a + b, 0) / p;
  const std = Math.sqrt(sl.reduce((a, b) => a + (b - mean) ** 2, 0) / p);
  return { upper: mean + 2 * std, middle: mean, lower: mean - 2 * std, bw: (4 * std) / mean, price: closes[closes.length - 1] };
}
function calcStochRSI(closes, p = 14) {
  if (closes.length < p * 2) return 50;
  const rsis = [];
  for (let i = p; i <= closes.length; i++) rsis.push(calcRSI(closes.slice(0, i), p));
  const sl = rsis.slice(-p), mn = Math.min(...sl), mx = Math.max(...sl);
  return mx === mn ? 50 : ((rsis[rsis.length - 1] - mn) / (mx - mn)) * 100;
}
function calcFibonacci(highs, lows) {
  const high = Math.max(...highs), low = Math.min(...lows), range = high - low;
  return { r1: high - range * 0.236, r2: high - range * 0.382, r3: high - range * 0.5, r4: high - range * 0.618 };
}
function calcATR(ohlc, p = 14) {
  if (ohlc.length < p + 1) return 0;
  const trs = [];
  for (let i = 1; i < ohlc.length; i++) {
    const h = ohlc[i][2], l = ohlc[i][3], pc = ohlc[i - 1][4];
    trs.push(Math.max(h - l, Math.abs(h - pc), Math.abs(l - pc)));
  }
  return trs.slice(-p).reduce((a, b) => a + b, 0) / p;
}

// ═══════════════════════════════════════════════════════════════════════════
// PRICE-TO-BEAT ENGINE
// ═══════════════════════════════════════════════════════════════════════════
function parseMarketWindow(market) {
  try {
    const title = market?.question || market?.description || '';
    const m = title.match(/(\d{1,2}:\d{2})\s*[-–]\s*(\d{1,2}:\d{2})\s*(AM|PM)/i);
    if (!m) return null;
    const now = new Date(); const dateStr = now.toDateString(); const ampm = m[3].toUpperCase();
    const parseTime = (t, ap) => {
      let [h, min] = t.split(':').map(Number);
      if (ap === 'PM' && h !== 12) h += 12;
      if (ap === 'AM' && h === 12) h = 0;
      const d = new Date(dateStr); d.setHours(h, min, 0, 0); return d;
    };
    const start = parseTime(m[1], ampm), end = parseTime(m[2], ampm);
    return { start, end, remaining: Math.max(0, Math.floor((end - now) / 1000)), elapsed: Math.max(0, Math.floor((now - start) / 1000)), totalSecs: 300 };
  } catch { return null; }
}

function calcBeatProbability(ptb) {
  const { gap, gapPct, velocity, acceleration, timeRemaining } = ptb;
  if (gap === null || timeRemaining === null) return 50;
  let prob = gap >= 0 ? 65 : 35;
  if (velocity !== null && timeRemaining > 0) {
    const projectedGap = gap + velocity * timeRemaining;
    if (projectedGap > 80) prob = Math.min(95, prob + 25);
    else if (projectedGap > 30) prob = Math.min(90, prob + 15);
    else if (projectedGap > 0) prob = Math.min(85, prob + 8);
    else if (projectedGap < -80) prob = Math.max(5, prob - 25);
    else if (projectedGap < -30) prob = Math.max(8, prob - 15);
    else if (projectedGap < 0) prob = Math.max(12, prob - 8);
  }
  if (acceleration !== null) {
    if (acceleration > 0.1 && gap >= 0) prob = Math.min(95, prob + 6);
    if (acceleration < -0.1 && gap < 0) prob = Math.max(5, prob - 6);
  }
  if (timeRemaining < 30) { if (gap >= 0) prob = Math.min(97, prob + 18); else prob = Math.max(3, prob - 18); }
  else if (timeRemaining < 60) { if (gap >= 15) prob = Math.min(95, prob + 10); else if (gap < -15) prob = Math.max(5, prob - 10); }
  if (Math.abs(gapPct || 0) > 0.1) {
    const extra = Math.min(22, Math.abs(gapPct || 0) * 100);
    if (gap > 0) prob = Math.min(97, prob + extra); else prob = Math.max(3, prob - extra);
  }
  // ★ NEW: Incorporate insider score
  const insiderBonus = (INSIDER.score || 0) / 10;
  prob = Math.min(97, Math.max(3, prob + insiderBonus));
  return Math.round(prob);
}

function calcEV(beatProb, upOdds, downOdds, betSize = 2) {
  const pUp = beatProb / 100, pDown = 1 - pUp;
  const upPayout = upOdds > 0 ? betSize / upOdds : 0;
  const downPayout = downOdds > 0 ? betSize / downOdds : 0;
  return { evUp: +(pUp * upPayout - (1 - pUp) * betSize).toFixed(3), evDown: +(pDown * downPayout - (1 - pDown) * betSize).toFixed(3) };
}

async function updatePriceToBeat(market, currentBTC) {
  const ptb = STATE.ptb; const now = Date.now();
  ptb.currentPrice = currentBTC?.price || null; ptb.lastUpdate = new Date().toISOString();
  if (!market) { ptb.market = null; return; }
  ptb.market = market; ptb.marketId = market.condition_id || market.id;
  ptb.upOdds   = Number(market.outcomePrices?.[0] || 0.5);
  ptb.downOdds = Number(market.outcomePrices?.[1] || 0.5);
  ptb.toWinUp   = ptb.upOdds   > 0 ? +(CONFIG.polyMaxBetUSDC / ptb.upOdds).toFixed(2)   : 0;
  ptb.toWinDown = ptb.downOdds > 0 ? +(CONFIG.polyMaxBetUSDC / ptb.downOdds).toFixed(2) : 0;
  const win = parseMarketWindow(market);
  if (win) { ptb.windowStart = win.start.toISOString(); ptb.windowEnd = win.end.toISOString(); ptb.timeRemaining = win.remaining; }
  else if (market.timeRemaining !== undefined) { ptb.timeRemaining = market.timeRemaining; ptb.windowStart = market.startDate || new Date().toISOString(); ptb.windowEnd = market.endDate || new Date(Date.now() + market.timeRemaining * 1000).toISOString(); }
  if (!ptb.priceToBeat && ptb.currentPrice) { ptb.priceToBeat = ptb.currentPrice; console.log('📍 PTB baseline: $' + ptb.priceToBeat.toLocaleString()); }
  const newMarketId = market.condition_id || market.id;
  if (ptb.marketId && ptb.marketId !== newMarketId && ptb.currentPrice) { ptb.priceToBeat = ptb.currentPrice; ptb.priceHistory = []; }
  if (ptb.currentPrice) { ptb.priceHistory.push({ price: ptb.currentPrice, time: now }); if (ptb.priceHistory.length > 240) ptb.priceHistory.shift(); }
  if (ptb.priceToBeat && ptb.currentPrice) { ptb.gap = +(ptb.currentPrice - ptb.priceToBeat).toFixed(2); ptb.gapPct = +((ptb.gap / ptb.priceToBeat) * 100).toFixed(4); }
  const hist30 = ptb.priceHistory.filter(h => now - h.time <= 30000);
  if (hist30.length >= 2) {
    const first = hist30[0], last = hist30[hist30.length - 1], dt = (last.time - first.time) / 1000 || 1;
    const newVel = (last.price - first.price) / dt;
    ptb.acceleration = ptb.velocity !== null ? +(newVel - ptb.velocity).toFixed(4) : 0;
    ptb.velocity = +newVel.toFixed(4);
  }
  ptb.beatProbability = calcBeatProbability(ptb);
  const { evUp, evDown } = calcEV(ptb.beatProbability, ptb.upOdds, ptb.downOdds, CONFIG.polyMaxBetUSDC);
  ptb.expectedValue = { evUp, evDown };
  const upEdge = evUp > 0.015, downEdge = evDown > 0.015;
  if (ptb.beatProbability >= 70) ptb.recommendation = 'UP';
  else if (ptb.beatProbability <= 30) ptb.recommendation = 'DOWN';
  else if (upEdge && ptb.beatProbability >= 58) ptb.recommendation = 'UP';
  else if (downEdge && ptb.beatProbability <= 42) ptb.recommendation = 'DOWN';
  else ptb.recommendation = 'WAIT';
  broadcast('ptb', ptb);
  const gapSign = ptb.gap >= 0 ? '+' : '';
  const recIcon = ptb.recommendation === 'UP' ? '🟢' : ptb.recommendation === 'DOWN' ? '🔴' : '⚪';
  console.log(`⚡ PTB: $${ptb.priceToBeat?.toLocaleString()} → $${ptb.currentPrice?.toLocaleString()} | Gap: ${gapSign}${ptb.gap} | Beat: ${ptb.beatProbability}% | ${recIcon} ${ptb.recommendation} | ⏱ ${ptb.timeRemaining}s`);
}

// ═══════════════════════════════════════════════════════════════════════════
// MARKET DATA FETCHERS
// ═══════════════════════════════════════════════════════════════════════════
async function fetchBTC() {
  try {
    const ticker = await safeGet('https://api.binance.com/api/v3/ticker/24hr?symbol=BTCUSDT');
    if (ticker?.lastPrice) {
      const price = parseFloat(ticker.lastPrice); const change24h = parseFloat(ticker.priceChangePercent);
      return { price, change1h: change24h / 4, change24h, source: 'Binance' };
    }
  } catch {}
  try {
    const d = await safeGet('https://api.kraken.com/0/public/Ticker?pair=XBTUSD');
    if (d?.result?.XXBTZUSD) { const r = d.result.XXBTZUSD; const price = parseFloat(r.c[0]); const open24 = parseFloat(r.o); return { price, change1h: ((price - open24) / open24) * 25, change24h: ((price - open24) / open24) * 100, source: 'Kraken' }; }
  } catch {}
  try {
    const d = await safeGet(CONFIG.coingeckoBase + '/simple/price?ids=bitcoin&vs_currencies=usd&include_24hr_change=true&include_1hr_change=true');
    if (d?.bitcoin) return { price: d.bitcoin.usd, change1h: d.bitcoin.usd_1h_change || 0, change24h: d.bitcoin.usd_24h_change || 0, source: 'CoinGecko' };
  } catch {}
  try {
    const d = await safeGet('https://api.coinbase.com/v2/prices/BTC-USD/spot');
    if (d?.data?.amount) return { price: parseFloat(d.data.amount), change1h: 0, change24h: 0, source: 'Coinbase' };
  } catch {}
  return null;
}

async function fetchOHLC() {
  try {
    const d = await safeGet('https://api.binance.com/api/v3/klines?symbol=BTCUSDT&interval=1h&limit=100');
    if (Array.isArray(d) && d.length > 0) return d.map(c => [c[0], parseFloat(c[1]), parseFloat(c[2]), parseFloat(c[3]), parseFloat(c[4]), parseFloat(c[5])]);
  } catch {}
  try {
    const d = await safeGet('https://api.kraken.com/0/public/OHLC?pair=XBTUSD&interval=60');
    if (d?.result?.XXBTZUSD) return d.result.XXBTZUSD.map(c => [c[0]*1000, parseFloat(c[1]), parseFloat(c[2]), parseFloat(c[3]), parseFloat(c[4]), parseFloat(c[6])]);
  } catch {}
  const cg = await safeGet(CONFIG.coingeckoBase + '/coins/bitcoin/ohlc?vs_currency=usd&days=1');
  return Array.isArray(cg) ? cg : [];
}

async function fetchFearGreed() {
  const d = await safeGet(CONFIG.fearGreedUrl);
  if (d?.data?.length) return { value: parseInt(d.data[0].value), label: d.data[0].value_classification, yesterday: parseInt(d.data[1]?.value || 50), weekAvg: Math.round(d.data.slice(0, 7).reduce((s, x) => s + parseInt(x.value), 0) / Math.min(7, d.data.length)) };
  const d2 = await safeGet('https://api.alternative.me/fng/');
  if (d2?.data?.length) return { value: parseInt(d2.data[0].value), label: d2.data[0].value_classification, yesterday: 50, weekAvg: 50 };
  return null;
}

async function fetchNews() {
  const d = await safeGet(CONFIG.cryptoPanicUrl);
  if (!d?.results?.length) return [];
  return d.results.slice(0, 15).map(n => ({ title: n.title, pos: n.votes?.positive || 0, neg: n.votes?.negative || 0 }));
}

async function fetch5MinMarket() {
  const authHeaders = CONFIG.polyApiKey ? { 'Authorization': 'Bearer ' + CONFIG.polyApiKey, 'POLY_API_KEY': CONFIG.polyApiKey } : {};
  const gammaUrls = [
    CONFIG.gammaBase + '/markets?active=true&closed=false&limit=100&tag=crypto&_p=1',
    CONFIG.gammaBase + '/markets?active=true&closed=false&limit=100',
    CONFIG.gammaBase + '/markets?active=true&closed=false&limit=50&tag=bitcoin',
  ];
  for (const url of gammaUrls) {
    try {
      const d = await safeGet(url, authHeaders);
      const arr = Array.isArray(d) ? d : Array.isArray(d?.markets) ? d.markets : Array.isArray(d?.data) ? d.data : [];
      const scored = arr.map(m => {
        const q = (m.question || m.title || m.slug || '').toLowerCase();
        const isBTC = q.includes('bitcoin') || q.includes('btc');
        const is15m = q.includes('15'); const is5m = (q.includes('5-min') || q.includes('5min')) && !is15m;
        const w = CONFIG.preferredWindow === 15 ? is15m : is5m;
        return { m, score: (isBTC ? 10 : 0) + ((q.includes('up') || q.includes('down')) ? 5 : 0) + (w ? 8 : (is15m || is5m ? 2 : 0)) };
      }).filter(x => x.score >= 15).sort((a, b) => b.score - a.score);
      if (scored.length > 0) {
        const m = scored[0].m;
        console.log('✅ Found market via Gamma:', m.question || m.slug);
        return { ...m, outcomePrices: m.outcomePrices || ['0.5', '0.5'] };
      }
    } catch {}
  }
  // Synthetic fallback
  const sentiment = STATE.sentiment?.score || 0;
  const upOdds = Math.max(0.10, Math.min(0.90, 0.50 + sentiment * 0.20));
  const downOdds = +(1 - upOdds).toFixed(2);
  const winMins = CONFIG.preferredWindow || 15;
  const now = new Date(), minStart = now.getMinutes() - (now.getMinutes() % winMins);
  const windowStart = new Date(now); windowStart.setMinutes(minStart, 0, 0);
  const windowEnd = new Date(windowStart.getTime() + winMins * 60 * 1000);
  const remaining = Math.max(0, Math.floor((windowEnd - now) / 1000));
  const fmtHr = h => (h > 12 ? h - 12 : h || 12);
  const startMin = windowStart.getMinutes().toString().padStart(2, '0');
  const endMin   = windowEnd.getMinutes().toString().padStart(2, '0');
  const ampm = windowStart.getHours() >= 12 ? 'PM' : 'AM';
  return {
    question      : 'Bitcoin Up or Down - ' + fmtHr(windowStart.getHours()) + ':' + startMin + '-' + fmtHr(windowEnd.getHours()) + ':' + endMin + ampm + ' ET (' + winMins + 'min)',
    slug          : 'btc-updown-' + winMins + 'm-synthetic',
    outcomePrices : [upOdds.toFixed(2), downOdds.toFixed(2)],
    condition_id  : 'synthetic-' + winMins + 'm-' + windowStart.getTime().toString().slice(0, -4) + '0000',
    startDate     : windowStart.toISOString(), endDate: windowEnd.toISOString(),
    synthetic     : true, timeRemaining: remaining, windowMins: winMins,
  };
}

async function fetchAllMarkets() {
  const markets = [];
  for (const slug of ['will-btc-price-be-higher-at-end-of-day', 'btc-usd-end-of-day', 'bitcoin-price-up-or-down']) {
    try {
      const d = await safeGet(`${CONFIG.polymarketBase}/markets?slug=${slug}`);
      const r = d?.data || d?.results || [];
      if (r.length) markets.push(...r.slice(0, 2));
    } catch {}
  }
  return markets;
}

function findArbitrage(markets) {
  const opps = [];
  for (let i = 0; i < markets.length; i++) {
    for (let j = i + 1; j < markets.length; j++) {
      try {
        const m1 = markets[i], m2 = markets[j];
        const yes1 = Number(m1.outcomePrices?.[0] || 0.5), yes2 = Number(m2.outcomePrices?.[0] || 0.5);
        const spread = Math.abs(yes1 - yes2);
        if (spread > 0.02) opps.push({ market1: m1.question || m1.slug || 'M1', market2: m2.question || m2.slug || 'M2', yes1: (yes1 * 100).toFixed(1), yes2: (yes2 * 100).toFixed(1), spread: (spread * 100).toFixed(2), edge: spread > 0.05 ? 'STRONG' : 'WEAK' });
      } catch {}
    }
  }
  return opps.sort((a, b) => parseFloat(b.spread) - parseFloat(a.spread));
}

// ═══════════════════════════════════════════════════════════════════════════
// ENHANCED SENTIMENT ENGINE
// ═══════════════════════════════════════════════════════════════════════════
async function buildSentiment(btc, ohlc, fg, news) {
  const sources = []; let score = 0, weight = 0;

  // 1. Fear & Greed (enhanced with week average)
  if (fg) {
    const s = (fg.value - 50) / 50;
    const weekTrend = fg.weekAvg ? (fg.value - fg.weekAvg) / 50 : 0;
    const combined = s * 0.7 + weekTrend * 0.3;
    score += combined * 0.25; weight += 0.25;
    sources.push({ name: 'Fear & Greed', value: fg.value, label: fg.label + (fg.weekAvg ? ' | 7d avg: ' + fg.weekAvg : ''), signal: s > 0.1 ? 'BULLISH' : s < -0.1 ? 'BEARISH' : 'NEUTRAL', weight: 25 });
  }

  // 2. News (enhanced with urgency)
  if (news.length) {
    let ns = 0;
    for (const n of news) { const t = n.pos + n.neg || 1; ns += (n.pos - n.neg) / t; }
    ns /= news.length;
    score += ns * 0.18; weight += 0.18;
    sources.push({ name: 'Crypto News', value: Math.round(ns * 100), label: news.length + ' articles', signal: ns > 0.1 ? 'BULLISH' : ns < -0.1 ? 'BEARISH' : 'NEUTRAL', weight: 18 });
  }

  // 3. Price momentum
  if (btc) {
    const ms = Math.max(-1, Math.min(1, btc.change1h / 3));
    score += ms * 0.20; weight += 0.20;
    sources.push({ name: 'Price Momentum', value: btc.change1h?.toFixed(2), label: '1h: ' + (btc.change1h > 0 ? '+' : '') + btc.change1h?.toFixed(2) + '%', signal: ms > 0.1 ? 'BULLISH' : ms < -0.1 ? 'BEARISH' : 'NEUTRAL', weight: 20 });
  }

  // 4. Technical analysis
  if (ohlc.length >= 26) {
    const closes = ohlc.map(c => c[4]), highs = ohlc.map(c => c[2]), lows = ohlc.map(c => c[3]);
    const rsi = calcRSI(closes), macd = calcMACD(closes), bb = calcBollinger(closes), stoch = calcStochRSI(closes);
    const atr = calcATR(ohlc), ema9 = calcEMA(closes, 9), ema21 = calcEMA(closes, 21);
    let ts = 0;
    if (rsi < 28) ts += 1.0; else if (rsi < 35) ts += 0.5; else if (rsi > 72) ts -= 1.0; else if (rsi > 65) ts -= 0.5; else ts += (50 - rsi) / 80;
    ts += macd.hist > 0 ? 0.35 : -0.35;
    ts += bb.price < bb.lower ? 0.5 : bb.price > bb.upper ? -0.5 : 0;
    ts += stoch < 15 ? 0.4 : stoch > 85 ? -0.4 : stoch < 25 ? 0.2 : stoch > 75 ? -0.2 : 0;
    ts += ema9 > ema21 ? 0.25 : -0.25;
    ts = Math.max(-1, Math.min(1, ts));
    score += ts * 0.22; weight += 0.22;
    sources.push({ name: 'Technical (7 indicators)', value: Math.round(ts * 100), label: 'RSI:' + rsi.toFixed(0) + ' MACD:' + (macd.hist > 0 ? '+' : '-') + ' BB:' + (bb.price < bb.middle ? 'low' : 'hi') + ' ATR:' + atr.toFixed(0), signal: ts > 0.15 ? 'BULLISH' : ts < -0.15 ? 'BEARISH' : 'NEUTRAL', weight: 22 });
  }

  // 5. ★ NEW: Insider intelligence as sentiment factor
  if (INSIDER.score !== 0) {
    const is = INSIDER.score / 100;
    score += is * 0.15; weight += 0.15;
    sources.push({ name: 'Insider Intelligence', value: INSIDER.score, label: INSIDER.signal + ' | Score: ' + (INSIDER.score > 0 ? '+' : '') + INSIDER.score, signal: INSIDER.score > 20 ? 'BULLISH' : INSIDER.score < -20 ? 'BEARISH' : 'NEUTRAL', weight: 15 });
  }

  const final = weight > 0 ? score / weight : 0;
  const label = final > 0.35 ? 'STRONG_BULL' : final > 0.1 ? 'BULLISH' : final < -0.35 ? 'STRONG_BEAR' : final < -0.1 ? 'BEARISH' : 'NEUTRAL';
  return { score: final, label, sources, time: new Date().toISOString() };
}

// ═══════════════════════════════════════════════════════════════════════════
// 1000 AI TRADING AGENTS — 50 Strategies
// ═══════════════════════════════════════════════════════════════════════════
class TradingAgent extends EventEmitter {
  constructor(id, strategy) {
    super();
    this.id = id; this.strategy = strategy; this.accuracy = 0.5;
    this.weight = 1.0; this.votes = []; this.cooldown = 0;
  }

  async vote(mkt) {
    const { btc, ohlc, sentiment, fg, news, ptb } = mkt;
    let dir = 'ABSTAIN', conf = 0.5, reason = '';
    if (this.cooldown > 0) { this.cooldown--; return { agentId: this.id, strategy: this.strategy, direction: 'ABSTAIN', confidence: 0, reasoning: 'cooldown', weight: 0.5 }; }

    try {
      const closes = ohlc.map(c => c[4]); const highs = ohlc.map(c => c[2]); const lows = ohlc.map(c => c[3]);
      const rsi = calcRSI(closes); const macd = calcMACD(closes); const bb = calcBollinger(closes);
      const stoch = calcStochRSI(closes); const ema9 = calcEMA(closes, 9); const ema21 = calcEMA(closes, 21);
      const ema12 = calcEMA(closes, 12); const ema26 = calcEMA(closes, 26);
      const fib = calcFibonacci(highs.slice(-30), lows.slice(-30));
      const cur = closes[closes.length - 1] || 0;
      const ins = INSIDER;

      switch (this.strategy) {
        // ★ PTB-SPECIFIC
        case 'PRICE_TO_BEAT_BULL':
          if (ptb.gap !== null && ptb.gap >= 0 && (ptb.velocity || 0) >= 0) { dir = 'UP'; conf = 0.65 + Math.min(0.30, ptb.beatProbability / 200); }
          reason = `PTB:+${ptb.gap?.toFixed(0)} vel:${ptb.velocity?.toFixed(2)}`; break;

        case 'PRICE_TO_BEAT_BEAR':
          if (ptb.gap !== null && ptb.gap < 0 && (ptb.velocity || 0) <= 0) { dir = 'DOWN'; conf = 0.65 + Math.min(0.30, (100 - ptb.beatProbability) / 200); }
          reason = `PTB:${ptb.gap?.toFixed(0)} vel:${ptb.velocity?.toFixed(2)}`; break;

        case 'MOMENTUM_5M':
          if (ptb.priceHistory.length >= 4) {
            const ph = ptb.priceHistory, m1 = ph[ph.length-1].price - ph[ph.length-4].price;
            if (m1 > 5 && rsi < 65) { dir = 'UP'; conf = 0.68 + Math.min(0.25, m1 / 200); }
            else if (m1 < -5 && rsi > 35) { dir = 'DOWN'; conf = 0.68 + Math.min(0.25, Math.abs(m1) / 200); }
            reason = `5mMom:${m1.toFixed(1)}`;
          } break;

        case 'VELOCITY_SCORE':
          if (ptb.velocity !== null) {
            const velScore = ptb.velocity * (ptb.timeRemaining || 60);
            if (velScore > 20) { dir = 'UP'; conf = 0.70 + Math.min(0.25, velScore / 500); }
            else if (velScore < -20) { dir = 'DOWN'; conf = 0.70 + Math.min(0.25, Math.abs(velScore) / 500); }
            reason = `Vel:${ptb.velocity?.toFixed(3)}/s`;
          } break;

        case 'BEAT_PROBABILITY':
          if (ptb.beatProbability !== null) {
            if (ptb.beatProbability >= 68) { dir = 'UP'; conf = ptb.beatProbability / 100; }
            else if (ptb.beatProbability <= 32) { dir = 'DOWN'; conf = (100 - ptb.beatProbability) / 100; }
            reason = `BeatProb:${ptb.beatProbability}%`;
          } break;

        case 'ACCELERATION_BULL':
          if (ptb.acceleration !== null && ptb.acceleration > 0.05 && (ptb.velocity || 0) > 0) { dir = 'UP'; conf = 0.67 + Math.min(0.28, ptb.acceleration * 10); }
          reason = `Accel:${ptb.acceleration?.toFixed(3)}`; break;

        case 'ACCELERATION_BEAR':
          if (ptb.acceleration !== null && ptb.acceleration < -0.05 && (ptb.velocity || 0) < 0) { dir = 'DOWN'; conf = 0.67 + Math.min(0.28, Math.abs(ptb.acceleration) * 10); }
          reason = `Accel:${ptb.acceleration?.toFixed(3)}`; break;

        case 'TIME_PRESSURE':
          if (ptb.timeRemaining !== null && ptb.timeRemaining < 90 && ptb.gap !== null) {
            if (ptb.gap >= 0) { dir = 'UP'; conf = 0.72 + (90 - ptb.timeRemaining) / 400; }
            else { dir = 'DOWN'; conf = 0.72 + (90 - ptb.timeRemaining) / 400; }
            reason = `TimePressure:${ptb.timeRemaining}s`;
          } break;

        // ★ CLASSIC TECHNICAL
        case 'MEAN_REVERSION':
          if (closes.length >= 20) { const mean = closes.slice(-20).reduce((a, b) => a + b, 0) / 20, dev = ((cur - mean) / mean) * 100; if (dev < -1.5) { dir = 'UP'; conf = 0.65 + Math.min(0.3, Math.abs(dev) * 0.05); } else if (dev > 1.5) { dir = 'DOWN'; conf = 0.65 + Math.min(0.3, Math.abs(dev) * 0.05); } reason = `Dev:${dev.toFixed(2)}%`; } break;
        case 'BOLLINGER_BOUNCE':
          if (bb.price < bb.lower * 1.001) { dir = 'UP'; conf = 0.75; } else if (bb.price > bb.upper * 0.999) { dir = 'DOWN'; conf = 0.75; } reason = `BB:${bb.price < bb.middle ? 'low' : 'high'}`; break;
        case 'RSI_OVERSOLD':
          if (rsi < 25) { dir = 'UP'; conf = 0.78 + (30 - rsi) * 0.005; } else if (rsi < 35) { dir = 'UP'; conf = 0.65; } reason = `RSI:${rsi.toFixed(0)}`; break;
        case 'RSI_OVERBOUGHT':
          if (rsi > 75) { dir = 'DOWN'; conf = 0.78 + (rsi - 70) * 0.005; } else if (rsi > 65) { dir = 'DOWN'; conf = 0.65; } reason = `RSI:${rsi.toFixed(0)}`; break;
        case 'MACD_CROSS':
          if (macd.hist > 0 && macd.macd > macd.signal) { dir = 'UP'; conf = 0.68 + Math.min(0.25, Math.abs(macd.hist) / 500); } else if (macd.hist < 0 && macd.macd < macd.signal) { dir = 'DOWN'; conf = 0.68 + Math.min(0.25, Math.abs(macd.hist) / 500); } reason = `MACD:${macd.hist.toFixed(1)}`; break;
        case 'EMA_CROSS_9_21':
          if (ema9 > ema21) { dir = 'UP'; conf = 0.67; } else if (ema9 < ema21) { dir = 'DOWN'; conf = 0.67; } reason = `EMA9:${ema9.toFixed(0)}`; break;
        case 'EMA_CROSS_12_26':
          if (ema12 > ema26) { dir = 'UP'; conf = 0.66; } else if (ema12 < ema26) { dir = 'DOWN'; conf = 0.66; } reason = `EMA12:${ema12.toFixed(0)}`; break;
        case 'BREAKOUT_HIGH': { const h20 = Math.max(...highs.slice(-20, -1)); if (cur > h20 * 1.0005) { dir = 'UP'; conf = 0.78; } reason = `Break:${h20.toFixed(0)}`; break; }
        case 'BREAKOUT_LOW':  { const l20 = Math.min(...lows.slice(-20, -1));  if (cur < l20 * 0.9995) { dir = 'DOWN'; conf = 0.78; } reason = `Break:${l20.toFixed(0)}`; break; }
        case 'TREND_FOLLOWING':
          if (ema12 > ema26 && ema9 > ema21 && sentiment.score > 0) { dir = 'UP'; conf = 0.70; } else if (ema12 < ema26 && ema9 < ema21 && sentiment.score < 0) { dir = 'DOWN'; conf = 0.70; } reason = `Trend:${ema12 > ema26 ? 'UP' : 'DOWN'}`; break;
        case 'CONTRARIAN':
          if (sentiment.score > 0.55) { dir = 'DOWN'; conf = 0.60 + (sentiment.score - 0.5) * 0.6; } else if (sentiment.score < -0.55) { dir = 'UP'; conf = 0.60 + (Math.abs(sentiment.score) - 0.5) * 0.6; } reason = `Contra:${(sentiment.score * 100).toFixed(0)}%`; break;
        case 'VOLUME_SURGE': { const vols = ohlc.slice(-10).map(c => c[5] || 1), avgV = vols.slice(0, -1).reduce((a, b) => a + b, 0) / vols.length, curV = vols[vols.length - 1]; if (curV > avgV * 1.5 && sentiment.score > 0) { dir = 'UP'; conf = 0.68; } else if (curV > avgV * 1.5 && sentiment.score < 0) { dir = 'DOWN'; conf = 0.68; } reason = `VolRatio:${(curV / avgV).toFixed(1)}x`; break; }
        case 'PRICE_ACTION': { const l3 = closes.slice(-3); const allUp = l3[0] < l3[1] && l3[1] < l3[2], allDn = l3[0] > l3[1] && l3[1] > l3[2]; if (allUp && rsi < 65) { dir = 'UP'; conf = 0.66; } else if (allDn && rsi > 35) { dir = 'DOWN'; conf = 0.66; } reason = `PA:${allUp ? 'UP' : allDn ? 'DOWN' : 'FLAT'}`; break; }
        case 'FIBONACCI_BOUNCE':
          if (Math.abs(cur - fib.r4) / fib.r4 < 0.002) { dir = 'UP'; conf = 0.72; } else if (Math.abs(cur - fib.r2) / fib.r2 < 0.002) { dir = 'DOWN'; conf = 0.68; } reason = `Fib:${fib.r4.toFixed(0)}`; break;
        case 'CHANNEL_BOTTOM': { const chL = Math.min(...lows.slice(-20)), chH = Math.max(...highs.slice(-20)), pos = (cur - chL) / (chH - chL || 1); if (pos < 0.1) { dir = 'UP'; conf = 0.74; } reason = `Chan:${(pos * 100).toFixed(0)}%`; break; }
        case 'CHANNEL_TOP':   { const chL = Math.min(...lows.slice(-20)), chH = Math.max(...highs.slice(-20)), pos = (cur - chL) / (chH - chL || 1); if (pos > 0.9) { dir = 'DOWN'; conf = 0.74; } reason = `Chan:${(pos * 100).toFixed(0)}%`; break; }
        case 'STOCH_RSI_OB':  if (stoch > 80) { dir = 'DOWN'; conf = 0.70 + (stoch - 80) * 0.005; } reason = `Stoch:${stoch.toFixed(0)}`; break;
        case 'STOCH_RSI_OS':  if (stoch < 20) { dir = 'UP';   conf = 0.70 + (20 - stoch) * 0.005; } reason = `Stoch:${stoch.toFixed(0)}`; break;
        case 'SENTIMENT_BULL': if (sentiment.score > 0.2) { dir = 'UP';   conf = 0.55 + Math.min(0.4, sentiment.score); } reason = `Sent:${(sentiment.score * 100).toFixed(0)}%`; break;
        case 'SENTIMENT_BEAR': if (sentiment.score < -0.2) { dir = 'DOWN'; conf = 0.55 + Math.min(0.4, Math.abs(sentiment.score)); } reason = `Sent:${(sentiment.score * 100).toFixed(0)}%`; break;
        case 'FEAR_GREED_LOW':  if (fg && fg.value < 25) { dir = 'UP'; conf = 0.78; } else if (fg && fg.value < 35) { dir = 'UP'; conf = 0.65; } reason = `F&G:${fg?.value || '?'}`; break;
        case 'FEAR_GREED_HIGH': if (fg && fg.value > 75) { dir = 'DOWN'; conf = 0.78; } else if (fg && fg.value > 65) { dir = 'DOWN'; conf = 0.65; } reason = `F&G:${fg?.value || '?'}`; break;
        case 'NEWS_SPIKE_POS': { const ns = news.reduce((s, n) => { const t = n.pos + n.neg || 1; return s + (n.pos - n.neg) / t; }, 0) / Math.max(1, news.length); if (ns > 0.4) { dir = 'UP'; conf = 0.65 + ns * 0.25; } reason = `News:${(ns * 100).toFixed(0)}%`; break; }
        case 'NEWS_SPIKE_NEG': { const ns = news.reduce((s, n) => { const t = n.pos + n.neg || 1; return s + (n.pos - n.neg) / t; }, 0) / Math.max(1, news.length); if (ns < -0.4) { dir = 'DOWN'; conf = 0.65 + Math.abs(ns) * 0.25; } reason = `News:${(ns * 100).toFixed(0)}%`; break; }

        // ★ INSIDER / ON-CHAIN
        case 'FUNDING_FADE':
          if (ins.fundingRates?.binance?.rate > 0.05) { dir = 'DOWN'; conf = 0.72 + Math.min(0.22, ins.fundingRates.binance.rate * 4); }
          else if (ins.fundingRates?.binance?.rate < -0.01) { dir = 'UP'; conf = 0.70; }
          reason = `Fund:${ins.fundingRates?.binance?.rate?.toFixed(3) || '?'}%`; break;

        case 'LONG_SHORT_FADE': {
          const lp = ins.fundingRates?.longShortRatio?.longPct || 50;
          if (lp > 65) { dir = 'DOWN'; conf = 0.68 + Math.min(0.25, (lp - 65) / 20); }
          else if (lp < 40) { dir = 'UP'; conf = 0.68 + Math.min(0.25, (40 - lp) / 20); }
          reason = `L/S:${lp}%`; break;
        }

        case 'LIQ_CASCADE_BEAR':
          if (ins.fundingRates?.liquidations?.signal === 'LONG_CASCADE') { dir = 'DOWN'; conf = 0.82; }
          reason = `LiqCascade:${ins.fundingRates?.liquidations?.signal || 'N'}`; break;

        case 'SHORT_SQUEEZE_BULL':
          if (ins.fundingRates?.liquidations?.signal === 'SHORT_SQUEEZE') { dir = 'UP'; conf = 0.82; }
          reason = `Squeeze:${ins.fundingRates?.liquidations?.signal || 'N'}`; break;

        case 'WHALE_FOLLOW':
          if ((ins.whaleAlerts?.length || 0) >= 3 && (ins.orderBookDelta?.imbalance || 0) > 10) { dir = 'UP'; conf = 0.68; }
          else if ((ins.whaleAlerts?.length || 0) >= 3 && (ins.orderBookDelta?.imbalance || 0) < -10) { dir = 'DOWN'; conf = 0.68; }
          reason = `Whales:${ins.whaleAlerts?.length || 0}`; break;

        case 'EXCHANGE_OUTFLOW_BULL':
          if (ins.exchangeFlows?.binance?.netFlow === 'OUTFLOW') { dir = 'UP'; conf = 0.70; }
          reason = `Flow:${ins.exchangeFlows?.binance?.netFlow || '?'}`; break;

        case 'EXCHANGE_INFLOW_BEAR':
          if (ins.exchangeFlows?.binance?.netFlow === 'INFLOW') { dir = 'DOWN'; conf = 0.70; }
          reason = `Flow:${ins.exchangeFlows?.binance?.netFlow || '?'}`; break;

        case 'MEMPOOL_URGENCY_BULL':
          if (ins.mempoolData?.urgency === 'EXTREME' || ins.mempoolData?.urgency === 'HIGH') { dir = 'UP'; conf = 0.67; }
          reason = `Mempool:${ins.mempoolData?.urgency || '?'}`; break;

        case 'OI_EXPANSION_BULL':
          if (ins.fundingRates?.oiChange?.signal === 'EXPANDING' && (ptb.velocity || 0) >= 0) { dir = 'UP'; conf = 0.69; }
          reason = `OI:${ins.fundingRates?.oiChange?.signal || '?'}`; break;

        case 'OI_CONTRACTION_BEAR':
          if (ins.fundingRates?.oiChange?.signal === 'CONTRACTING' && (ptb.velocity || 0) < 0) { dir = 'DOWN'; conf = 0.67; }
          reason = `OI:${ins.fundingRates?.oiChange?.signal || '?'}`; break;

        // ★ MULTI-TIMEFRAME / MACRO
        case 'MULTI_TF_CONFLUENCE': {
          const shortBull = ema9 > ema21, medBull = ema12 > ema26, momentBull = (ptb.velocity || 0) > 0;
          const bullCount = [shortBull, medBull, momentBull, rsi > 45, macd.hist > 0].filter(Boolean).length;
          const bearCount = 5 - bullCount;
          if (bullCount >= 4) { dir = 'UP';   conf = 0.72 + (bullCount - 3) * 0.08; }
          else if (bearCount >= 4) { dir = 'DOWN'; conf = 0.72 + (bearCount - 3) * 0.08; }
          reason = `TF:${bullCount}/5 bull`; break;
        }

        case 'REGIME_BULL':
          if (INSIDER.regimeState === 'BULL_TREND') { dir = 'UP'; conf = 0.70; }
          reason = `Regime:${INSIDER.regimeState}`; break;

        case 'REGIME_BEAR':
          if (INSIDER.regimeState === 'BEAR_TREND') { dir = 'DOWN'; conf = 0.70; }
          reason = `Regime:${INSIDER.regimeState}`; break;

        case 'MACRO_RISK_ON':
          if (INSIDER.macroIndicators?.globalMarket?.signal === 'RISK_ON') { dir = 'UP'; conf = 0.66; }
          reason = `Macro:${INSIDER.macroIndicators?.globalMarket?.signal || '?'}`; break;

        case 'MACRO_RISK_OFF':
          if (INSIDER.macroIndicators?.globalMarket?.signal === 'RISK_OFF') { dir = 'DOWN'; conf = 0.66; }
          reason = `Macro:${INSIDER.macroIndicators?.globalMarket?.signal || '?'}`; break;

        case 'DOMINANCE_BULL':
          if (INSIDER.dominance?.signal === 'BTC_DOMINANT') { dir = 'UP'; conf = 0.68; }
          reason = `Dom:${INSIDER.dominance?.btcDominance || '?'}%`; break;

        case 'OPTIONS_SKEW_BULL':
          if (INSIDER.optionsData?.signal === 'BULLISH_SKEW') { dir = 'UP'; conf = 0.70; }
          reason = `PCR:${INSIDER.optionsData?.putCallRatio || '?'}`; break;

        case 'OPTIONS_SKEW_BEAR':
          if (INSIDER.optionsData?.signal === 'BEARISH_SKEW') { dir = 'DOWN'; conf = 0.70; }
          reason = `PCR:${INSIDER.optionsData?.putCallRatio || '?'}`; break;

        // ★ NEURAL / ENSEMBLE
        case 'NEURAL_ENSEMBLE': {
          // Simulated neural net with weighted multi-factor input
          let n = 0;
          n += (rsi < 50 ? 1 : -1) * 0.15;
          n += macd.hist > 0 ? 0.15 : -0.15;
          n += bb.price < bb.middle ? 0.1 : -0.1;
          n += stoch < 50 ? 0.1 : -0.1;
          n += ema9 > ema21 ? 0.15 : -0.15;
          n += sentiment.score * 0.15;
          n += (ptb.beatProbability || 50 - 50) / 500;
          n += (INSIDER.score || 0) / 200;
          n += (INSIDER.optionsData?.putCallRatio || 1) < 0.8 ? 0.1 : -0.1;
          n = Math.max(-1, Math.min(1, n));
          if (n > 0.2) { dir = 'UP'; conf = 0.58 + n * 0.38; }
          else if (n < -0.2) { dir = 'DOWN'; conf = 0.58 + Math.abs(n) * 0.38; }
          reason = `Neural:${(n * 100).toFixed(0)}`; break;
        }

        case 'WEIGHTED_CONSENSUS': {
          const insiderDir = INSIDER.score > 20 ? 1 : INSIDER.score < -20 ? -1 : 0;
          const techDir = ema9 > ema21 ? 1 : -1;
          const sentDir = sentiment.score > 0.1 ? 1 : sentiment.score < -0.1 ? -1 : 0;
          const ptbDir  = (ptb.velocity || 0) > 0 ? 1 : -1;
          const w = insiderDir * 0.4 + techDir * 0.25 + sentDir * 0.15 + ptbDir * 0.2;
          if (w > 0.2) { dir = 'UP'; conf = 0.60 + Math.min(0.35, Math.abs(w) * 0.5); }
          else if (w < -0.2) { dir = 'DOWN'; conf = 0.60 + Math.min(0.35, Math.abs(w) * 0.5); }
          reason = `WC:${(w * 100).toFixed(0)}`; break;
        }

        case 'ADAPTIVE_MOMENTUM': {
          const ph = ptb.priceHistory;
          if (ph.length >= 6) {
            const recentPrices = ph.slice(-6).map(p => p.price);
            const shortMom = recentPrices[recentPrices.length - 1] - recentPrices[recentPrices.length - 3];
            const longMom  = recentPrices[recentPrices.length - 1] - recentPrices[0];
            const adaptive = shortMom * 0.6 + longMom * 0.4;
            if (adaptive > 10 && rsi < 70) { dir = 'UP'; conf = 0.68 + Math.min(0.27, Math.abs(adaptive) / 200); }
            else if (adaptive < -10 && rsi > 30) { dir = 'DOWN'; conf = 0.68 + Math.min(0.27, Math.abs(adaptive) / 200); }
            reason = `AdapMom:${adaptive.toFixed(1)}`;
          } break;
        }

        case 'ENSEMBLE': {
          let s = sentiment.score * 2 + (50 - rsi) / 100 + (macd.hist > 0 ? 0.3 : -0.3) + (bb.price < bb.middle ? 0.2 : -0.2) + (stoch < 50 ? 0.2 : -0.2) + (ema9 > ema21 ? 0.3 : -0.3);
          if (ptb.beatProbability !== null) s += (ptb.beatProbability - 50) / 200;
          s += (INSIDER.score || 0) / 100;
          s = Math.max(-1, Math.min(1, s));
          if (s > 0.25) { dir = 'UP'; conf = 0.55 + s * 0.4; } else if (s < -0.25) { dir = 'DOWN'; conf = 0.55 + Math.abs(s) * 0.4; }
          reason = `Ens:${(s * 100).toFixed(0)}`; break;
        }

        default:
          if (sentiment.score > 0.1) { dir = 'UP'; conf = 0.55 + Math.abs(sentiment.score) * 0.2; reason = `Bias:${sentiment.label}`; }
          else if (sentiment.score < -0.1) { dir = 'DOWN'; conf = 0.55 + Math.abs(sentiment.score) * 0.2; reason = `Bias:${sentiment.label}`; }
      }
    } catch (e) { reason = `Err:${e.message.slice(0, 30)}`; }

    const v = { agentId: this.id, strategy: this.strategy, direction: dir, confidence: Math.min(0.97, Math.max(0.5, conf)), reasoning: reason, weight: this.weight, time: new Date().toISOString() };
    this.votes.push(v); if (this.votes.length > 100) this.votes.shift();
    return v;
  }

  updateAccuracy(correct) {
    this.accuracy = this.accuracy * 0.92 + (correct ? 0.08 : 0);
    this.weight = Math.max(0.1, Math.min(3.0, 0.3 + this.accuracy * 2.7));
    if (!correct && this.accuracy < 0.35) this.cooldown = 2; // cool down bad agents
  }
}

function createAgentPool(n) {
  return Array.from({ length: n }, (_, i) => new TradingAgent(i + 1, STRATEGIES[i % STRATEGIES.length]));
}
let agents = createAgentPool(CONFIG.numAgents);

// ═══════════════════════════════════════════════════════════════════════════
// CONSENSUS (1000 agents)
// ═══════════════════════════════════════════════════════════════════════════
async function runConsensus(mkt) {
  // Run in batches to avoid event loop blocking
  const batchSize = 100;
  const allVotes = [];
  for (let i = 0; i < agents.length; i += batchSize) {
    const batch = agents.slice(i, i + batchSize);
    const batchVotes = await Promise.all(batch.map(a => a.vote(mkt).catch(e => ({ agentId: a.id, strategy: a.strategy, direction: 'ABSTAIN', confidence: 0, reasoning: e.message, weight: 0.5 }))));
    allVotes.push(...batchVotes);
  }
  STATE.agentVotes = allVotes; broadcast('agent_votes', allVotes);
  let up = 0, down = 0, total = 0;
  for (const v of allVotes) {
    if (v.direction === 'ABSTAIN') continue;
    const w = v.weight * v.confidence; total += w;
    if (v.direction === 'UP') up += w; else down += w;
  }
  if (total === 0) return { direction: 'HOLD', confidence: 0, upPct: 0, downPct: 0, upVotes: 0, downVotes: 0, abstain: allVotes.length };
  const upPct = up / total, downPct = down / total, dir = upPct > downPct ? 'UP' : 'DOWN', conf = Math.max(upPct, downPct);
  return { direction: conf >= CONFIG.polyMinConfidence ? dir : 'HOLD', confidence: conf, upPct, downPct, upVotes: allVotes.filter(v => v.direction === 'UP').length, downVotes: allVotes.filter(v => v.direction === 'DOWN').length, abstain: allVotes.filter(v => v.direction === 'ABSTAIN').length, totalAgents: agents.length };
}

// WHEN UP / WHEN DOWN
function predictTiming(consensus, sentiment, btc, fg, ptb) {
  const bull = [], bear = []; let upScore = 0, downScore = 0;
  if (ptb.gap !== null) { if (ptb.gap >= 0) { bull.push(`Price $${ptb.gap.toFixed(0)} ABOVE target ✅`); upScore += 4; } else { bear.push(`Price $${Math.abs(ptb.gap).toFixed(0)} BELOW target ⚠️`); downScore += 4; } }
  if (ptb.velocity !== null) { if (ptb.velocity > 0) { bull.push(`Rising at $${ptb.velocity.toFixed(2)}/sec`); upScore += 2; } else if (ptb.velocity < 0) { bear.push(`Falling at $${Math.abs(ptb.velocity).toFixed(2)}/sec`); downScore += 2; } }
  if (ptb.beatProbability !== null) { if (ptb.beatProbability >= 65) { bull.push(`Beat probability: ${ptb.beatProbability}%`); upScore += 3; } else if (ptb.beatProbability <= 35) { bear.push(`Beat probability: ${ptb.beatProbability}%`); downScore += 3; } }
  if (ptb.timeRemaining !== null && ptb.timeRemaining < 60 && ptb.gap !== null) { if (ptb.gap >= 0) { bull.push(`<60s left, currently winning`); upScore += 4; } else { bear.push(`<60s left, currently losing`); downScore += 4; } }
  if (INSIDER.score > 30) { bull.push(`Insider score: +${INSIDER.score} (${INSIDER.signal})`); upScore += 3; }
  if (INSIDER.score < -30) { bear.push(`Insider score: ${INSIDER.score} (${INSIDER.signal})`); downScore += 3; }
  if (INSIDER.historicalPatterns?.length > 0) { const topPat = INSIDER.historicalPatterns[0]; if (topPat.signal === 'UP') { bull.push(`Pattern: ${topPat.name} (${topPat.confidence}%)`); upScore += 2; } else if (topPat.signal === 'DOWN') { bear.push(`Pattern: ${topPat.name} (${topPat.confidence}%)`); downScore += 2; } }
  if (sentiment.score > 0.2) { bull.push(`Bullish sentiment ${(sentiment.score * 100).toFixed(0)}%`); upScore += 2; }
  if (sentiment.score < -0.2) { bear.push(`Bearish sentiment ${(Math.abs(sentiment.score) * 100).toFixed(0)}%`); downScore += 2; }
  if (fg) { if (fg.value < 25) { bull.push(`Extreme Fear F&G:${fg.value}`); upScore += 2; } if (fg.value > 75) { bear.push(`Extreme Greed F&G:${fg.value}`); downScore += 2; } }
  if (consensus.upVotes > consensus.downVotes * 1.5) { bull.push(`${consensus.upVotes}/${consensus.totalAgents} agents UP`); upScore += 3; }
  if (consensus.downVotes > consensus.upVotes * 1.5) { bear.push(`${consensus.downVotes}/${consensus.totalAgents} agents DOWN`); downScore += 3; }
  const tot = upScore + downScore || 1;
  return {
    whenUp: { probability: Math.round((upScore / tot) * 100), signals: bull, timing: upScore > 8 ? 'NOW — high confidence UP' : upScore > 4 ? 'Within 1-2 min' : 'Uncertain', confidence: upScore > 8 ? 'HIGH' : upScore > 4 ? 'MEDIUM' : 'LOW' },
    whenDown: { probability: Math.round((downScore / tot) * 100), signals: bear, timing: downScore > 8 ? 'NOW — high confidence DOWN' : downScore > 4 ? 'Within 1-2 min' : 'Uncertain', confidence: downScore > 8 ? 'HIGH' : downScore > 4 ? 'MEDIUM' : 'LOW' },
  };
}

// ═══════════════════════════════════════════════════════════════════════════
// TRADE EXECUTION
// ═══════════════════════════════════════════════════════════════════════════
async function buildL1Headers(wallet, nonce = 0) {
  const timestamp = Math.floor(Date.now() / 1000);
  const domain = { name: 'ClobAuthDomain', version: '1', chainId: CONFIG.chainId };
  const types = { ClobAuth: [{ name: 'address', type: 'address' }, { name: 'timestamp', type: 'string' }, { name: 'nonce', type: 'uint256' }, { name: 'message', type: 'string' }] };
  const message = { address: wallet.address, timestamp: timestamp.toString(), nonce, message: 'This message attests that I control the given wallet' };
  let sig;
  if (typeof wallet.signTypedData === 'function') sig = await wallet.signTypedData(domain, types, message);
  else sig = await wallet._signTypedData(domain, types, message);
  return { 'POLY_ADDRESS': wallet.address, 'POLY_SIGNATURE': sig, 'POLY_TIMESTAMP': timestamp.toString(), 'POLY_NONCE': nonce.toString() };
}

async function getPolymarketCreds(walletKey) {
  if (CONFIG.polyApiKey && CONFIG.polyApiSecret) {
    console.log('🔑 Using pre-configured Polymarket API key');
    return { apiKey: CONFIG.polyApiKey, secret: CONFIG.polyApiSecret, passphrase: CONFIG.polyPassphrase, address: CONFIG.wallets[0]?.key ? new ethers.Wallet(CONFIG.wallets[0].key).address : 'unknown' };
  }
  if (!walletKey || walletKey === 'WALLET_PRIVATE_KEY_1') return null;
  try {
    const wallet = new ethers.Wallet(walletKey.startsWith('0x') ? walletKey : '0x' + walletKey);
    const headers = await buildL1Headers(wallet);
    for (const ep of ['/auth/api-key', '/auth/derive-api-key']) {
      try {
        const res = await postJSON(CONFIG.polymarketBase + ep, null, headers);
        if (res.status === 200 && res.body?.apiKey) return { ...res.body, address: wallet.address, wallet };
      } catch {}
    }
  } catch (e) { console.warn('Wallet error:', e.message); }
  return null;
}

async function placeTrade(direction, market) {
  const ptb = STATE.ptb;
  if (!CONFIG.polyEnabled) return { sim: true, direction, priceToBeat: ptb.priceToBeat, currentPrice: ptb.currentPrice, gap: ptb.gap, beatProb: ptb.beatProbability };
  resetDailyIfNeeded();
  if (STATE.stopped) return { error: `Stopped: ${STATE.stopReason}` };
  if (STATE.openTrades.length >= CONFIG.polyMaxOpen) return { error: 'Max open trades' };
  if (STATE.dailyPnl <= -CONFIG.polyDailyLimit) return { error: 'Daily limit hit' };
  if (STATE.totalPnl <= -CONFIG.polyStopLossUSDC) { STATE.stopped = true; STATE.stopReason = `Stop-loss $${CONFIG.polyStopLossUSDC}`; return { error: STATE.stopReason }; }
  if (!market) return { error: 'No market' };
  try {
    const wk = CONFIG.wallets[0];
    if (!wk || wk.key === 'WALLET_PRIVATE_KEY_1') return { sim: true, direction, reason: 'No real wallet configured' };
    const creds = await getPolymarketCreds(wk.key);
    if (!creds) return { error: 'Auth failed' };
    const isUp = direction === 'UP', tokenId = isUp ? market.clob_token_ids?.[0] : market.clob_token_ids?.[1];
    const price = isUp ? Number(market.outcomePrices?.[0]) : Number(market.outcomePrices?.[1]);
    if (!tokenId) return { error: 'No token ID' };
    const order = { market: market.condition_id, outcome: isUp ? 'YES' : 'NO', side: 'BUY', price: price.toFixed(4), size: CONFIG.polyMaxBetUSDC.toFixed(2), token_id: tokenId };
    const res = await postJSON(`${CONFIG.polymarketBase}/order`, order, { Authorization: `Bearer ${creds.apiKey}` });
    const id = res.body?.orderID || res.body?.id;
    if (!id) return { error: res.body?.error || 'No order ID' };
    const trade = { id, direction, price, size: CONFIG.polyMaxBetUSDC, openTime: new Date().toISOString(), status: 'OPEN', market: market.question, priceToBeat: ptb.priceToBeat, beatProbAtOpen: ptb.beatProbability, insiderScoreAtOpen: INSIDER.score };
    STATE.openTrades.push(trade); STATE.tradeHistory.unshift(trade); STATE.trades++;
    broadcast('trade', trade); return { ok: true, trade };
  } catch (e) { return { error: e.message }; }
}

async function closeTrade(tradeId) {
  const trade = STATE.openTrades.find(t => t.id === tradeId);
  if (!trade) return { error: 'Not found' };
  if (!CONFIG.polyEnabled) {
    const ptb = STATE.ptb;
    const win = ptb.gap !== null ? ptb.gap >= 0 : Math.random() > 0.5;
    const pnl = win ? +(Math.random() * 1.5).toFixed(2) : -(+(Math.random() * 1.5).toFixed(2));
    trade.status = 'CLOSED'; trade.pnl = pnl; trade.closeTime = new Date().toISOString(); trade.finalGap = ptb.gap;
    STATE.openTrades = STATE.openTrades.filter(t => t.id !== tradeId);
    STATE.totalPnl += pnl; STATE.dailyPnl += pnl;
    if (pnl > 0) STATE.wins++; else STATE.losses++;
    // Update prediction accuracy
    const predWasCorrect = (trade.direction === 'UP' && pnl > 0) || (trade.direction === 'DOWN' && pnl > 0);
    INSIDER.predictionAccuracy.total++;
    if (predWasCorrect) { INSIDER.predictionAccuracy.correct++; INSIDER.predictionAccuracy.streak++; INSIDER.predictionAccuracy.bestStreak = Math.max(INSIDER.predictionAccuracy.bestStreak, INSIDER.predictionAccuracy.streak); }
    else { INSIDER.predictionAccuracy.streak = 0; }
    broadcast('trade_closed', trade); return { ok: true, pnl, trade };
  }
  return { error: 'Live close not implemented' };
}

function resetDailyIfNeeded() {
  const today = new Date().toDateString();
  if (STATE.dailyReset !== today) { STATE.dailyPnl = 0; STATE.dailyReset = today; }
}

// ═══════════════════════════════════════════════════════════════════════════
// MAIN HFT CYCLE
// ═══════════════════════════════════════════════════════════════════════════
let hftInterval = null;

async function hftCycle() {
  if (!STATE.running) return;
  STATE.cycle++;
  const cycleNum = STATE.cycle;
  console.log(`\n🤖 === CYCLE #${cycleNum} | Agents: ${CONFIG.numAgents} | Regime: ${INSIDER.regimeState} ===`);
  try {
    const [btc, ohlc, fg, news, market5m, allMarkets] = await Promise.all([
      fetchBTC(), fetchOHLC(), fetchFearGreed(), fetchNews(), fetch5MinMarket(), fetchAllMarkets(),
    ]);
    await updatePriceToBeat(market5m, btc);
    STATE.lastMarket = { btc, fg, markets: allMarkets.slice(0, 5), market5m, time: new Date().toISOString() };
    broadcast('market', STATE.lastMarket);
    const sentiment = await buildSentiment(btc, ohlc, fg, news);
    STATE.sentiment = sentiment; broadcast('sentiment', sentiment);
    await updateInsiderIntelligence(ohlc, sentiment);
    STATE.arbitrage = findArbitrage(allMarkets); broadcast('arbitrage', { arbitrage: STATE.arbitrage });
    const mkt = { btc, ohlc: ohlc || [], sentiment, fg, news, ptb: STATE.ptb };
    const consensus = await runConsensus(mkt);
    STATE.lastSignal = { ...consensus, cycleNum, time: new Date().toISOString() }; broadcast('signal', STATE.lastSignal);
    const timing = predictTiming(consensus, sentiment, btc, fg, STATE.ptb);
    STATE.whenUp = timing.whenUp; STATE.whenDown = timing.whenDown; broadcast('timing', timing);
    console.log(`📊 ${consensus.direction} ${(consensus.confidence * 100).toFixed(0)}% | PTB: ${STATE.ptb.recommendation} | Beat: ${STATE.ptb.beatProbability}% | Insider: ${INSIDER.score > 0 ? '+' : ''}${INSIDER.score}`);
    const ptbRec = STATE.ptb.recommendation;
    const tradeDir = consensus.direction !== 'HOLD' && ptbRec !== 'WAIT' && consensus.direction === ptbRec ? consensus.direction : null;
    if (tradeDir) {
      const result = await placeTrade(tradeDir, market5m?.synthetic ? null : market5m);
      if (result.sim) console.log(`💡 [SIM] ${tradeDir} | PTB:${STATE.ptb.priceToBeat} cur:${STATE.ptb.currentPrice} gap:${STATE.ptb.gap} insider:${INSIDER.score}`);
      else if (result.ok) console.log(`✅ Trade: ${tradeDir}`);
    }
    const now = Date.now();
    for (const trade of [...STATE.openTrades]) {
      if (now - new Date(trade.openTime).getTime() > (CONFIG.preferredWindow || 15) * 60 * 1000) {
        const r = await closeTrade(trade.id);
        if (r.ok) console.log(`📊 Closed | PnL:${r.pnl >= 0 ? '+' : ''}$${r.pnl?.toFixed(2)} | Streak:${INSIDER.predictionAccuracy.streak}`);
      }
    }
    broadcast('state', getSafeState());
  } catch (e) { logErr(`Cycle #${cycleNum}: ${e.message}`); }
}

function startHFT() { if (STATE.running) return; agents = createAgentPool(CONFIG.numAgents); STATE.running = true; STATE.cycle = 0; broadcast('status', { running: true }); hftCycle(); hftInterval = setInterval(hftCycle, CONFIG.polyIntervalSec * 1000); console.log(`🚀 HFT started: ${CONFIG.numAgents} agents, ${STRATEGIES.length} strategies`); }
function stopHFT() { STATE.running = false; if (hftInterval) { clearInterval(hftInterval); hftInterval = null; } broadcast('status', { running: false }); }

function getSafeState() {
  return { running: STATE.running, cycle: STATE.cycle, trades: STATE.trades, wins: STATE.wins, losses: STATE.losses, totalPnl: STATE.totalPnl, dailyPnl: STATE.dailyPnl, openTrades: STATE.openTrades, tradeHistory: STATE.tradeHistory.slice(0, 50), stopped: STATE.stopped, stopReason: STATE.stopReason, arbitrage: STATE.arbitrage, lastSignal: STATE.lastSignal, sentiment: STATE.sentiment, whenUp: STATE.whenUp, whenDown: STATE.whenDown, ptb: STATE.ptb, numAgents: agents.length, uptime: Math.floor((Date.now() - STATE.startTime) / 1000), predAccuracy: INSIDER.predictionAccuracy };
}

// ═══════════════════════════════════════════════════════════════════════════
// EXPRESS + SOCKET.IO + DASHBOARD
// ═══════════════════════════════════════════════════════════════════════════
const app = express(); const httpServer = http.createServer(app); const io = new Server(httpServer);
let broadcast = () => {};
app.use(express.json());
io.on('connection', socket => {
  socket.emit('init', { ...getSafeState(), config: { polyEnabled: CONFIG.polyEnabled, numAgents: CONFIG.numAgents, intervalSec: CONFIG.polyIntervalSec, maxBet: CONFIG.polyMaxBetUSDC, stopLoss: CONFIG.polyStopLossUSDC, preferredWindow: CONFIG.preferredWindow } });
});
broadcast = (ev, d) => io.emit(ev, d);

app.post('/start',   (req, res) => { startHFT(); res.json({ ok: true }); });
app.post('/stop',    (req, res) => { stopHFT();  res.json({ ok: true }); });
app.get('/state',    (req, res) => res.json(getSafeState()));
app.get('/ptb',      (req, res) => res.json(STATE.ptb));
app.get('/timing',   (req, res) => res.json({ whenUp: STATE.whenUp, whenDown: STATE.whenDown }));
app.get('/votes',    (req, res) => res.json(STATE.agentVotes));
app.get('/insider',  (req, res) => res.json(INSIDER));
app.post('/trade',   async (req, res) => { const { direction } = req.body; if (!['UP', 'DOWN'].includes(direction?.toUpperCase())) return res.status(400).json({ error: 'UP or DOWN' }); res.json(await placeTrade(direction.toUpperCase(), STATE.ptb.market)); });
app.post('/close',   async (req, res) => { const { tradeId } = req.body; res.json(await closeTrade(tradeId)); });
app.post('/reset-ptb', (req, res) => { STATE.ptb.priceToBeat = STATE.ptb.currentPrice; STATE.ptb.priceHistory = []; broadcast('ptb', STATE.ptb); res.json({ ok: true, newBaseline: STATE.ptb.priceToBeat }); });
app.post('/set-api-key', (req, res) => {
  const { apiKey, apiSecret, passphrase } = req.body;
  if (!apiKey) return res.status(400).json({ error: 'apiKey required' });
  CONFIG.polyApiKey = apiKey; if (apiSecret) CONFIG.polyApiSecret = apiSecret; if (passphrase) CONFIG.polyPassphrase = passphrase;
  res.json({ ok: true, msg: 'API key set.' });
});
app.post('/set-window', (req, res) => {
  const w = parseInt(req.body?.window);
  if (![5, 15].includes(w)) return res.status(400).json({ error: 'window must be 5 or 15' });
  CONFIG.preferredWindow = w; STATE.ptb.priceToBeat = null; STATE.ptb.priceHistory = []; STATE.ptb.marketId = null;
  broadcast('ptb', STATE.ptb); res.json({ ok: true, window: w });
});
app.get('/api-status', (req, res) => res.json({ hasApiKey: !!CONFIG.polyApiKey, hasWallet: !!(CONFIG.wallets[0]?.key && CONFIG.wallets[0].key !== 'WALLET_PRIVATE_KEY_1'), polyEnabled: CONFIG.polyEnabled }));

// ═══════════════════════════════════════════════════════════════════════════
// DASHBOARD HTML
// ═══════════════════════════════════════════════════════════════════════════
const DASHBOARD = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8"/><meta name="viewport" content="width=device-width,initial-scale=1"/>
<title>OpenClaw HFT v5.0 — 1000 AI Agents</title>
<script src="https://cdnjs.cloudflare.com/ajax/libs/socket.io/4.7.5/socket.io.min.js"><\/script>
<link href="https://fonts.googleapis.com/css2?family=Rajdhani:wght@400;600;700&family=JetBrains+Mono:wght@400;700&display=swap" rel="stylesheet"/>
<style>
:root{--bg:#040810;--s:#070d14;--c:#0a1520;--b:#0d1e2e;--glow:#00e5ff;--g:#00ff9d;--r:#ff3355;--y:#ffcc00;--o:#ff8c00;--pu:#cc44ff;--tx:#b8dff0;--d:#2a5070;--rr:10px;--mono:'JetBrains Mono',monospace;--sans:'Rajdhani',sans-serif}
*{box-sizing:border-box;margin:0;padding:0}
body{background:var(--bg);color:var(--tx);font-family:var(--sans);min-height:100vh;overflow-x:hidden}
body::before{content:'';position:fixed;inset:0;background:radial-gradient(ellipse 90% 60% at 50% 0%,rgba(0,229,255,.06),transparent);pointer-events:none;z-index:0}
body::after{content:'';position:fixed;inset:0;background-image:linear-gradient(rgba(0,229,255,.012) 1px,transparent 1px),linear-gradient(90deg,rgba(0,229,255,.012) 1px,transparent 1px);background-size:40px 40px;pointer-events:none;z-index:0}
.wrap{position:relative;z-index:1;max-width:2000px;margin:0 auto;padding:16px}
header{display:flex;align-items:center;justify-content:space-between;border-bottom:1px solid var(--b);padding-bottom:14px;margin-bottom:18px;flex-wrap:wrap;gap:10px}
.brand{display:flex;align-items:center;gap:12px}
.logo{width:46px;height:46px;background:linear-gradient(135deg,#00e5ff,#cc44ff);border-radius:12px;display:flex;align-items:center;justify-content:center;font-size:24px;box-shadow:0 0 30px rgba(0,229,255,.5);animation:lg 4s ease-in-out infinite}
@keyframes lg{0%,100%{box-shadow:0 0 30px rgba(0,229,255,.4)}50%{box-shadow:0 0 50px rgba(0,229,255,.8),0 0 70px rgba(204,68,255,.4)}}
.bname{font-size:22px;font-weight:700;letter-spacing:1px}.bname span{color:var(--glow)}
.bsub{font-size:9px;color:var(--d);font-family:var(--mono);letter-spacing:2px;margin-top:1px}
.hbadges{display:flex;gap:7px;flex-wrap:wrap;align-items:center}
.badge{display:flex;align-items:center;gap:6px;padding:4px 12px;border-radius:999px;border:1px solid var(--b);background:var(--s);font-size:10px;font-family:var(--mono)}
.dot{width:7px;height:7px;border-radius:50%;background:var(--d)}.dot.on{background:var(--g);box-shadow:0 0 8px var(--g);animation:dp 1.5s infinite}.dot.warn{background:var(--y);box-shadow:0 0 8px var(--y)}
@keyframes dp{0%,100%{opacity:1}50%{opacity:.3}}

/* PTB Panel */
.ptb-panel{background:var(--c);border:1px solid var(--b);border-radius:14px;padding:0;overflow:hidden;margin-bottom:18px;position:relative}
.ptb-panel::before{content:'';position:absolute;top:0;left:0;right:0;height:3px;background:linear-gradient(90deg,var(--glow),var(--pu),var(--g),var(--y),var(--glow));background-size:400% 100%;animation:pb 4s linear infinite}
@keyframes pb{0%{background-position:0%}100%{background-position:400%}}
.ptb-header{padding:12px 20px;border-bottom:1px solid var(--b);display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:8px}
.ptb-title{font-size:13px;font-weight:700;letter-spacing:2px;color:var(--d);text-transform:uppercase;display:flex;align-items:center;gap:8px}
.ptb-body{display:grid;grid-template-columns:repeat(auto-fit,minmax(155px,1fr));gap:0}
.ptb-cell{padding:16px 18px;border-right:1px solid var(--b);border-bottom:1px solid var(--b)}
.ptb-cell:last-child{border-right:none}
.ptb-label{font-size:9px;text-transform:uppercase;letter-spacing:2px;color:var(--d);margin-bottom:4px;font-family:var(--mono)}
.ptb-val{font-size:26px;font-weight:700;font-family:var(--mono);line-height:1}
.ptb-sub{font-size:10px;color:var(--d);margin-top:3px;font-family:var(--mono)}
.ptb-val.up{color:var(--g)}.ptb-val.dn{color:var(--r)}.ptb-val.gl{color:var(--glow)}.ptb-val.y{color:var(--y)}.ptb-val.p{color:var(--pu)}
.ptb-rec{display:flex;align-items:center;justify-content:center;gap:10px;padding:12px 20px;font-size:14px;font-weight:700;letter-spacing:1px;border-top:1px solid var(--b)}
.ptb-rec.UP{background:linear-gradient(90deg,rgba(0,255,157,.1),transparent);color:var(--g)}
.ptb-rec.DOWN{background:linear-gradient(90deg,rgba(255,51,85,.1),transparent);color:var(--r)}
.ptb-rec.WAIT{background:rgba(255,255,255,.01);color:var(--d)}
.ptb-gauge{position:relative;height:7px;background:var(--b);border-radius:4px;overflow:hidden;margin:5px 0}
.ptb-gauge-fill{height:100%;border-radius:4px;transition:width .6s ease}
.ptb-gauge-mid{position:absolute;left:50%;top:0;bottom:0;width:2px;background:rgba(255,255,255,.25)}
.timer-ring{display:inline-flex;align-items:center;gap:6px;padding:4px 12px;border-radius:20px;border:1px solid var(--b);font-family:var(--mono);font-size:11px}
.timer-ring.urgent{border-color:rgba(255,51,85,.5);background:rgba(255,51,85,.1);color:var(--r)}
.timer-ring.caution{border-color:rgba(255,204,0,.5);color:var(--y)}
.timer-ring.safe{border-color:rgba(0,255,157,.3);color:var(--g)}

/* Stats */
.stats{display:grid;grid-template-columns:repeat(auto-fit,minmax(115px,1fr));gap:8px;margin-bottom:16px}
.sc{background:var(--c);border:1px solid var(--b);border-radius:var(--rr);padding:12px 14px;position:relative;overflow:hidden;transition:transform .2s}
.sc:hover{transform:translateY(-2px)}
.sc::before{content:'';position:absolute;top:0;left:0;right:0;height:2px;background:linear-gradient(90deg,var(--glow),var(--pu))}
.sc.up::before{background:linear-gradient(90deg,var(--g),var(--glow))}.sc.dn::before{background:linear-gradient(90deg,var(--r),var(--o))}
.sci{font-size:16px;margin-bottom:3px}.scv{font-size:20px;font-weight:700;font-family:var(--mono);color:var(--glow)}
.scv.g{color:var(--g)}.scv.r{color:var(--r)}.scv.y{color:var(--y)}.scv.p{color:var(--pu)}.scv.gl{color:var(--glow)}
.scl{font-size:8px;color:var(--d);text-transform:uppercase;letter-spacing:1.5px;margin-top:2px}

/* Controls */
.controls{display:flex;gap:8px;margin-bottom:16px;flex-wrap:wrap;align-items:center}
.btn{padding:8px 18px;border-radius:8px;border:none;font-family:var(--sans);font-weight:700;font-size:13px;cursor:pointer;transition:all .2s;letter-spacing:.5px}
.btn-go{background:linear-gradient(135deg,var(--g),#00c4d4);color:#000}.btn-stop{background:linear-gradient(135deg,var(--r),var(--o));color:#fff}
.btn-up{background:linear-gradient(135deg,var(--g),var(--glow));color:#000}.btn-dn{background:linear-gradient(135deg,var(--r),var(--pu));color:#fff}
.btn-sec{background:var(--c);border:1px solid var(--b);color:var(--tx)}.btn-sec:hover{border-color:var(--glow);color:var(--glow)}
.btn:hover{opacity:.85;transform:scale(1.03)}
.mode-pill{padding:5px 14px;border-radius:6px;font-family:var(--mono);font-size:10px;font-weight:700;background:rgba(255,204,0,.1);border:1px solid rgba(255,204,0,.3);color:var(--y)}
.mode-pill.live{background:rgba(255,51,85,.1);border-color:rgba(255,51,85,.3);color:var(--r)}

/* Grid */
.grid3{display:grid;grid-template-columns:1fr 1fr 1fr;gap:12px;margin-bottom:14px}
.grid2{display:grid;grid-template-columns:1fr 1fr;gap:12px;margin-bottom:14px}
.grid5{display:grid;grid-template-columns:repeat(5,1fr);gap:12px;margin-bottom:14px}
@media(max-width:1400px){.grid5{grid-template-columns:repeat(3,1fr)}.grid3{grid-template-columns:1fr 1fr}}
@media(max-width:900px){.grid5,.grid3,.grid2{grid-template-columns:1fr}}

/* Panels */
.panel{background:var(--c);border:1px solid var(--b);border-radius:var(--rr);overflow:hidden;display:flex;flex-direction:column}
.ph{padding:10px 14px;border-bottom:1px solid var(--b);display:flex;align-items:center;justify-content:space-between;font-size:9px;font-weight:700;text-transform:uppercase;letter-spacing:2px;color:var(--d)}
.ph-l{display:flex;align-items:center;gap:7px}.phd{width:5px;height:5px;border-radius:50%;background:var(--glow)}
.pb{flex:1;overflow-y:auto;padding:8px;max-height:260px}.pb::-webkit-scrollbar{width:2px}.pb::-webkit-scrollbar-thumb{background:var(--b)}

/* Rows */
.ir{display:flex;justify-content:space-between;align-items:center;padding:5px 10px;border-radius:6px;margin-bottom:3px;background:rgba(0,229,255,.02);border:1px solid rgba(255,255,255,.03);font-size:11px}
.ik{color:var(--d);font-family:var(--mono)}.iv{color:var(--tx);font-weight:700;font-family:var(--mono)}
.iv.g{color:var(--g)}.iv.r{color:var(--r)}.iv.y{color:var(--y)}.iv.p{color:var(--pu)}.iv.gl{color:var(--glow)}

/* Signal */
.sig-box{margin:8px;border-radius:10px;padding:14px;border:1px solid var(--b);text-align:center;transition:all .4s}
.sig-dir{font-size:30px;font-weight:700;font-family:var(--mono);margin-bottom:4px}
.sig-conf{font-size:12px;font-family:var(--mono);color:var(--d)}
.sig-box.UP{background:linear-gradient(135deg,rgba(0,255,157,.07),rgba(0,229,255,.03));border-color:rgba(0,255,157,.35)}
.sig-box.DOWN{background:linear-gradient(135deg,rgba(255,51,85,.07),rgba(255,140,0,.03));border-color:rgba(255,51,85,.35)}
.sig-box.HOLD{background:rgba(255,255,255,.01)}

/* Vote bar */
.vote-bar{display:flex;height:12px;border-radius:6px;overflow:hidden;margin:6px 0;background:var(--b)}
.vb-up{background:linear-gradient(90deg,var(--g),var(--glow));transition:width .5s}
.vb-dn{background:linear-gradient(90deg,var(--r),var(--pu));transition:width .5s}

/* Timing */
.t-box{border-radius:8px;padding:12px;border:1px solid var(--b);margin:5px}
.t-box.up-b{background:linear-gradient(135deg,rgba(0,255,157,.04),transparent);border-color:rgba(0,255,157,.2)}
.t-box.dn-b{background:linear-gradient(135deg,rgba(255,51,85,.04),transparent);border-color:rgba(255,51,85,.2)}
.t-prob{font-size:26px;font-weight:700;font-family:var(--mono);margin:4px 0}.t-when{font-size:10px;font-family:var(--mono);color:var(--d);margin-bottom:5px}
.t-sig{font-size:9px;color:var(--d);padding:2px 6px;background:rgba(255,255,255,.03);border-radius:4px;margin-bottom:2px}

/* Sentiment */
.s-bar{height:5px;border-radius:3px;background:var(--b);margin:5px 0;overflow:hidden}
.s-fill{height:100%;border-radius:3px;transition:width .5s;background:linear-gradient(90deg,var(--r),var(--y),var(--g))}

/* Alerts */
.ins-alert{padding:5px 9px;border-radius:6px;margin-bottom:3px;font-family:var(--mono);font-size:9px;border-left:3px solid var(--d);background:rgba(255,255,255,.02)}
.ins-alert.URGENT{border-left-color:var(--r);background:rgba(255,51,85,.08);color:#ffaaaa;animation:fi .2s}
.ins-alert.HIGH{border-left-color:var(--y);background:rgba(255,204,0,.05);color:#ffe080}
.ins-alert.MED{border-left-color:var(--glow);color:var(--tx)}

/* Predictions */
.pred-box{border-radius:10px;padding:10px;margin-bottom:5px;border:1px solid var(--b)}
.pred-box.UP{background:linear-gradient(135deg,rgba(0,255,157,.08),rgba(0,229,255,.03));border-color:rgba(0,255,157,.3)}
.pred-box.DOWN{background:linear-gradient(135deg,rgba(255,51,85,.08),rgba(255,140,0,.03));border-color:rgba(255,51,85,.3)}
.pred-box.NEUTRAL{background:rgba(255,255,255,.02)}
.pred-dir{font-size:17px;font-weight:700;font-family:var(--mono)}
.pred-key{font-size:8px;color:var(--d);font-family:var(--mono);margin-top:3px;font-style:italic}

/* Vote item */
.vi{padding:3px 8px;border-radius:4px;margin-bottom:2px;font-family:var(--mono);font-size:9px;border-left:2px solid transparent}
.vi.up{background:rgba(0,255,157,.04);border-left-color:var(--g);color:#90ffcc}
.vi.dn{background:rgba(255,51,85,.04);border-left-color:var(--r);color:#ff90a0}
.vi.ab{color:var(--d)}

/* Arb, Trades */
.arb-i{padding:7px 10px;border-radius:7px;margin-bottom:4px;background:rgba(204,68,255,.04);border:1px solid rgba(204,68,255,.15);font-size:10px;animation:fi .3s}
.arb-s{border-color:rgba(0,255,157,.25);background:rgba(0,255,157,.04)}
.ti{padding:7px 10px;border-radius:7px;margin-bottom:3px;font-family:var(--mono);font-size:10px;border:1px solid var(--b);animation:fi .3s}
.ti.up{background:rgba(0,255,157,.04);border-color:rgba(0,255,157,.15)}.ti.dn{background:rgba(255,51,85,.04);border-color:rgba(255,51,85,.15)}
.ti.win{border-left:2px solid var(--g)}.ti.loss{border-left:2px solid var(--r)}
.ei{padding:4px 9px;border-radius:5px;margin-bottom:3px;background:rgba(255,51,85,.05);border-left:2px solid var(--r);font-family:var(--mono);font-size:9px;color:#ff9090}

/* Pattern cards */
.pat-card{padding:8px 10px;border-radius:8px;margin-bottom:4px;border:1px solid var(--b);font-size:10px;background:rgba(204,68,255,.04)}
.pat-card.UP{border-color:rgba(0,255,157,.25);background:rgba(0,255,157,.04)}
.pat-card.DOWN{border-color:rgba(255,51,85,.25);background:rgba(255,51,85,.04)}

/* API Modal */
#api-modal{display:none;position:fixed;inset:0;background:rgba(0,0,0,.85);z-index:999;align-items:center;justify-content:center}
.modal-box{background:var(--c);border:1px solid var(--b);border-radius:16px;padding:28px;width:500px;max-width:95vw}
.modal-input{width:100%;background:var(--b);border:1px solid var(--d);border-radius:6px;padding:8px 12px;color:var(--tx);font-family:var(--mono);font-size:12px;margin-top:4px;margin-bottom:10px}

footer{text-align:center;padding:14px 0 4px;font-size:9px;color:var(--d);font-family:var(--mono);border-top:1px solid var(--b);margin-top:16px}
.empty{text-align:center;padding:22px;color:var(--d);font-size:10px;font-family:var(--mono)}
@keyframes fi{from{opacity:0;transform:translateY(3px)}to{opacity:1;transform:none}}
</style>
</head>
<body>
<div class="wrap">

<header>
  <div class="brand">
    <div class="logo">🦞</div>
    <div>
      <div class="bname">Open<span>Claw</span> HFT v5.0</div>
      <div class="bsub">1000 AI AGENTS · 50 STRATEGIES · 20+ TRACKERS · OPTIONS · ON-CHAIN · MACRO · PATTERNS</div>
    </div>
  </div>
  <div class="hbadges">
    <div class="badge" id="run-badge" style="display:none;background:rgba(0,255,157,.08);border-color:rgba(0,255,157,.3)"><div class="dot on"></div><span style="color:var(--g)">HFT LIVE</span></div>
    <div class="badge"><div class="dot warn"></div><span id="mode-txt" style="color:var(--y)">SIMULATION</span></div>
    <div class="badge" style="cursor:pointer" onclick="showApiModal()"><div class="dot" id="api-dot"></div><span id="api-txt" style="color:var(--d)">No API Key</span></div>
    <div class="badge"><div class="dot" id="cdot"></div><span id="ctxt">Connecting…</span></div>
    <div class="badge">⏱ <span id="upt" style="font-family:var(--mono)">—</span></div>
    <div class="badge" id="regime-badge" style="font-family:var(--mono);font-size:10px;color:var(--pu)">Regime: —</div>
    <div class="badge" style="font-family:var(--mono);font-size:10px;color:var(--y)">Acc: <span id="pred-acc">—</span></div>
  </div>
</header>

<!-- PTB PANEL -->
<div class="ptb-panel">
  <div class="ptb-header">
    <div class="ptb-title">⚡ Price-To-Beat Engine <span id="ptb-market-name" style="color:var(--glow);font-size:11px;font-weight:400">BTC <span id='win-label'>15</span>-min</span></div>
    <div style="display:flex;gap:8px;align-items:center">
      <div class="timer-ring safe" id="timer-ring">⏱ <span id="ptb-timer">—</span></div>
      <button class="btn btn-sec" style="padding:4px 10px;font-size:11px" onclick="resetPTB()">🔄 Reset</button>
    </div>
  </div>
  <div class="ptb-body">
    <div class="ptb-cell"><div class="ptb-label">📍 Price To Beat</div><div class="ptb-val gl" id="ptb-target">—</div><div class="ptb-sub">Window baseline</div></div>
    <div class="ptb-cell"><div class="ptb-label">⚡ Current Price</div><div class="ptb-val gl" id="ptb-current">—</div><div class="ptb-sub">Live BTC/USD</div></div>
    <div class="ptb-cell">
      <div class="ptb-label">📐 Gap</div><div class="ptb-val" id="ptb-gap">—</div><div class="ptb-sub" id="ptb-gap-pct">vs target</div>
      <div class="ptb-gauge"><div class="ptb-gauge-mid"></div><div class="ptb-gauge-fill" id="ptb-gap-bar" style="width:50%"></div></div>
    </div>
    <div class="ptb-cell"><div class="ptb-label">🚀 Velocity</div><div class="ptb-val" id="ptb-vel">—</div><div class="ptb-sub" id="ptb-accel">$/sec | accel: —</div></div>
    <div class="ptb-cell">
      <div class="ptb-label">🎯 Beat Probability</div><div class="ptb-val" id="ptb-prob">—</div><div class="ptb-sub" id="ptb-prob-sub">chance of UP win</div>
      <div class="ptb-gauge"><div class="ptb-gauge-fill" id="ptb-prob-bar" style="width:50%"></div></div>
    </div>
    <div class="ptb-cell"><div class="ptb-label">💰 Odds (UP/DN)</div><div class="ptb-val" id="ptb-odds">—</div><div class="ptb-sub" id="ptb-towin">To win: —</div></div>
    <div class="ptb-cell"><div class="ptb-label">📊 Expected Value</div><div class="ptb-val" id="ptb-ev">—</div><div class="ptb-sub" id="ptb-ev-sub">UP EV / DN EV</div></div>
    <div class="ptb-cell"><div class="ptb-label">🏆 Pred Accuracy</div><div class="ptb-val p" id="ptb-acc">—</div><div class="ptb-sub" id="ptb-streak">streak: 0</div></div>
  </div>
  <div class="ptb-rec WAIT" id="ptb-rec">⚪ WAIT — Analysing 1000 agents…</div>
</div>

<!-- STATS -->
<div class="stats">
  <div class="sc up"><div class="sci">📈</div><div class="scv g" id="s-price">$—</div><div class="scl">BTC Price</div></div>
  <div class="sc"><div class="sci">🤖</div><div class="scv p">1000</div><div class="scl">AI Agents</div></div>
  <div class="sc"><div class="sci">🧠</div><div class="scv p">50</div><div class="scl">Strategies</div></div>
  <div class="sc"><div class="sci">🔄</div><div class="scv" id="s-cycle">0</div><div class="scl">Cycle</div></div>
  <div class="sc"><div class="sci">📊</div><div class="scv" id="s-trades">0</div><div class="scl">Trades</div></div>
  <div class="sc"><div class="sci">🏆</div><div class="scv g" id="s-wr">—</div><div class="scl">Win Rate</div></div>
  <div class="sc"><div class="sci">💰</div><div class="scv" id="s-pnl">$0</div><div class="scl">Total P&L</div></div>
  <div class="sc"><div class="sci">📅</div><div class="scv y" id="s-dpnl">$0</div><div class="scl">Daily P&L</div></div>
  <div class="sc"><div class="sci">📂</div><div class="scv" id="s-open">0</div><div class="scl">Open</div></div>
  <div class="sc"><div class="sci">💎</div><div class="scv p" id="s-arb">0</div><div class="scl">Arb Opps</div></div>
  <div class="sc"><div class="sci">🧠</div><div class="scv g" id="s-sent">—</div><div class="scl">Sentiment</div></div>
  <div class="sc"><div class="sci">🔍</div><div class="scv gl" id="s-insider">—</div><div class="scl">Insider</div></div>
</div>

<!-- CONTROLS -->
<div class="controls">
  <button class="btn btn-go"   onclick="api('/start','POST')">🚀 Start HFT</button>
  <button class="btn btn-stop" onclick="api('/stop','POST')">🛑 Stop</button>
  <button class="btn btn-up"   onclick="manualTrade('UP')">🟢 Manual UP</button>
  <button class="btn btn-dn"   onclick="manualTrade('DOWN')">🔴 Manual DOWN</button>
  <button class="btn btn-sec"  onclick="resetPTB()">🔄 Reset PTB</button>
  <button class="btn btn-sec"  onclick="showApiModal()">🔑 API Key</button>
  <button class="btn btn-sec"  id="win5-btn"  onclick="setWindow(5)"  style="border-color:rgba(0,229,255,.5);color:var(--glow)">⏱ 5-Min</button>
  <button class="btn btn-sec"  id="win15-btn" onclick="setWindow(15)" style="border-color:rgba(204,68,255,.5);color:var(--pu)">⏱ 15-Min</button>
  <div class="mode-pill" id="mode-pill">🟡 SIMULATION</div>
</div>

<!-- API Modal -->
<div id="api-modal">
  <div class="modal-box">
    <div style="font-size:16px;font-weight:700;margin-bottom:18px;color:var(--glow)">🔑 Polymarket API Credentials</div>
    <div style="font-size:10px;font-family:var(--mono);color:var(--d);margin-bottom:16px;line-height:1.6">Get from: <b style="color:var(--glow)">polymarket.com → Profile → API Keys</b></div>
    <div style="font-size:9px;color:var(--d);font-family:var(--mono);letter-spacing:1px">API KEY *</div><input id="inp-key" type="text" placeholder="your-api-key" class="modal-input"/>
    <div style="font-size:9px;color:var(--d);font-family:var(--mono);letter-spacing:1px">API SECRET</div><input id="inp-secret" type="password" placeholder="your-api-secret" class="modal-input"/>
    <div style="font-size:9px;color:var(--d);font-family:var(--mono);letter-spacing:1px">PASSPHRASE</div><input id="inp-pass" type="password" placeholder="your-passphrase" class="modal-input" style="margin-bottom:18px"/>
    <div style="display:flex;gap:8px"><button class="btn btn-go" style="flex:1" onclick="saveApiKey()">✅ Save</button><button class="btn btn-sec" onclick="closeApiModal()">Cancel</button></div>
    <div id="api-msg" style="margin-top:10px;font-size:10px;font-family:var(--mono);color:var(--g);display:none"></div>
  </div>
</div>

<!-- 5-COLUMN INSIDER ROW -->
<div class="grid5">
  <div class="panel">
    <div class="ph" style="background:linear-gradient(90deg,rgba(204,68,255,.15),transparent)">
      <div class="ph-l"><div class="phd" style="background:var(--pu);box-shadow:0 0 8px var(--pu)"></div>🤖 AI Predictions</div>
      <span id="ins-signal" style="font-family:var(--mono);font-size:9px;color:var(--pu)">—</span>
    </div>
    <div class="pb" id="pred-pan"><div class="empty">🔍 Analysing…</div></div>
  </div>

  <div class="panel">
    <div class="ph" style="background:linear-gradient(90deg,rgba(0,229,255,.1),transparent)">
      <div class="ph-l"><div class="phd" style="background:var(--glow)"></div>🐋 Whale + Order Book</div>
      <span id="whale-count" style="font-family:var(--mono);font-size:9px;color:var(--glow)">—</span>
    </div>
    <div class="pb" id="whale-pan"><div class="empty">🐋 Watching…</div></div>
  </div>

  <div class="panel">
    <div class="ph" style="background:linear-gradient(90deg,rgba(255,204,0,.1),transparent)">
      <div class="ph-l"><div class="phd" style="background:var(--y)"></div>📊 Derivatives Intel</div>
      <span id="fund-rate" style="font-family:var(--mono);font-size:9px;color:var(--y)">—</span>
    </div>
    <div class="pb" id="futures-pan"><div class="empty">⏳ Loading…</div></div>
  </div>

  <div class="panel">
    <div class="ph" style="background:linear-gradient(90deg,rgba(0,255,157,.08),transparent)">
      <div class="ph-l"><div class="phd" style="background:var(--g)"></div>⛓ On-Chain + Macro</div>
      <span id="chain-sig" style="font-family:var(--mono);font-size:9px;color:var(--g)">—</span>
    </div>
    <div class="pb" id="chain-pan"><div class="empty">🔗 Scanning…</div></div>
  </div>

  <div class="panel">
    <div class="ph" style="background:linear-gradient(90deg,rgba(255,51,85,.1),transparent)">
      <div class="ph-l"><div class="phd" style="background:var(--r);animation:dp 1s infinite"></div>⚡ Live Alerts</div>
      <span id="ins-score" style="font-family:var(--mono);font-size:9px">—</span>
    </div>
    <div class="pb" id="alert-pan"><div class="empty">📡 Monitoring…</div></div>
  </div>
</div>

<!-- PATTERNS + SIGNAL ROW -->
<div class="grid3">
  <div class="panel">
    <div class="ph"><div class="ph-l"><div class="phd" style="background:var(--pu)"></div>🔍 Pattern Recognition</div><span id="pat-count" style="font-family:var(--mono);font-size:9px;color:var(--pu)">—</span></div>
    <div class="pb" id="pat-pan"><div class="empty">🔍 Analysing…</div></div>
  </div>
  <div class="panel">
    <div class="ph"><div class="ph-l"><div class="phd"></div>1000-Agent Consensus</div><span id="sig-cyc" style="font-family:var(--mono);font-size:9px">—</span></div>
    <div class="pb">
      <div class="sig-box HOLD" id="sig-box"><div class="sig-dir" id="sig-dir">—</div><div class="sig-conf" id="sig-conf">Waiting for 1000 agents…</div></div>
      <div class="vote-bar"><div class="vb-up" id="vb-up" style="width:50%"></div><div class="vb-dn" id="vb-dn" style="width:50%"></div></div>
      <div style="display:flex;justify-content:space-between;font-size:9px;font-family:var(--mono);color:var(--d);padding:0 2px">
        <span>🟢 <span id="upv">—</span></span><span>⚪ <span id="abv">—</span></span><span>🔴 <span id="dnv">—</span></span>
      </div>
      <div id="sig-det" style="margin-top:8px"></div>
    </div>
  </div>
  <div class="panel">
    <div class="ph"><div class="ph-l"><div class="phd" style="background:var(--y)"></div>When UP / When DOWN</div></div>
    <div class="pb">
      <div class="t-box up-b"><div style="font-size:11px;font-weight:700;color:var(--g);margin-bottom:5px">📈 WHEN UP?</div><div class="t-prob" id="up-prob" style="color:var(--g)">—</div><div class="t-when" id="up-time">Waiting…</div><div id="up-sigs"></div></div>
      <div class="t-box dn-b" style="margin-top:6px"><div style="font-size:11px;font-weight:700;color:var(--r);margin-bottom:5px">📉 WHEN DOWN?</div><div class="t-prob" id="dn-prob" style="color:var(--r)">—</div><div class="t-when" id="dn-time">Waiting…</div><div id="dn-sigs"></div></div>
    </div>
  </div>
</div>

<!-- BOTTOM ROW -->
<div class="grid3">
  <div class="panel">
    <div class="ph"><div class="ph-l"><div class="phd" style="background:var(--g)"></div>Agent Votes (top 80)</div><span id="vsumm" style="font-family:var(--mono);font-size:9px;color:var(--d)">—</span></div>
    <div class="pb" id="vote-log"><div class="empty">🤖 Start HFT</div></div>
  </div>
  <div class="panel">
    <div class="ph"><div class="ph-l"><div class="phd" style="background:var(--pu)"></div>Sentiment Engine</div></div>
    <div class="pb" id="sent-pan"><div class="empty">Loading…</div></div>
  </div>
  <div class="panel">
    <div class="ph"><div class="ph-l"><div class="phd" style="background:var(--y)"></div>Trade History</div></div>
    <div class="pb" id="hist-tr"><div class="empty">No history</div></div>
  </div>
</div>

<footer>
  <span style="color:var(--glow)">Price-To-Beat Engine</span> · <span style="color:var(--g)">1000 AI Agents</span> · <span style="color:var(--pu)">50 Strategies</span> · <span style="color:var(--y)">Options + On-Chain + Macro</span> · <span style="color:var(--r)">Pattern Recognition</span> · OpenClaw v5.0
</footer>
</div>

<script>
const socket=io();
let fv=true,fe=true;
const $=id=>document.getElementById(id);
const fmtP=n=>n>=0?'+$'+Math.abs(n).toFixed(2):'-$'+Math.abs(n).toFixed(2);
const fmtT=iso=>new Date(iso).toLocaleTimeString([],{hour:'2-digit',minute:'2-digit',second:'2-digit'});
const fmtU=s=>s<60?s+'s':s<3600?Math.floor(s/60)+'m '+(s%60)+'s':Math.floor(s/3600)+'h '+Math.floor((s%3600)/60)+'m';

async function api(p,m='GET',b=null){
  const opts={method:m,headers:{'Content-Type':'application/json'}};
  if(b)opts.body=JSON.stringify(b);
  return fetch(p,opts).then(r=>r.json()).catch(e=>({error:e.message}));
}
async function manualTrade(d){const r=await api('/trade','POST',{direction:d});r?.sim?alert('SIM: '+d+' | PTB:$'+r.priceToBeat+' gap:$'+r.gap+' beat:'+r.beatProb+'%'):r?.ok?alert('✅ '+d):alert('❌ '+(r?.error||'?'));}
async function resetPTB(){const r=await api('/reset-ptb','POST');r?.ok&&alert('PTB reset to $'+r.newBaseline?.toLocaleString());}
function showApiModal(){$('api-modal').style.display='flex';}
function closeApiModal(){$('api-modal').style.display='none';}
async function setWindow(w){
  const r=await api('/set-window','POST',{window:w});
  if(r?.ok){
    $('win5-btn').style.borderColor=w===5?'var(--g)':'rgba(0,229,255,.3)';$('win5-btn').style.color=w===5?'var(--g)':'var(--d)';
    $('win15-btn').style.borderColor=w===15?'var(--pu)':'rgba(0,229,255,.3)';$('win15-btn').style.color=w===15?'var(--pu)':'var(--d)';
    if($('win-label'))$('win-label').textContent=w;
  }
}
async function saveApiKey(){
  const r=await api('/set-api-key','POST',{apiKey:$('inp-key').value.trim(),apiSecret:$('inp-secret').value.trim(),passphrase:$('inp-pass').value.trim()});
  const msg=$('api-msg');msg.style.display='block';
  if(r?.ok){msg.style.color='var(--g)';msg.textContent='✅ Saved!';setTimeout(closeApiModal,2000);}
  else{msg.style.color='var(--r)';msg.textContent='❌ '+(r?.error||'Failed');}
}

function updatePTB(p){
  if(!p)return;
  $('ptb-target').textContent=p.priceToBeat?'$'+p.priceToBeat.toLocaleString():'—';
  $('ptb-current').textContent=p.currentPrice?'$'+p.currentPrice.toLocaleString():'—';
  const gap=p.gap;
  if(gap!==null){
    const gapEl=$('ptb-gap');gapEl.textContent=(gap>=0?'+$':'-$')+Math.abs(gap).toFixed(2);gapEl.className='ptb-val '+(gap>=0?'up':'dn');
    $('ptb-gap-pct').textContent=(gap>=0?'+':'')+p.gapPct?.toFixed(4)+'%';
    const pct=Math.min(100,Math.max(0,50+gap/80*5));
    $('ptb-gap-bar').style.width=pct+'%';$('ptb-gap-bar').style.background=gap>=0?'linear-gradient(90deg,#00ff9d,#00e5ff)':'linear-gradient(90deg,#ff3355,#ff8c00)';
  }
  if(p.velocity!==null){const ve=$('ptb-vel');ve.textContent=(p.velocity>=0?'+':'')+p.velocity.toFixed(3)+'/s';ve.className='ptb-val '+(p.velocity>=0?'up':'dn');$('ptb-accel').textContent='accel: '+(p.acceleration>=0?'+':'')+p.acceleration?.toFixed(4);}
  const bp=p.beatProbability;
  if(bp!==null){
    const pe=$('ptb-prob');pe.textContent=bp+'%';pe.className='ptb-val '+(bp>=65?'up':bp<=35?'dn':'y');
    $('ptb-prob-sub').textContent=bp>=65?'🟢 Likely UP':bp<=35?'🔴 Likely DOWN':'⚪ Uncertain';
    $('ptb-prob-bar').style.width=bp+'%';$('ptb-prob-bar').style.background=bp>=65?'var(--g)':bp<=35?'var(--r)':'var(--y)';
  }
  if(p.upOdds&&p.downOdds){$('ptb-odds').textContent=(p.upOdds*100).toFixed(0)+'¢ / '+(p.downOdds*100).toFixed(0)+'¢';$('ptb-towin').textContent='To win: $'+p.toWinUp+' / $'+p.toWinDown;}
  if(p.expectedValue){const ev=p.expectedValue,best=Math.max(ev.evUp,ev.evDown);$('ptb-ev').textContent=(best>=0?'+':'')+best.toFixed(3);$('ptb-ev').className='ptb-val '+(best>=0?'up':'dn');$('ptb-ev-sub').textContent='UP:'+(ev.evUp>=0?'+':'')+ev.evUp+' DN:'+(ev.evDown>=0?'+':'')+ev.evDown;}
  const tr=p.timeRemaining;
  if(tr!==null){const m=Math.floor(tr/60),s=tr%60;$('ptb-timer').textContent=m+':'+(s<10?'0':'')+s;$('timer-ring').className='timer-ring '+(tr<60?'urgent':tr<120?'caution':'safe');}
  const rec=p.recommendation||'WAIT';const recEl=$('ptb-rec');recEl.className='ptb-rec '+rec;
  const icons={UP:'🟢 UP — Buy UP shares | Beat prob: '+bp+'%',DOWN:'🔴 DOWN — Buy DOWN shares | Beat prob: '+bp+'%',WAIT:'⚪ WAIT — No edge detected'};
  recEl.textContent=(icons[rec]||rec)+(p.expectedValue?' | Best EV: '+(Math.max(p.expectedValue.evUp,p.expectedValue.evDown)>=0?'+':'')+Math.max(p.expectedValue.evUp,p.expectedValue.evDown).toFixed(3):'');
}

function updateStats(d){
  if(!d)return;
  if(d.ptb?.currentPrice)$('s-price').textContent='$'+d.ptb.currentPrice.toLocaleString();
  $('s-cycle').textContent=d.cycle||0;$('s-trades').textContent=d.trades||0;
  $('s-wr').textContent=d.trades>0?((d.wins/d.trades)*100).toFixed(0)+'%':'—';
  const pe=$('s-pnl');pe.textContent=fmtP(d.totalPnl||0);pe.className='scv '+(d.totalPnl>=0?'g':'r');
  const de=$('s-dpnl');de.textContent=fmtP(d.dailyPnl||0);de.className='scv '+(d.dailyPnl>=0?'g':'y');
  $('s-open').textContent=d.openTrades?.length||0;$('s-arb').textContent=d.arbitrage?.length||0;
  if(d.sentiment)$('s-sent').textContent=d.sentiment.label||'—';
  $('run-badge').style.display=d.running?'flex':'none';
  if(d.uptime)$('upt').textContent=fmtU(d.uptime);
  if(d.predAccuracy){
    const acc=d.predAccuracy;const pct=acc.total>0?((acc.correct/acc.total)*100).toFixed(0):0;
    $('pred-acc').textContent=pct+'% ('+acc.correct+'/'+acc.total+')';
    if($('ptb-acc'))$('ptb-acc').textContent=pct+'%';
    if($('ptb-streak'))$('ptb-streak').textContent='streak: '+acc.streak+' | best: '+acc.bestStreak;
  }
}

function updateSignal(sig){
  if(!sig)return;
  const box=$('sig-box');box.className='sig-box '+(sig.direction||'HOLD');
  const de=$('sig-dir');de.textContent=sig.direction==='UP'?'🟢 UP':sig.direction==='DOWN'?'🔴 DOWN':'⚪ HOLD';
  de.style.color=sig.direction==='UP'?'var(--g)':sig.direction==='DOWN'?'var(--r)':'var(--d)';
  $('sig-conf').textContent='Confidence: '+((sig.confidence||0)*100).toFixed(1)+'% | UP:'+sig.upVotes+' DN:'+sig.downVotes;
  $('sig-cyc').textContent='Cycle #'+(sig.cycleNum||0);
  $('upv').textContent=sig.upVotes||0;$('dnv').textContent=sig.downVotes||0;$('abv').textContent=sig.abstain||0;
  const tot=(sig.upVotes||0)+(sig.downVotes||0)+(sig.abstain||0)||1;
  $('vb-up').style.width=((sig.upVotes||0)/tot*100)+'%';$('vb-dn').style.width=((sig.downVotes||0)/tot*100)+'%';
  $('sig-det').innerHTML=[['Agents',sig.totalAgents||0,'p'],['UP%',((sig.upPct||0)*100).toFixed(1)+'%','g'],['DN%',((sig.downPct||0)*100).toFixed(1)+'%','r']].map(([k,v,c])=>'<div class="ir"><span class="ik">'+k+'</span><span class="iv '+c+'">'+v+'</span></div>').join('');
}

function updateTiming(t){
  if(!t)return;
  const u=t.whenUp,d=t.whenDown;
  if(u){$('up-prob').textContent=u.probability+'%';$('up-time').textContent=u.timing;$('up-sigs').innerHTML=(u.signals||[]).map(s=>'<div class="t-sig">✅ '+s+'</div>').join('');}
  if(d){$('dn-prob').textContent=d.probability+'%';$('dn-time').textContent=d.timing;$('dn-sigs').innerHTML=(d.signals||[]).map(s=>'<div class="t-sig">⚠️ '+s+'</div>').join('');}
}

function updateVotes(vs){
  if(!vs?.length)return;
  const el=$('vote-log');if(fv){el.innerHTML='';fv=false;}
  const up=vs.filter(v=>v.direction==='UP'),dn=vs.filter(v=>v.direction==='DOWN');
  $('vsumm').textContent='🟢'+up.length+' 🔴'+dn.length+' ⚪'+(vs.length-up.length-dn.length)+' / '+vs.length+' agents';
  el.innerHTML='';
  [...vs].filter(v=>v.direction!=='ABSTAIN').sort((a,b)=>b.confidence-a.confidence).slice(0,80).forEach(v=>{
    const d=document.createElement('div');d.className='vi '+(v.direction==='UP'?'up':'dn');
    d.innerHTML='<b>[A'+v.agentId+'] '+v.strategy+'</b> → '+v.direction+' '+(v.confidence*100).toFixed(0)+'% — '+v.reasoning;
    el.appendChild(d);
  });
  const ab=vs.filter(v=>v.direction==='ABSTAIN').length;
  if(ab){const d=document.createElement('div');d.className='vi ab';d.textContent='…+'+ab+' abstaining agents';el.appendChild(d);}
}

function updateSentiment(s){
  if(!s)return;
  const el=$('sent-pan'),pct=Math.round((s.score+1)/2*100);
  el.innerHTML='<div style="font-size:10px;font-family:var(--mono);margin-bottom:4px;color:var(--d)">Score: '+(s.score*100).toFixed(1)+' | <b style="color:var(--glow)">'+s.label+'</b></div><div class="s-bar"><div class="s-fill" style="width:'+pct+'%"></div></div>'+(s.sources||[]).map(src=>'<div class="ir"><span class="ik">'+src.name+'</span><span class="iv '+(src.signal==='BULLISH'?'g':src.signal==='BEARISH'?'r':'')+'">'+src.signal+(src.value!==undefined?' '+src.value:'')+'</span></div>').join('');
}

function renderTrades(ts,id,isOpen){
  const el=$(id);
  if(!ts?.length){el.innerHTML='<div class="empty">No '+(isOpen?'open':'closed')+' trades</div>';return;}
  if(isOpen&&$('s-open'))$('s-open').textContent=ts.length;
  el.innerHTML='';
  ts.slice(0,20).forEach(t=>{
    const d=document.createElement('div');
    const pnl=t.pnl!=null?' | '+(t.pnl>=0?'🟢+':'🔴-')+'$'+Math.abs(t.pnl).toFixed(2):'';
    d.className='ti '+(t.direction==='UP'?'up':'dn')+' '+(t.pnl>0?'win':t.pnl<0?'loss':'');
    d.innerHTML='<b>'+(t.direction==='UP'?'🟢 UP':'🔴 DOWN')+'</b>'+pnl+(t.priceToBeat?' PTB:$'+t.priceToBeat.toLocaleString():'')+(t.insiderScoreAtOpen!=null?' Ins:'+(t.insiderScoreAtOpen>0?'+':'')+t.insiderScoreAtOpen:'')+'<br><span style="color:var(--d)">'+fmtT(t.openTime||t.time)+'</span>';
    el.appendChild(d);
  });
}

function updateInsider(ins){
  if(!ins)return;
  // Signal + Score
  const sColors={URGENT_BULL:'var(--g)',BULLISH:'var(--g)',URGENT_BEAR:'var(--r)',BEARISH:'var(--r)',NEUTRAL:'var(--d)'};
  const sIcons={URGENT_BULL:'🚀 URGENT BULL',BULLISH:'🟢 BULLISH',URGENT_BEAR:'💥 URGENT BEAR',BEARISH:'🔴 BEARISH',NEUTRAL:'⚪ NEUTRAL'};
  const sigEl=$('ins-signal'),scoreEl=$('ins-score');
  if(sigEl){sigEl.textContent=sIcons[ins.signal]||ins.signal;sigEl.style.color=sColors[ins.signal]||'var(--d)';}
  if(scoreEl){const s=ins.score||0;scoreEl.textContent=(s>0?'+':'')+s+' / 100';scoreEl.style.color=s>20?'var(--g)':s<-20?'var(--r)':'var(--y)';}
  if($('s-insider')){const s=ins.score||0;$('s-insider').textContent=(s>0?'+':'')+s;$('s-insider').className='scv '+(s>20?'g':s<-20?'r':'y');}
  if($('regime-badge')&&ins.macroIndicators?.regime){$('regime-badge').textContent='Regime: '+ins.macroIndicators.regime;$('regime-badge').style.color=ins.macroIndicators.regime.includes('BULL')?'var(--g)':ins.macroIndicators.regime.includes('BEAR')?'var(--r)':'var(--y)';}

  // AI Predictions
  const predEl=$('pred-pan');
  if(predEl&&ins.predictions?.length){
    predEl.innerHTML='';
    for(const p of ins.predictions){
      const div=document.createElement('div');div.className='pred-box '+p.direction;
      const barW=p.direction==='UP'?p.bullPct:p.direction==='DOWN'?p.bearPct:50;
      div.innerHTML='<div style="display:flex;justify-content:space-between;align-items:center"><span style="font-size:9px;color:var(--d);font-family:var(--mono)">⏱ '+p.window+'</span><span style="font-size:9px;color:var(--d);font-family:var(--mono)">by '+p.time+'</span></div><div class="pred-dir" style="color:'+(p.direction==='UP'?'var(--g)':p.direction==='DOWN'?'var(--r)':'var(--d)')+'"> '+(p.direction==='UP'?'🟢':'🔴')+' '+p.direction+' <span style="font-size:12px">'+p.confidence+'%</span></div><div style="height:4px;background:var(--b);border-radius:2px;margin:4px 0;overflow:hidden"><div style="height:100%;width:'+barW+'%;background:'+(p.direction==='UP'?'var(--g)':p.direction==='DOWN'?'var(--r)':'var(--d)')+';border-radius:2px;transition:width .5s"></div></div><div class="pred-key">💡 '+p.keySignal+'</div>'+(p.factors?'<div style="font-size:8px;color:var(--d);margin-top:2px;font-family:var(--mono)">🟢'+p.factors.bullScore+' 🔴'+p.factors.bearScore+'</div>':'');
      predEl.appendChild(div);
    }
  }

  // Whale panel
  const whaleEl=$('whale-pan'),whaleCt=$('whale-count');
  if(whaleEl){
    const whales=ins.whaleAlerts||[],ob=ins.orderBookDelta||{};
    if(whaleCt)whaleCt.textContent=whales.length+' txns';
    whaleEl.innerHTML='';
    if(ob.imbalance!==undefined){const d=document.createElement('div');d.className='ir';d.innerHTML='<span class="ik">Binance OB</span><span class="iv '+(ob.imbalance>10?'g':ob.imbalance<-10?'r':'')+'">'+Math.abs(ob.imbalance).toFixed(1)+'% '+(ob.imbalance>10?'📗 BID':ob.imbalance<-10?'📕 ASK':'⚖️')+'</span>';whaleEl.appendChild(d);}
    if(ins.marketMicrostructure?.bybitImbalance!==undefined){const d=document.createElement('div');d.className='ir';d.innerHTML='<span class="ik">Bybit OB</span><span class="iv '+(ins.marketMicrostructure.bybitImbalance>10?'g':ins.marketMicrostructure.bybitImbalance<-10?'r':'')+'">'+Math.abs(ins.marketMicrostructure.bybitImbalance).toFixed(1)+'%</span>';whaleEl.appendChild(d);}
    if(ins.crossExchange?.binanceVsKraken!==undefined){const d=document.createElement('div');d.className='ir';d.innerHTML='<span class="ik">BNB vs Kraken</span><span class="iv '+(Math.abs(ins.crossExchange.binanceVsKraken)>0.05?'y':'')+'">'+ins.crossExchange.binanceVsKraken+'%</span>';whaleEl.appendChild(d);}
    const flow=ins.exchangeFlows?.binance;
    if(flow){const fd=document.createElement('div');fd.className='ir';fd.innerHTML='<span class="ik">Exchange Flow</span><span class="iv '+(flow.netFlow==='OUTFLOW'?'g':flow.netFlow==='INFLOW'?'r':'')+'">'+('OUTFLOW'===flow.netFlow?'📤 OUT':'INFLOW'===flow.netFlow?'📥 IN':'➡️ NEUTRAL')+'</span>';whaleEl.appendChild(fd);}
    for(const w of whales.slice(0,4)){const d=document.createElement('div');d.className='ins-alert HIGH';d.textContent='🐋 '+w.amount.toFixed(0)+' BTC ($'+(w.usd/1e6).toFixed(1)+'M) '+w.signal;whaleEl.appendChild(d);}
    if(!whales.length&&ob.imbalance===undefined)whaleEl.innerHTML='<div class="empty">🐋 Watching…</div>';
  }

  // Futures panel
  const futEl=$('futures-pan'),fundEl=$('fund-rate');
  if(futEl){
    futEl.innerHTML='';const fr=ins.fundingRates||{};
    if(fr.binance){if(fundEl){fundEl.textContent=(fr.binance.rate>0?'+':'')+fr.binance.rate+'% fund';fundEl.style.color=fr.binance.rate>0.05?'var(--r)':fr.binance.rate<-0.01?'var(--g)':'var(--y)';}
      const d=document.createElement('div');d.className='ir';d.innerHTML='<span class="ik">Binance Funding</span><span class="iv '+(fr.binance.rate>0.05?'r':fr.binance.rate<-0.01?'g':'y')+'">'+(fr.binance.rate>0?'+':'')+fr.binance.rate+'% ('+fr.binance.signal+')</span>';futEl.appendChild(d);}
    if(fr.bybit){const d=document.createElement('div');d.className='ir';d.innerHTML='<span class="ik">Bybit Funding</span><span class="iv '+(fr.bybit.fundingRate>0.05?'r':fr.bybit.fundingRate<-0.01?'g':'y')+'">'+(fr.bybit.fundingRate>0?'+':'')+fr.bybit.fundingRate+'%</span>';futEl.appendChild(d);}
    if(ins.perpetualDelta?.basisUSD!==undefined){const d=document.createElement('div');d.className='ir';d.innerHTML='<span class="ik">Perp Basis</span><span class="iv '+(ins.perpetualDelta.signal==='CONTANGO_BULLISH'?'g':ins.perpetualDelta.signal==='BACKWARDATION_BEARISH'?'r':'y')+'">'+(ins.perpetualDelta.basisUSD>=0?'+$':'-$')+Math.abs(ins.perpetualDelta.basisUSD)+'</span>';futEl.appendChild(d);}
    if(fr.longShortRatio){const ls=fr.longShortRatio;const d=document.createElement('div');d.className='ir';d.innerHTML='<span class="ik">L/S Ratio</span><span class="iv '+(ls.longPct>65?'r':ls.longPct<40?'g':'y')+'">🟢'+ls.longPct+'% / 🔴'+ls.shortPct+'%</span>';futEl.appendChild(d);}
    if(fr.oiChange){const d=document.createElement('div');d.className='ir';d.innerHTML='<span class="ik">OI Change</span><span class="iv '+(fr.oiChange.signal==='EXPANDING'?'g':fr.oiChange.signal==='CONTRACTING'?'r':'y')+'">'+fr.oiChange.pct+'% '+fr.oiChange.signal+'</span>';futEl.appendChild(d);}
    if(fr.liquidations){const liq=fr.liquidations;const d=document.createElement('div');d.className='ins-alert '+(liq.signal!=='NORMAL'?'HIGH':'MED');d.textContent=(liq.signal==='LONG_CASCADE'?'💥 LONG CASCADE':liq.signal==='SHORT_SQUEEZE'?'🔥 SHORT SQUEEZE':'✅ Normal')+' — $'+liq.totalUSD;futEl.appendChild(d);}
    if(ins.optionsData?.putCallRatio){const d=document.createElement('div');d.className='ir';d.innerHTML='<span class="ik">Options PCR</span><span class="iv '+(ins.optionsData.signal==='BULLISH_SKEW'?'g':ins.optionsData.signal==='BEARISH_SKEW'?'r':'y')+'">'+ins.optionsData.putCallRatio+' ('+ins.optionsData.skewLabel+')</span>';futEl.appendChild(d);}
    if(ins.volatilityData?.currentIV){const d=document.createElement('div');d.className='ir';d.innerHTML='<span class="ik">Deribit IV</span><span class="iv '+(ins.volatilityData.ivTrend==='VOL_EXPANDING'?'r':'y')+'">'+ins.volatilityData.currentIV+'% '+ins.volatilityData.ivTrend+'</span>';futEl.appendChild(d);}
  }

  // On-Chain + Macro panel
  const chainEl=$('chain-pan'),chainSig=$('chain-sig');
  if(chainEl){
    chainEl.innerHTML='';
    if(ins.onChainMetrics?.txPerDay){if(chainSig)chainSig.textContent=ins.onChainMetrics.activitySignal;const d=document.createElement('div');d.className='ir';d.innerHTML='<span class="ik">On-Chain TxDay</span><span class="iv gl">'+ins.onChainMetrics.txPerDay?.toLocaleString()+'</span>';chainEl.appendChild(d);}
    if(ins.networkStrength?.hashRate){const d=document.createElement('div');d.className='ir';d.innerHTML='<span class="ik">Hash Rate</span><span class="iv g">'+ins.networkStrength.hashRate+'</span>';chainEl.appendChild(d);}
    if(ins.stablecoinFlow?.usdtMarketCap){const d=document.createElement('div');d.className='ir';d.innerHTML='<span class="ik">USDT Supply</span><span class="iv '+(ins.stablecoinFlow.signal==='CAPITAL_INFLOW'?'g':ins.stablecoinFlow.signal==='CAPITAL_OUTFLOW'?'r':'y')+'">'+ins.stablecoinFlow.usdtMarketCap+' '+ins.stablecoinFlow.signal+'</span>';chainEl.appendChild(d);}
    if(ins.macroIndicators?.globalMarket){const gm=ins.macroIndicators.globalMarket;const d=document.createElement('div');d.className='ir';d.innerHTML='<span class="ik">Total Mkt Cap</span><span class="iv '+(gm.change24h>0?'g':'r')+'">$'+gm.totalCapBillions+'B '+(gm.change24h>=0?'+':'')+gm.change24h+'%</span>';chainEl.appendChild(d);}
    if(ins.macroIndicators?.ethereum){const d=document.createElement('div');d.className='ir';d.innerHTML='<span class="ik">ETH 1h</span><span class="iv '+(parseFloat(ins.macroIndicators.ethereum.change1h)>=0?'g':'r')+'">'+ins.macroIndicators.ethereum.change1h+'</span>';chainEl.appendChild(d);}
    if(ins.dominance?.btcDominance){const d=document.createElement('div');d.className='ir';d.innerHTML='<span class="ik">BTC Dominance</span><span class="iv p">👑 '+ins.dominance.btcDominance+'%</span>';chainEl.appendChild(d);}
    if(ins.socialDivergence?.signal){const d=document.createElement('div');d.className='ins-alert '+(ins.socialDivergence.signal==='SMART_MONEY_DISAGREES'?'HIGH':'MED');d.textContent=(ins.socialDivergence.signal==='SMART_MONEY_DISAGREES'?'🎯 SMART vs RETAIL: Smart='+ins.socialDivergence.smartMoney:'✅ Aligned: Both '+ins.socialDivergence.retail);chainEl.appendChild(d);}
    if(ins.mempoolData?.fastFee){const d=document.createElement('div');d.className='ir';d.innerHTML='<span class="ik">Mempool</span><span class="iv '+(ins.mempoolData.urgency==='EXTREME'||ins.mempoolData.urgency==='HIGH'?'r':'y')+'">'+ins.mempoolData.fastFee+' sat/vB '+ins.mempoolData.urgency+'</span>';chainEl.appendChild(d);}
  }

  // Alerts panel
  const alertEl=$('alert-pan');
  if(alertEl){
    const alerts=ins.alerts||[];alertEl.innerHTML='';
    if(!alerts.length){alertEl.innerHTML='<div class="empty">✅ No urgent alerts</div>';return;}
    for(const a of alerts.slice(0,10)){const d=document.createElement('div');d.className='ins-alert '+a.level;d.innerHTML='<span>'+a.icon+' '+a.msg+'</span><br><span style="color:var(--d);font-size:8px">'+a.time+'</span>';alertEl.appendChild(d);}
  }

  // Pattern Recognition panel
  const patEl=$('pat-pan'),patCt=$('pat-count');
  if(patEl&&ins.historicalPatterns){
    const pats=ins.historicalPatterns;if(patCt)patCt.textContent=pats.length+' patterns';
    patEl.innerHTML='';
    if(!pats.length){patEl.innerHTML='<div class="empty">🔍 Building pattern library…</div>';return;}
    for(const p of pats){const d=document.createElement('div');d.className='pat-card '+p.signal;d.innerHTML='<div style="display:flex;justify-content:space-between"><b>'+p.name+'</b><span style="font-family:var(--mono);color:'+(p.signal==='UP'?'var(--g)':'var(--r)')+'">'+p.signal+' '+p.confidence+'%</span></div><div style="font-size:9px;color:var(--d);margin-top:3px;font-family:var(--mono)">'+p.desc+'</div>';patEl.appendChild(d);}
  }
}

function addErr(e){
  const el=$('err-log');if(fe){fe=false;}
  const d=document.createElement('div');d.className='ei';
  d.innerHTML='<span style="color:var(--d)">'+fmtT(e.time)+'</span> '+e.msg;
  el?.prepend(d);while(el?.children.length>20)el.lastChild.remove();
}

socket.on('connect',()=>{$('cdot').className='dot on';$('ctxt').textContent='Connected';});
socket.on('disconnect',()=>{$('cdot').className='dot';$('ctxt').textContent='Disconnected';});
socket.on('init',d=>{
  updateStats(d);updateSignal(d.lastSignal);updateTiming({whenUp:d.whenUp,whenDown:d.whenDown});
  updateSentiment(d.sentiment);renderTrades(d.openTrades,'open-tr',true);renderTrades(d.tradeHistory,'hist-tr',false);
  updatePTB(d.ptb);
  const live=d.config?.polyEnabled;
  $('mode-txt').textContent=live?'LIVE TRADING':'SIMULATION';
  $('mode-pill').textContent=live?'🔴 LIVE':'🟡 SIMULATION';
  $('mode-pill').className='mode-pill'+(live?' live':'');
  setWindow(d.config?.preferredWindow||15);
  api('/insider').then(ins=>{if(ins&&!ins.error)updateInsider(ins);});
});
socket.on('state',d=>{updateStats(d);renderTrades(d.openTrades,'open-tr',true);renderTrades(d.tradeHistory,'hist-tr',false);});
socket.on('ptb',updatePTB);socket.on('signal',updateSignal);socket.on('timing',updateTiming);
socket.on('sentiment',updateSentiment);socket.on('agent_votes',updateVotes);
socket.on('error',addErr);socket.on('insider',updateInsider);

setInterval(async()=>{const d=await api('/state');if(d){updateStats(d);if(d.uptime)$('upt').textContent=fmtU(d.uptime);}},5000);
setInterval(async()=>{
  const s=await api('/api-status');if(!s)return;
  const dot=$('api-dot'),txt=$('api-txt');
  if(s.hasApiKey){dot.className='dot on';txt.textContent='API Connected';txt.style.color='var(--g)';}
  else if(s.hasWallet){dot.className='dot warn';txt.textContent='Wallet Only';txt.style.color='var(--y)';}
  else{dot.className='dot';txt.textContent='No API Key';txt.style.color='var(--d)';}
},10000);
<\/script>
</body>
</html>`;

app.get('/', (req, res) => res.send(DASHBOARD));

process.on('SIGINT', () => { stopHFT(); process.exit(0); });
process.on('unhandledRejection', r => logErr(String(r)));

httpServer.listen(CONFIG.dashPort, () => {
  console.log('\n🚀 OpenClaw Polymarket HFT v5.0');
  console.log(`   📊 Dashboard → http://localhost:${CONFIG.dashPort}`);
  console.log(`   🤖 ${CONFIG.numAgents} agents · ${STRATEGIES.length} strategies`);
  console.log(`   ⚡ Price-To-Beat Engine ACTIVE`);
  console.log(`   🐋 Whale + Order Book (Binance + Bybit)`);
  console.log(`   📊 Options (PCR + IV) · Derivatives (3 exchanges)`);
  console.log(`   ⛓  On-Chain Metrics · Stablecoin Flow · Network Hash`);
  console.log(`   🌍 Macro (ETH, Gold, Global Cap, Regime Detection)`);
  console.log(`   🔍 Pattern Recognition · Smart Money Divergence`);
  console.log(`   💰 Mode: ${CONFIG.polyEnabled ? '🔴 LIVE' : '🟡 SIMULATION'}\n`);
});
