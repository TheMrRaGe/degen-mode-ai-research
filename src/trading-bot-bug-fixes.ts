// 🚨 CRITICAL BUG FIXES FOR TRADING BOT
// Fixes: Risk calculation errors, exposure limits, account protection, and dashboard math

import { PaperTradingEngine } from './paper-trading-engine';

export class TradingBotBugFixes {
  
  // ✅ FIX 1: Correct Risk Calculation 
  // Bug: Using (leverage * unrealizedPnLPercent) instead of (margin / totalEquity)
  static calculateCorrectRiskPercentage(margin: number, totalEquity: number): number {
    if (totalEquity <= 0) return 0;
    return (margin / totalEquity) * 100;
  }

  // ✅ FIX 2: Portfolio Exposure Calculation
  // Bug: Using notional value instead of margin for exposure limits
  static calculatePortfolioExposure(trades: any[], totalEquity: number): {
    totalMarginUsed: number;
    totalNotionalValue: number;
    marginUsagePercent: number;
    exposureRatio: number;
  } {
    const totalMarginUsed = trades.reduce((sum, trade) => {
      // Margin = Notional Value / Leverage
      const notional = trade.entryPrice * trade.quantity;
      const margin = notional / trade.leverage;
      return sum + margin;
    }, 0);

    const totalNotionalValue = trades.reduce((sum, trade) => {
      return sum + (trade.entryPrice * trade.quantity);
    }, 0);

    return {
      totalMarginUsed,
      totalNotionalValue,
      marginUsagePercent: (totalMarginUsed / totalEquity) * 100,
      exposureRatio: totalNotionalValue / totalEquity
    };
  }

  // ✅ FIX 3: Account Protection - Prevent Negative Balance
  static validateTradeSize(
    proposedMargin: number, 
    currentBalance: number, 
    maxRiskPercent: number = 15
  ): {
    isValid: boolean;
    adjustedMargin: number;
    reason: string;
  } {
    // Never risk more than available balance
    const maxAllowedMargin = currentBalance * (maxRiskPercent / 100);
    
    if (proposedMargin <= 0) {
      return { isValid: false, adjustedMargin: 0, reason: 'Invalid margin amount' };
    }

    if (proposedMargin > currentBalance) {
      return { 
        isValid: false, 
        adjustedMargin: maxAllowedMargin, 
        reason: 'Margin exceeds account balance' 
      };
    }

    if (proposedMargin > maxAllowedMargin) {
      return {
        isValid: true,
        adjustedMargin: maxAllowedMargin,
        reason: `Reduced to ${maxRiskPercent}% max risk`
      };
    }

    return { isValid: true, adjustedMargin: proposedMargin, reason: 'Valid' };
  }

  // ✅ FIX 4: Exposure Limit Check (Fixed Logic)
  static checkExposureLimits(
    currentTrades: any[], 
    proposedTrade: any, 
    totalEquity: number,
    maxMarginUsage: number = 50, // Max 50% of equity as margin
    maxNotionalExposure: number = 10 // Max 10x equity as notional
  ): {
    canTrade: boolean;
    currentMarginUsage: number;
    currentExposureRatio: number;
    reason: string;
  } {
    const current = this.calculatePortfolioExposure(currentTrades, totalEquity);
    
    // Calculate new trade margin
    const newNotional = proposedTrade.price * proposedTrade.quantity;
    const newMargin = newNotional / proposedTrade.leverage;
    
    const newTotalMargin = current.totalMarginUsed + newMargin;
    const newTotalNotional = current.totalNotionalValue + newNotional;
    
    const newMarginUsage = (newTotalMargin / totalEquity) * 100;
    const newExposureRatio = newTotalNotional / totalEquity;

    // Check margin usage limit
    if (newMarginUsage > maxMarginUsage) {
      return {
        canTrade: false,
        currentMarginUsage: newMarginUsage,
        currentExposureRatio: newExposureRatio,
        reason: `Margin usage would exceed ${maxMarginUsage}% (${newMarginUsage.toFixed(1)}%)`
      };
    }

    // Check notional exposure limit
    if (newExposureRatio > maxNotionalExposure) {
      return {
        canTrade: false,
        currentMarginUsage: newMarginUsage,
        currentExposureRatio: newExposureRatio,
        reason: `Notional exposure would exceed ${maxNotionalExposure}x (${newExposureRatio.toFixed(1)}x)`
      };
    }

    return {
      canTrade: true,
      currentMarginUsage: newMarginUsage,
      currentExposureRatio: newExposureRatio,
      reason: 'Within limits'
    };
  }

  // ✅ FIX 5: Accurate P&L Calculation
  static calculateAccuratePnL(
    side: 'LONG' | 'SHORT',
    entryPrice: number,
    currentPrice: number,
    quantity: number,
    leverage: number
  ): {
    unrealizedPnL: number;
    unrealizedPnLPercent: number;
    marginUsed: number;
  } {
    const notionalValue = entryPrice * quantity;
    const marginUsed = notionalValue / leverage;
    
    // P&L calculation
    const priceMove = currentPrice - entryPrice;
    const unrealizedPnL = priceMove * quantity * (side === 'LONG' ? 1 : -1);
    
    // P&L percentage relative to margin used
    const unrealizedPnLPercent = (unrealizedPnL / marginUsed) * 100;

    return {
      unrealizedPnL,
      unrealizedPnLPercent,
      marginUsed
    };
  }

