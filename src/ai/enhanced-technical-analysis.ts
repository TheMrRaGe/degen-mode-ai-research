// Enhanced Technical Analysis - Standalone technical signals for when AI fails
// Provides robust technical trading signals independent of AI predictions

import { RSI, MACD, BollingerBands, SMA, EMA, Stochastic } from 'technicalindicators';

export interface TechnicalSignal {
  action: 'BUY' | 'SELL' | 'HOLD';
  confidence: number; // 0-100
  strength: number; // 0-100
  reasoning: string;
  indicators: {
    rsi: number;
    macd: {
      value: number;
      signal: number;
      histogram: number;
    };
    bollinger: {
      upper: number;
      middle: number;
      lower: number;
      position: number; // 0-1
    };
    stochastic: {
      k: number;
      d: number;
    };
    sma20: number;
    ema12: number;
    volume: {
      current: number;
      average: number;
      ratio: number;
    };
  };
  patterns: string[];
  divergences: string[];
  supportResistance: {
    support: number[];
    resistance: number[];
    nearSupport: boolean;
    nearResistance: boolean;
  };
}

export interface MarketData {
  prices: number[];
  volumes: number[];
  highs?: number[];
  lows?: number[];
  currentPrice: number;
  timestamp: Date;
}

export class EnhancedTechnicalAnalysis {
  private priceHistory: number[] = [];
  private volumeHistory: number[] = [];
  private highHistory: number[] = [];
  private lowHistory: number[] = [];
  
  constructor() {
    console.log('📊 Enhanced Technical Analysis initialized - Standalone technical signals');
  }

  // Main technical analysis method
  analyzeTechnicalSignals(marketData: MarketData): TechnicalSignal {
    console.log('📊 Generating comprehensive technical analysis...');
    
    // Update internal history
    this.updateHistory(marketData);
    
    // Calculate all technical indicators
    const indicators = this.calculateAllIndicators();
    
    // Detect chart patterns
    const patterns = this.detectChartPatterns();
    
    // Detect divergences
    const divergences = this.detectDivergences(indicators);
    
    // Calculate support and resistance levels
    const supportResistance = this.calculateSupportResistance();
    
    // Generate trading signal
    const signal = this.generateTechnicalSignal(indicators, patterns, divergences, supportResistance);
    
    console.log(`📊 Technical signal: ${signal.action} (${signal.confidence}% confidence, ${signal.strength} strength)`);
    console.log(`📈 Key indicators: RSI=${indicators.rsi.toFixed(1)}, MACD=${indicators.macd.value.toFixed(2)}`);
    console.log(`🎯 Patterns detected: ${patterns.join(', ') || 'None'}`);
    
    return signal;
  }

  // Update price and volume history
  private updateHistory(marketData: MarketData): void {
    // Add new data
    this.priceHistory.push(marketData.currentPrice);
    this.volumeHistory.push(marketData.volumes[marketData.volumes.length - 1] || 0);
    
    if (marketData.highs && marketData.lows) {
      this.highHistory.push(marketData.highs[marketData.highs.length - 1] || marketData.currentPrice);
      this.lowHistory.push(marketData.lows[marketData.lows.length - 1] || marketData.currentPrice);
    } else {
      this.highHistory.push(marketData.currentPrice);
      this.lowHistory.push(marketData.currentPrice);
    }
    
    // Keep only last 200 periods for performance
    const maxHistory = 200;
    if (this.priceHistory.length > maxHistory) {
      this.priceHistory = this.priceHistory.slice(-maxHistory);
      this.volumeHistory = this.volumeHistory.slice(-maxHistory);
      this.highHistory = this.highHistory.slice(-maxHistory);
      this.lowHistory = this.lowHistory.slice(-maxHistory);
    }
  }

