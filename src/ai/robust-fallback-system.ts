// Robust Fallback System - Ensures AI predictions never return null
// This system provides multiple layers of fallbacks for continuous trading

import { RSI, MACD, BollingerBands } from 'technicalindicators';

export interface FallbackPrediction {
  prediction: number;
  confidence: number;
  signal: 'BUY' | 'SELL' | 'HOLD';
  reasoning: string;
  fallbackLevel: number; // 1 = primary AI, 2 = technical, 3 = basic, 4 = emergency
  source: string;
}

export interface MarketContext {
  currentPrice: number;
  priceHistory: number[];
  volume?: number;
  rsi?: number;
  macd?: number;
  sentiment?: number;
  volatility?: number;
}

export class RobustFallbackSystem {
  private lastValidPrediction: FallbackPrediction | null = null;
  private emergencyPriceBuffer: number[] = [];
  
  constructor() {
    console.log('🛡️ Robust Fallback System initialized - Zero-failure prediction guarantee');
  }

  // Main entry point - guarantees a valid prediction
  async generateRobustPrediction(
    aiPredictionResult: any,
    marketContext: MarketContext,
    aiError?: Error
  ): Promise<FallbackPrediction> {
    
    // Level 1: Use AI prediction if valid
    if (this.isValidAIPrediction(aiPredictionResult)) {
      const prediction = this.processAIPrediction(aiPredictionResult, marketContext);
      this.lastValidPrediction = prediction;
      return prediction;
    }

    console.warn('⚠️ AI prediction invalid, activating fallback system...');
    
    // Level 2: Advanced Technical Analysis Fallback
    try {
      const technicalPrediction = this.generateAdvancedTechnicalPrediction(marketContext);
      if (technicalPrediction) {
        console.log('✅ Using advanced technical analysis fallback');
        this.lastValidPrediction = technicalPrediction;
        return technicalPrediction;
      }
    } catch (error) {
      console.warn('⚠️ Advanced technical analysis failed:', error);
    }

    // Level 3: Basic Technical Fallback
    try {
      const basicPrediction = this.generateBasicTechnicalPrediction(marketContext);
      if (basicPrediction) {
        console.log('✅ Using basic technical analysis fallback');
        this.lastValidPrediction = basicPrediction;
        return basicPrediction;
      }
    } catch (error) {
      console.warn('⚠️ Basic technical analysis failed:', error);
    }

    // Level 4: Emergency Prediction (Never fails)
    const emergencyPrediction = this.generateEmergencyPrediction(marketContext);
    console.log('🚨 Using emergency prediction fallback');
    this.lastValidPrediction = emergencyPrediction;
    return emergencyPrediction;
  }

  // Validate AI prediction result
  private isValidAIPrediction(result: any): boolean {
    if (!result) return false;
    
    // Check for required fields
    if (typeof result.prediction !== 'number' || isNaN(result.prediction)) return false;
    if (typeof result.confidence !== 'number' || isNaN(result.confidence)) return false;
    if (result.prediction <= 0 || result.prediction > 1000000) return false; // Reasonable BTC price range
    if (result.confidence < 0 || result.confidence > 1) return false;
    
    return true;
  }

  // Process valid AI prediction
  private processAIPrediction(result: any, context: MarketContext): FallbackPrediction {
    const priceChange = (result.prediction - context.currentPrice) / context.currentPrice;
    
    let signal: 'BUY' | 'SELL' | 'HOLD' = 'HOLD';
    if (priceChange > 0.002) signal = 'BUY';      // >0.2% up
    else if (priceChange < -0.002) signal = 'SELL'; // >0.2% down
    
    return {
      prediction: result.prediction,
      confidence: Math.min(95, result.confidence * 100), // Convert to percentage, cap at 95%
      signal,
      reasoning: result.reasoning || 'AI prediction with market analysis',
      fallbackLevel: 1,
      source: 'AI_PRIMARY'
    };
  }

