// run.ts
import * as fs from 'fs/promises';
import * as readline from 'readline';
// import Database from 'better-sqlite3';
import axios from 'axios';
import { RSI, MACD } from 'technicalindicators';
import { generateText } from 'ai';
import { getModel, trimPrompt } from './ai/providers';
import {
  deepResearch,
  writeFinalAnswer,
  writeFinalReport,
} from './deep-research';
import { generateFeedback } from './feedback';
import { systemPrompt } from './prompt';
import { loadBTCUSDFromCSV } from './load-btcusd-csv';
const Database = require('better-sqlite3');
import * as path from 'path';
import { startAccuracyDashboard } from './accuracy-dashboard';
import { TradingSignalGenerator } from './trading-signals';
import { ProfitabilityTracker } from './profitability-tracker';
import { EnhancedLogger } from './enhanced-logger';
import DegenMode from './degen-mode';
import EnhancedResearchLLM from './enhanced-research-llm';

// Initialize SQLite database
const db = new Database('research.db', { fileMustExist: false });

// Create tables if not exist
const ddl = `
CREATE TABLE IF NOT EXISTS research_queries (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  query TEXT UNIQUE,
  is_report INTEGER,
  breadth INTEGER,
  depth INTEGER,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS research_learnings (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  research_query_id INTEGER,
  learning TEXT,
  FOREIGN KEY (research_query_id) REFERENCES research_queries(id)
);

CREATE TABLE IF NOT EXISTS research_visited_urls (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  research_query_id INTEGER,
  url TEXT,
  FOREIGN KEY (research_query_id) REFERENCES research_queries(id)
);

CREATE TABLE IF NOT EXISTS bitcoin_predictions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  prediction_time TEXT DEFAULT CURRENT_TIMESTAMP,
  predicted_price REAL,
  current_price REAL,
  signal TEXT,
  confidence REAL,
  macd REAL,
  rsi REAL,
  sentiment_score REAL,
  research_query_id INTEGER,
  FOREIGN KEY (research_query_id) REFERENCES research_queries(id)
);

CREATE TABLE IF NOT EXISTS prediction_context (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  prediction_id INTEGER,
  closes TEXT,
  volumes TEXT,
  macd REAL,
  rsi REAL,
  sentiment_score REAL,
  research_context TEXT,
  predicted_price REAL,
  actual_price REAL,
  error REAL,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (prediction_id) REFERENCES bitcoin_predictions(id)
);

CREATE TABLE IF NOT EXISTS trading_signals (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  prediction_time TEXT DEFAULT CURRENT_TIMESTAMP,
  current_price REAL,
  predicted_price REAL,
  signal TEXT,
  confidence REAL,
  expected_profit REAL,
  reasoning TEXT,
  risk_level TEXT,
  actual_price REAL,
  profit_loss REAL,
  profit_percentage REAL,
  signal_correct INTEGER,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS profitability_feedback (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  timestamp TEXT DEFAULT CURRENT_TIMESTAMP,
  prediction_was_profitable INTEGER,
  reason TEXT,
  confidence INTEGER,
  sentiment_score REAL,
  market_conditions TEXT
);

CREATE TABLE IF NOT EXISTS ai_reflections (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  timestamp TEXT DEFAULT CURRENT_TIMESTAMP,
  reflection_type TEXT CHECK(reflection_type IN ('trend', 'strategy', 'suggestion', 'pattern', 'improvement', 'mistake', 'success', 'failure', 'anomaly', 'meta-insight')),
  content TEXT,
  source_query TEXT,
  confidence_score REAL CHECK(confidence_score BETWEEN 0 AND 1),
  validated INTEGER DEFAULT 0,
  times_referenced INTEGER DEFAULT 0,
  last_referenced TEXT,
  success_rate REAL,
  tags TEXT
);
`;

db.exec(ddl);

// Helper function for consistent logging
function log(...args: any[]) {
  console.log(new Date().toISOString(), ...args);
}

// No readline needed, no user input

// No askQuestion needed

// Helper: get previous learnings for a query or similar queries (limit to 10 most recent)
function getLearningsForQuery(query: string, limit: number = 10): string[] {
  const stmt = db.prepare(`
    SELECT rl.learning FROM research_learnings rl
    JOIN research_queries rq ON rl.research_query_id = rq.id
    WHERE rq.query = ?
    ORDER BY rl.id DESC
    LIMIT ?
  `);
  const rows = stmt.all(query, limit) as { learning: string }[];
  return rows.map(r => r.learning);
}

// Helper: save AI reflection
export function saveAIReflection({
  reflectionType,
  content,
  sourceQuery,
  confidenceScore,
  tags
}: {
  reflectionType: 'trend' | 'strategy' | 'suggestion' | 'pattern' | 'improvement' | 'mistake' | 'success' | 'failure' | 'anomaly' | 'meta-insight';
  content: string;
  sourceQuery: string;
  confidenceScore: number;
  tags?: string[];
}) {
  const stmt = db.prepare(`
    INSERT INTO ai_reflections (
      reflection_type, 
      content, 
      source_query, 
      confidence_score,
      tags
    ) VALUES (?, ?, ?, ?, ?)`
  );
  
  stmt.run(
    reflectionType,
    content,
    sourceQuery,
    confidenceScore,
    tags ? tags.join(',') : null
  );
}

