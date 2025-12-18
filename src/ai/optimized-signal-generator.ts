// Optimized Signal Generator - Reduces restrictive conditions for DEGEN mode
// Ensures more trading opportunities while maintaining reasonable risk management

export interface OptimizedSignalConfig {
  aggressionLevel: number; // 0-100
  minConfidenceScore: number; // Minimum confidence to trade
  priceMovementThreshold: number; // Minimum price movement to consider
  volumeConfirmation: boolean; // Require volume confirmation
  multiTimeframeConfirmation: boolean; // Require multiple timeframe signals
  technicalOverride: boolean; // Allow technical analysis to override low AI confidence
  degenModeActive: boolean; // Ultra-aggressive mode
}

export interface MarketSignal {
  action: 'BUY' | 'SELL' | 'HOLD';
  confidence: number;
  reasoning: string;
  expectedProfit: number;
  riskScore: number;
  signalStrength: number; // 0-100
  sources: string[]; // Which analysis methods contributed
  overrides: string[]; // Any overrides applied
}

export interface TechnicalAnalysis {
  rsi: number;
  macd: number;
  bollingerPosition: number; // 0-1, position within Bollinger Bands
  volumeRatio: number; // Current volume vs average
  momentum: number; // Price momentum
  trend: 'BULLISH' | 'BEARISH' | 'NEUTRAL';
  strength: number; // 0-100
}

export class OptimizedSignalGenerator {
  private config: OptimizedSignalConfig;
  
  constructor(config: OptimizedSignalConfig) {
    this.config = config;
    console.log('🎯 Optimized Signal Generator initialized for DEGEN mode');
  }

  // Main signal generation with optimized thresholds
  generateOptimizedSignal(
    aiPrediction: any,
    technicalAnalysis: TechnicalAnalysis,
    marketData: any
  ): MarketSignal {
    
    console.log('🔥 Generating optimized signal with reduced restrictions...');
    
    let signal: MarketSignal = {
      action: 'HOLD',
      confidence: 0,
      reasoning: '',
      expectedProfit: 0,
      riskScore: 50,
      signalStrength: 0,
      sources: [],
      overrides: []
    };

    // Step 1: Analyze AI prediction with optimized thresholds
    const aiSignal = this.analyzeAIPrediction(aiPrediction, marketData);
    
    // Step 2: Analyze technical indicators with DEGEN-optimized logic
    const techSignal = this.analyzeTechnicalIndicators(technicalAnalysis);
    
    // Step 3: Combine signals with intelligent weighting
    signal = this.combineSignals(aiSignal, techSignal, signal);
    
    // Step 4: Apply DEGEN mode optimizations
    if (this.config.degenModeActive) {
      signal = this.applyDegenOptimizations(signal, aiPrediction, technicalAnalysis);
    }
    
    // Step 5: Final validation and confidence adjustment
    signal = this.finalizeSignal(signal);
    
    console.log(`🎯 Optimized signal: ${signal.action} (${signal.confidence}% confidence, ${signal.signalStrength} strength)`);
    console.log(`📊 Sources: ${signal.sources.join(', ')}`);
    if (signal.overrides.length > 0) {
      console.log(`🔄 Overrides: ${signal.overrides.join(', ')}`);
    }
    
    return signal;
  }

