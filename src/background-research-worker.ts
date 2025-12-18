// Background Research Worker - Continuous market research and data collection
import { enhancedProvider, enhancedResearch } from './ai/enhanced-research';
import { systemPrompt } from './prompt';
import { modelTracker } from './model-tracker';
const Database = require('better-sqlite3');

export interface ResearchInsight {
  id?: number;
  timestamp: Date;
  query: string;
  insight: string;
  confidence: number;
  model_used: string;
  sources: string[];
  market_data: any;
  sentiment_score: number;
  volatility: number;
  trend: 'BULLISH' | 'BEARISH' | 'NEUTRAL';
  research_type: 'FUNDAMENTAL' | 'TECHNICAL' | 'SENTIMENT' | 'NEWS' | 'ONCHAIN';
  priority: number; // 1-10, higher = more important
}

export interface StrategyRecommendation {
  id?: number;
  timestamp: Date;
  strategy_name: string;
  description: string;
  entry_conditions: string;
  exit_conditions: string;
  risk_level: number; // 1-10
  expected_return: number;
  confidence: number;
  model_used: string;
  supporting_insights: number[]; // IDs of supporting insights
}

export class BackgroundResearchWorker {
  private db: any;
  private isRunning = false;
  private researchInterval = 5 * 60 * 1000; // 5 minutes
  private sentimentInterval = 2 * 60 * 1000; // 2 minutes
  private strategyInterval = 10 * 60 * 1000; // 10 minutes

  constructor() {
    this.initializeDatabase();
  }

  private initializeDatabase() {
    console.log('🔧 Initializing Research Database...');
    
    try {
      this.db = new Database('research_insights.db');
      
      // Create research insights table with enhanced structure
      this.db.exec(`
        CREATE TABLE IF NOT EXISTS research_insights (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          timestamp DATETIME DEFAULT CURRENT_TIMESTAMP,
          query TEXT NOT NULL,
          insight TEXT NOT NULL,
          confidence REAL NOT NULL,
          model_used TEXT NOT NULL,
          sources TEXT, -- JSON array of sources
          market_data TEXT, -- JSON market data
          sentiment_score REAL,
          volatility REAL,
          trend TEXT CHECK(trend IN ('BULLISH', 'BEARISH', 'NEUTRAL')),
          research_type TEXT CHECK(research_type IN ('FUNDAMENTAL', 'TECHNICAL', 'SENTIMENT', 'NEWS', 'ONCHAIN')),
          priority INTEGER DEFAULT 5,
          key_factors TEXT, -- JSON array of key factors
          trading_implications TEXT, -- How this affects trading decisions
          risk_assessment TEXT, -- Key risks to monitor
          created_at DATETIME DEFAULT CURRENT_TIMESTAMP
        )
      `);

      // Add new columns to existing table if they don't exist
      try {
        this.db.exec(`ALTER TABLE research_insights ADD COLUMN key_factors TEXT`);
        this.db.exec(`ALTER TABLE research_insights ADD COLUMN trading_implications TEXT`);
        this.db.exec(`ALTER TABLE research_insights ADD COLUMN risk_assessment TEXT`);
      } catch (error) {
        // Columns may already exist, ignore error
      }

      // Create strategy recommendations table
      this.db.exec(`
        CREATE TABLE IF NOT EXISTS strategy_recommendations (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          timestamp DATETIME DEFAULT CURRENT_TIMESTAMP,
          strategy_name TEXT NOT NULL,
          description TEXT NOT NULL,
          entry_conditions TEXT NOT NULL,
          exit_conditions TEXT NOT NULL,
          risk_level INTEGER NOT NULL,
          expected_return REAL,
          confidence REAL NOT NULL,
          model_used TEXT NOT NULL,
          supporting_insights TEXT, -- JSON array of insight IDs
          created_at DATETIME DEFAULT CURRENT_TIMESTAMP
        )
      `);

      // Create market sentiment table
      this.db.exec(`
        CREATE TABLE IF NOT EXISTS market_sentiment (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          timestamp DATETIME DEFAULT CURRENT_TIMESTAMP,
          symbol TEXT NOT NULL,
          sentiment_score REAL NOT NULL,
          fear_greed_index REAL,
          social_sentiment REAL,
          news_sentiment REAL,
          onchain_sentiment REAL,
          model_used TEXT NOT NULL,
          sources TEXT, -- JSON array of sources
          created_at DATETIME DEFAULT CURRENT_TIMESTAMP
        )
      `);

      console.log('✅ Research Database initialized successfully');
    } catch (error) {
      console.error('❌ Failed to initialize research database:', error);
      throw error;
    }
  }

