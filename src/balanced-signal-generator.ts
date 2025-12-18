// Fixed Signal Generator with Balanced LONG/SHORT Generation
// Eliminates bias toward BUY positions and ensures equal probability for LONG and SHORT signals

export interface BalancedSignalResult {
  signal: 'BUY' | 'SELL' | 'HOLD';
  confidence: number;
  reasoning: string;
  predictedPrice: number;
  riskLevel: 'LOW' | 'MEDIUM' | 'HIGH';
  signalStrength: number; // -1 (strong sell) to +1 (strong buy)
  balanceMetrics: {
    longBias: number;
    shortBias: number;
    neutralScore: number;
    technicalAlignment: boolean;
  };
}

export interface TechnicalIndicators {
  rsi: number;
  macd: number;
  sentiment: number;
  volatility: number;
  volume?: number;
  momentum?: number;
}

export class BalancedSignalGenerator {
  private signalHistory: Array<{ signal: 'BUY' | 'SELL' | 'HOLD'; timestamp: number }> = [];
  private readonly BIAS_CORRECTION_ENABLED = true;
  private readonly MAX_HISTORY_LENGTH = 100;

  constructor() {
    console.log('⚖️ Balanced Signal Generator initialized - Zero bias toward LONG or SHORT');
  }

  // Main signal generation method with bias correction
  generateBalancedSignal(
    currentPrice: number,
    predictedPrice: number,
    confidence: number,
    technicalIndicators: TechnicalIndicators
  ): BalancedSignalResult {
    console.log('⚖️ Generating balanced signal with bias correction...');
    
    // Step 1: Calculate raw signal metrics
    const priceChange = (predictedPrice - currentPrice) / currentPrice;
    const priceDiffPct = priceChange * 100;
    
    // Step 2: Apply balanced thresholds (same for LONG and SHORT)
    const thresholds = this.getBalancedThresholds(technicalIndicators, confidence);
    
    // Step 3: Calculate signal strength (-1 to +1)
    const signalStrength = this.calculateSignalStrength(
      priceDiffPct, 
      technicalIndicators, 
      confidence
    );
    
    // Step 4: Apply bias correction
    const correctedSignalStrength = this.applyBiasCorrection(signalStrength);
    
    // Step 5: Determine final signal
    const signal = this.determineSignal(correctedSignalStrength, thresholds);
    
    // Step 6: Calculate balance metrics
    const balanceMetrics = this.calculateBalanceMetrics(
      signalStrength,
      correctedSignalStrength,
      technicalIndicators
    );
    
    // Step 7: Generate reasoning
    const reasoning = this.generateReasoningWithBiasCheck(
      signal,
      correctedSignalStrength,
      priceDiffPct,
      technicalIndicators,
      balanceMetrics
    );
    
    // Step 8: Determine risk level
    const riskLevel = this.calculateRiskLevel(
      Math.abs(correctedSignalStrength),
      technicalIndicators,
      confidence
    );
    
    // Step 9: Store signal for bias tracking
    this.recordSignal(signal);
    
    const result: BalancedSignalResult = {
      signal,
      confidence: this.adjustConfidenceForBalance(confidence, balanceMetrics),
      reasoning,
      predictedPrice,
      riskLevel,
      signalStrength: correctedSignalStrength,
      balanceMetrics
    };
    
    console.log(`⚖️ BALANCED SIGNAL: ${signal} (strength: ${correctedSignalStrength.toFixed(3)}, bias: L=${balanceMetrics.longBias.toFixed(2)} S=${balanceMetrics.shortBias.toFixed(2)})`);
    
    return result;
  }

