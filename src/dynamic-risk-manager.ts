import { DegenConfiguration } from './types';

export interface TradePerformance {
  winRate: number;
  totalTrades: number;
  avgProfit: number;
  maxDrawdown: number;
  recentAccuracy: number;
  volatility: number;
  consecutiveLosses: number;
  profitFactor: number;
}

export interface DynamicRiskConfig {
  baseLeverage: number;
  maxLeverage: number;
  minLeverage: number;
  baseRiskPerTrade: number;
  maxRiskPerTrade: number;
  minRiskPerTrade: number;
  baseMinConfidence: number;
  adaptiveConfidenceRange: [number, number];
  volatilityThresholds: {
    low: number;
    high: number;
  };
  performanceThresholds: {
    goodWinRate: number;
    poorWinRate: number;
    highAccuracy: number;
    lowAccuracy: number;
    maxSafeDrawdown: number;
  };
}

export class DynamicRiskManager {
  private config: DynamicRiskConfig;

  constructor() {
    this.config = {
      baseLeverage: 50,
      maxLeverage: 100,
      minLeverage: 10,
      baseRiskPerTrade: 0.10, // 10%
      maxRiskPerTrade: 0.15,  // 15%
      minRiskPerTrade: 0.05,  // 5%
      baseMinConfidence: 0.70, // 70%
      adaptiveConfidenceRange: [0.60, 0.80],
      volatilityThresholds: {
        low: 0.05,   // 5% volatility
        high: 0.15   // 15% volatility
      },
      performanceThresholds: {
        goodWinRate: 0.65,
        poorWinRate: 0.35,
        highAccuracy: 0.80,
        lowAccuracy: 0.55,
        maxSafeDrawdown: 0.20
      }
    };
  }

  /**
   * Calculate dynamic leverage based on performance metrics
   */
  calculateDynamicLeverage(performance: TradePerformance): number {
    const { winRate, recentAccuracy, volatility, consecutiveLosses, profitFactor } = performance;
    
    let leverage = this.config.baseLeverage;
    let multiplier = 1.0;
    
    // Win rate adjustments
    if (winRate > this.config.performanceThresholds.goodWinRate) {
      multiplier *= 1.4;
    } else if (winRate < this.config.performanceThresholds.poorWinRate) {
      multiplier *= 0.6;
    }
    
    // Recent accuracy adjustments
    if (recentAccuracy > this.config.performanceThresholds.highAccuracy) {
      multiplier *= 1.3;
    } else if (recentAccuracy < this.config.performanceThresholds.lowAccuracy) {
      multiplier *= 0.7;
    }
    
    // Volatility adjustments
    if (volatility > this.config.volatilityThresholds.high) {
      multiplier *= 0.5; // Significantly reduce leverage in high volatility
    } else if (volatility < this.config.volatilityThresholds.low) {
      multiplier *= 1.2; // Slightly increase in low volatility
    }
    
    // Consecutive losses penalty
    if (consecutiveLosses >= 3) {
      multiplier *= Math.max(0.3, 1 - (consecutiveLosses * 0.1));
    }
    
    // Profit factor adjustment
    if (profitFactor > 2.0) {
      multiplier *= 1.2;
    } else if (profitFactor < 1.0) {
      multiplier *= 0.5;
    }
    
    leverage *= multiplier;
    
    // Apply caps
    return Math.max(
      this.config.minLeverage,
      Math.min(this.config.maxLeverage, Math.round(leverage))
    );
  }