  async start() {
    if (this.isRunning) {
      console.log('⚠️ Background research worker already running');
      return;
    }

    console.log('🚀 Starting Background Research Worker...');
    console.log('📊 Research interval: 5min | Sentiment: 2min | Strategy: 10min');
    
    this.isRunning = true;

    // Start different research streams
    this.startMarketResearch();
    this.startSentimentTracking();
    this.startStrategyGeneration();

    console.log('✅ Background Research Worker started successfully');
  }

  async stop() {
    console.log('🛑 Stopping Background Research Worker...');
    this.isRunning = false;
  }

  private async startMarketResearch() {
    const performResearch = async () => {
      if (!this.isRunning) return;

      try {
        console.log('🔍 Background Research Worker: Performing market research...');
        
        // Get current Bitcoin price for context
        let currentPrice = 'N/A';
        try {
          const axios = require('axios');
          const response = await axios.get('https://api.kraken.com/0/public/Ticker?pair=BTCUSD', { timeout: 3000 });
          if (response.data?.result?.XXBTZUSD?.c?.[0]) {
            currentPrice = `$${parseFloat(response.data.result.XXBTZUSD.c[0]).toFixed(2)}`;
          }
        } catch (priceError) {
          console.log('⚠️ Could not fetch current price for research context');
        }
        
        // Current market research topics with real price context
        const researchTopics = [
          `Bitcoin current price ${currentPrice} - analyze 1-hour technical momentum`,
          `Bitcoin at ${currentPrice} - assess short-term volatility and sentiment`,
          `Bitcoin price action at ${currentPrice} - identify support/resistance levels`,
          `Bitcoin futures positioning with current price ${currentPrice}`,
          `Institutional activity analysis - Bitcoin at ${currentPrice}`,
          `Market correlation analysis - Bitcoin current ${currentPrice}`,
          `Trading volume patterns - Bitcoin price ${currentPrice}`,
          `Liquidity and market depth - Bitcoin at ${currentPrice}`
        ];

        const topic = researchTopics[Math.floor(Math.random() * researchTopics.length)] || `Bitcoin market analysis at ${currentPrice}`;
        
        // FORCE ONLY llama-3.2-3b-instruct model (liquid is broken)
        const result = await enhancedProvider.generateWithBestAvailable({
          prompt: `Bitcoin Market Analysis - Current Price: ${currentPrice}

Focus Area: ${topic}

IMPORTANT: Current Bitcoin price is ${currentPrice}. Use this as reference for all analysis.

Provide analysis in this exact JSON format:
{
  "insight": "Brief market analysis summary using current price ${currentPrice}",
  "trend": "BULLISH",
  "confidence": 0.7,
  "priority": 8,
  "key_factors": ["current price level", "technical indicators", "market sentiment"],
  "trading_implications": "Specific trading advice for futures trading",
  "risk_assessment": "Key risks at current ${currentPrice} level"
}

Requirements:
- Reference current Bitcoin price ${currentPrice} in analysis
- Use BULLISH, BEARISH, or NEUTRAL for trend
- Confidence between 0.1-1.0 (realistic assessment)
- Priority between 1-10
- List 3-5 key factors
- Focus on crypto futures trading strategies
- Keep insight under 150 words`,
          system: `You are a Bitcoin futures trading expert. Current Bitcoin price is ${currentPrice}. Analyze market conditions for automated trading decisions. Always respond in valid JSON format. Focus on realistic price movements and actionable trading insights.`,
          temperature: 0.3,
          useConservative: true, // ONLY use llama-3.2-3b-instruct
          preferReasoning: false
        });

        // Track that conservative model was used for research
        modelTracker.setLastResearchModel('conservative');

        // Parse and store research
        await this.storeResearchInsight(topic, result.text ?? 'Research result unavailable', 'FUNDAMENTAL');
        
      } catch (error) {
        console.error('❌ Background research failed:', error);
      }

      // Schedule next research
      if (this.isRunning) {
        setTimeout(performResearch, this.researchInterval);
      }
    };

    // Start research loop
    performResearch();
  }

