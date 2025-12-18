// Trading Decision Engine - Fast trading decisions using research database
import { enhancedProvider } from './ai/enhanced-research';
import { backgroundResearchWorker } from './background-research-worker';
import { systemPrompt } from './prompt';

export interface TradingDecision {
  expected_price: any;
  action: 'BUY' | 'SELL' | 'HOLD';
  confidence: number;
  reasoning: string;
  strategy_used: string;
  entry_price?: number;
  stop_loss?: number;
  take_profit?: number;
  position_size: number;
  risk_level: number;
  expected_return: number;
  model_used: string;
  research_insights_used: number[];
  sentiment_factor: number;
  timestamp: Date;
}

export class TradingDecisionEngine {
  private lastDecisionTime = 0;
  private minDecisionInterval = 30000; // 30 seconds minimum between decisions

  constructor() {
    console.log('⚡ Trading Decision Engine initialized');
  }

  async makeDecision(currentPrice: number, marketData: any): Promise<TradingDecision> {
    const now = Date.now();
    
    // Rate limiting for decision making
    if (now - this.lastDecisionTime < this.minDecisionInterval) {
      throw new Error('Decision rate limited - please wait before next decision');
    }

    this.lastDecisionTime = now;
    
    console.log('🧠 Trading Decision Engine: Analyzing market with research data...');

    try {
      // Gather all research context
      const researchContext = await this.gatherResearchContext();
      
      // Use primary/reasoning model for fast trading decisions
      const decision = await this.generateTradingDecision(currentPrice, marketData, researchContext);
      
      console.log(`📊 Trading Decision: ${decision.action} (${(decision.confidence * 100).toFixed(1)}% confidence)`);
      
      return decision;
      
    } catch (error) {
      console.error('❌ Trading decision failed:', error);
      
      // Fallback to conservative decision
      return {
        action: 'HOLD',
        confidence: 0.3,
        reasoning: 'Decision engine error - defaulting to HOLD for safety',
        strategy_used: 'error_fallback',
        position_size: 0,
        risk_level: 1,
        expected_return: 0,
        expected_price: 0,
        model_used: 'fallback',
        research_insights_used: [],
        sentiment_factor: 0.5,
        timestamp: new Date()
      };
    }
  }

  private async gatherResearchContext() {
    console.log('📚 Gathering research context from background worker...');
    
    // Get recent research insights
    const recentInsights = backgroundResearchWorker.getRecentInsights(8);
    const highPriorityInsights = backgroundResearchWorker.getHighPriorityInsights(7, 3);
    const technicalInsights = backgroundResearchWorker.getInsightsByType('TECHNICAL', 3);
    const sentimentInsights = backgroundResearchWorker.getInsightsByType('SENTIMENT', 2);
    
    // Get sentiment data
    const currentSentiment = backgroundResearchWorker.getRecentSentiment('BTCUSD');
    
    // Get strategy recommendations
    const strategies = backgroundResearchWorker.getRecentStrategies(3);
    
    console.log(`📊 Research Context: ${recentInsights.length} insights, ${strategies.length} strategies, sentiment: ${currentSentiment?.sentiment_score || '404'}`);
    
    return {
      recentInsights,
      highPriorityInsights,
      technicalInsights,
      sentimentInsights,
      currentSentiment,
      strategies
    };
  }