  // Calculate all technical indicators
  private calculateAllIndicators(): TechnicalSignal['indicators'] {
    const prices = this.priceHistory;
    const volumes = this.volumeHistory;
    const highs = this.highHistory;
    const lows = this.lowHistory;
    
    if (prices.length < 26) {
      // Not enough data for full analysis
      return this.getDefaultIndicators();
    }

    try {
      // RSI (14 period)
      const rsiValues = RSI.calculate({ values: prices, period: 14 });
      const rsi = rsiValues[rsiValues.length - 1] || 50;

      // MACD (12, 26, 9)
      const macdValues = MACD.calculate({
        values: prices,
        fastPeriod: 12,
        slowPeriod: 26,
        signalPeriod: 9,
        SimpleMAOscillator: false,
        SimpleMASignal: false,
      });
      const macdCurrent = macdValues[macdValues.length - 1];

      // Bollinger Bands (20, 2)
      const bbValues = BollingerBands.calculate({
        values: prices,
        period: 20,
        stdDev: 2
      });
      const bbCurrent = bbValues[bbValues.length - 1];

      // Stochastic (14, 3, 3)
      const stochValues = Stochastic.calculate({
        high: highs,
        low: lows,
        close: prices,
        period: 14,
        signalPeriod: 3
      });
      const stochCurrent = stochValues[stochValues.length - 1];

      // Moving Averages
      const sma20Values = SMA.calculate({ values: prices, period: 20 });
      const sma20 = sma20Values[sma20Values.length - 1] || prices[prices.length - 1];

      const ema12Values = EMA.calculate({ values: prices, period: 12 });
      const ema12 = ema12Values[ema12Values.length - 1] || prices[prices.length - 1];

      // Volume analysis
      const avgVolume = volumes.slice(-20).reduce((sum, vol) => sum + vol, 0) / Math.min(20, volumes.length);
      const currentVolume = volumes[volumes.length - 1] || 0;
      const volumeRatio = avgVolume > 0 ? currentVolume / avgVolume : 1;

      // Bollinger Band position
      const currentPrice = prices[prices.length - 1] || 0;
      const bbPosition = bbCurrent ? 
        (currentPrice - bbCurrent.lower) / (bbCurrent.upper - bbCurrent.lower) : 0.5;

      return {
        rsi,
        macd: {
          value: macdCurrent?.MACD || 0,
          signal: macdCurrent?.signal || 0,
          histogram: macdCurrent?.histogram || 0
        },
        bollinger: {
          upper: bbCurrent?.upper || currentPrice * 1.02,
          middle: bbCurrent?.middle || currentPrice,
          lower: bbCurrent?.lower || currentPrice * 0.98,
          position: Math.max(0, Math.min(1, bbPosition))
        },
        stochastic: {
          k: stochCurrent?.k || 50,
          d: stochCurrent?.d || 50
        },
        sma20,
        ema12,
        volume: {
          current: currentVolume,
          average: avgVolume,
          ratio: volumeRatio
        }
      };

    } catch (error) {
      console.warn('⚠️ Error calculating technical indicators:', error);
      return this.getDefaultIndicators();
    }
  }

  // Get default indicators when calculation fails
  private getDefaultIndicators(): TechnicalSignal['indicators'] {
    const currentPrice = this.priceHistory[this.priceHistory.length - 1] || 119200;
    const currentVolume = this.volumeHistory[this.volumeHistory.length - 1] || 1000000;
    
    return {
      rsi: 50,
      macd: { value: 0, signal: 0, histogram: 0 },
      bollinger: {
        upper: currentPrice * 1.02,
        middle: currentPrice,
        lower: currentPrice * 0.98,
        position: 0.5
      },
      stochastic: { k: 50, d: 50 },
      sma20: currentPrice,
      ema12: currentPrice,
      volume: { current: currentVolume, average: currentVolume, ratio: 1 }
    };
  }