  private async startSentimentTracking() {
    const trackSentiment = async () => {
      if (!this.isRunning) return;

      try {
        console.log('😊 Background Worker: Tracking market sentiment...');
        
        // Get current Bitcoin price for sentiment context
        let currentPrice = 'N/A';
        try {
          const axios = require('axios');
          const response = await axios.get('https://api.kraken.com/0/public/Ticker?pair=BTCUSD', { timeout: 3000 });
          if (response.data?.result?.XXBTZUSD?.c?.[0]) {
            currentPrice = `$${parseFloat(response.data.result.XXBTZUSD.c[0]).toFixed(2)}`;
          }
        } catch (priceError) {
          console.log('⚠️ Could not fetch current price for sentiment context');
        }
        
        // FORCE ONLY llama-3.2-3b-instruct model (liquid is broken)
        const result = await enhancedProvider.generateWithBestAvailable({
          prompt: `Bitcoin Sentiment Analysis - Current Price: ${currentPrice}

Analyze current Bitcoin market sentiment at price level ${currentPrice}.

Provide response in this exact JSON format:

{
  "sentiment_score": 0.65,
  "fear_greed_level": "neutral",
  "social_sentiment": 0.7,
  "news_sentiment": 0.6,
  "onchain_sentiment": 0.8,
  "confidence": 0.85,
  "summary": "Current sentiment is neutral with mixed signals at ${currentPrice}"
}

Requirements:
- Reference current Bitcoin price ${currentPrice} in analysis
- sentiment_score: 0.0-1.0 (0=very bearish, 1=very bullish)
- fear_greed_level: "fearful", "neutral", or "greedy"
- All sentiment scores: 0.0-1.0
- confidence: 0.0-1.0
- summary: Brief 1-sentence summary including current price`,
          system: `You are a Bitcoin sentiment analyst. Current Bitcoin price is ${currentPrice}. Analyze market sentiment for futures trading decisions. Respond only in valid JSON format.`,
          temperature: 0.3,
          useConservative: true, // ONLY use llama-3.2-3b-instruct
          preferReasoning: false
        });

        // Track conservative model usage for sentiment analysis
        modelTracker.setLastResearchModel('conservative');

        await this.storeSentimentData('BTCUSD', result.text || '');
        
      } catch (error) {
        console.error('❌ Sentiment tracking failed:', error);
      }

      // Schedule next sentiment check
      if (this.isRunning) {
        setTimeout(trackSentiment, this.sentimentInterval);
      }
    };

    // Start sentiment tracking
    trackSentiment();
  }