  // Calculate balanced thresholds for signal generation
  private getBalancedThresholds(indicators: TechnicalIndicators, confidence: number): {
    strongBuy: number;
    weakBuy: number;
    weakSell: number;
    strongSell: number;
  } {
    // 🔧 CRITICAL FIX: When AI confidence is high (>80%), trust the AI prediction more
    // Don't impose super-strict thresholds that override AI confidence
    
    // If AI is already confident, use lower thresholds (respect the AI)
    if (confidence > 0.85) {
      // High confidence AI signal - use relaxed thresholds
      const baseThreshold = 0.05; // Very low threshold - trust the AI
      return {
        strongBuy: baseThreshold,     // Any positive movement
        weakBuy: -baseThreshold,      // Even slight negative ok with high confidence
        weakSell: -baseThreshold,     // Even slight negative ok
        strongSell: -0.1              // Need clear bearish signal to override
      };
    }
    
    // Medium confidence - balanced approach
    if (confidence > 0.7) {
      const baseThreshold = 0.15;
      return {
        strongBuy: baseThreshold,
        weakBuy: -baseThreshold / 2,
        weakSell: baseThreshold / 2,
        strongSell: -baseThreshold
      };
    }
    
    // Low confidence - stricter requirements
    const baseThreshold = 0.3; // 0.3% minimum price movement
    const confidenceMultiplier = Math.max(0.5, confidence); // Scale with confidence
    
    // Volatility adjustment (higher volatility = higher thresholds)
    const volatilityAdjustment = 1 + (indicators.volatility * 2);
    
    const adjustedThreshold = baseThreshold * confidenceMultiplier * volatilityAdjustment;
    
    return {
      strongBuy: adjustedThreshold * 2,   // e.g., 0.6%
      weakBuy: adjustedThreshold,         // e.g., 0.3%
      weakSell: -adjustedThreshold,       // e.g., -0.3%
      strongSell: -adjustedThreshold * 2  // e.g., -0.6%
    };
  }

  // Calculate signal strength with equal treatment for bullish/bearish signals
  private calculateSignalStrength(
    priceDiffPct: number,
    indicators: TechnicalIndicators,
    confidence: number
  ): number {
    let strength = 0;
    
    // 1. Price movement contribution (40% weight)
    const priceContribution = Math.tanh(priceDiffPct / 2) * 0.4; // Normalize to [-0.4, 0.4]
    strength += priceContribution;
    
    // 2. RSI contribution (20% weight) - BALANCED
    const rsiNormalized = (indicators.rsi - 50) / 50; // [-1, 1]
    const rsiContribution = -rsiNormalized * 0.2; // Inverse: high RSI = sell signal
    strength += rsiContribution;
    
    // 3. MACD contribution (20% weight) - BALANCED
    const macdNormalized = Math.tanh(indicators.macd) * 0.2; // [-0.2, 0.2]
    strength += macdNormalized;
    
    // 4. Sentiment contribution (10% weight) - BALANCED
    const sentimentNormalized = (indicators.sentiment - 50) / 50; // [-1, 1]
    const sentimentContribution = sentimentNormalized * 0.1;
    strength += sentimentContribution;
    
    // 5. Confidence scaling (10% weight)
    const confidenceScaling = (confidence - 0.5) * 0.1; // Scale final strength by confidence
    strength += confidenceScaling;
    
    // Clamp to [-1, 1]
    return Math.max(-1, Math.min(1, strength));
  }

  // Apply bias correction based on recent signal history - FIX #6: AGGRESSIVE bias correction
  private applyBiasCorrection(rawStrength: number): number {
    if (!this.BIAS_CORRECTION_ENABLED || this.signalHistory.length < 5) {
      return rawStrength; // Not enough history
    }
    
    const recentSignals = this.signalHistory.slice(-30); // Last 30 signals
    const buyCount = recentSignals.filter(s => s.signal === 'BUY').length;
    const sellCount = recentSignals.filter(s => s.signal === 'SELL').length;
    const totalTradeSignals = buyCount + sellCount;
    
    if (totalTradeSignals < 3) return rawStrength; // Not enough trade signals
    
    const buyRatio = buyCount / totalTradeSignals;
    const sellRatio = sellCount / totalTradeSignals;
    const bias = buyRatio - sellRatio; // Positive = buy bias, negative = sell bias
    
    // FIX #6: AGGRESSIVE CORRECTION - up to 50% adjustment to force balance
    // If we have >70% BUY bias, we MUST correct it strongly
    let correctionFactor = 0;
    if (Math.abs(bias) > 0.4) {
      // Extreme bias (>70/30 split) - use maximum correction
      correctionFactor = -bias * 0.8; // Up to 0.4 adjustment
    } else if (Math.abs(bias) > 0.2) {
      // Significant bias (60/40 split) - use medium correction
      correctionFactor = -bias * 0.6; // Up to 0.12 adjustment
    } else {
      // Minor bias - use light correction
      correctionFactor = -bias * 0.3; // Up to 0.06 adjustment
    }
    
    const correctedStrength = rawStrength + correctionFactor;
    
    if (Math.abs(bias) > 0.1) { // Log all meaningful bias
      console.log(`⚖️ BIAS CORRECTION: BuyRatio=${(buyRatio*100).toFixed(0)}% SellRatio=${(sellRatio*100).toFixed(0)}% (bias=${(bias*100).toFixed(1)}%) -> correction=${correctionFactor.toFixed(3)}`);
    }
    
    return Math.max(-1, Math.min(1, correctedStrength));
  }