  // Advanced technical analysis with multiple indicators
  private generateAdvancedTechnicalPrediction(context: MarketContext): FallbackPrediction | null {
    if (!context.priceHistory || context.priceHistory.length < 20) {
      return null; // Need sufficient data
    }

    try {
      const prices = context.priceHistory;
      const currentPrice = context.currentPrice;
      
      // Calculate technical indicators
      const rsi = RSI.calculate({ values: prices, period: 14 });
      const macd = MACD.calculate({
        values: prices,
        fastPeriod: 12,
        slowPeriod: 26,
        signalPeriod: 9,
        SimpleMAOscillator: false,
        SimpleMASignal: false,
      });
      
      const bb = BollingerBands.calculate({
        values: prices,
        period: 20,
        stdDev: 2
      });

      const currentRSI = rsi[rsi.length - 1] || 50;
      const currentMACD = macd[macd.length - 1];
      const currentBB = bb[bb.length - 1];

      // Multi-indicator signal generation
      let signalStrength = 0;
      let confidence = 40; // Base confidence for technical analysis
      let reasoning = 'Advanced technical analysis: ';

      // RSI Analysis
      if (currentRSI < 25) {
        signalStrength += 3;
        confidence += 20;
        reasoning += 'RSI severely oversold (bullish), ';
      } else if (currentRSI < 35) {
        signalStrength += 2;
        confidence += 15;
        reasoning += 'RSI oversold (bullish), ';
      } else if (currentRSI > 75) {
        signalStrength -= 3;
        confidence += 20;
        reasoning += 'RSI severely overbought (bearish), ';
      } else if (currentRSI > 65) {
        signalStrength -= 2;
        confidence += 15;
        reasoning += 'RSI overbought (bearish), ';
      }

      // MACD Analysis
      if (currentMACD && currentMACD.MACD !== undefined && currentMACD.signal !== undefined) {
        if (currentMACD.MACD > currentMACD.signal) {
          if (currentMACD.histogram !== undefined && currentMACD.histogram > 0) {
            signalStrength += 2;
            confidence += 15;
            reasoning += 'MACD bullish crossover, ';
          } else {
            signalStrength += 1;
            confidence += 10;
            reasoning += 'MACD bullish, ';
          }
        } else if (currentMACD.MACD < currentMACD.signal) {
          if (currentMACD.histogram !== undefined && currentMACD.histogram < 0) {
            signalStrength -= 2;
            confidence += 15;
            reasoning += 'MACD bearish crossover, ';
          } else {
            signalStrength -= 1;
            confidence += 10;
            reasoning += 'MACD bearish, ';
          }
        }
      }

      // Bollinger Bands Analysis
      if (currentBB) {
        const bbPosition = (currentPrice - currentBB.lower) / (currentBB.upper - currentBB.lower);
        
        if (bbPosition < 0.1) {
          signalStrength += 2;
          confidence += 15;
          reasoning += 'Price near lower Bollinger Band (bullish), ';
        } else if (bbPosition > 0.9) {
          signalStrength -= 2;
          confidence += 15;
          reasoning += 'Price near upper Bollinger Band (bearish), ';
        }
      }

      // Determine signal and prediction
      let signal: 'BUY' | 'SELL' | 'HOLD' = 'HOLD';
      let predictedChange = 0;

      if (signalStrength >= 3) {
        signal = 'BUY';
        predictedChange = Math.min(0.03, signalStrength * 0.005); // Up to 3% up
      } else if (signalStrength <= -3) {
        signal = 'SELL';
        predictedChange = Math.max(-0.03, signalStrength * 0.005); // Up to 3% down
      } else if (signalStrength >= 1) {
        signal = 'BUY';
        predictedChange = signalStrength * 0.003; // Smaller moves for weaker signals
      } else if (signalStrength <= -1) {
        signal = 'SELL';
        predictedChange = signalStrength * 0.003;
      }

      const prediction = currentPrice * (1 + predictedChange);
      confidence = Math.min(85, Math.max(25, confidence)); // Reasonable range

      return {
        prediction,
        confidence,
        signal,
        reasoning: reasoning.trim(),
        fallbackLevel: 2,
        source: 'TECHNICAL_ADVANCED'
      };

    } catch (error) {
      console.error('❌ Advanced technical analysis error:', error);
      return null;
    }
  }

  // Basic technical prediction using simple indicators
  private generateBasicTechnicalPrediction(context: MarketContext): FallbackPrediction | null {
    try {
      const currentPrice = context.currentPrice;
      let predictedChange = 0;
      let confidence = 30;
      let reasoning = 'Basic technical analysis: ';
      let signal: 'BUY' | 'SELL' | 'HOLD' = 'HOLD';

      // Use provided indicators if available
      if (context.rsi !== undefined) {
        if (context.rsi < 30) {
          predictedChange += 0.015;
          confidence += 15;
          signal = 'BUY';
          reasoning += 'RSI oversold, ';
        } else if (context.rsi > 70) {
          predictedChange -= 0.015;
          confidence += 15;
          signal = 'SELL';
          reasoning += 'RSI overbought, ';
        }
      }

      if (context.macd !== undefined) {
        if (context.macd > 0) {
          predictedChange += 0.01;
          confidence += 10;
          if (signal === 'HOLD') signal = 'BUY';
          reasoning += 'MACD positive, ';
        } else {
          predictedChange -= 0.01;
          confidence += 10;
          if (signal === 'HOLD') signal = 'SELL';
          reasoning += 'MACD negative, ';
        }
      }

      if (context.sentiment !== undefined) {
        if (context.sentiment > 0.3) {
          predictedChange += 0.005;
          confidence += 5;
          reasoning += 'positive sentiment, ';
        } else if (context.sentiment < -0.3) {
          predictedChange -= 0.005;
          confidence += 5;
          reasoning += 'negative sentiment, ';
        }
      }

      // Price momentum from history
      if (context.priceHistory && context.priceHistory.length >= 5) {
        const recentPrices = context.priceHistory.slice(-5);
        const momentum = (recentPrices[recentPrices.length - 1]! - recentPrices[0]!) / recentPrices[0]!;
        
        if (Math.abs(momentum) > 0.01) { // >1% momentum
          predictedChange += momentum * 0.3; // 30% continuation
          confidence += 8;
          reasoning += `momentum continuation (${(momentum * 100).toFixed(1)}%), `;
        }
      }

      // Ensure minimum signal strength
      if (Math.abs(predictedChange) < 0.002) {
        // Add small random walk for DEGEN mode
        predictedChange = (Math.random() - 0.5) * 0.004; // ±0.2%
        signal = predictedChange > 0 ? 'BUY' : 'SELL';
        reasoning += 'minimal technical signal with random walk';
      }

      const prediction = currentPrice * (1 + predictedChange);
      confidence = Math.max(25, Math.min(75, confidence));

      return {
        prediction,
        confidence,
        signal,
        reasoning: reasoning.trim(),
        fallbackLevel: 3,
        source: 'TECHNICAL_BASIC'
      };

    } catch (error) {
      console.error('❌ Basic technical analysis error:', error);
      return null;
    }
  }

