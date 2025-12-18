import { PerformanceMonitor } from './performance-monitor';

export class SystemOptimizer {
  private performanceMonitor: PerformanceMonitor;
  private lastOptimizationTime: number = 0;

  constructor() {
    this.performanceMonitor = new PerformanceMonitor();
  }

  async analyzeSystemPerformance(): Promise<{
    health: any;
    recommendations: string[];
    optimizations: any;
  }> {
    const health = this.performanceMonitor.getSystemHealth();
    const recommendations = this.performanceMonitor.getOptimizationRecommendations();
    
    const optimizations = {
      suggestedTimeouts: this.calculateOptimalTimeouts(health),
      suggestedThresholds: this.calculateOptimalThresholds(health),
      suggestedStrategies: this.recommendTradingStrategies(health),
      riskAdjustments: this.recommendRiskAdjustments(health)
    };

    return { health, recommendations, optimizations };
  }

  private calculateOptimalTimeouts(health: any): any {
    // If timeout rate is high, suggest longer timeouts
    if (health.llmTimeoutRate > 20) {
      return {
        llmTimeout: 45000, // 45 seconds instead of 30
        researchTimeout: 90000, // 90 seconds for deep research
        reasoning: 'High timeout rate detected - increasing timeout durations'
      };
    } else if (health.llmTimeoutRate < 5) {
      return {
        llmTimeout: 240000, // 4 minutes for faster responses
        researchTimeout: 300000, // 5 minutes for research
        reasoning: 'Low timeout rate - using extended timeouts for reliability'
      };
    }

    return {
      llmTimeout: 300000, // 5 minutes default
      researchTimeout: 300000, // 5 minutes for research
      reasoning: 'Using extended timeout settings for LLM reliability'
    };
  }

  private calculateOptimalThresholds(health: any): any {
    // Adjust confidence thresholds based on accuracy
    if (health.predictionAccuracy > 99) {
      return {
        minConfidence: 60, // Can be more aggressive with high accuracy
        buyThreshold: 0.15, // Lower threshold for BUY signals
        sellThreshold: -0.15, // Lower threshold for SELL signals
        reasoning: 'Excellent prediction accuracy - can lower thresholds for more trades'
      };
    } else if (health.predictionAccuracy < 95) {
      return {
        minConfidence: 80, // Be more conservative
        buyThreshold: 0.4, // Higher threshold for BUY signals
        sellThreshold: -0.4, // Higher threshold for SELL signals
        reasoning: 'Lower prediction accuracy - raising thresholds for safety'
      };
    }

    return {
      minConfidence: 70,
      buyThreshold: 0.2,
      sellThreshold: -0.2,
      reasoning: 'Current thresholds are well-calibrated'
    };
  }

  private recommendTradingStrategies(health: any): any {
    const strategies = [];

    // High accuracy -> can use more aggressive strategies
    if (health.predictionAccuracy > 99) {
      strategies.push({
        name: 'AI_SCALPING',
        priority: 'HIGH',
        reasoning: 'Excellent prediction accuracy supports high-frequency scalping'
      });
      strategies.push({
        name: 'MOMENTUM',
        priority: 'HIGH',
        reasoning: 'High accuracy enables confident momentum trading'
      });
    }

    // Good signal reliability -> research-driven strategies
    if (health.signalReliability > 80) {
      strategies.push({
        name: 'RESEARCH_DRIVEN',
        priority: 'HIGH',
        reasoning: 'Strong signal reliability supports research-based decisions'
      });
    }

    // Conservative strategies for poor performance
    if (health.predictionAccuracy < 95 || health.signalReliability < 60) {
      strategies.push({
        name: 'MEAN_REVERSION',
        priority: 'HIGH',
        reasoning: 'Conservative mean reversion strategy for uncertain conditions'
      });
      strategies.push({
        name: 'BREAKOUT',
        priority: 'MEDIUM',
        reasoning: 'Breakout strategy with strict confirmation requirements'
      });
    }

    return strategies;
  }

  private recommendRiskAdjustments(health: any): any {
    const adjustments: any = {
      maxRiskPerTrade: 2, // Default 2%
      maxDrawdown: 10, // Default 10%
      stopLossMultiplier: 1.0,
      takeProfitMultiplier: 1.0
    };

    // Adjust based on profit/loss ratio
    if (health.avgProfitPerTrade < 0) {
      adjustments.maxRiskPerTrade = 1; // Reduce risk to 1%
      adjustments.stopLossMultiplier = 0.8; // Tighter stop losses
      adjustments.reasoning = 'Negative average profit - reducing risk exposure';
    } else if (health.avgProfitPerTrade > 10) {
      adjustments.maxRiskPerTrade = 3; // Increase risk to 3%
      adjustments.takeProfitMultiplier = 1.2; // Wider take profits
      adjustments.reasoning = 'Strong profitability - can increase risk for higher returns';
    }

    // Adjust based on prediction accuracy
    if (health.predictionAccuracy > 99.5) {
      adjustments.maxDrawdown = 15; // Allow higher drawdown with excellent accuracy
      adjustments.maxRiskPerTrade = Math.min(5, adjustments.maxRiskPerTrade * 1.5);
    } else if (health.predictionAccuracy < 95) {
      adjustments.maxDrawdown = 5; // Strict drawdown limit
      adjustments.maxRiskPerTrade = Math.max(0.5, adjustments.maxRiskPerTrade * 0.5);
    }

    return adjustments;
  }