  /**
   * Calculate dynamic risk per trade based on performance and market conditions
   */
  calculateDynamicRiskPerTrade(performance: TradePerformance): number {
    const { winRate, maxDrawdown, totalTrades, consecutiveLosses, profitFactor } = performance;
    
    let riskPerTrade = this.config.baseRiskPerTrade;
    let multiplier = 1.0;
    
    // Performance-based adjustments
    if (winRate > this.config.performanceThresholds.goodWinRate && profitFactor > 1.5) {
      multiplier *= 1.2;
    } else if (winRate < this.config.performanceThresholds.poorWinRate) {
      multiplier *= 0.6;
    }
    
    // Drawdown protection
    if (maxDrawdown > this.config.performanceThresholds.maxSafeDrawdown) {
      multiplier *= 0.4; // Aggressive risk reduction
    } else if (maxDrawdown > 0.15) {
      multiplier *= 0.7;
    } else if (maxDrawdown < 0.05) {
      multiplier *= 1.1;
    }
    
    // Experience factor (conservative for new traders)
    if (totalTrades < 10) {
      multiplier *= 0.7;
    } else if (totalTrades < 5) {
      multiplier *= 0.5;
    }
    
    // Consecutive losses protection
    if (consecutiveLosses >= 5) {
      multiplier *= 0.3;
    } else if (consecutiveLosses >= 3) {
      multiplier *= 0.6;
    }
    
    riskPerTrade *= multiplier;
    
    return Math.max(
      this.config.minRiskPerTrade,
      Math.min(this.config.maxRiskPerTrade, riskPerTrade)
    );
  }

  /**
   * Calculate dynamic minimum confidence threshold
   */
  calculateDynamicMinConfidence(performance: TradePerformance): number {
    const { recentAccuracy, winRate, consecutiveLosses } = performance;
    
    let minConfidence = this.config.baseMinConfidence;
    
    // Accuracy-based adjustments
    if (recentAccuracy > this.config.performanceThresholds.highAccuracy) {
      minConfidence -= 0.05; // Allow lower confidence trades
    } else if (recentAccuracy < this.config.performanceThresholds.lowAccuracy) {
      minConfidence += 0.08; // Require higher confidence
    }
    
    // Win rate adjustments
    if (winRate > this.config.performanceThresholds.goodWinRate) {
      minConfidence -= 0.03;
    } else if (winRate < this.config.performanceThresholds.poorWinRate) {
      minConfidence += 0.08;
    }
    
    // Consecutive losses penalty
    if (consecutiveLosses >= 3) {
      minConfidence += Math.min(0.15, consecutiveLosses * 0.03);
    }
    
    return Math.max(
      this.config.adaptiveConfidenceRange[0],
      Math.min(this.config.adaptiveConfidenceRange[1], minConfidence)
    );
  }

  /**
   * Calculate position size with dynamic parameters
   */
  calculateOptimalPositionSize(
    accountBalance: number,
    currentPrice: number,
    performance: TradePerformance,
    leverage?: number,
    riskPerTrade?: number
  ): {
    quantity: number;
    marginRequired: number;
    notionalValue: number;
    effectiveLeverage: number;
    riskAmount: number;
  } {
    const effectiveLeverage = leverage || this.calculateDynamicLeverage(performance);
    const effectiveRisk = riskPerTrade || this.calculateDynamicRiskPerTrade(performance);
    
    const riskAmount = accountBalance * effectiveRisk;
    const marginRequired = riskAmount;
    const notionalValue = marginRequired * effectiveLeverage;
    const quantity = notionalValue / currentPrice;
    
    return {
      quantity,
      marginRequired,
      notionalValue,
      effectiveLeverage,
      riskAmount
    };
  }

  /**
   * Determine if risk should be reduced based on performance
   */
  shouldReduceRisk(performance: TradePerformance): boolean {
    const criticalFactors = [
      performance.winRate < 0.25,
      performance.maxDrawdown > 0.25,
      performance.recentAccuracy < 0.50,
      performance.consecutiveLosses >= 5,
      performance.profitFactor < 0.8
    ];
    
    return criticalFactors.filter(Boolean).length >= 2;
  }

  /**
   * Determine if risk can be increased based on excellent performance
   */
  shouldIncreaseRisk(performance: TradePerformance): boolean {
    return (
      performance.winRate > 0.70 &&
      performance.maxDrawdown < 0.08 &&
      performance.recentAccuracy > 0.85 &&
      performance.totalTrades >= 20 &&
      performance.consecutiveLosses === 0 &&
      performance.profitFactor > 2.0
    );
  }