  // Emergency prediction - never fails, always returns something tradeable
  private generateEmergencyPrediction(context: MarketContext): FallbackPrediction {
    const currentPrice = context.currentPrice;
    
    // Store price for emergency buffer
    this.emergencyPriceBuffer.push(currentPrice);
    if (this.emergencyPriceBuffer.length > 10) {
      this.emergencyPriceBuffer = this.emergencyPriceBuffer.slice(-10);
    }

    // Use last valid prediction if available and recent
    if (this.lastValidPrediction && this.lastValidPrediction.fallbackLevel <= 3) {
      const timeSinceLastPrediction = Date.now() - (this.lastValidPrediction as any).timestamp || 0;
      if (timeSinceLastPrediction < 300000) { // 5 minutes
        console.log('🔄 Using recent valid prediction as emergency fallback');
        return {
          ...this.lastValidPrediction,
          fallbackLevel: 4,
          source: 'EMERGENCY_CACHED',
          reasoning: 'Emergency: Using recent valid prediction'
        };
      }
    }

    // Generate emergency prediction using simple logic
    let predictedChange = 0;
    let signal: 'BUY' | 'SELL' | 'HOLD' = 'HOLD';
    let reasoning = 'Emergency prediction: ';

    // Use price buffer for trend detection
    if (this.emergencyPriceBuffer.length >= 3) {
      const recent = this.emergencyPriceBuffer.slice(-3);
      const trend = (recent[recent.length - 1]! - recent[0]!) / recent[0]!;
      
      if (trend > 0.005) { // >0.5% up trend
        predictedChange = 0.01; // 1% continuation
        signal = 'BUY';
        reasoning += 'upward trend continuation';
      } else if (trend < -0.005) { // >0.5% down trend
        predictedChange = -0.01; // 1% continuation
        signal = 'SELL';
        reasoning += 'downward trend continuation';
      } else {
        // Sideways - use time-based pseudo-random
        const hour = new Date().getHours();
        const minute = new Date().getMinutes();
        const timeBasedDirection = (hour + minute) % 2 === 0 ? 1 : -1;
        
        predictedChange = timeBasedDirection * 0.005; // ±0.5%
        signal = timeBasedDirection > 0 ? 'BUY' : 'SELL';
        reasoning += 'sideways market with time-based direction';
      }
    } else {
      // Absolute emergency - use current time for deterministic randomness
      const now = new Date();
      const timeBasedDirection = (now.getMinutes() + now.getSeconds()) % 2 === 0 ? 1 : -1;
      
      predictedChange = timeBasedDirection * 0.008; // ±0.8%
      signal = timeBasedDirection > 0 ? 'BUY' : 'SELL';
      reasoning += 'absolute emergency with time-based signal';
    }

    const prediction = currentPrice * (1 + predictedChange);

    return {
      prediction,
      confidence: 20, // Low confidence for emergency
      signal,
      reasoning,
      fallbackLevel: 4,
      source: 'EMERGENCY_GENERATED'
    };
  }

  // Get system status for monitoring
  getSystemStatus(): {
    hasLastValidPrediction: boolean;
    emergencyBufferSize: number;
    lastPredictionLevel: number;
    lastPredictionSource: string;
  } {
    return {
      hasLastValidPrediction: this.lastValidPrediction !== null,
      emergencyBufferSize: this.emergencyPriceBuffer.length,
      lastPredictionLevel: this.lastValidPrediction?.fallbackLevel || 0,
      lastPredictionSource: this.lastValidPrediction?.source || 'NONE'
    };
  }

  // Reset system state
  reset(): void {
    this.lastValidPrediction = null;
    this.emergencyPriceBuffer = [];
    console.log('🔄 Robust fallback system reset');
  }
}

// Global instance
export const robustFallbackSystem = new RobustFallbackSystem();