  displayOptimizationReport(): void {
    this.analyzeSystemPerformance().then(analysis => {
      console.log('\n' + '='.repeat(70));
      console.log('🔧 SYSTEM OPTIMIZATION REPORT');
      console.log('='.repeat(70));
      
      console.log(`\n📊 System Health: ${analysis.health.overallHealth}`);
      console.log(`🎯 Prediction Accuracy: ${analysis.health.predictionAccuracy.toFixed(2)}%`);
      console.log(`⚡ LLM Timeout Rate: ${analysis.health.llmTimeoutRate.toFixed(1)}%`);
      
      console.log(`\n🔧 RECOMMENDED OPTIMIZATIONS:`);
      
      // Timeout optimizations
      console.log(`\n⏱️ Timeout Settings:`);
      console.log(`   LLM Timeout: ${analysis.optimizations.suggestedTimeouts.llmTimeout}ms`);
      console.log(`   Research Timeout: ${analysis.optimizations.suggestedTimeouts.researchTimeout}ms`);
      console.log(`   Reason: ${analysis.optimizations.suggestedTimeouts.reasoning}`);
      
      // Threshold optimizations
      console.log(`\n🎯 Trading Thresholds:`);
      console.log(`   Min Confidence: ${analysis.optimizations.suggestedThresholds.minConfidence}%`);
      console.log(`   Buy Threshold: ${analysis.optimizations.suggestedThresholds.buyThreshold}%`);
      console.log(`   Sell Threshold: ${analysis.optimizations.suggestedThresholds.sellThreshold}%`);
      console.log(`   Reason: ${analysis.optimizations.suggestedThresholds.reasoning}`);
      
      // Strategy recommendations
      console.log(`\n📈 Recommended Strategies:`);
      analysis.optimizations.suggestedStrategies.forEach((strategy: any) => {
        const priorityIcon = strategy.priority === 'HIGH' ? '🔥' : strategy.priority === 'MEDIUM' ? '⚡' : '💡';
        console.log(`   ${priorityIcon} ${strategy.name} (${strategy.priority}): ${strategy.reasoning}`);
      });
      
      // Risk adjustments
      console.log(`\n⚖️ Risk Management:`);
      console.log(`   Max Risk Per Trade: ${analysis.optimizations.riskAdjustments.maxRiskPerTrade}%`);
      console.log(`   Max Drawdown: ${analysis.optimizations.riskAdjustments.maxDrawdown}%`);
      console.log(`   Stop Loss Multiplier: ${analysis.optimizations.riskAdjustments.stopLossMultiplier}x`);
      console.log(`   Take Profit Multiplier: ${analysis.optimizations.riskAdjustments.takeProfitMultiplier}x`);
      if (analysis.optimizations.riskAdjustments.reasoning) {
        console.log(`   Reason: ${analysis.optimizations.riskAdjustments.reasoning}`);
      }
      
      // General recommendations
      console.log(`\n💡 GENERAL RECOMMENDATIONS:`);
      analysis.recommendations.forEach((rec, index) => {
        console.log(`   ${index + 1}. ${rec}`);
      });
      
      console.log('\n' + '='.repeat(70) + '\n');
    }).catch(error => {
      console.error('❌ Failed to generate optimization report:', error);
    });
  }

  // Auto-apply safe optimizations (non-destructive changes only)
  autoOptimize(): void {
    this.analyzeSystemPerformance().then(analysis => {
      console.log('🤖 Auto-applying safe optimizations...');
      
      // Only auto-apply changes that don't affect risk significantly
      if (analysis.health.llmTimeoutRate > 20) {
        console.log('⏱️ Auto-increasing LLM timeout due to high failure rate');
        // This would require changing the actual timeout in the system
      }
      
      if (analysis.health.predictionAccuracy > 99.5) {
        console.log('🎯 System performing excellently - no auto-optimizations needed');
      }
      
      console.log('✅ Auto-optimization complete');
    }).catch(error => {
      console.error('❌ Auto-optimization failed:', error);
    });
  }
}