  // Analyze AI prediction with optimized thresholds
  private analyzeAIPrediction(aiPrediction: any, marketData: any): Partial<MarketSignal> {
    if (!aiPrediction || !aiPrediction.prediction) {
      return {
        action: 'HOLD',
        confidence: 0,
        reasoning: 'No AI prediction available',
        sources: []
      };
    }

    const currentPrice = marketData.price || marketData.currentPrice;
    const priceDiff = aiPrediction.prediction - currentPrice;
    const percentChange = (priceDiff / currentPrice) * 100;
    
    // 🚀 OPTIMIZED: Much lower price movement threshold for DEGEN mode
    const minMovement = this.config.degenModeActive ? 0.001 : 0.005; // 0.1% vs 0.5%
    
    let action: 'BUY' | 'SELL' | 'HOLD' = 'HOLD';
    let confidence = (aiPrediction.confidence || 0.5) * 100;
    let reasoning = 'AI prediction: ';
    
    // 🎯 CRITICAL FIX: Use explicit signal field if available, otherwise use price prediction
    if (aiPrediction.signal) {
      const explicitSignal = aiPrediction.signal.toString().toUpperCase();
      if (explicitSignal === 'BUY' || explicitSignal === 'LONG') {
        action = 'BUY';
        reasoning += `explicit ${explicitSignal} signal`;
      } else if (explicitSignal === 'SELL' || explicitSignal === 'SHORT') {
        action = 'SELL';
        reasoning += `explicit ${explicitSignal} signal`;
      } else if (Math.abs(percentChange) > minMovement) {
        action = percentChange > 0 ? 'BUY' : 'SELL';
        reasoning += `${Math.abs(percentChange).toFixed(3)}% expected move (no explicit signal)`;
      } else {
        reasoning += `${explicitSignal} signal but movement too small (${Math.abs(percentChange).toFixed(3)}%)`;
      }
    } else if (Math.abs(percentChange) > minMovement) {
      // 🔄 INVERSION TEST: Reverse signal to test if AI predictions are backwards
      action = percentChange > 0 ? 'SELL' : 'BUY';  // INVERTED: If AI says up, we SHORT. If down, we LONG.
      reasoning += `${Math.abs(percentChange).toFixed(3)}% expected move - INVERTED (price-based)`;
      
      // Boost confidence for larger moves
      if (Math.abs(percentChange) > 0.01) confidence += 10; // >1% move
      if (Math.abs(percentChange) > 0.02) confidence += 15; // >2% move
    } else {
      reasoning += `movement too small (${Math.abs(percentChange).toFixed(3)}% < ${minMovement}%)`;
    }

    console.log(`🔍 AI Signal Analysis: signal=${aiPrediction.signal}, prediction=${aiPrediction.prediction}, current=${currentPrice}, action=${action}`);

    return {
      action,
      confidence,
      reasoning,
      expectedProfit: Math.abs(percentChange),
      sources: ['AI_PREDICTION']
    };
  }

  // Analyze technical indicators with DEGEN-optimized logic
  private analyzeTechnicalIndicators(tech: TechnicalAnalysis): Partial<MarketSignal> {
    let signalStrength = 0;
    let confidence = 30; // Base technical confidence
    let reasoning = 'Technical analysis: ';
    const sources = ['TECHNICAL'];
    
    // RSI Analysis - More aggressive thresholds for DEGEN mode
    const rsiBuyThreshold = this.config.degenModeActive ? 40 : 30;  // More aggressive
    const rsiSellThreshold = this.config.degenModeActive ? 60 : 70; // More aggressive
    
    if (tech.rsi < rsiBuyThreshold) {
      signalStrength += this.config.degenModeActive ? 3 : 2;
      confidence += 15;
      reasoning += `RSI oversold (${tech.rsi.toFixed(1)}), `;
    } else if (tech.rsi > rsiSellThreshold) {
      signalStrength -= this.config.degenModeActive ? 3 : 2;
      confidence += 15;
      reasoning += `RSI overbought (${tech.rsi.toFixed(1)}), `;
    }

    // MACD Analysis - More sensitive for DEGEN mode
    const macdThreshold = this.config.degenModeActive ? 0 : 10;
    
    if (tech.macd > macdThreshold) {
      signalStrength += 2;
      confidence += 12;
      reasoning += `MACD bullish (${tech.macd.toFixed(2)}), `;
    } else if (tech.macd < -macdThreshold) {
      signalStrength -= 2;
      confidence += 12;
      reasoning += `MACD bearish (${tech.macd.toFixed(2)}), `;
    }

    // Bollinger Bands Analysis - More aggressive positioning
    if (tech.bollingerPosition < 0.2) {
      signalStrength += this.config.degenModeActive ? 4 : 3;
      confidence += 20;
      reasoning += `near lower BB (${(tech.bollingerPosition * 100).toFixed(1)}%), `;
    } else if (tech.bollingerPosition > 0.8) {
      signalStrength -= this.config.degenModeActive ? 4 : 3;
      confidence += 20;
      reasoning += `near upper BB (${(tech.bollingerPosition * 100).toFixed(1)}%), `;
    }

    // Volume Confirmation - Relaxed for DEGEN mode
    if (tech.volumeRatio > 1.2) {
      signalStrength += 1;
      confidence += 8;
      reasoning += `high volume (${tech.volumeRatio.toFixed(1)}x), `;
    }

    // Momentum Analysis - More sensitive
    const momentumThreshold = this.config.degenModeActive ? 0.002 : 0.005; // 0.2% vs 0.5%
    
    if (Math.abs(tech.momentum) > momentumThreshold) {
      const momentumDirection = tech.momentum > 0 ? 1 : -1;
      signalStrength += momentumDirection * 2;
      confidence += 10;
      reasoning += `momentum ${momentumDirection > 0 ? 'up' : 'down'} (${(tech.momentum * 100).toFixed(2)}%), `;
    }

    // Determine action based on signal strength
    let action: 'BUY' | 'SELL' | 'HOLD' = 'HOLD';
    const strengthThreshold = this.config.degenModeActive ? 2 : 4; // Lower threshold for DEGEN
    
    if (signalStrength >= strengthThreshold) {
      action = 'BUY';
    } else if (signalStrength <= -strengthThreshold) {
      action = 'SELL';
    }

    return {
      action,
      confidence: Math.min(85, confidence),
      reasoning: reasoning.trim(),
      signalStrength: Math.abs(signalStrength),
      sources
    };
  }

