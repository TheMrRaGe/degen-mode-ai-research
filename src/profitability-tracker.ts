// src/profitability-tracker.ts
const Database = require('better-sqlite3');

export interface ProfitabilityMetrics {
  totalTrades: number;
  winRate: number;
  profitFactor: number;
  sharpeRatio: number;
  maxDrawdown: number;
  totalProfit: number;
  averageProfit: number;
  averageLoss: number;
}

export interface TradeResult {
  signal: string;
  predictedPrice: number;
  actualPrice: number;
  profit: number;
  profitPercentage: number;
  timestamp: string;
}

export interface TradeData {
  prediction_time: string;
  current_price: number;
  predicted_price: number;
  signal: string;
  confidence: number;
  actual_price: number;
  profit_loss: number;
  profit_percentage: number;
  signal_correct: number;
}

export class ProfitabilityTracker {
  private db: any;

  constructor() {
    this.db = new Database('research.db');
  }

  async trackTrade(
    signal: string,
    predictedPrice: number,
    actualPrice: number,
    confidence: number,
    timestamp: string
  ): Promise<TradeResult> {
    const profit = this.calculateProfit(signal, predictedPrice, actualPrice);
    const profitPercentage = (profit / actualPrice) * 100;

    const insertStmt = this.db.prepare(`
      INSERT INTO trading_signals (
        prediction_time, current_price, predicted_price, signal, confidence, 
        actual_price, profit_loss, profit_percentage, signal_correct
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    insertStmt.run(
      timestamp,
      predictedPrice,
      predictedPrice,
      signal,
      confidence,
      actualPrice,
      profit,
      profitPercentage,
      profit > 0 ? 1 : 0
    );

    return {
      signal,
      predictedPrice,
      actualPrice,
      profit,
      profitPercentage,
      timestamp
    };
  }

  private calculateProfit(signal: string, predictedPrice: number, actualPrice: number): number {
    if (signal === 'BUY') {
      return actualPrice - predictedPrice;
    } else if (signal === 'SELL') {
      return predictedPrice - actualPrice;
    }
    return 0;
  }

  getProfitabilityMetrics(): ProfitabilityMetrics {
    const trades = this.db.prepare(`
      SELECT * FROM trading_signals 
      WHERE actual_price IS NOT NULL 
      ORDER BY prediction_time DESC
    `).all() as TradeData[];

    if (trades.length === 0) {
      return {
        totalTrades: 0,
        winRate: 0,
        profitFactor: 0,
        sharpeRatio: 0,
        maxDrawdown: 0,
        totalProfit: 0,
        averageProfit: 0,
        averageLoss: 0
      };
    }

    const totalTrades = trades.length;
    const winningTrades = trades.filter((t: TradeData) => t.profit_loss > 0);
    const losingTrades = trades.filter((t: TradeData) => t.profit_loss <= 0);

    const winRate = (winningTrades.length / totalTrades) * 100;
    const totalProfit = trades.reduce((sum: number, t: TradeData) => sum + t.profit_loss, 0);
    
    const averageProfit = winningTrades.length > 0 
      ? winningTrades.reduce((sum: number, t: TradeData) => sum + t.profit_loss, 0) / winningTrades.length 
      : 0;

    const averageLoss = losingTrades.length > 0 
      ? Math.abs(losingTrades.reduce((sum: number, t: TradeData) => sum + t.profit_loss, 0)) / losingTrades.length 
      : 0;

    const profitFactor = averageLoss > 0 ? averageProfit / averageLoss : 0;

    // Calculate Sharpe Ratio (simplified)
    const returns = trades.map((t: TradeData) => t.profit_percentage);
    const avgReturn = returns.reduce((sum: number, r: number) => sum + r, 0) / returns.length;
    const variance = returns.reduce((sum: number, r: number) => sum + Math.pow(r - avgReturn, 2), 0) / returns.length;
    const sharpeRatio = Math.sqrt(variance) > 0 ? avgReturn / Math.sqrt(variance) : 0;

    // Calculate Max Drawdown
    let maxDrawdown = 0;
    let peak = 0;
    let current = 0;
    
    for (const trade of trades) {
      current += trade.profit_loss;
      if (current > peak) peak = current;
      const drawdown = peak - current;
      if (drawdown > maxDrawdown) maxDrawdown = drawdown;
    }

    return {
      totalTrades,
      winRate: parseFloat(winRate.toFixed(2)),
      profitFactor: parseFloat(profitFactor.toFixed(2)),
      sharpeRatio: parseFloat(sharpeRatio.toFixed(2)),
      maxDrawdown: parseFloat(maxDrawdown.toFixed(2)),
      totalProfit: parseFloat(totalProfit.toFixed(2)),
      averageProfit: parseFloat(averageProfit.toFixed(2)),
      averageLoss: parseFloat(averageLoss.toFixed(2))
    };
  }

  generateImprovementFeedback(): string {
    const metrics = this.getProfitabilityMetrics();
    
    if (metrics.totalTrades === 0) {
      return "No trades recorded yet. Start trading to generate feedback.";
    }

    let feedback: string[] = [];

    if (metrics.winRate < 50) {
      feedback.push("Win rate is below 50%. Consider adjusting signal thresholds or confidence levels.");
    }

    if (metrics.profitFactor < 1.5) {
      feedback.push("Profit factor is low. Focus on higher probability trades and reduce position sizes.");
    }

    if (metrics.sharpeRatio < 1) {
      feedback.push("Sharpe ratio indicates high risk. Consider reducing trade frequency or improving signal quality.");
    }

    if (metrics.maxDrawdown > 10) {
      feedback.push("High drawdown detected. Implement stricter risk management and stop-losses.");
    }

    if (feedback.length === 0) {
      feedback.push("Trading performance is good. Continue monitoring and optimizing.");
    }

    return feedback.join(" ");
  }
}