  private async generateTradingDecision(currentPrice: number, marketData: any, researchContext: any): Promise<TradingDecision> {
    // Build comprehensive context from research
    const insightsText = researchContext.recentInsights
      .map((insight: any) => `${insight.research_type}: ${insight.insight} (Confidence: ${insight.confidence})`)
      .join('\n');
    
    const strategiesText = researchContext.strategies
      .map((strategy: any) => `${strategy.strategy_name}: ${strategy.description} (Risk: ${strategy.risk_level}/10)`)
      .join('\n');
    
    const sentimentText = researchContext.currentSentiment ? 
      `Sentiment Score: ${researchContext.currentSentiment.sentiment_score} | Social: ${researchContext.currentSentiment.social_sentiment} | News: ${researchContext.currentSentiment.news_sentiment}` :
      'No recent sentiment data available';

    const prompt = `
TRADING DECISION ANALYSIS

Current Bitcoin Price: $${currentPrice}
Market Data: ${JSON.stringify(marketData)}

RESEARCH INSIGHTS FROM BACKGROUND WORKER:
${insightsText}

STRATEGY RECOMMENDATIONS:
${strategiesText}

SENTIMENT ANALYSIS:
${sentimentText}

HIGH PRIORITY INSIGHTS:
${researchContext.highPriorityInsights.map((i: any) => `Priority ${i.priority}: ${i.insight}`).join('\n')}

Based on this comprehensive research data, make a trading decision. Consider:
1. Research insights and their confidence levels
2. Strategy recommendations and risk levels
3. Current sentiment indicators
4. Market volatility and trends
5. Risk management principles

Provide decision in JSON format:
{
  "action": "BUY|SELL|HOLD",
  "confidence": 0.85,
  "reasoning": "Detailed reasoning based on research data",
  "strategy_used": "Name of strategy being applied",
  "entry_price": ${currentPrice},
  "stop_loss": ${currentPrice * 0.95},
  "take_profit": ${currentPrice * 1.08},
  "position_size": 0.05,
  "risk_level": 6,
  "expected_return": 0.08,
  "sentiment_factor": 0.75
}`;

    // Use primary model for fast trading decisions
    const response = await enhancedProvider.generateWithBestAvailable({
      prompt,
      system: systemPrompt('BTCUSD'),
      temperature: 0.4,
      useConservative: false, // Use primary model for speed
      preferReasoning: true // Use reasoning for complex decisions
    });

    // Parse response
    let parsed: any;
    try {
      const jsonMatch = response.text.match(/\{[\s\S]*\}/);
      parsed = jsonMatch ? JSON.parse(jsonMatch[0]) : null;
    } catch (parseError) {
      console.warn('⚠️ Failed to parse trading decision, using conservative default');
      parsed = {
        action: 'HOLD',
        confidence: 0.4,
        reasoning: 'Failed to parse AI decision - defaulting to HOLD',
        strategy_used: 'parse_error_fallback'
      };
    }

    // Validate and create decision
    const decision: TradingDecision = {
      action: parsed.action || 'HOLD',
      confidence: Math.min(Math.max(parsed.confidence || 0.3, 0), 1),
      reasoning: parsed.reasoning || 'AI-generated trading decision',
      strategy_used: parsed.strategy_used || 'default',
      entry_price: parsed.entry_price || currentPrice,
      expected_price: parsed.expected_price || currentPrice * 1.00,
      stop_loss: parsed.stop_loss || currentPrice * 0.95,
      take_profit: parsed.take_profit || currentPrice * 1.05,
      position_size: Math.min(Math.max(parsed.position_size || 0.02, 0), 0.1), // Cap at 10%
      risk_level: Math.min(Math.max(parsed.risk_level || 5, 1), 10),
      expected_return: parsed.expected_return || 0.03,
      model_used: 'primary_reasoning',
      research_insights_used: researchContext.recentInsights.map((i: any) => i.id).filter(Boolean),
      sentiment_factor: parsed.sentiment_factor || researchContext.currentSentiment?.sentiment_score || 0.5,
      timestamp: new Date()
    };

    // Apply safety checks
    decision.confidence = this.applySafetyChecks(decision, researchContext);
    
    return decision;
  }

  private applySafetyChecks(decision: TradingDecision, researchContext: any): number {
    let adjustedConfidence = decision.confidence;
    
    // Reduce confidence if sentiment is unclear
    if (!researchContext.currentSentiment) {
      adjustedConfidence *= 0.8;
      console.log('⚠️ Reducing confidence due to missing sentiment data');
    }
    
    // Reduce confidence if few research insights
    if (researchContext.recentInsights.length < 3) {
      adjustedConfidence *= 0.7;
      console.log('⚠️ Reducing confidence due to limited research insights');
    }
    
    // Increase confidence if high-priority insights support decision
    const supportiveInsights = researchContext.highPriorityInsights.filter((insight: any) => {
      if (decision.action === 'BUY') return insight.trend === 'BULLISH';
      if (decision.action === 'SELL') return insight.trend === 'BEARISH';
      return true;
    });
    
    if (supportiveInsights.length >= 2) {
      adjustedConfidence = Math.min(adjustedConfidence * 1.1, 1.0);
      console.log('✅ Increasing confidence due to supportive high-priority insights');
    }
    
    // Cap position size based on confidence
    if (adjustedConfidence < 0.6) {
      decision.position_size = Math.min(decision.position_size, 0.02); // Max 2% if low confidence
    }
    
    return Math.max(adjustedConfidence, 0.1); // Minimum 10% confidence
  }

  // Get decision statistics
  getDecisionStats() {
    return {
      lastDecisionTime: this.lastDecisionTime,
      nextAvailableDecision: new Date(this.lastDecisionTime + this.minDecisionInterval),
      canMakeDecision: Date.now() - this.lastDecisionTime >= this.minDecisionInterval
    };
  }

  // Force decision (bypass rate limiting for emergency)
  async forceDecision(currentPrice: number, marketData: any): Promise<TradingDecision> {
    console.log('🚨 FORCE DECISION - Bypassing rate limiting');
    this.lastDecisionTime = 0; // Reset rate limiting
    return this.makeDecision(currentPrice, marketData);
  }
}

// Global instance
export const tradingDecisionEngine = new TradingDecisionEngine();