  // Detect chart patterns
  private detectChartPatterns(): string[] {
    const patterns: string[] = [];
    const prices = this.priceHistory;
    
    if (prices.length < 20) return patterns;

    try {
      // Double Top/Bottom detection
      const peaks = this.findPeaks(prices);
      const troughs = this.findTroughs(prices);
      
      if (peaks.length >= 2) {
        const lastTwoPeaks = peaks.slice(-2);
        const priceDiff = Math.abs(lastTwoPeaks[0].price - lastTwoPeaks[1].price) / lastTwoPeaks[0].price;
        if (priceDiff < 0.02) { // Within 2%
          patterns.push('DOUBLE_TOP');
        }
      }
      
      if (troughs.length >= 2) {
        const lastTwoTroughs = troughs.slice(-2);
        const priceDiff = Math.abs(lastTwoTroughs[0].price - lastTwoTroughs[1].price) / lastTwoTroughs[0].price;
        if (priceDiff < 0.02) { // Within 2%
          patterns.push('DOUBLE_BOTTOM');
        }
      }

      // Head and Shoulders detection (simplified)
      if (peaks.length >= 3) {
        const lastThreePeaks = peaks.slice(-3);
        const [left, head, right] = lastThreePeaks;
        
        if (head.price > left.price && head.price > right.price &&
            Math.abs(left.price - right.price) / left.price < 0.05) {
          patterns.push('HEAD_AND_SHOULDERS');
        }
      }

      // Triangle patterns (simplified)
      if (peaks.length >= 2 && troughs.length >= 2) {
        const recentPeaks = peaks.slice(-2);
        const recentTroughs = troughs.slice(-2);
        
        const peakTrend = recentPeaks[1].price < recentPeaks[0].price ? 'DOWN' : 'UP';
        const troughTrend = recentTroughs[1].price > recentTroughs[0].price ? 'UP' : 'DOWN';
        
        if (peakTrend === 'DOWN' && troughTrend === 'UP') {
          patterns.push('ASCENDING_TRIANGLE');
        } else if (peakTrend === 'UP' && troughTrend === 'DOWN') {
          patterns.push('DESCENDING_TRIANGLE');
        }
      }

      // Breakout detection
      const currentPrice = prices[prices.length - 1];
      const recentHigh = Math.max(...prices.slice(-20));
      const recentLow = Math.min(...prices.slice(-20));
      
      if (currentPrice > recentHigh * 0.999) {
        patterns.push('BREAKOUT_UP');
      } else if (currentPrice < recentLow * 1.001) {
        patterns.push('BREAKOUT_DOWN');
      }

    } catch (error) {
      console.warn('⚠️ Error detecting chart patterns:', error);
    }

    return patterns;
  }

  // Find price peaks
  private findPeaks(prices: number[]): Array<{index: number, price: number}> {
    const peaks: Array<{index: number, price: number}> = [];
    
    for (let i = 2; i < prices.length - 2; i++) {
      if (prices[i] > prices[i-1] && prices[i] > prices[i+1] &&
          prices[i] > prices[i-2] && prices[i] > prices[i+2]) {
        peaks.push({ index: i, price: prices[i] });
      }
    }
    
    return peaks;
  }

  // Find price troughs
  private findTroughs(prices: number[]): Array<{index: number, price: number}> {
    const troughs: Array<{index: number, price: number}> = [];
    
    for (let i = 2; i < prices.length - 2; i++) {
      if (prices[i] < prices[i-1] && prices[i] < prices[i+1] &&
          prices[i] < prices[i-2] && prices[i] < prices[i+2]) {
        troughs.push({ index: i, price: prices[i] });
      }
    }
    
    return troughs;
  }

  // Detect divergences between price and indicators
  private detectDivergences(indicators: TechnicalSignal['indicators']): string[] {
    const divergences: string[] = [];
    const prices = this.priceHistory;
    
    if (prices.length < 20) return divergences;

    try {
      // RSI Divergence
      const recentPrices = prices.slice(-10);
      const priceHigh = Math.max(...recentPrices);
      const priceLow = Math.min(...recentPrices);
      const currentPrice = prices[prices.length - 1];
      
      // Bullish divergence: price makes lower low, RSI makes higher low
      if (currentPrice < priceLow * 1.02 && indicators.rsi > 35) {
        divergences.push('RSI_BULLISH_DIVERGENCE');
      }
      
      // Bearish divergence: price makes higher high, RSI makes lower high
      if (currentPrice > priceHigh * 0.98 && indicators.rsi < 65) {
        divergences.push('RSI_BEARISH_DIVERGENCE');
      }

      // MACD Divergence
      if (indicators.macd.histogram > 0 && currentPrice < recentPrices[0]) {
        divergences.push('MACD_BULLISH_DIVERGENCE');
      } else if (indicators.macd.histogram < 0 && currentPrice > recentPrices[0]) {
        divergences.push('MACD_BEARISH_DIVERGENCE');
      }

    } catch (error) {
      console.warn('⚠️ Error detecting divergences:', error);
    }

    return divergences;
  }

