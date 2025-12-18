// Advanced Risk Management System
const Database = require('better-sqlite3');

export interface RiskParameters {
  maxPositionSize: number;
  stopLossPercent: number;
  maxCorrelation: number;
  drawdownLimit: number;
  volatilityMultiplier: number;
}

export interface Position {
  symbol: string;
  size: number;
  entryPrice: number;
  currentPrice: number;
  unrealizedPnL: number;
  stopLoss: number;
  timestamp: string;
}

export class AdvancedRiskManager {
  private db: any;
  private riskParams: RiskParameters;
  
  constructor(dbPath: string) {
    this.db = new Database(dbPath);
    this.riskParams = {
      maxPositionSize: 0.05, // 5% max position
      stopLossPercent: 0.02, // 2% stop loss
      maxCorrelation: 0.7, // 70% max correlation
      drawdownLimit: 0.15, // 15% max drawdown
      volatilityMultiplier: 2.5 // ATR multiplier
    };
    this.initializeTables();
  }

  private initializeTables(): void {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS positions (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        symbol TEXT,
        size REAL,
        entry_price REAL,
        current_price REAL,
        unrealized_pnl REAL,
        stop_loss REAL,
        timestamp TEXT DEFAULT CURRENT_TIMESTAMP
      );

      CREATE TABLE IF NOT EXISTS risk_events (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        event_type TEXT,
        severity TEXT,
        description TEXT,
        action_taken TEXT,
        timestamp TEXT DEFAULT CURRENT_TIMESTAMP
      );
    `);
  }

  // Calculate optimal position size using Kelly Criterion
  calculatePositionSize(
    winRate: number,
    avgWin: number,
    avgLoss: number,
    portfolioValue: number,
    currentVolatility: number
  ): number {
    // Kelly Criterion: f = (bp - q) / b
    // where b = odds, p = win probability, q = loss probability
    const kellyF = (winRate * avgWin - (1 - winRate) * avgLoss) / avgWin;
    
    // Be conservative - use 25% of Kelly recommendation
    const conservativeF = Math.min(kellyF * 0.25, this.riskParams.maxPositionSize);
    
    // Adjust for volatility
    const volatilityAdjustment = Math.max(0.3, 1 - (currentVolatility - 0.2) * 2);
    
    return portfolioValue * conservativeF * volatilityAdjustment;
  }

  // Dynamic stop-loss calculation
  calculateStopLoss(
    entryPrice: number,
    atr: number,
    volatilityRegime: 'low' | 'medium' | 'high',
    direction: 'long' | 'short'
  ): number {
    let stopDistance: number;
    
    switch (volatilityRegime) {
      case 'low':
        stopDistance = Math.max(atr * 2, entryPrice * 0.015); // Min 1.5%
        break;
      case 'medium':
        stopDistance = atr * this.riskParams.volatilityMultiplier;
        break;
      case 'high':
        stopDistance = Math.min(atr * 4, entryPrice * 0.05); // Max 5%
        break;
    }
    
    return direction === 'long' 
      ? entryPrice - stopDistance
      : entryPrice + stopDistance;
  }

  // Check if portfolio exceeds risk limits
  checkRiskLimits(positions: Position[], portfolioValue: number): {
    withinLimits: boolean;
    violations: string[];
    recommendations: string[];
  } {
    const violations: string[] = [];
    const recommendations: string[] = [];
    
    // Check individual position sizes
    positions.forEach(pos => {
      const positionValue = Math.abs(pos.size * pos.currentPrice);
      const positionPercent = positionValue / portfolioValue;
      
      if (positionPercent > this.riskParams.maxPositionSize) {
        violations.push(`${pos.symbol} position (${(positionPercent * 100).toFixed(1)}%) exceeds max size`);
        recommendations.push(`Reduce ${pos.symbol} position to ${(this.riskParams.maxPositionSize * 100).toFixed(1)}%`);
      }
    });
    
    // Check total portfolio drawdown
    const totalUnrealizedPnL = positions.reduce((sum, pos) => sum + pos.unrealizedPnL, 0);
    const drawdownPercent = Math.abs(totalUnrealizedPnL) / portfolioValue;
    
    if (totalUnrealizedPnL < 0 && drawdownPercent > this.riskParams.drawdownLimit) {
      violations.push(`Portfolio drawdown (${(drawdownPercent * 100).toFixed(1)}%) exceeds limit`);
      recommendations.push('Consider closing losing positions or reducing exposure');
    }
    
    // Check correlation limits (simplified - would need price correlation matrix)
    const cryptoExposure = positions
      .filter(pos => ['BTC', 'ETH', 'SOL'].includes(pos.symbol))
      .reduce((sum, pos) => sum + Math.abs(pos.size * pos.currentPrice), 0) / portfolioValue;
    
    if (cryptoExposure > 0.8) {
      violations.push(`Crypto concentration (${(cryptoExposure * 100).toFixed(1)}%) too high`);
      recommendations.push('Diversify into non-correlated assets');
    }
    
    return {
      withinLimits: violations.length === 0,
      violations,
      recommendations
    };
  }

  // Emergency risk controls
  emergencyStopCheck(
    currentPrice: number,
    positions: Position[],
    portfolioValue: number
  ): { triggerEmergencyStop: boolean; reason: string } {
    // Flash crash detection
    const priceDropThreshold = 0.1; // 10% in short time
    
    // Circuit breaker for extreme moves
    for (const pos of positions) {
      const priceChange = Math.abs(currentPrice - pos.entryPrice) / pos.entryPrice;
      if (priceChange > priceDropThreshold) {
        return {
          triggerEmergencyStop: true,
          reason: `Extreme price movement detected: ${(priceChange * 100).toFixed(1)}%`
        };
      }
    }
    
    // Portfolio-wide stop
    const totalDrawdown = positions.reduce((sum, pos) => {
      return sum + Math.min(0, pos.unrealizedPnL);
    }, 0);
    
    if (Math.abs(totalDrawdown) / portfolioValue > 0.2) { // 20% portfolio stop
      return {
        triggerEmergencyStop: true,
        reason: `Portfolio drawdown exceeds emergency threshold: ${(Math.abs(totalDrawdown) / portfolioValue * 100).toFixed(1)}%`
      };
    }
    
    return { triggerEmergencyStop: false, reason: '' };
  }

  // Log risk events for analysis
  logRiskEvent(
    eventType: string,
    severity: 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL',
    description: string,
    actionTaken: string
  ): void {
    const stmt = this.db.prepare(`
      INSERT INTO risk_events (event_type, severity, description, action_taken)
      VALUES (?, ?, ?, ?)
    `);
    stmt.run(eventType, severity, description, actionTaken);
    
    console.log(`[RISK MANAGER] ${severity}: ${description} | Action: ${actionTaken}`);
  }

  // Get risk metrics for dashboard
  getRiskMetrics(positions: Position[], portfolioValue: number): {
    totalExposure: number;
    largestPosition: number;
    unrealizedPnL: number;
    portfolioDrawdown: number;
    riskScore: number; // 0-100 scale
  } {
    const totalExposure = positions.reduce((sum, pos) => 
      sum + Math.abs(pos.size * pos.currentPrice), 0
    );
    
    const largestPosition = Math.max(...positions.map(pos => 
      Math.abs(pos.size * pos.currentPrice) / portfolioValue
    ));
    
    const unrealizedPnL = positions.reduce((sum, pos) => sum + pos.unrealizedPnL, 0);
    const portfolioDrawdown = Math.abs(Math.min(0, unrealizedPnL)) / portfolioValue;
    
    // Risk score calculation (0 = safe, 100 = maximum risk)
    let riskScore = 0;
    riskScore += largestPosition * 100; // Position concentration
    riskScore += portfolioDrawdown * 200; // Drawdown impact
    riskScore += Math.min(50, (totalExposure / portfolioValue - 1) * 100); // Leverage
    
    return {
      totalExposure,
      largestPosition,
      unrealizedPnL,
      portfolioDrawdown,
      riskScore: Math.min(100, riskScore)
    };
  }
}

// Usage example
export function integrateRiskManagement(): void {
  const riskManager = new AdvancedRiskManager('research.db');
  
  // Example position
  const positions: Position[] = [
    {
      symbol: 'BTC',
      size: 0.1,
      entryPrice: 120000,
      currentPrice: 121734,
      unrealizedPnL: 173.4,
      stopLoss: 117600,
      timestamp: new Date().toISOString()
    }
  ];
  
  const portfolioValue = 100000;
  
  // Check risk limits
  const riskCheck = riskManager.checkRiskLimits(positions, portfolioValue);
  if (!riskCheck.withinLimits) {
    riskManager.logRiskEvent(
      'RISK_LIMIT_VIOLATION',
      'HIGH',
      riskCheck.violations.join('; '),
      riskCheck.recommendations.join('; ')
    );
  }
  
  // Emergency stop check
  const emergencyCheck = riskManager.emergencyStopCheck(121734, positions, portfolioValue);
  if (emergencyCheck.triggerEmergencyStop) {
    riskManager.logRiskEvent(
      'EMERGENCY_STOP',
      'CRITICAL',
      emergencyCheck.reason,
      'Liquidating all positions'
    );
  }
  
  // Calculate new position size for next trade
  const optimalSize = riskManager.calculatePositionSize(
    0.65, // 65% win rate
    150,  // $150 average win
    75,   // $75 average loss  
    portfolioValue,
    0.25  // 25% current volatility
  );
  
  console.log(`Optimal position size: $${optimalSize.toFixed(2)}`);
}