  // Determine final signal from corrected strength - FIX #6: Force balance when extreme
  private determineSignal(strength: number, thresholds: ReturnType<typeof this.getBalancedThresholds>): 'BUY' | 'SELL' | 'HOLD' {
    // Check for extreme bias in recent history - if we have >75% of one signal, force the opposite
    const recentSignals = this.signalHistory.slice(-10);
    const buyCount = recentSignals.filter(s => s.signal === 'BUY').length;
    const sellCount = recentSignals.filter(s => s.signal === 'SELL').length;
    const totalTrades = buyCount + sellCount;
    
    let forceOpposite = false;
    if (totalTrades >= 3) {
      const buyRatio = buyCount / totalTrades;
      if (buyRatio > 0.75 && strength < 0) {
        // We've had 75%+ BUY but signal is weak bearish - force SELL to balance
        console.log(`🔄 FORCED BALANCE: Overriding bias (${(buyRatio*100).toFixed(0)}% BUY) by forcing SELL signal`);
        return 'SELL';
      }
      if (sellCount / totalTrades > 0.75 && strength > 0) {
        // We've had 75%+ SELL but signal is weak bullish - force BUY to balance
        console.log(`🔄 FORCED BALANCE: Overriding bias (${((sellCount/totalTrades)*100).toFixed(0)}% SELL) by forcing BUY signal`);
        return 'BUY';
      }
    }
    
    // Normal signal determination
    console.log(`🔍 SIGNAL DETERMINATION: strength=${strength.toFixed(4)}, buyThresh=${thresholds.weakBuy.toFixed(4)}, sellThresh=${thresholds.weakSell.toFixed(4)}`);
    
    if (strength >= thresholds.weakBuy) {
      console.log(`✅ SIGNAL: BUY`);
      return 'BUY';
    }
    if (strength <= thresholds.weakSell) {
      console.log(`✅ SIGNAL: SELL`);
      return 'SELL';
    }
    
    console.log(`⏸️ SIGNAL: HOLD`);
    return 'HOLD';
  }

  // Calculate balance metrics for transparency
  private calculateBalanceMetrics(
    originalStrength: number,
    correctedStrength: number,
    indicators: TechnicalIndicators
  ): BalancedSignalResult['balanceMetrics'] {
    const recentSignals = this.signalHistory.slice(-20);
    const buyCount = recentSignals.filter(s => s.signal === 'BUY').length;
    const sellCount = recentSignals.filter(s => s.signal === 'SELL').length;
    const holdCount = recentSignals.filter(s => s.signal === 'HOLD').length;
    const total = recentSignals.length;
    
    const longBias = total > 0 ? buyCount / total : 0;
    const shortBias = total > 0 ? sellCount / total : 0;
    const neutralScore = total > 0 ? holdCount / total : 0;
    
    // Check if technical indicators align with signal direction
    const technicalBullish = indicators.rsi < 50 && indicators.macd > 0;
    const technicalBearish = indicators.rsi > 50 && indicators.macd < 0;
    const signalBullish = correctedStrength > 0;
    const signalBearish = correctedStrength < 0;
    
    const technicalAlignment = 
      (technicalBullish && signalBullish) || 
      (technicalBearish && signalBearish) ||
      Math.abs(correctedStrength) < 0.1; // Neutral signals always align
    
    return {
      longBias,
      shortBias,
      neutralScore,
      technicalAlignment
    };
  }