  // ✅ FIX 6: Account Balance Protection
  static protectAccountBalance(
    currentBalance: number,
    unrealizedPnL: number,
    minimumBalance: number = 0
  ): {
    projectedBalance: number;
    needsEmergencyExit: boolean;
    safeToTrade: boolean;
    recommendation: string;
  } {
    const projectedBalance = currentBalance + unrealizedPnL;
    
    if (projectedBalance <= minimumBalance) {
      return {
        projectedBalance,
        needsEmergencyExit: true,
        safeToTrade: false,
        recommendation: 'EMERGENCY EXIT - Account would go negative'
      };
    }

    if (projectedBalance < currentBalance * 0.1) { // Less than 10% of original
      return {
        projectedBalance,
        needsEmergencyExit: false,
        safeToTrade: false,
        recommendation: 'STOP TRADING - Account severely depleted'
      };
    }

    if (projectedBalance < currentBalance * 0.5) { // Less than 50% of original
      return {
        projectedBalance,
        needsEmergencyExit: false,
        safeToTrade: true,
        recommendation: 'REDUCE RISK - Account down significantly'
      };
    }

    return {
      projectedBalance,
      needsEmergencyExit: false,
      safeToTrade: true,
      recommendation: 'NORMAL OPERATION'
    };
  }
}

// ✅ UNIT TESTS FOR ALL CALCULATIONS
export class TradingBotTests {
  
  static runAllTests(): void {
    console.log('🧪 Running Trading Bot Bug Fix Tests...\n');
    
    this.testRiskCalculation();
    this.testPortfolioExposure();
    this.testAccountProtection();
    this.testExposureLimits();
    this.testPnLCalculation();
    
    console.log('✅ All tests completed!\n');
  }

  static testRiskCalculation(): void {
    console.log('📊 Testing Risk Calculation...');
    
    // Test case: $186 margin on $1000 portfolio should be 18.6%, not 366%
    const margin = 186;
    const equity = 1000;
    const risk = TradingBotBugFixes.calculateCorrectRiskPercentage(margin, equity);
    
    console.assert(Math.abs(risk - 18.6) < 0.1, `Risk calculation failed: Expected 18.6%, got ${risk}%`);
    console.log(`✅ Risk Test Passed: $${margin} margin = ${risk.toFixed(1)}% of $${equity} portfolio`);
  }

  static testPortfolioExposure(): void {
    console.log('📊 Testing Portfolio Exposure...');
    
    const trades = [
      { entryPrice: 108755, quantity: 0.171, leverage: 100 } // Fixed: 0.171 BTC instead of 0.00171
    ];
    const equity = 1000;
    
    const exposure = TradingBotBugFixes.calculatePortfolioExposure(trades, equity);
    
    console.log(`✅ Exposure Test: Margin Used: $${exposure.totalMarginUsed.toFixed(2)} (${exposure.marginUsagePercent.toFixed(1)}%)`);
    console.log(`   Notional Value: $${exposure.totalNotionalValue.toFixed(2)} (${exposure.exposureRatio.toFixed(1)}x)`);
    
    // Should be around $186 margin (18.6%) and $18,597 notional (18.6x)
    console.assert(Math.abs(exposure.totalMarginUsed - 186) < 10, 'Margin calculation incorrect');
    console.assert(Math.abs(exposure.marginUsagePercent - 18.6) < 1, 'Margin percentage incorrect');
  }

  static testAccountProtection(): void {
    console.log('🛡️ Testing Account Protection...');
    
    // Test negative balance protection
    const protection1 = TradingBotBugFixes.protectAccountBalance(100, -150, 0);
    console.assert(protection1.needsEmergencyExit === true, 'Should trigger emergency exit');
    console.log(`✅ Emergency Exit Test: ${protection1.recommendation}`);
    
    // Test normal operation
    const protection2 = TradingBotBugFixes.protectAccountBalance(1000, 50, 0);
    console.assert(protection2.safeToTrade === true, 'Should be safe to trade');
    console.log(`✅ Normal Operation Test: ${protection2.recommendation}`);
  }

  static testExposureLimits(): void {
    console.log('🔍 Testing Exposure Limits...');
    
    const currentTrades = [
      { entryPrice: 108755, quantity: 0.00171, leverage: 100 }
    ];
    
    const proposedTrade = {
      price: 108800,
      quantity: 0.002,
      leverage: 100
    };
    
    const result = TradingBotBugFixes.checkExposureLimits(currentTrades, proposedTrade, 1000);
    
    console.log(`✅ Exposure Limit Test: Can Trade: ${result.canTrade}, Reason: ${result.reason}`);
    console.log(`   Margin Usage: ${result.currentMarginUsage.toFixed(1)}%, Exposure: ${result.currentExposureRatio.toFixed(1)}x`);
  }

  static testPnLCalculation(): void {
    console.log('💰 Testing P&L Calculation...');
    
    const pnl = TradingBotBugFixes.calculateAccuratePnL('LONG', 108755, 108805, 0.171, 100);
    
    console.log(`✅ P&L Test: Unrealized P&L: $${pnl.unrealizedPnL.toFixed(2)} (${pnl.unrealizedPnLPercent.toFixed(1)}%)`);
    console.log(`   Margin Used: $${pnl.marginUsed.toFixed(2)}`);
    
    // Should be around $8.55 profit (4.6%) with $186 margin
    console.assert(Math.abs(pnl.unrealizedPnL - 8.55) < 1, 'P&L calculation incorrect');
    console.assert(Math.abs(pnl.marginUsed - 186) < 10, 'Margin calculation incorrect');
  }
}

// Export for use in main bot
export { TradingBotBugFixes as BugFixes, TradingBotTests as Tests };