  // Combine AI and technical signals intelligently
  private combineSignals(
    aiSignal: Partial<MarketSignal>,
    techSignal: Partial<MarketSignal>,
    baseSignal: MarketSignal
  ): MarketSignal {
    
    // Weight signals based on availability and strength
    const aiWeight = aiSignal.confidence ? 0.6 : 0;
    const techWeight = techSignal.confidence ? 0.4 : 0;
    const totalWeight = aiWeight + techWeight;
    
    if (totalWeight === 0) {
      return {
        ...baseSignal,
        action: 'HOLD',
        confidence: 0,
        reasoning: 'No valid signals available',
        sources: ['NONE']
      };
    }

    // Combine confidences
    const combinedConfidence = (
      (aiSignal.confidence || 0) * aiWeight + 
      (techSignal.confidence || 0) * techWeight
    ) / totalWeight;

    // Determine action - both signals must agree for high confidence, or use stronger signal
    let finalAction: 'BUY' | 'SELL' | 'HOLD' = 'HOLD';
    let reasoning = '';
    const sources: string[] = [];
    
    if (aiSignal.action === techSignal.action && aiSignal.action !== 'HOLD') {
      // Both signals agree
      finalAction = aiSignal.action || 'HOLD';
      reasoning = `Confirmed ${finalAction}: ${aiSignal.reasoning || ''} + ${techSignal.reasoning || ''}`;
      sources.push(...(aiSignal.sources || []), ...(techSignal.sources || []));
    } else if (aiSignal.confidence && (aiSignal.confidence || 0) > (techSignal.confidence || 0)) {
      // AI signal is stronger
      finalAction = aiSignal.action || 'HOLD';
      reasoning = `AI dominant: ${aiSignal.reasoning || ''}`;
      sources.push(...(aiSignal.sources || []));
    } else if (techSignal.confidence && (techSignal.confidence || 0) > (aiSignal.confidence || 0)) {
      // Technical signal is stronger
      finalAction = techSignal.action || 'HOLD';
      reasoning = `Technical dominant: ${techSignal.reasoning || ''}`;
      sources.push(...(techSignal.sources || []));
    } else {
      // Conflicting or weak signals
      finalAction = 'HOLD';
      reasoning = `Conflicting signals: AI=${aiSignal.action}, Tech=${techSignal.action}`;
      sources.push('CONFLICT');
    }

    return {
      ...baseSignal,
      action: finalAction,
      confidence: combinedConfidence,
      reasoning,
      expectedProfit: Math.max(aiSignal.expectedProfit || 0, techSignal.expectedProfit || 0),
      signalStrength: (aiSignal.signalStrength || 0) + (techSignal.signalStrength || 0),
      sources
    };
  }