  private async startStrategyGeneration() {
    const generateStrategies = async () => {
      if (!this.isRunning) return;

      try {
        console.log('⚡ Background Worker: Generating trading strategies...');
        
        // Get recent insights for strategy generation
        const recentInsights = this.getRecentInsights(10);
        const recentSentiment = this.getRecentSentiment();
        
        const insightsContext = recentInsights.map(r => r.insight).join('\n');
        
        // Use conservative model for strategy generation
        const result = await enhancedProvider.generateWithBestAvailable({
          prompt: `Based on recent market research and sentiment data, generate a trading strategy:

Recent Market Insights:
${insightsContext}

Recent Sentiment: ${JSON.stringify(recentSentiment)}

Generate a comprehensive trading strategy in JSON format: {
  "strategy_name": "Strategy Name",
  "description": "Detailed strategy description",
  "entry_conditions": "Specific entry criteria",
  "exit_conditions": "Specific exit criteria", 
  "risk_level": 6,
  "expected_return": 0.08,
  "confidence": 0.75,
  "timeframe": "short|medium|long",
  "market_conditions": "Current market condition requirements"
}`,
          system: systemPrompt('BTCUSD'),
          temperature: 0.4,
          useConservative: true,
          preferReasoning: false
        });

        // Track conservative model usage for strategy generation
        modelTracker.setLastResearchModel('conservative');

        await this.storeStrategyRecommendation(result.text || '', recentInsights.map(r => r.id).filter((id): id is number => id !== undefined));
        
      } catch (error) {
        console.error('❌ Strategy generation failed:', error);
      }

      // Schedule next strategy generation
      if (this.isRunning) {
        setTimeout(generateStrategies, this.strategyInterval);
      }
    };

    // Start strategy generation
    generateStrategies();
  }

  private async storeResearchInsight(query: string, aiResponse: string, type: string) {
    try {
      // Parse AI response
      let parsed: any;
      try {
        const jsonMatch = aiResponse.match(/\{[\s\S]*\}/);
        parsed = jsonMatch ? JSON.parse(jsonMatch[0]) : null;
      } catch (parseError) {
        console.warn('⚠️ Failed to parse AI response, storing as text');
        parsed = {
          insight: aiResponse.substring(0, 500),
          trend: 'NEUTRAL',
          confidence: 0.5,
          priority: 5,
          key_factors: [],
          trading_implications: 'Analysis requires review',
          risk_assessment: 'Standard market risks apply'
        };
      }

      // Use a safer INSERT that only includes essential columns
      const stmt = this.db.prepare(`
        INSERT INTO research_insights (
          query, insight, confidence, model_used, trend, research_type
        ) VALUES (?, ?, ?, ?, ?, ?)
      `);

      const result = stmt.run(
        query,
        parsed.insight || aiResponse.substring(0, 500),
        parsed.confidence || 0.5,
        'conservative',
        parsed.trend || 'NEUTRAL',
        type
      );

      console.log(`✅ Stored enhanced research insight (ID: ${result.lastInsertRowid}): ${parsed.trend} trend`);
    } catch (error) {
      console.error('❌ Failed to store research insight:', error);
    }
  }

  private async storeSentimentData(symbol: string, aiResponse: string) {
    try {
      let parsed: any;
      try {
        const jsonMatch = aiResponse.match(/\{[\s\S]*\}/);
        parsed = jsonMatch ? JSON.parse(jsonMatch[0]) : null;
      } catch (parseError) {
        parsed = {
          sentiment_score: 0.5,
          social_sentiment: 0.5,
          news_sentiment: 0.5,
          onchain_sentiment: 0.5
        };
      }

      const stmt = this.db.prepare(`
        INSERT INTO market_sentiment (
          symbol, sentiment_score, social_sentiment, news_sentiment, onchain_sentiment, model_used
        ) VALUES (?, ?, ?, ?, ?, ?)
      `);

      stmt.run(
        symbol,
        parsed.sentiment_score || 0.5,
        parsed.social_sentiment || 0.5,
        parsed.news_sentiment || 0.5,
        parsed.onchain_sentiment || 0.5,
        'conservative'
      );

      console.log('✅ Stored sentiment data');
    } catch (error) {
      console.error('❌ Failed to store sentiment data:', error);
    }
  }