// Helper: get relevant AI reflections
export function getRelevantReflections(query: string, limit: number = 5, type?: string): Array<{
  reflectionType: string;
  content: string;
  confidenceScore: number;
  successRate: number;
  timesReferenced: number;
}> {
  const keywords = query.toLowerCase().match(/\w+/g) || [];
  if (keywords.length === 0) return [];
  let sql = `SELECT reflection_type, content, confidence_score, success_rate, times_referenced FROM ai_reflections WHERE `;
  sql += keywords.map(() => 'LOWER(content) LIKE ? OR LOWER(tags) LIKE ?').join(' OR ');
  if (type) sql += ' AND reflection_type = ?';
  sql += ' ORDER BY times_referenced DESC, success_rate DESC, confidence_score DESC LIMIT ?';
  const params = [...keywords.flatMap(k => [`%${k}%`, `%${k}%`])];
  if (type) params.push(type);
  params.push(limit.toString());
  const stmt = db.prepare(sql);
  return stmt.all(...params) as Array<{
    reflectionType: string;
    content: string;
    confidenceScore: number;
    successRate: number;
    timesReferenced: number;
  }>;
}
// Helper: get latest performance metrics for LLM context
function getLatestPerformanceMetrics() {
  const { calculateAccuracyMetrics } = require('./accuracy-dashboard');
  return calculateAccuracyMetrics();
}

// Helper: update reflection success rate
export function updateReflectionSuccess(reflectionId: number, wasSuccessful: boolean) {
  const stmt = db.prepare(`
    UPDATE ai_reflections 
    SET 
      success_rate = ((success_rate * times_referenced) + ?) / (times_referenced + 1),
      times_referenced = times_referenced + 1,
      last_referenced = CURRENT_TIMESTAMP
    WHERE id = ?
  `);
  
  stmt.run(wasSuccessful ? 1 : 0, reflectionId);
}

// Helper: save research results into DB
function saveResearchResults(
  query: string,
  isReport: boolean,
  breadth: number,
  depth: number,
  learnings: string[],
  visitedUrls: string[],
) {
  const insertQueryStmt = db.prepare(`
    INSERT OR IGNORE INTO research_queries (query, is_report, breadth, depth)
    VALUES (?, ?, ?, ?)
  `);
  insertQueryStmt.run(query, isReport ? 1 : 0, breadth, depth);

  // Get id of the query
  const getIdStmt = db.prepare(`SELECT id FROM research_queries WHERE query = ?`);
  const row = getIdStmt.get(query) as { id: number } | undefined;
  if (!row) {
    throw new Error('Failed to retrieve research query ID after insert');
  }
  const researchQueryId = row.id;

  const insertLearningStmt = db.prepare(`
    INSERT INTO research_learnings (research_query_id, learning) VALUES (?, ?)
  `);
  const insertUrlStmt = db.prepare(`
    INSERT INTO research_visited_urls (research_query_id, url) VALUES (?, ?)
  `);

  const insertLearnings = db.transaction((learnings: string[]) => {
    for (const learning of learnings) {
      insertLearningStmt.run(researchQueryId, learning);
    }
  });
  const insertUrls = db.transaction((urls: string[]) => {
    for (const url of urls) {
      insertUrlStmt.run(researchQueryId, url);
    }
  });

  insertLearnings(learnings);
  insertUrls(visitedUrls);
}

// Helper: save Bitcoin price prediction to DB
function saveBitcoinPrediction(
  researchQueryId: number,
  predictedPrice: number,
  macd: number,
  rsi: number,
  sentimentScore: number,
) {
  const insertStmt = db.prepare(`
    INSERT INTO bitcoin_predictions (research_query_id, predicted_price, macd, rsi, sentiment_score)
    VALUES (?, ?, ?, ?, ?)
  `);
  insertStmt.run(researchQueryId, predictedPrice, macd, rsi, sentimentScore);
}

// Helper: calculate overall prediction accuracy metrics
function calculateAccuracyMetrics() {
  const rows = db.prepare(`
    SELECT predicted_price, actual_price, error 
    FROM prediction_context 
    WHERE actual_price IS NOT NULL AND error IS NOT NULL
  `).all() as { predicted_price: number, actual_price: number, error: number }[];

  if (rows.length === 0) {
    return { totalPredictions: 0, mae: 0, rmse: 0, mape: 0, directionalAccuracy: 0 };
  }

  const totalPredictions = rows.length;
  const mae = rows.reduce((sum, row) => sum + Math.abs(row.error), 0) / totalPredictions;
  const rmse = Math.sqrt(rows.reduce((sum, row) => sum + Math.pow(row.error, 2), 0) / totalPredictions);
  const mape = rows.reduce((sum, row) => sum + (Math.abs(row.error) / row.actual_price * 100), 0) / totalPredictions;

  // Calculate directional accuracy
  const directionalAccuracy = rows.reduce((sum, row) => {
    const predictedDirection = row.predicted_price > row.actual_price ? 'up' : 'down';
    const actualDirection = row.actual_price > row.predicted_price ? 'up' : 'down';
    return sum + (predictedDirection === actualDirection ? 1 : 0);
  }, 0) / totalPredictions * 100;

  return {
    totalPredictions,
    mae: parseFloat(mae.toFixed(2)),
    rmse: parseFloat(rmse.toFixed(2)),
    mape: parseFloat(mape.toFixed(2)),
    directionalAccuracy: parseFloat(directionalAccuracy.toFixed(2))
  };
}