  // Calculate support and resistance levels
  private calculateSupportResistance(): TechnicalSignal['supportResistance'] {
    const prices = this.priceHistory;
    const currentPrice = prices[prices.length - 1];
    
    if (prices.length < 50) {
      return {
        support: [currentPrice * 0.98],
        resistance: [currentPrice * 1.02],
        nearSupport: false,
        nearResistance: false
      };
    }

    try {
      const peaks = this.findPeaks(prices);
      const troughs = this.findTroughs(prices);
      
      // Get resistance levels from peaks
      const resistance = peaks
        .map(p => p.price)
        .filter(price => price > currentPrice * 0.99) // Only levels above current price
        .sort((a, b) => a - b)
        .slice(0, 3); // Top 3 resistance levels
      
      // Get support levels from troughs
      const support = troughs
        .map(t => t.price)
        .filter(price => price < currentPrice * 1.01) // Only levels below current price
        .sort((a, b) => b - a)
        .slice(0, 3); // Top 3 support levels

      // Add psychological levels (round numbers)
      const roundLevels = this.getPsychologicalLevels(currentPrice);
      resistance.push(...roundLevels.resistance);
      support.push(...roundLevels.support);

      // Check if near support/resistance
      const nearSupport = support.some(level => Math.abs(currentPrice - level) / currentPrice < 0.01);
      const nearResistance = resistance.some(level => Math.abs(currentPrice - level) / currentPrice < 0.01);

      return {
        support: support.slice(0, 5), // Top 5 support levels
        resistance: resistance.slice(0, 5), // Top 5 resistance levels
        nearSupport,
        nearResistance
      };

    } catch (error) {
      console.warn('⚠️ Error calculating support/resistance:', error);
      return {
        support: [currentPrice * 0.98],
        resistance: [currentPrice * 1.02],
        nearSupport: false,
        nearResistance: false
      };
    }
  }

  // Get psychological support/resistance levels (round numbers)
  private getPsychologicalLevels(currentPrice: number): {support: number[], resistance: number[]} {
    const support: number[] = [];
    const resistance: number[] = [];
    
    // Find nearest round thousands
    const baseThousand = Math.floor(currentPrice / 1000) * 1000;
    
    for (let i = -2; i <= 2; i++) {
      const level = baseThousand + (i * 1000);
      if (level < currentPrice * 0.99) {
        support.push(level);
      } else if (level > currentPrice * 1.01) {
        resistance.push(level);
      }
    }
    
    // Find nearest round hundreds
    const baseHundred = Math.floor(currentPrice / 100) * 100;
    
    for (let i = -5; i <= 5; i++) {
      const level = baseHundred + (i * 100);
      if (level < currentPrice * 0.995 && level > currentPrice * 0.95) {
        support.push(level);
      } else if (level > currentPrice * 1.005 && level < currentPrice * 1.05) {
        resistance.push(level);
      }
    }
    
    return { support, resistance };
  }