  /**
   * Get risk assessment summary
   */
  getRiskAssessment(performance: TradePerformance): {
    riskLevel: 'VERY_LOW' | 'LOW' | 'MODERATE' | 'HIGH' | 'VERY_HIGH';
    recommendation: string;
    factors: string[];
  } {
    const factors: string[] = [];
    let riskScore = 0;
    
    // Evaluate various risk factors
    if (performance.winRate < 0.3) {
      riskScore += 3;
      factors.push('Poor win rate');
    } else if (performance.winRate > 0.7) {
      riskScore -= 1;
      factors.push('Excellent win rate');
    }
    
    if (performance.maxDrawdown > 0.2) {
      riskScore += 3;
      factors.push('High drawdown');
    } else if (performance.maxDrawdown < 0.05) {
      riskScore -= 1;
      factors.push('Low drawdown');
    }
    
    if (performance.consecutiveLosses >= 5) {
      riskScore += 2;
      factors.push('Multiple consecutive losses');
    }
    
    if (performance.recentAccuracy < 0.5) {
      riskScore += 2;
      factors.push('Poor recent accuracy');
    } else if (performance.recentAccuracy > 0.8) {
      riskScore -= 1;
      factors.push('High recent accuracy');
    }
    
    if (performance.volatility > 0.15) {
      riskScore += 1;
      factors.push('High market volatility');
    }
    
    if (performance.totalTrades < 10) {
      riskScore += 1;
      factors.push('Limited trading history');
    }
    
    // Determine risk level
    let riskLevel: 'VERY_LOW' | 'LOW' | 'MODERATE' | 'HIGH' | 'VERY_HIGH';
    let recommendation: string;
    
    if (riskScore <= -2) {
      riskLevel = 'VERY_LOW';
      recommendation = 'Consider increasing position sizes and leverage';
    } else if (riskScore <= 0) {
      riskLevel = 'LOW';
      recommendation = 'Current risk parameters are appropriate';
    } else if (riskScore <= 2) {
      riskLevel = 'MODERATE';
      recommendation = 'Monitor performance closely';
    } else if (riskScore <= 4) {
      riskLevel = 'HIGH';
      recommendation = 'Reduce position sizes and leverage';
    } else {
      riskLevel = 'VERY_HIGH';
      recommendation = 'Consider stopping trading and reviewing strategy';
    }
    
    return { riskLevel, recommendation, factors };
  }

  /**
   * Update DEGEN config with dynamic parameters
   */
  updateDegenConfig(config: DegenConfiguration, performance: TradePerformance): DegenConfiguration {
    const dynamicLeverage = this.calculateDynamicLeverage(performance);
    const dynamicRisk = this.calculateDynamicRiskPerTrade(performance);
    const dynamicConfidence = this.calculateDynamicMinConfidence(performance);
    
    // Determine aggression level based on performance
    let newAggression: number;
    if (this.shouldReduceRisk(performance)) {
      newAggression = 20;
    } else if (this.shouldIncreaseRisk(performance)) {
      newAggression = 80;
    } else {
      newAggression = config.aggressionLevel;
    }
    
    return {
      ...config,
      maxLeverage: dynamicLeverage,
      maxRiskPerTrade: dynamicRisk * 100, // Convert to percentage
      minConfidenceScore: dynamicConfidence * 100, // Convert to percentage
      
      // Adjust other parameters based on risk assessment
      dynamicStopLoss: performance.volatility > 0.15 ? 8.0 : 12.0,
      dynamicTakeProfit: performance.volatility > 0.15 ? 15.0 : 25.0,
      
      // Adjust trading frequency based on performance
      tradeFrequency: performance.consecutiveLosses >= 3 ? 5.0 : 2.0,
      
      // More conservative in poor conditions
      aggressionLevel: newAggression
    };
  }

  /**
   * Get current configuration
   */
  getConfig(): DynamicRiskConfig {
    return { ...this.config };
  }

  /**
   * Update configuration
   */
  updateConfig(updates: Partial<DynamicRiskConfig>): void {
    this.config = { ...this.config, ...updates };
  }
}