// Save prediction context (closes, volumes, macd, rsi, sentiment score, research context)
function savePredictionContext(
  predictionId: number,
  closes: number[],
  volumes: number[],
  macd: number,
  rsi: number,
  sentimentScore: number,
  researchContext: string,
  predictedPrice: number,
  actualPrice: number | null,
  error: number | null
) {
  const insertStmt = db.prepare(`
    INSERT INTO prediction_context (prediction_id, closes, volumes, macd, rsi, sentiment_score, research_context, predicted_price, actual_price, error)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  insertStmt.run(
    predictionId,
    JSON.stringify(closes),
    JSON.stringify(volumes),
    macd,
    rsi,
    sentimentScore,
    researchContext,
    predictedPrice,
    actualPrice,
    error
  );
}

// Fetch Bitcoin OHLCV data with robust fallback: Kraken → Dexscreener → SolanaTracker
async function fetchBitcoinOHLCV(): Promise<{ closes: number[], volumes: number[], lastPrice: number, source: string }> {
  // 1. Try Kraken
  try {
    const url = 'https://api.kraken.com/0/public/OHLC?pair=XXBTZUSD&interval=5';
    const { data } = await axios.get(url);
    if (data.result && data.result.XXBTZUSD) {
      const ohlcv = data.result.XXBTZUSD.slice(-100);
      const closes = ohlcv.map((k: any[]) => parseFloat(k[4]));
      const volumes = ohlcv.map((k: any[]) => parseFloat(k[6]));
      const lastPrice = closes[closes.length - 1];
      log('[OHLCV] Kraken price:', lastPrice);
      return { closes, volumes, lastPrice, source: 'Kraken' };
    }
    throw new Error('Invalid Kraken OHLCV response');
  } catch (e) {
    log('[OHLCV] Kraken failed:', (e as Error).message);
  }

  // 2. Try Dexscreener (BTC/USDT on Binance)
  try {
    const url = 'https://api.dexscreener.com/latest/dex/pairs/binance/0x7130d2a12b9bcbfae4f2634d864a1ee1ce3ead9c'; // WBTC/USDT
    const { data } = await axios.get(url);
    if (data && data.pair && data.pair.priceUsd) {
      const lastPrice = parseFloat(data.pair.priceUsd);
      // Dexscreener does not provide OHLCV, so fake closes/volumes for now
      const closes = Array(100).fill(lastPrice);
      const volumes = Array(100).fill(parseFloat(data.pair.volume24hUsd) / 288 || 0); // 5m bars in 24h
      log('[OHLCV] Dexscreener price:', lastPrice);
      return { closes, volumes, lastPrice, source: 'Dexscreener' };
    }
    throw new Error('Invalid Dexscreener response');
  } catch (e) {
    log('[OHLCV] Dexscreener failed:', (e as Error).message);
  }

  // 3. Try SolanaTracker (BTC/SOL or WBTC/SOL as proxy)
  try {
    // Example: https://public-api.solanatracker.io/v1/price?symbol=BTC
    const url = 'https://public-api.solanatracker.io/v1/price?symbol=BTC';
    const { data } = await axios.get(url);
    if (data && data.price) {
      const lastPrice = parseFloat(data.price);
      const closes = Array(100).fill(lastPrice);
      const volumes = Array(100).fill(0);
      log('[OHLCV] SolanaTracker price:', lastPrice);
      return { closes, volumes, lastPrice, source: 'SolanaTracker' };
    }
    throw new Error('Invalid SolanaTracker response');
  } catch (e) {
    log('[OHLCV] SolanaTracker failed:', (e as Error).message);
  }

  // 4. If all fail, throw
  throw new Error('All OHLCV sources failed');
}

// Calculate RSI and MACD from closes
function calculateIndicators(closes: number[]) {
  const rsi = RSI.calculate({ values: closes, period: 14 });
  const macd = MACD.calculate({
    values: closes,
    fastPeriod: 12,
    slowPeriod: 26,
    signalPeriod: 9,
    SimpleMAOscillator: false,
    SimpleMASignal: false,
  });
  return {
    rsi: rsi[rsi.length - 1] ?? 50,
    macd: macd[macd.length - 1]?.MACD ?? 0,
  };
}

// Compose prediction prompt with DEGEN mode integration
function composePredictionPrompt(
  researchQuery: string,
  learnings: string[],
  closes: number[],
  volumes: number[],
  price: number,
  macd: number,
  rsi: number,
  sentimentScore: number,
  timestamp: string
) {
  const limitedLearnings = learnings.slice(0, 10);
  
  // Get DEGEN mode trade data if available
  let degenTradeContext = '';
  try {
    const degenMode = new DegenMode();
    const recentTrades = degenMode.getAllTradeRecords().slice(0, 20);
    const marketData = degenMode.getMarketAnalysisData(50);
    
    if (recentTrades.length > 0) {
      const winningTrades = recentTrades.filter(t => t.isWin);
      const winRate = (winningTrades.length / recentTrades.length) * 100;
      const avgPnL = recentTrades.reduce((sum, t) => sum + (t.pnl || 0), 0) / recentTrades.length;
      const avgAccuracy = recentTrades.reduce((sum, t) => sum + (t.predictionAccuracy || 0), 0) / recentTrades.length;
      
      degenTradeContext = `\nDEGEN MODE TRADING HISTORY (Enhanced Learning Data):
- Recent trades analyzed: ${recentTrades.length}
- Win rate: ${winRate.toFixed(1)}%
- Average P&L per trade: $${avgPnL.toFixed(2)}
- Average prediction accuracy: ${avgAccuracy.toFixed(1)}%
- Most profitable conditions: ${recentTrades.find(t => t.pnl && t.pnl > 0)?.marketConditions || '404'}
- Best performing timeframe: Based on ${recentTrades.filter(t => t.holdingTime && t.holdingTime < 30).length} short-term vs ${recentTrades.filter(t => t.holdingTime && t.holdingTime >= 30).length} longer-term trades
- Market patterns learned: ${recentTrades.map(t => t.marketConditions).filter((v, i, a) => a.indexOf(v) === i).join(', ')}

Recent successful trade patterns:
${winningTrades.slice(0, 5).map(t => 
  `- ${t.action} at $${t.entryPrice?.toFixed(2)} → $${t.exitPrice?.toFixed(2)} (${t.pnlPercent?.toFixed(1)}% profit, confidence: ${t.confidence?.toFixed(1)}%)`
).join('\n')}

Market analysis insights:
${marketData.slice(0, 10).map(m => 
  `- ${m.market_phase} phase with ${(m.volatility * 100)?.toFixed(1)}% volatility, sentiment: ${m.sentiment_score?.toFixed(1)}`
).join('\n')}`;
    }
    
    degenMode.close();
  } catch (error) {
    // DEGEN mode data not available, continue without it
    degenTradeContext = '\nDEGEN MODE: No trade history available yet - predictions based on technical analysis only.';
  }
  
  return `
Research context:
${limitedLearnings.map(l => `- ${l}`).join('\n')}

Latest Bitcoin blockchain and market data:
- Recent closes: ${closes.slice(-10).map(x => x.toFixed(2)).join(', ')}
- Recent volumes: ${volumes.slice(-10).map(x => x.toFixed(2)).join(', ')}
- Current price: $${price.toFixed(2)}
- MACD: ${macd.toFixed(4)}
- RSI: ${rsi.toFixed(2)}
- Social sentiment score: ${sentimentScore.toFixed(4)} (range -1 to 1)

${degenTradeContext}

Your task: Predict the exact Bitcoin price 5 minutes from now based on all available data, including the DEGEN mode trading history and learned patterns.

Use the DEGEN trade data to improve your prediction accuracy by learning from:
1. Which market conditions led to successful predictions
2. What confidence levels correlated with accuracy
3. How technical indicators performed in different market phases
4. Which trading patterns were most profitable

Output JSON format:
{
  "predicted_price": number,
  "confidence": 0-1,
  "reasoning": "brief explanation including insights from DEGEN trade data"
}

The prediction timestamp is: ${timestamp}
`;
}

// Compose combined prompt for trading signals
function composeTradingSignalPrompt(
  researchQuery: string,
  learnings: string[],
  closes: number[],
  volumes: number[],
  price: number,
  macd: number,
  rsi: number,
  sentimentScore: number,
  timestamp: string
) {
  const limitedLearnings = learnings.slice(0, 10);
  return `
Research context:
${limitedLearnings.map(l => `- ${l}`).join('\n')}

Latest Bitcoin blockchain and market data:
- Recent closes: ${closes.slice(-10).map(x => x.toFixed(2)).join(', ')}
- Recent volumes: ${volumes.slice(-10).map(x => x.toFixed(2)).join(', ')}
- Current price: $${price.toFixed(2)}
- MACD: ${macd.toFixed(4)}
- RSI: ${rsi.toFixed(2)}
- Social sentiment score: ${sentimentScore.toFixed(4)} (range -1 to 1)

Your task: Analyze the current market conditions and provide a trading recommendation for Bitcoin. Based on the data, determine whether to BUY, SELL, or HOLD.

Consider:
1. Price momentum and trend direction
2. Technical indicators (MACD, RSI)
3. Market sentiment
4. Risk/reward ratio for the next 5 minutes

Output your answer in JSON format with:
- signal: "BUY", "SELL", or "HOLD"
- confidence: 0-1 (confidence level)
- predicted_price: expected price in 5 minutes
- reasoning: brief explanation of your decision

The prediction timestamp is: ${timestamp}
`;
}

// Run prediction using the model, always trim prompt to context window
async function runPrediction(
  researchQuery: string,
  learnings: string[],
  price: number,
  macd: number,
  rsi: number,
  sentimentScore: number,
): Promise<{ predictedPrice: number; explanation: string }> {
  const prompt = composePredictionPrompt(researchQuery, learnings, [], [], price, macd, rsi, sentimentScore, new Date().toISOString());
  const model = getModel();
  // Always trim prompt to fit model context window (default 6500 tokens)
  const trimmedPrompt = trimPrompt(prompt, 6500);
  const response = await generateText({
    model,
    prompt: trimmedPrompt,
    temperature: 0.3,
  });
  // Parse predicted price from response text - better regex for Bitcoin prices
  const text = response.text || '';
  const trimmedText = text.trim();
  
  // Better regex to extract Bitcoin price predictions with validation
  const priceRegex = /(?:price|prediction|bitcoin|btc|usd|\$)[\s:$]*(\d{4,6}(?:\.\d{1,2})?)/i;
  const priceMatch = trimmedText.match(priceRegex);
  let predictedPrice = priceMatch?.[1] ? parseFloat(priceMatch[1]) : NaN;
  
  // Validate price is in reasonable Bitcoin range ($1,000 - $1,000,000)
  if (isNaN(predictedPrice) || predictedPrice < 1000 || predictedPrice > 1000000) {
    console.warn(`⚠️ Invalid price prediction: ${predictedPrice}, using current price`);
    predictedPrice = price;
  }
  return {
    predictedPrice: predictedPrice,
    explanation: text,
  };
}

// Fine-tune the model daily based on accumulated data
// This is a stub function; actual fine-tuning would require training infrastructure
async function fineTuneModelDaily() {
  log('Starting daily fine-tuning process...');
  // TODO: Implement actual fine-tuning logic with your model provider
}

let lastSentimentFetch: number | null = null;
let cachedSentimentScore: number | null = null;

// TokenMetrics API Rate Limiting
let tokenMetricsCallCount = 0;
let lastTokenMetricsReset = Date.now();
const TOKENMETRICS_MONTHLY_LIMIT = 4500; // Leave 500 buffer from 5000 limit
const TOKENMETRICS_DAILY_LIMIT = Math.floor(TOKENMETRICS_MONTHLY_LIMIT / 30); // ~150 per day
let lastTokenMetricsFetch: number | null = null;
let cachedTokenMetricsData: any = null;

async function fetchTokenMetricsSentiment(): Promise<{ sentiment: number; signals: any; source: string }> {
  const now = Date.now();
  const oneHour = 60 * 60 * 1000;
  const oneDay = 24 * 60 * 60 * 1000;
  const oneMonth = 30 * 24 * 60 * 60 * 1000;

  // Reset monthly counter
  if (now - lastTokenMetricsReset > oneMonth) {
    tokenMetricsCallCount = 0;
    lastTokenMetricsReset = now;
    console.log('🔄 TokenMetrics API: Monthly counter reset');
  }

  // Check rate limits
  const dailyCallsUsed = Math.floor(tokenMetricsCallCount * 30 / ((now - lastTokenMetricsReset) / oneDay + 1));
  if (dailyCallsUsed >= TOKENMETRICS_DAILY_LIMIT) {
    console.log('⚠️ TokenMetrics API: Daily limit reached, using cached data');
    return cachedTokenMetricsData || { sentiment: 0.5, signals: null, source: 'cached' };
  }

  // Use cached data if recent (1 hour for sentiment, 30 min for signals)
  if (lastTokenMetricsFetch && cachedTokenMetricsData && now - lastTokenMetricsFetch < oneHour) {
    console.log('📊 TokenMetrics: Using cached data');
    return cachedTokenMetricsData;
  }

  try {
    console.log(`🔍 TokenMetrics API: Fetching data (Call ${tokenMetricsCallCount + 1}/${TOKENMETRICS_MONTHLY_LIMIT})`);
    
    // Fetch both sentiment and signals in parallel
    const [sentimentResponse, signalsResponse] = await Promise.allSettled([
      fetch('https://api.tokenmetrics.com/v2/sentiment', {
        method: 'POST',
        headers: {
          'Authorization': 'Bearer tm-f2b9457a-fcd0-432d-8b2b-7995ad704e7d',
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          token: 'BTC',
          timeframe: '1h'
        })
      }),
      
      fetch('https://api.tokenmetrics.com/v2/trading-signals', {
        method: 'POST', 
        headers: {
          'Authorization': 'Bearer tm-f2b9457a-fcd0-432d-8b2b-7995ad704e7d',
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          token: 'BTC',
          exchange: 'binance',
          timeframe: '1h'
        })
      })
    ]);

    tokenMetricsCallCount += 2; // Count both API calls

    let sentiment = 0.5;
    let signals = null;

    // Process sentiment response
    if (sentimentResponse.status === 'fulfilled' && sentimentResponse.value.ok) {
      const sentimentData = await sentimentResponse.value.json();
      console.log('📊 TokenMetrics Sentiment:', sentimentData);
      
      // Extract sentiment score (typically 0-100, normalize to 0-1)
      if (sentimentData.sentiment_score !== undefined) {
        sentiment = sentimentData.sentiment_score / 100;
      } else if (sentimentData.data?.sentiment_score !== undefined) {
        sentiment = sentimentData.data.sentiment_score / 100;
      }
      
      console.log(`😊 TokenMetrics sentiment score: ${sentiment.toFixed(3)}`);
    } else {
      console.log('⚠️ TokenMetrics sentiment fetch failed');
    }

    // Process signals response  
    if (signalsResponse.status === 'fulfilled' && signalsResponse.value.ok) {
      const signalsData = await signalsResponse.value.json();
      signals = signalsData;
      console.log('📈 TokenMetrics Signals:', {
        signal: signals.signal || signals.data?.signal,
        strength: signals.strength || signals.data?.strength,
        price_target: signals.price_target || signals.data?.price_target
      });
    } else {
      console.log('⚠️ TokenMetrics signals fetch failed');
    }

    // Cache the results
    cachedTokenMetricsData = { sentiment, signals, source: 'tokenmetrics' };
    lastTokenMetricsFetch = now;

    return cachedTokenMetricsData;

  } catch (error) {
    console.error('❌ TokenMetrics API error:', error);
    return cachedTokenMetricsData || { sentiment: 0.5, signals: null, source: 'error' };
  }
}

async function fetchSocialSentimentScore(): Promise<number> {
  const now = Date.now();
  const oneDay = 24 * 60 * 60 * 1000;

  // If we already fetched today, return cached value
  if (lastSentimentFetch && cachedSentimentScore !== null && now - lastSentimentFetch < oneDay) {
    return cachedSentimentScore;
  }

  try {
    // Fetch from multiple sources for more comprehensive sentiment
    const [tradingVibeResult, tokenMetricsResult] = await Promise.allSettled([
      // TradingVibe API
      fetch('https://tradingvibe.io/api/v1/sentiment/coins/btc', {
        headers: {
          'Authorization': 'Bearer d397808862db4114eedf4c11fb3e9bcf'
        }
      }).then(async (response) => {
        if (!response.ok) throw new Error(`TradingVibe API error: ${response.status}`);
        const data = await response.json();
        
        // Log different sentiment scores
        console.log('📊 TradingVibe Overall sentiment:', data.sentiment);
        if (data.news_sentiment !== undefined) {
          console.log('📰 TradingVibe News sentiment:', data.news_sentiment);
        }
        if (data.social_sentiment !== undefined) {
          console.log('💬 TradingVibe Social sentiment:', data.social_sentiment);
        }
        console.log(`📄 TradingVibe: ${data.news_articles_count} news articles analyzed`);
        if (data.reddit_posts_count) {
          console.log(`🔴 TradingVibe: ${data.reddit_posts_count} Reddit posts analyzed`);
        }
        if (data.x_posts_count) {
          console.log(`🐦 TradingVibe: ${data.x_posts_count} Twitter/X posts analyzed`);
        }

        return typeof data.social_sentiment === 'number'
          ? data.social_sentiment
          : (typeof data.sentiment === 'number' ? data.sentiment : 0.5);
      }),
      
      // TokenMetrics API
      fetchTokenMetricsSentiment().then(result => result.sentiment)
    ]);

    // Combine sentiment scores with weighted average
    let combinedSentiment = 0.5;
    let sources = 0;

    if (tradingVibeResult.status === 'fulfilled') {
      combinedSentiment += tradingVibeResult.value * 0.6; // 60% weight for TradingVibe
      sources++;
      console.log(`✅ TradingVibe sentiment: ${tradingVibeResult.value.toFixed(3)}`);
    } else {
      console.log('❌ TradingVibe sentiment failed:', tradingVibeResult.reason);
    }

    if (tokenMetricsResult.status === 'fulfilled') {
      combinedSentiment += tokenMetricsResult.value * 0.4; // 40% weight for TokenMetrics
      sources++;
      console.log(`✅ TokenMetrics sentiment: ${tokenMetricsResult.value.toFixed(3)}`);
    } else {
      console.log('❌ TokenMetrics sentiment failed:', tokenMetricsResult.reason);
    }

    // If both sources available, use weighted average
    if (sources === 2) {
      // Already calculated with weights above
    } else if (sources === 1) {
      // Use whichever source worked
      combinedSentiment = tradingVibeResult.status === 'fulfilled' 
        ? tradingVibeResult.value 
        : (tokenMetricsResult.status === 'fulfilled' ? tokenMetricsResult.value : 0.5);
    } else {
      // Fallback to neutral
      combinedSentiment = 0.5;
    }

    console.log(`📊 Combined sentiment score: ${combinedSentiment.toFixed(3)} (from ${sources} sources)`);

    // Cache result
    lastSentimentFetch = now;
    cachedSentimentScore = combinedSentiment;

    return combinedSentiment;

  } catch (error) {
    console.error('❌ Error fetching sentiment:', error);
    return cachedSentimentScore || 0.5;
  }
}

// Main prediction loop with proper research reset mechanism
async function run() {
  log('Using model: ', getModel().modelId);
  console.log('Starting Bitcoin prediction bot...');

  const initialQuery = 'Predict the price of Bitcoin in the next 5 minutes using all available blockchain, market, and research data.';
  const breadth = 4;
  const depth = 2;

  // Initialize or restore state
  let lastPredictionTime = null;
  let learnings: string[] = [];
  let visitedUrls: string[] = [];
  let researchCycleActive = true;

  // Check if we have existing data to continue from
  const existingData = db.prepare(`
    SELECT * FROM bitcoin_predictions 
    ORDER BY prediction_time DESC LIMIT 1
  `).get() as any;

  if (existingData) {
    log('Found existing prediction data, continuing from last state...');
    lastPredictionTime = new Date(existingData.prediction_time);
  }

  // Research reset function
  async function resetResearchCycle() {
    log('=== RESEARCH CYCLE RESET ===');
    
    try {
      // Try firecrawl first
      log('Attempting firecrawl research...');
      const research = await deepResearch({
        query: initialQuery,
        breadth,
        depth,
      });
      
      learnings = research.learnings || [];
      visitedUrls = research.visitedUrls || [];
      
      if (learnings.length > 0) {
        log('Firecrawl research successful');
        const limitedLearnings = learnings.slice(0, 10);
        const limitedUrls = visitedUrls.slice(0, 10);
        saveResearchResults(
          initialQuery,
          false,
          breadth,
          depth,
          limitedLearnings,
          limitedUrls,
        );
        return true;
      }
    } catch (err) {
      log('Firecrawl failed, switching to blockchain/sentiment data mode...');
    }

    // If firecrawl fails, pull blockchain and sentiment data
    log('Pulling blockchain and sentiment data...');
    
    try {
      const { closes, volumes, lastPrice, source: priceSource } = await fetchBitcoinOHLCV();
      const { rsi, macd } = calculateIndicators(closes);
      const sentimentScore = await fetchSocialSentimentScore();

      // Create synthetic research data from blockchain/sentiment
      const blockchainLearnings = [
        `Current Bitcoin price: $${lastPrice.toFixed(2)} from ${priceSource}`,
        `Technical indicators: MACD=${macd.toFixed(4)}, RSI=${rsi.toFixed(2)}`,
        `Market sentiment score: ${sentimentScore.toFixed(4)}`,
        `Recent price action based on ${closes.length} data points`,
        `Data source reliability: ${priceSource}`,
        `Real-time blockchain data integration active`
      ];

      learnings = blockchainLearnings;
      visitedUrls = [`${priceSource}-api`, 'blockchain-data', 'sentiment-analysis'];
      
      saveResearchResults(
        initialQuery,
        false,
        breadth,
        depth,
        learnings,
        visitedUrls,
      );
      
      log('Blockchain/sentiment data logged to database');
      return true;
      
    } catch (dataError) {
      log('Error pulling blockchain data:', (dataError as Error).message);
      return false;
    }
  }

  // Initial research cycle
  await resetResearchCycle();

  // Start accuracy dashboard
  try {
    startAccuracyDashboard();
  } catch (e) {
    log('Could not start accuracy dashboard:', (e as Error).message);
  }

  // Initialize new components
  const signalGenerator = new TradingSignalGenerator();
  const profitabilityTracker = new ProfitabilityTracker();
  const logger = new EnhancedLogger();

  // Real-time prediction loop with 24-hour and 5-minute tracking
  while (true) {
    const now = new Date();
    const timestamp = now.toISOString();

    // Check if we need to reset research cycle (every 24 hours)
    const lastResearchTime = db.prepare(`
      SELECT created_at FROM research_queries 
      ORDER BY created_at DESC LIMIT 1
    `).get() as any;

    if (lastResearchTime) {
      const lastResearch = new Date(lastResearchTime.created_at);
      const hoursSinceLastResearch = (now.getTime() - lastResearch.getTime()) / (1000 * 60 * 60);
      
      if (hoursSinceLastResearch >= 24) {
        log('24-hour research cycle reset triggered');
        await resetResearchCycle();
      }
    }

    log('Fetching real-time Bitcoin data...');
    const { closes, volumes, lastPrice, source: priceSource } = await fetchBitcoinOHLCV();
    const { rsi, macd } = calculateIndicators(closes);
    const sentimentScore = await fetchSocialSentimentScore();

    log(`Real-time data: Price: $${lastPrice.toFixed(2)}, MACD: ${macd.toFixed(4)}, RSI: ${rsi.toFixed(2)}, Sentiment: ${sentimentScore.toFixed(4)}, Source: ${priceSource}`);

    // Get current learnings from database
    const currentLearnings = getLearningsForQuery(initialQuery);
    if (currentLearnings.length === 0) {
      log('No research data found, triggering reset...');
      await resetResearchCycle();
    }

    // Always include historical BTCUSD context in the prompt
    let historicalRows: any[] = [];
    try {
      const db2 = new Database(path.join(__dirname, '../research.db'));
      historicalRows = db2.prepare('SELECT timestamp, open, high, low, close, volume FROM kraken_ohlcv WHERE pair = ? AND timeframe = ? ORDER BY timestamp DESC LIMIT 100').all('BTCUSD', '5');
    } catch {}
    if (historicalRows.length === 0) {
      try { historicalRows = loadBTCUSDFromCSV('5', 100); } catch {}
    }
    const historicalContext = historicalRows.length
      ? '\nRecent BTCUSD 5m historical data (timestamp, open, high, low, close, volume):\n' +
        historicalRows.map(r => `${r.timestamp},${r.open},${r.high},${r.low},${r.close},${r.volume}`).join('\n')
      : '';

    const prompt = composePredictionPrompt(
      initialQuery,
      currentLearnings.length > 0 ? currentLearnings : [`Current market data: Price $${lastPrice.toFixed(2)}, MACD ${macd.toFixed(4)}, RSI ${rsi.toFixed(2)}`],
      closes,
      volumes,
      lastPrice,
      macd,
      rsi,
      sentimentScore,
      timestamp
    ) + historicalContext;
    const trimmedPrompt = trimPrompt(prompt, 9000);

    const response = await generateText({
      model: getModel(),
      prompt: trimmedPrompt,
      temperature: 0.3,
      system: systemPrompt('BTCUSD')
    });

    // Parse predicted price
    let predictedPrice = lastPrice;
    let explanation = response.text || '';
    try {
      const json = JSON.parse(explanation);
      if (typeof json.predicted_price === 'number') {
        predictedPrice = json.predicted_price;
      }
    } catch (e) {
      const match = explanation.match(/(\\d+(\\.\\d+)?)/);
      if (match && typeof match[1] === 'string') predictedPrice = parseFloat(match[1]);
    }

    // Generate trading signal
    const technicalIndicators = {
      rsi: rsi,
      macd: macd,
      volume: volumes[volumes.length - 1] || 0,
      volatility: Math.abs(predictedPrice - lastPrice) / lastPrice
    };

    const signal = await signalGenerator.generateSignal(
      predictedPrice,
      lastPrice,
      0.8, // Default confidence
      currentLearnings.join(' '),
      technicalIndicators
    );

    // Save prediction to database
    const getIdStmt = db.prepare(`SELECT id FROM research_queries WHERE query = ?`);
    const row = getIdStmt.get(initialQuery) as { id: number } | undefined;
    if (!row) {
      const insertQueryStmt = db.prepare(`
        INSERT OR IGNORE INTO research_queries (query, is_report, breadth, depth)
        VALUES (?, ?, ?, ?)
      `);
      insertQueryStmt.run(initialQuery, 0, breadth, depth);
      const newRow = getIdStmt.get(initialQuery) as { id: number };
      saveBitcoinPrediction(newRow.id, predictedPrice, macd, rsi, sentimentScore);
    } else {
      saveBitcoinPrediction(row.id, predictedPrice, macd, rsi, sentimentScore);
    }

    // Save trading signal
    signalGenerator.saveSignal(signal, lastPrice);

    // Get prediction ID for context
    const predIdRow = db.prepare('SELECT id FROM bitcoin_predictions ORDER BY id DESC LIMIT 1').get() as { id: number } | undefined;
    
    // Safety check for database result
    if (!predIdRow) {
      log('Warning: No prediction found in database after insertion');
      return; // Exit early if no prediction ID available
    }
    
    savePredictionContext(
      predIdRow.id,
      closes,
      volumes,
      macd,
      rsi,
      sentimentScore,
      trimmedPrompt,
      predictedPrice,
      null,
      null
    );

    // 5-minute prediction validation
    log(`5-minute prediction made: ${predictedPrice.toFixed(2)} at ${timestamp}`);
    log(`Trading signal: ${signal.signal} with expected profit: $${signal.expectedProfit.toFixed(2)}`);
    
    // Wait exactly 5 minutes for validation
    await new Promise(res => setTimeout(res, 5 * 60 * 1000));
    
    const { lastPrice: actualPrice } = await fetchBitcoinOHLCV();
    const error = Math.abs(actualPrice - predictedPrice);
    const percentageError = (error / actualPrice) * 100;

    // Track profitability
    const tradeResult = await profitabilityTracker.trackTrade(
      signal.signal,
      predictedPrice,
      actualPrice,
      signal.confidence,
      timestamp
    );

    // Update with actual results - Only if predIdRow exists
    if (predIdRow) {
      db.prepare(`
        UPDATE prediction_context
        SET actual_price = ?, error = ?
        WHERE prediction_id = ? AND actual_price IS NULL
        ORDER BY id DESC LIMIT 1
      `).run(actualPrice, error, predIdRow.id);
    }

    // Enhanced logging with 5-minute validation
    const validationTime = new Date();
    const validationLog = {
      predictionTime: timestamp,
      validationTime: validationTime.toISOString(),
      predictedPrice: predictedPrice.toFixed(2),
      actualPrice: actualPrice.toFixed(2),
      absoluteError: error.toFixed(2),
      percentageError: percentageError.toFixed(2),
      dataSource: priceSource,
      tradingSignal: signal.signal,
      actualProfit: tradeResult.profit.toFixed(2),
      indicators: { macd: macd.toFixed(4), rsi: rsi.toFixed(2), sentiment: sentimentScore.toFixed(4) }
    };

    log('5-minute validation:', validationLog);

    // Update CSV with enhanced tracking
    const csvLine = `${timestamp},${validationTime.toISOString()},5.0,${predictedPrice.toFixed(2)},${actualPrice.toFixed(2)},${error.toFixed(2)},${percentageError.toFixed(2)},${priceSource},${signal.signal},${tradeResult.profit.toFixed(2)},${macd.toFixed(4)},${rsi.toFixed(2)},${sentimentScore.toFixed(4)}`;
    
    try {
      await fs.appendFile('prediction_log.csv', csvLine + '\n', 'utf-8');
    } catch (e) {
      log('Error writing to CSV:', (e as Error).message);
    }

    // Generate improvement feedback
    const feedback = profitabilityTracker.generateImprovementFeedback();
    if (feedback) {
      logger.logImprovementFeedback(signal.signal, predictedPrice, actualPrice, feedback);
    }

    // Real-time accuracy tracking
    try {
      const accuracyMetrics = calculateAccuracyMetrics();
      const profitabilityMetrics = profitabilityTracker.getProfitabilityMetrics();
      log('Real-time accuracy:', accuracyMetrics);
      log('Profitability metrics:', profitabilityMetrics);
    } catch (e) {
      log('Error calculating real-time accuracy:', (e as Error).message);
    }

    // Ensure continuity even if stopped/restarted
    log('Cycle complete, continuing real-time monitoring...');
  }
}

// Optionally expose fine-tune function for scheduled execution
export { fineTuneModelDaily };

// Only run if this file is executed directly (not imported)
if (require.main === module) {
  run().catch(err => {
    console.error('Fatal error:', err);
  });
}