  // Generate comprehensive technical signal
  private generateTechnicalSignal(
    indicators: TechnicalSignal['indicators'],
    patterns: string[],
    divergences: string[],
    supportResistance: TechnicalSignal['supportResistance']
  ): TechnicalSignal {
    
    let signalStrength = 0;
    let confidence = 30; // Base confidence for technical analysis
    let reasoning = 'Technical analysis: ';
    const reasoningParts: string[] = [];

    // RSI Analysis
    if (indicators.rsi < 25) {
      signalStrength += 4;
      confidence += 20;
      reasoningParts.push(`RSI severely oversold (${indicators.rsi.toFixed(1)})`);
    } else if (indicators.rsi < 35) {
      signalStrength += 2;
      confidence += 15;
      reasoningParts.push(`RSI oversold (${indicators.rsi.toFixed(1)})`);
    } else if (indicators.rsi > 75) {
      signalStrength -= 4;
      confidence += 20;
      reasoningParts.push(`RSI severely overbought (${indicators.rsi.toFixed(1)})`);
    } else if (indicators.rsi > 65) {
      signalStrength -= 2;
      confidence += 15;
      reasoningParts.push(`RSI overbought (${indicators.rsi.toFixed(1)})`);
    }

    // MACD Analysis
    if (indicators.macd.value > indicators.macd.signal && indicators.macd.histogram > 0) {
      signalStrength += 3;
      confidence += 18;
      reasoningParts.push('MACD bullish crossover');
    } else if (indicators.macd.value < indicators.macd.signal && indicators.macd.histogram < 0) {
      signalStrength -= 3;
      confidence += 18;
      reasoningParts.push('MACD bearish crossover');
    } else if (indicators.macd.value > indicators.macd.signal) {
      signalStrength += 1;
      confidence += 10;
      reasoningParts.push('MACD bullish');
    } else if (indicators.macd.value < indicators.macd.signal) {
      signalStrength -= 1;
      confidence += 10;
      reasoningParts.push('MACD bearish');
    }

    // Bollinger Bands Analysis
    if (indicators.bollinger.position < 0.1) {
      signalStrength += 3;
      confidence += 15;
      reasoningParts.push('near lower Bollinger Band');
    } else if (indicators.bollinger.position > 0.9) {
      signalStrength -= 3;
      confidence += 15;
      reasoningParts.push('near upper Bollinger Band');
    }

    // Stochastic Analysis
    if (indicators.stochastic.k < 20 && indicators.stochastic.d < 20) {
      signalStrength += 2;
      confidence += 12;
      reasoningParts.push('Stochastic oversold');
    } else if (indicators.stochastic.k > 80 && indicators.stochastic.d > 80) {
      signalStrength -= 2;
      confidence += 12;
      reasoningParts.push('Stochastic overbought');
    }

    // Moving Average Analysis
    const currentPrice = this.priceHistory[this.priceHistory.length - 1];
    if (currentPrice > indicators.sma20 && currentPrice > indicators.ema12) {
      signalStrength += 1;
      confidence += 8;
      reasoningParts.push('above moving averages');
    } else if (currentPrice < indicators.sma20 && currentPrice < indicators.ema12) {
      signalStrength -= 1;
      confidence += 8;
      reasoningParts.push('below moving averages');
    }

    // Volume Analysis
    if (indicators.volume.ratio > 1.5) {
      confidence += 10;
      reasoningParts.push(`high volume (${indicators.volume.ratio.toFixed(1)}x)`);
    }

    // Pattern Analysis
    patterns.forEach(pattern => {
      switch (pattern) {
        case 'DOUBLE_BOTTOM':
        case 'BREAKOUT_UP':
        case 'ASCENDING_TRIANGLE':
          signalStrength += 2;
          confidence += 12;
          reasoningParts.push(`${pattern.toLowerCase().replace('_', ' ')}`);
          break;
        case 'DOUBLE_TOP':
        case 'BREAKOUT_DOWN':
        case 'DESCENDING_TRIANGLE':
        case 'HEAD_AND_SHOULDERS':
          signalStrength -= 2;
          confidence += 12;
          reasoningParts.push(`${pattern.toLowerCase().replace('_', ' ')}`);
          break;
      }
    });

    // Divergence Analysis
    divergences.forEach(divergence => {
      if (divergence.includes('BULLISH')) {
        signalStrength += 2;
        confidence += 15;
        reasoningParts.push(`${divergence.toLowerCase().replace('_', ' ')}`);
      } else if (divergence.includes('BEARISH')) {
        signalStrength -= 2;
        confidence += 15;
        reasoningParts.push(`${divergence.toLowerCase().replace('_', ' ')}`);
      }
    });

    // Support/Resistance Analysis
    if (supportResistance.nearSupport) {
      signalStrength += 1;
      confidence += 8;
      reasoningParts.push('near support level');
    } else if (supportResistance.nearResistance) {
      signalStrength -= 1;
      confidence += 8;
      reasoningParts.push('near resistance level');
    }

    // Determine final action
    let action: 'BUY' | 'SELL' | 'HOLD' = 'HOLD';
    
    if (signalStrength >= 4) {
      action = 'BUY';
    } else if (signalStrength <= -4) {
      action = 'SELL';
    } else if (signalStrength >= 2) {
      action = 'BUY';
      confidence *= 0.8; // Lower confidence for weaker signals
    } else if (signalStrength <= -2) {
      action = 'SELL';
      confidence *= 0.8; // Lower confidence for weaker signals
    }

    // Final confidence and strength adjustments
    confidence = Math.min(90, Math.max(20, confidence));
    const finalStrength = Math.min(100, Math.max(0, Math.abs(signalStrength) * 10));

    reasoning += reasoningParts.join(', ');

    return {
      action,
      confidence,
      strength: finalStrength,
      reasoning,
      indicators,
      patterns,
      divergences,
      supportResistance
    };
  }

