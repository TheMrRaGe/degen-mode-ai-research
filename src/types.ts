// Types file to prevent circular dependencies

export interface DegenConfiguration {
  symbol: string;
  profitTarget: number;
  stopLoss: number;
  leverage: number;
  riskPerTrade: number;
  maxPositionSize: number;
  minConfidenceThreshold: number;
  enableScalping: boolean;
  enableSwing: boolean;
  enableMomentum: boolean;
  paperTradingMode: boolean;
  aggressiveMode: boolean;
  ultraAggressiveMode: boolean;
  fastMode: boolean;
  superFastMode: boolean;
  hyperFastMode: boolean;
  enableDynamicAdjustments: boolean;
  enableAdvancedTechnicals: boolean;
  enableAISignals: boolean;
  enableMarketStructureAnalysis: boolean;
  enableVolumeProfile: boolean;
  enableDeepLearning: boolean;
  enableMultiTimeframe: boolean;
  timeframes: string[];
  primaryTimeframe: string;
  confirmationTimeframes: string[];
  
  // Additional properties used in degen-mode
  maxRiskPerTrade: number;
  maxDailyLoss: number;
  maxDrawdown: number;
  minConfidenceScore: number;
  maxPositions: number;
  leverageMultiplier: number;
  emergencyStopLoss: number;
  aggressionLevel: number;
  adaptiveLearningRate: number;
  parameterOptimizationInterval: number;
  
  // Risk management properties
  maxLeverage: number;
  initialLeverageCap: number;
  portfolioNotionalMultiple: number;
  maxDailyLossPct: number;
  maxSessionDrawdownPct: number;
  
  // Dynamic parameters
  dynamicStopLoss: number;
  dynamicTakeProfit: number;
  quickScalpThreshold: number;
  trailingStopEnabled: boolean;
  trailingStopDistance: number;
  riskRewardRatio: number;
  scalingStopLoss: boolean;
  adaptiveProfitTargets: boolean;
  volatilityAdjustment: boolean;
  
  // Scalper parameters
  enable30MinScalper: boolean;
  scalpTimeLimit: number;
  scalpProfitThreshold: number;
  scalpOnlyIfPositive: boolean;
  
  // Research parameters
  enableDeepResearch: boolean;
  researchFrequency: number;
  researchTriggers: {
    significantPriceMove: number;
    lowConfidenceThreshold: number;
    volatilityThreshold: number;
    newsEventDetected: boolean;
  };
  researchDepth: number;
  researchBreadth: number;
  maxResearchTime: number;
  tradeFrequency: number;
  aiPredictionFrequency: number;
}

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