  // Apply DEGEN mode optimizations
  private applyDegenOptimizations(
    signal: MarketSignal,
    aiPrediction: any,
    technicalAnalysis: TechnicalAnalysis
  ): MarketSignal {
    
    const overrides: string[] = [];
    let optimizedSignal = { ...signal };

    // 🚀 DEGEN OPTIMIZATION 1: Lower confidence requirements
    const originalMinConfidence = this.config.minConfidenceScore;
    const degenMinConfidence = Math.max(5, originalMinConfidence * 0.6); // 40% reduction
    
    if (signal.confidence < originalMinConfidence && signal.confidence >= degenMinConfidence) {
      optimizedSignal.confidence = degenMinConfidence + 5; // Boost to meet threshold
      overrides.push(`DEGEN_CONFIDENCE_BOOST(${originalMinConfidence}%->${degenMinConfidence}%)`);
    }

    // 🚀 DEGEN OPTIMIZATION 2: Technical override for low AI confidence
    if (this.config.technicalOverride && signal.action === 'HOLD' && signal.sources.includes('TECHNICAL')) {
      const techStrength = technicalAnalysis.strength || 0;
      
      if (techStrength > 60) { // Strong technical signal
        optimizedSignal.action = technicalAnalysis.trend === 'BULLISH' ? 'BUY' : 
                                 technicalAnalysis.trend === 'BEARISH' ? 'SELL' : 'HOLD';
        optimizedSignal.confidence = Math.max(optimizedSignal.confidence, 35);
        overrides.push('TECHNICAL_OVERRIDE');
      }
    }

    // 🚀 DEGEN OPTIMIZATION 3: Micro-movement trading
    if (signal.action === 'HOLD' && aiPrediction && aiPrediction.prediction) {
      const currentPrice = aiPrediction.currentPrice || 119200;
      const microChange = Math.abs((aiPrediction.prediction - currentPrice) / currentPrice);
      
      if (microChange > 0.0005 && microChange < 0.002) { // 0.05% - 0.2% moves
        optimizedSignal.action = aiPrediction.prediction > currentPrice ? 'BUY' : 'SELL';
        optimizedSignal.confidence = 25; // Low confidence for micro moves
        optimizedSignal.expectedProfit = microChange;
        overrides.push(`MICRO_MOVEMENT(${(microChange * 100).toFixed(3)}%)`);
      }
    }

    // 🚀 DEGEN OPTIMIZATION 4: Momentum continuation
    if (signal.action === 'HOLD' && Math.abs(technicalAnalysis.momentum) > 0.001) {
      optimizedSignal.action = technicalAnalysis.momentum > 0 ? 'BUY' : 'SELL';
      optimizedSignal.confidence = Math.max(optimizedSignal.confidence, 20);
      optimizedSignal.expectedProfit = Math.abs(technicalAnalysis.momentum);
      overrides.push('MOMENTUM_CONTINUATION');
    }

    // 🚀 DEGEN OPTIMIZATION 5: Volatility breakout detection
    if (technicalAnalysis.bollingerPosition < 0.05 || technicalAnalysis.bollingerPosition > 0.95) {
      optimizedSignal.action = technicalAnalysis.bollingerPosition < 0.05 ? 'BUY' : 'SELL';
      optimizedSignal.confidence = Math.max(optimizedSignal.confidence, 40);
      overrides.push('VOLATILITY_BREAKOUT');
    }

    // Apply overrides to signal
    optimizedSignal.overrides = overrides;
    
    if (overrides.length > 0) {
      optimizedSignal.reasoning += ` [DEGEN: ${overrides.join(', ')}]`;
      console.log(`🔥 DEGEN optimizations applied: ${overrides.join(', ')}`);
    }

    return optimizedSignal;
  }

  // Final signal validation and confidence adjustment
  private finalizeSignal(signal: MarketSignal): MarketSignal {
    let finalSignal = { ...signal };

    // Ensure confidence is within reasonable bounds
    finalSignal.confidence = Math.max(5, Math.min(95, finalSignal.confidence));

    // Adjust risk score based on confidence and signal strength
    finalSignal.riskScore = Math.max(10, Math.min(90, 
      60 - (finalSignal.confidence - 50) - (finalSignal.signalStrength * 2)
    ));

    // Ensure expected profit is reasonable
    if (finalSignal.expectedProfit > 0.1) { // Cap at 10%
      finalSignal.expectedProfit = 0.1;
    }

    // Add final validation
    if (finalSignal.action !== 'HOLD' && finalSignal.confidence < 5) {
      finalSignal.action = 'HOLD';
      finalSignal.reasoning += ' [FINAL_VALIDATION: Confidence too low]';
    }

    return finalSignal;
  }

  // Update configuration
  updateConfig(newConfig: Partial<OptimizedSignalConfig>): void {
    this.config = { ...this.config, ...newConfig };
    console.log('🔧 Signal generator configuration updated');
  }

  // Get current configuration
  getConfig(): OptimizedSignalConfig {
    return { ...this.config };
  }

  // Get optimization statistics
  getOptimizationStats(): {
    totalOptimizations: number;
    confidenceBoosts: number;
    technicalOverrides: number;
    microMovements: number;
    momentumContinuations: number;
    volatilityBreakouts: number;
  } {
    // This would track statistics in a real implementation
    return {
      totalOptimizations: 0,
      confidenceBoosts: 0,
      technicalOverrides: 0,
      microMovements: 0,
      momentumContinuations: 0,
      volatilityBreakouts: 0
    };
  }
}

// Helper function to create DEGEN-optimized configuration
export function createDegenSignalConfig(aggressionLevel: number = 85): OptimizedSignalConfig {
  return {
    aggressionLevel,
    minConfidenceScore: Math.max(5, 50 - (aggressionLevel - 50) * 0.8), // Dynamic based on aggression
    priceMovementThreshold: 0.001, // 0.1% minimum movement
    volumeConfirmation: false, // Don't require volume confirmation in DEGEN mode
    multiTimeframeConfirmation: false, // Don't require multiple timeframes
    technicalOverride: true, // Allow technical analysis to override AI
    degenModeActive: true // Enable all DEGEN optimizations
  };
}

// Global instance for DEGEN mode
export const degenSignalGenerator = new OptimizedSignalGenerator(createDegenSignalConfig(90));