  // Get current market state summary
  getMarketState(): {
    trend: 'BULLISH' | 'BEARISH' | 'NEUTRAL';
    volatility: 'HIGH' | 'MEDIUM' | 'LOW';
    momentum: 'STRONG_UP' | 'WEAK_UP' | 'NEUTRAL' | 'WEAK_DOWN' | 'STRONG_DOWN';
    volume: 'HIGH' | 'NORMAL' | 'LOW';
  } {
    if (this.priceHistory.length < 20) {
      return {
        trend: 'NEUTRAL',
        volatility: 'MEDIUM',
        momentum: 'NEUTRAL',
        volume: 'NORMAL'
      };
    }

    const indicators = this.calculateAllIndicators();
    const currentPrice = this.priceHistory[this.priceHistory.length - 1];
    
    // Trend analysis
    let trend: 'BULLISH' | 'BEARISH' | 'NEUTRAL' = 'NEUTRAL';
    if (currentPrice > indicators.sma20 && indicators.macd.value > 0) {
      trend = 'BULLISH';
    } else if (currentPrice < indicators.sma20 && indicators.macd.value < 0) {
      trend = 'BEARISH';
    }

    // Volatility analysis
    const recentPrices = this.priceHistory.slice(-20);
    const volatility = this.calculateVolatility(recentPrices);
    let volatilityLevel: 'HIGH' | 'MEDIUM' | 'LOW' = 'MEDIUM';
    if (volatility > 0.03) volatilityLevel = 'HIGH';
    else if (volatility < 0.01) volatilityLevel = 'LOW';

    // Momentum analysis
    let momentum: 'STRONG_UP' | 'WEAK_UP' | 'NEUTRAL' | 'WEAK_DOWN' | 'STRONG_DOWN' = 'NEUTRAL';
    if (indicators.rsi > 60 && indicators.macd.histogram > 0) {
      momentum = 'STRONG_UP';
    } else if (indicators.rsi > 50 && indicators.macd.value > 0) {
      momentum = 'WEAK_UP';
    } else if (indicators.rsi < 40 && indicators.macd.histogram < 0) {
      momentum = 'STRONG_DOWN';
    } else if (indicators.rsi < 50 && indicators.macd.value < 0) {
      momentum = 'WEAK_DOWN';
    }

    // Volume analysis
    let volume: 'HIGH' | 'NORMAL' | 'LOW' = 'NORMAL';
    if (indicators.volume.ratio > 1.3) volume = 'HIGH';
    else if (indicators.volume.ratio < 0.7) volume = 'LOW';

    return { trend, volatility: volatilityLevel, momentum, volume };
  }

  // Calculate price volatility
  private calculateVolatility(prices: number[]): number {
    if (prices.length < 2) return 0;
    
    const returns = [];
    for (let i = 1; i < prices.length; i++) {
      returns.push((prices[i] - prices[i-1]) / prices[i-1]);
    }
    
    const mean = returns.reduce((sum, ret) => sum + ret, 0) / returns.length;
    const variance = returns.reduce((sum, ret) => sum + Math.pow(ret - mean, 2), 0) / returns.length;
    
    return Math.sqrt(variance);
  }

  // Reset analysis state
  reset(): void {
    this.priceHistory = [];
    this.volumeHistory = [];
    this.highHistory = [];
    this.lowHistory = [];
    console.log('🔄 Technical analysis state reset');
  }
}

// Global instance
export const enhancedTechnicalAnalysis = new EnhancedTechnicalAnalysis();