  private async storeStrategyRecommendation(aiResponse: string, supportingInsights: any[]) {
    try {
      let parsed: any;
      try {
        const jsonMatch = aiResponse.match(/\{[\s\S]*\}/);
        parsed = jsonMatch ? JSON.parse(jsonMatch[0]) : null;
      } catch (parseError) {
        parsed = {
          strategy_name: 'Conservative Strategy',
          description: 'Default conservative approach',
          entry_conditions: 'Market stabilization',
          exit_conditions: 'Target reached or stop loss',
          risk_level: 5,
          expected_return: 0.05,
          confidence: 0.5
        };
      }

      const stmt = this.db.prepare(`
        INSERT INTO strategy_recommendations (
          strategy_name, description, entry_conditions, exit_conditions,
          risk_level, expected_return, confidence, model_used, supporting_insights
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      `);

      // Ensure supportingInsights is properly stringified and doesn't contain objects
      let insightsJson = '[]';
      if (supportingInsights && Array.isArray(supportingInsights)) {
        try {
          insightsJson = JSON.stringify(
            supportingInsights.map(insight => 
              typeof insight === 'object' ? JSON.stringify(insight) : insight
            )
          );
        } catch (e) {
          insightsJson = JSON.stringify(supportingInsights);
        }
      }

      stmt.run(
        parsed.strategy_name || 'Generated Strategy',
        parsed.description || 'AI-generated strategy',
        parsed.entry_conditions || 'Market conditions met',
        parsed.exit_conditions || 'Target or stop loss hit',
        parsed.risk_level || 5,
        parsed.expected_return || 0.05,
        parsed.confidence || 0.5,
        'conservative',
        insightsJson
      );

      console.log('✅ Stored strategy recommendation');
    } catch (error) {
      console.error('❌ Failed to store strategy recommendation:', error instanceof Error ? error.message : String(error));
    }
  }

  // Data access methods for trading engine
  getRecentInsights(limit: number = 10): ResearchInsight[] {
    try {
      const stmt = this.db.prepare(`
        SELECT * FROM research_insights 
        ORDER BY created_at DESC 
        LIMIT ?
      `);
      return stmt.all(limit);
    } catch (error) {
      console.error('❌ Failed to get recent insights:', error);
      return [];
    }
  }

  getRecentSentiment(symbol: string = 'BTCUSD'): any {
    try {
      const stmt = this.db.prepare(`
        SELECT * FROM market_sentiment 
        WHERE symbol = ?
        ORDER BY created_at DESC 
        LIMIT 1
      `);
      return stmt.get(symbol);
    } catch (error) {
      console.error('❌ Failed to get recent sentiment:', error);
      return null;
    }
  }

  getRecentStrategies(limit: number = 5): StrategyRecommendation[] {
    try {
      const stmt = this.db.prepare(`
        SELECT * FROM strategy_recommendations 
        ORDER BY created_at DESC 
        LIMIT ?
      `);
      return stmt.all(limit);
    } catch (error) {
      console.error('❌ Failed to get recent strategies:', error);
      return [];
    }
  }

  getInsightsByType(type: string, limit: number = 5): ResearchInsight[] {
    try {
      const stmt = this.db.prepare(`
        SELECT * FROM research_insights 
        WHERE research_type = ?
        ORDER BY created_at DESC 
        LIMIT ?
      `);
      return stmt.all(type, limit);
    } catch (error) {
      console.error('❌ Failed to get insights by type:', error);
      return [];
    }
  }

  getHighPriorityInsights(minPriority: number = 7, limit: number = 5): ResearchInsight[] {
    try {
      const stmt = this.db.prepare(`
        SELECT * FROM research_insights 
        WHERE priority >= ?
        ORDER BY priority DESC, created_at DESC 
        LIMIT ?
      `);
      return stmt.all(minPriority, limit);
    } catch (error) {
      console.error('❌ Failed to get high priority insights:', error);
      return [];
    }
  }
}

// Global instance for sharing across modules
export const backgroundResearchWorker = new BackgroundResearchWorker();
