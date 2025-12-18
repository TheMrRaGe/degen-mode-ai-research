// src/trading-signals.ts
const Database = require('better-sqlite3');
import { generateText } from 'ai';
import { getModel } from './ai/providers';
import { systemPrompt } from './prompt';

export interface TradingSignal {
  signal: 'BUY' | 'SELL' | 'HOLD';
  predictedPrice: number;
  confidence: number;
  expectedProfit: number;
  reasoning: string;
  timestamp: string;
  riskLevel: 'LOW' | 'MEDIUM' | 'HIGH';
}

export class TradingSignalGenerator {
  private db: any;

  constructor() {
    this.db = new Database('research.db');
  }

  async generateSignal(
    predictedPrice: number,
    currentPrice: number,
    confidence: number,
    researchContext: string,
    technicalIndicators: {
      rsi: number;
      macd: number;
      volume: number;
      volatility: number;
    }
  ): Promise<TradingSignal> {
    // Use the same trading signal prompt format as research system
    const prompt = `
Research context:
${researchContext}

Latest Bitcoin blockchain and market data:
- Current price: $${currentPrice.toFixed(2)}
- Predicted price (5min): $${predictedPrice.toFixed(2)}
- Price change: ${((predictedPrice - currentPrice) / currentPrice * 100).toFixed(2)}%
- Confidence: ${(confidence * 100).toFixed(1)}%
- MACD: ${technicalIndicators.macd.toFixed(4)}
- RSI: ${technicalIndicators.rsi.toFixed(2)}
- Volume trend: ${technicalIndicators.volume > 0 ? 'Increasing' : 'Decreasing'}
- Volatility: ${(technicalIndicators.volatility * 100).toFixed(2)}%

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

The prediction timestamp is: ${new Date().toISOString()}
    `;

    try {
      console.log('🤖 Calling LLM for signal generation with research system prompt...');
      
      const response = await Promise.race([
        generateText({
          model: getModel(),
          system: systemPrompt('BTCUSD'), // Use same system prompt as research
          prompt,
          temperature: 0.3, // Same temperature as research
        }),
        new Promise((_, reject) => 
          setTimeout(() => reject(new Error('LLM timeout after 5 minutes')), 300000)
        )
      ]) as any;

      console.log('✅ LLM Response received:', response.text?.substring(0, 200) + '...');
      
      // Parse response using same logic as research system
      let result: any;
      try {
        const jsonMatch = response.text.match(/\{[\s\S]*\}/);
        if (jsonMatch) {
          result = JSON.parse(jsonMatch[0]);
        } else {
          throw new Error('No JSON found in response');
        }
      } catch (parseError) {
        console.warn('⚠️ Failed to parse AI response, using intelligent fallback prediction');
        
        
        // 🎯 BALANCED SIGNAL GENERATION - NO BIAS TOWARDS BUY OR SELL
        const priceChange = (predictedPrice - currentPrice) / currentPrice;
        const priceDiffPct = priceChange * 100;
        
        let signal: 'BUY' | 'SELL' | 'HOLD' = 'HOLD';
        let expectedProfit = 0;
        let riskLevel: 'LOW' | 'MEDIUM' | 'HIGH' = 'MEDIUM';
        
        // Enhanced logic with balanced thresholds for futures trading (LONG/SHORT)
        const rsiOverbought = technicalIndicators.rsi > 70;
        const rsiOversold = technicalIndicators.rsi < 30;
        const macdBullish = technicalIndicators.macd > 0;
        const strongConfidence = confidence > 0.7; // High confidence threshold
        
        // BALANCED THRESHOLDS - Equal treatment for LONG and SHORT signals
        const significantMoveThreshold = 0.3; // 0.3% minimum price movement
        
        if (Math.abs(priceDiffPct) > significantMoveThreshold && strongConfidence) {
          if (priceDiffPct > 0 && !rsiOverbought) {
            signal = 'BUY'; // LONG position
            expectedProfit = Math.abs(priceChange) * currentPrice * 0.6;
            riskLevel = macdBullish ? 'LOW' : 'MEDIUM';
          } else if (priceDiffPct < 0 && !rsiOversold) {
            signal = 'SELL'; // SHORT position  
            expectedProfit = Math.abs(priceChange) * currentPrice * 0.6;
            riskLevel = !macdBullish ? 'LOW' : 'MEDIUM';
          }
        }
        
        console.log(`⚖️ BALANCED SIGNAL: ${signal} - Price change: ${priceDiffPct.toFixed(2)}%, RSI: ${technicalIndicators.rsi.toFixed(1)}, MACD: ${technicalIndicators.macd.toFixed(3)}`);
        
        result = {
          signal,
          predicted_price: predictedPrice,
          confidence: confidence * 0.95, // Slightly reduce confidence for fallback
          expected_profit: expectedProfit,
          reasoning: `Balanced fallback: ${signal} based on ${priceDiffPct.toFixed(2)}% price change, ${(confidence * 100).toFixed(1)}% confidence, RSI: ${technicalIndicators.rsi.toFixed(1)}, MACD: ${technicalIndicators.macd.toFixed(2)}`,
          risk_level: riskLevel
        };
      }

      // Enforce signal rules in code - RELAXED VALIDATION FOR TRADING BOT
      // The LLM is already trained to generate appropriate signals, don't override it too much
      const priceDiffPct = ((predictedPrice - currentPrice) / currentPrice) * 100;
      console.log(`🔍 Signal validation: ${result.signal}, price change: ${priceDiffPct.toFixed(2)}%, confidence: ${(result.confidence * 100).toFixed(1)}%`);
      
      // RELAXED: Only force to HOLD if confidence is VERY low (< 0.5) - trust the LLM otherwise
      if (result.confidence < 0.5) {
        console.log(`⚠️ Signal confidence too low (${(result.confidence * 100).toFixed(1)}% < 50%), forcing to HOLD`);
        result.signal = 'HOLD';
        result.expected_profit = 0;
        result.reasoning = 'Signal forced to HOLD due to insufficient confidence.';
      } else {
        console.log(`✅ Signal validation passed - keeping ${result.signal}`);
      }

      // Validate signal
      if (!['BUY', 'SELL', 'HOLD'].includes(result.signal)) {
        result.signal = 'HOLD';
        result.expected_profit = 0;
        result.reasoning = 'Invalid signal from LLM, forced to HOLD.';
      }

      // Ensure expected profit is calculated for non-HOLD signals
      if (result.signal !== 'HOLD' && (!result.expected_profit || result.expected_profit === 0)) {
        result.expected_profit = Math.abs(predictedPrice - currentPrice);
      }
      
      // Ensure expected profit is calculated for non-HOLD signals
      if (result.signal !== 'HOLD' && (!result.expected_profit || result.expected_profit === 0)) {
        const priceChange = Math.abs(predictedPrice - currentPrice);
        result.expected_profit = priceChange;
      }
      
      return {
        signal: result.signal,
        predictedPrice: result.predicted_price || predictedPrice,
        confidence: result.confidence || 0.8,
        expectedProfit: result.expected_profit || (result.signal === 'HOLD' ? 0 : Math.abs(predictedPrice - currentPrice)),
        reasoning: result.reasoning || 'Generated by LLM',
        riskLevel: result.risk_level || 'MEDIUM',
        timestamp: new Date().toISOString(),
      };
    } catch (e) {
      console.error('🚨 LLM signal generation failed, using enhanced fallback:', e);
      
      // 🎯 ENHANCED BALANCED FALLBACK - Equal opportunity for LONG/SHORT
      const priceChange = (predictedPrice - currentPrice) / currentPrice;
      const priceChangePercent = Math.abs(priceChange * 100);
      
      let signal: 'BUY' | 'SELL' | 'HOLD' = 'HOLD';
      let expectedProfit = 0;
      let riskLevel: 'LOW' | 'MEDIUM' | 'HIGH' = 'MEDIUM';
      
      // Balanced thresholds for both directions - MORE SELECTIVE FOR SCALPING
      const moveThreshold = 1.0; // 1.0% minimum movement for aggressive scalping
      
      if (Math.abs(priceChange * 100) > moveThreshold) {
        if (priceChange > 0) {
          signal = 'BUY'; // LONG futures position
          expectedProfit = Math.abs(priceChange) * currentPrice * 1.5; // Higher profit targeting
          console.log('📈 FALLBACK: Generating LONG signal for futures scalping');
        } else {
          signal = 'SELL'; // SHORT futures position  
          expectedProfit = Math.abs(priceChange) * currentPrice * 1.5; // Higher profit targeting
          console.log('📉 FALLBACK: Generating SHORT signal for futures scalping');
        }
      } else {
        // For small movements, remain neutral - MORE SELECTIVE
        signal = 'HOLD';
        expectedProfit = 0;
        console.log('⏸️ FALLBACK: Holding - waiting for larger movement (need >1.0%)');
      }
      
      // Determine risk level based on confidence and volatility
      const rsi = technicalIndicators.rsi;
      const volatility = technicalIndicators.volatility;
      
      if (volatility > 0.02 || Math.abs(rsi - 50) > 25) {
        riskLevel = 'HIGH';
      } else if (volatility > 0.01 || Math.abs(rsi - 50) > 15) {
        riskLevel = 'MEDIUM';
      } else {
        riskLevel = 'LOW';
      }
      
      return {
        signal,
        predictedPrice,
        confidence: Math.min(confidence, 0.9), // Cap at 90% for fallback
        expectedProfit,
        reasoning: `Fallback signal: ${signal} based on predicted price change of ${(priceChange * 100).toFixed(2)}%. LLM error: ${(e as Error).message}`,
        riskLevel,
        timestamp: new Date().toISOString(),
      };
    }
  }

  saveSignal(signal: TradingSignal, currentPrice: number) {
    const insertStmt = this.db.prepare(`
      INSERT INTO trading_signals (
        prediction_time, current_price, predicted_price, signal, confidence, 
        expected_profit, reasoning, risk_level
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `);

    insertStmt.run(
      signal.timestamp,
      currentPrice,
      signal.predictedPrice,
      signal.signal,
      signal.confidence,
      signal.expectedProfit,
      signal.reasoning,
      signal.riskLevel
    );
  }
}