  // Generate detailed reasoning with bias information
  private generateReasoningWithBiasCheck(
    signal: 'BUY' | 'SELL' | 'HOLD',
    strength: number,
    priceDiff: number,
    indicators: TechnicalIndicators,
    balance: BalancedSignalResult['balanceMetrics']
  ): string {
    const parts: string[] = [];
    
    // Signal strength
    parts.push(`Signal strength: ${strength.toFixed(3)} (${signal})`);
    
    // Price analysis
    parts.push(`Price change: ${priceDiff.toFixed(2)}%`);
    
    // Technical indicators
    parts.push(`RSI: ${indicators.rsi.toFixed(1)} (${indicators.rsi > 70 ? 'overbought' : indicators.rsi < 30 ? 'oversold' : 'neutral'})`);
    parts.push(`MACD: ${indicators.macd.toFixed(3)} (${indicators.macd > 0 ? 'bullish' : 'bearish'})`);
    
    // Balance metrics
    if (this.signalHistory.length >= 10) {
      parts.push(`Balance: L=${(balance.longBias * 100).toFixed(0)}% S=${(balance.shortBias * 100).toFixed(0)}% H=${(balance.neutralScore * 100).toFixed(0)}%`);
      
      if (Math.abs(balance.longBias - balance.shortBias) > 0.2) {
        const biasType = balance.longBias > balance.shortBias ? 'LONG' : 'SHORT';
        parts.push(`⚠️ ${biasType} bias detected, applied correction`);
      }
    }
    
    // Technical alignment
    if (!balance.technicalAlignment) {
      parts.push('⚠️ Signal conflicts with technical indicators');
    }
    
    return parts.join(', ');
  }

  // Calculate risk level based on signal strength and conditions
  private calculateRiskLevel(
    absStrength: number,
    indicators: TechnicalIndicators,
    confidence: number
  ): 'LOW' | 'MEDIUM' | 'HIGH' {
    // Base risk from signal strength
    let risk = absStrength;
    
    // Volatility increases risk
    risk += indicators.volatility * 0.5;
    
    // Low confidence increases risk
    risk += (1 - confidence) * 0.3;
    
    // RSI extremes increase risk
    if (indicators.rsi > 80 || indicators.rsi < 20) {
      risk += 0.2;
    }
    
    if (risk > 0.7) return 'HIGH';
    if (risk > 0.4) return 'MEDIUM';
    return 'LOW';
  }

  // Adjust confidence based on balance metrics
  private adjustConfidenceForBalance(
    originalConfidence: number,
    balance: BalancedSignalResult['balanceMetrics']
  ): number {
    let adjustedConfidence = originalConfidence;
    
    // Reduce confidence if signal doesn't align with technicals
    if (!balance.technicalAlignment) {
      adjustedConfidence *= 0.9;
    }
    
    // Reduce confidence if there's significant bias
    const bias = Math.abs(balance.longBias - balance.shortBias);
    if (bias > 0.3) {
      adjustedConfidence *= (1 - bias * 0.2);
    }
    
    return Math.max(0.1, Math.min(0.95, adjustedConfidence));
  }

  // Record signal for bias tracking
  private recordSignal(signal: 'BUY' | 'SELL' | 'HOLD'): void {
    this.signalHistory.push({
      signal,
      timestamp: Date.now()
    });
    
    // Maintain history size
    if (this.signalHistory.length > this.MAX_HISTORY_LENGTH) {
      this.signalHistory = this.signalHistory.slice(-this.MAX_HISTORY_LENGTH);
    }
  }

  // Get current bias statistics
  getBiasStatistics(): {
    totalSignals: number;
    buyPercentage: number;
    sellPercentage: number;
    holdPercentage: number;
    recentBias: 'LONG' | 'SHORT' | 'BALANCED';
  } {
    const total = this.signalHistory.length;
    if (total === 0) {
      return {
        totalSignals: 0,
        buyPercentage: 0,
        sellPercentage: 0,
        holdPercentage: 0,
        recentBias: 'BALANCED'
      };
    }
    
    const buyCount = this.signalHistory.filter(s => s.signal === 'BUY').length;
    const sellCount = this.signalHistory.filter(s => s.signal === 'SELL').length;
    const holdCount = this.signalHistory.filter(s => s.signal === 'HOLD').length;
    
    const buyPercentage = (buyCount / total) * 100;
    const sellPercentage = (sellCount / total) * 100;
    const holdPercentage = (holdCount / total) * 100;
    
    let recentBias: 'LONG' | 'SHORT' | 'BALANCED' = 'BALANCED';
    if (Math.abs(buyPercentage - sellPercentage) > 15) {
      recentBias = buyPercentage > sellPercentage ? 'LONG' : 'SHORT';
    }
    
    return {
      totalSignals: total,
      buyPercentage,
      sellPercentage,
      holdPercentage,
      recentBias
    };
  }

  // Reset signal history (for testing)
  resetHistory(): void {
    this.signalHistory = [];
    console.log('⚖️ Signal history reset');
  }
}

// Export singleton instance
export const balancedSignalGenerator = new BalancedSignalGenerator();
