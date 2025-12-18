/**
 * Solana Jupiter Futures Fee Calculator
 * Handles realistic fee calculations for Solana-based Bitcoin futures trading on Jupiter
 */

import RealTimeSolanaDataFetcher, { NetworkCongestion } from './real-time-solana-data';

export interface SolanaFeeConfig {
  // Jupiter PERPETUALS trading fees (OFFICIAL: https://support.jup.ag/hc/en-us/articles/18735045234588-Fees)
  jupiterBaseFee: number; // Base fee 0.06% per action (entry, exit, TP/SL, liquidation)
  jupiterPriceImpactRange: [number, number]; // [min, max] price impact fee range
  jupiterBorrowRateHourly: number; // Hourly borrow fee for leveraged positions (0.01% per hour)
  
  // Solana network fees
  baseGasFee: number; // Base transaction fee in SOL
  priorityFeeMultiplier: number; // Multiplier for priority fees during congestion
  computeUnitPrice: number; // Price per compute unit in microlamports
  
  // SOL price for USD conversion
  solPriceUSD: number; // Current SOL price in USD
  
  // Fee estimation parameters
  transactionsPerTrade: number; // Number of transactions per complete trade (open + close)
  averageComputeUnits: number; // Average compute units per transaction
}

export class SolanaJupiterFeeCalculator {
  private config: SolanaFeeConfig;
  private realTimeDataFetcher: RealTimeSolanaDataFetcher;
  private lastDataUpdate: number = 0;
  private readonly UPDATE_INTERVAL = 60000; // Update every 60 seconds

  constructor(config?: Partial<SolanaFeeConfig>) {
    this.realTimeDataFetcher = new RealTimeSolanaDataFetcher();
    
    this.config = {
      // Jupiter PERPETUALS trading fees (OFFICIAL: https://support.jup.ag/hc/en-us/articles/18735045234588-Fees)
      jupiterBaseFee: 0.0006, // 0.06% per action: entry, exit, TP/SL, liquidation
      jupiterPriceImpactRange: [0.00001, 0.005], // 0.001% min to 0.5% max (depends on OI imbalance)
      jupiterBorrowRateHourly: 0.0001, // 0.01% per hour for leveraged positions
      
      // Solana network fees (very low)
      baseGasFee: 0.000005, // 5000 lamports = 0.000005 SOL
      priorityFeeMultiplier: 1.5, // 1.5x during normal congestion
      computeUnitPrice: 0, // 0 microlamports per compute unit
      
      // SOL price estimation (will be updated from real-time data)
      solPriceUSD: 100, // Initial fallback price
      
      // Trade execution parameters
      transactionsPerTrade: 2, // Open position + Close position
      averageComputeUnits: 5000, // Realistic compute units per transaction
      
      ...config
    };

    console.log('💰 Solana Jupiter Fee Calculator initialized with real-time data fetcher');
  }

  /**
   * Get fresh and current fees for a specific trade
   * Should be called right before trade execution for maximum accuracy
   */
  async getFreshFeesForTrade(
    quantity: number,
    entryPrice: number,
    exitPrice: number = entryPrice,
    leverage: number = 1
  ): Promise<{
    jupiterFees: number;
    networkFees: number;
    totalFees: number;
    solPrice: number;
    networkCongestion: NetworkCongestion;
    feePercentage: number;
    details: any;
  }> {
    try {
      // Force refresh current network and Jupiter data
      const freshData = await this.realTimeDataFetcher.refreshData();
      
      // Update config with fresh data
      this.config.solPriceUSD = freshData.solana.solPrice;
      this.config.baseGasFee = freshData.solana.baseFee / 1_000_000_000; // Convert lamports to SOL
      this.config.computeUnitPrice = freshData.solana.computeUnitPrice;
      
      // Update Jupiter trading fee from real data
      const jupiterTotalFee = freshData.jupiter.platformFeeRate + freshData.jupiter.routingFeeRate;
      this.config.jupiterBaseFee = Math.max(0.00005, Math.min(0.0005, jupiterTotalFee)); // Clamp between 0.005% and 0.05%
      
      // Adjust priority multiplier based on network congestion
      const congestionMultipliers: { [key: string]: number } = {
        low: 1.0,
        normal: 1.5,
        high: 2.5,
        extreme: 4.0
      };
      this.config.priorityFeeMultiplier = congestionMultipliers[freshData.solana.networkCongestion] || 1.5;
      
      // Calculate fees with fresh data
      const fees = await this.calculateTotalTradingFees(entryPrice, exitPrice, quantity, leverage, freshData.solana.networkCongestion);
      
      const notionalValue = entryPrice * quantity;
      const feePercentage = (fees.totalFees / notionalValue) * 100;
      
      return {
        jupiterFees: fees.jupiterFees,
        networkFees: fees.networkFees,
        totalFees: fees.totalFees,
        solPrice: freshData.solana.solPrice,
        networkCongestion: freshData.solana.networkCongestion,
        feePercentage,
        details: {
          ...fees.feeBreakdown,
          computeUnitPrice: freshData.solana.computeUnitPrice,
          priorityFee: freshData.solana.priorityFee,
          jupiterPlatformFee: freshData.jupiter.platformFeeRate,
          jupiterRoutingFee: freshData.jupiter.routingFeeRate,
          slippageTolerance: freshData.jupiter.slippageTolerance
        }
      };
    } catch (error) {
      console.error('❌ Error fetching fresh fees:', error);
      // Fallback to estimated fees
      const fees = await this.calculateTotalTradingFees(entryPrice, exitPrice, quantity, leverage);
      const notionalValue = entryPrice * quantity;
      return {
        jupiterFees: fees.jupiterFees,
        networkFees: fees.networkFees,
        totalFees: fees.totalFees,
        solPrice: this.config.solPriceUSD,
        networkCongestion: 'normal',
        feePercentage: (fees.totalFees / notionalValue) * 100,
        details: fees.feeBreakdown
      };
    }
  }

  /**
   * Update fee configuration with real-time Solana data
   */
  async updateRealTimeData(): Promise<void> {
    const now = Date.now();
    
    // Only update if enough time has passed
    if (now - this.lastDataUpdate < this.UPDATE_INTERVAL) {
      return;
    }

    try {
      // Get current Solana network data
      const solanaData = await this.realTimeDataFetcher.getCurrentNetworkData();

      // Update SOL price
      this.config.solPriceUSD = solanaData.solPrice;
      
      // Update network fees based on real data
      this.config.baseGasFee = solanaData.baseFee / 1_000_000_000; // Convert lamports to SOL
      // Note: Keep computeUnitPrice at default (0) for Jupiter swaps as they typically don't require priority compute units
      
      // Jupiter fees remain at configured defaults (real-time Jupiter fee data would require Jupiter API integration)
      // this.config.jupiterTradingFee = 0.0001; // Already set in constructor
      
      // Adjust priority fee multiplier based on congestion
      const congestionMultipliers: { [key: string]: number } = {
        low: 1.0,
        normal: 1.5,
        high: 2.5,
        extreme: 4.0
      };
      this.config.priorityFeeMultiplier = congestionMultipliers[solanaData.networkCongestion] || 1.5;

      this.lastDataUpdate = now;
      
      console.log(`✅ Updated Solana data: $${solanaData.solPrice}, Base: ${solanaData.baseFee} lamports, Priority: ${Math.round(this.config.priorityFeeMultiplier * 1000)} μlamports`);
    } catch (error) {
      console.log('⚠️ Using default network fees');
      // Keep existing config values on error
    }
  }

  /**
   * Calculate total trading fees for a Jupiter futures position
   */
  async calculateTotalTradingFees(
    entryPrice: number,
    exitPrice: number,
    quantity: number,
    leverage: number = 1,
    networkCongestion?: NetworkCongestion
  ): Promise<{
    jupiterFees: number;
    networkFees: number;
    totalFees: number;
    feeBreakdown: {
      entryTradingFee: number;
      exitTradingFee: number;
      gasFeesUSD: number;
      priorityFeesUSD: number;
    };
  }> {
    // Update with real-time data first
    await this.updateRealTimeData();
    
    // Use real-time congestion if not provided
    const actualCongestion: NetworkCongestion = networkCongestion || (await this.realTimeDataFetcher.getCurrentNetworkData()).networkCongestion;
    
    // Calculate Jupiter trading fees (in USD)
    const entryNotional = entryPrice * quantity;
    const exitNotional = exitPrice * quantity;
    
    // Dynamic fee based on market conditions and trade size
    const dynamicFeeRate = this.calculateDynamicJupiterFee(entryNotional, actualCongestion);
    
    const entryTradingFee = entryNotional * dynamicFeeRate;
    const exitTradingFee = exitNotional * dynamicFeeRate;
    let jupiterFees = entryTradingFee + exitTradingFee;
    
    // SANITY CHECK: Jupiter fees should never exceed 1% of notional value
    const maxAllowedFees = (entryNotional + exitNotional) * 0.01; // 1% max
    if (jupiterFees > maxAllowedFees) {
      console.warn(`⚠️ Jupiter fees capped: ${jupiterFees.toFixed(4)} USD -> ${maxAllowedFees.toFixed(4)} USD (exceeded 1% threshold)`);
      jupiterFees = maxAllowedFees;
    }

    // Calculate Solana network fees
    const networkFees = this.calculateSolanaNetworkFees(actualCongestion);

    const feeBreakdown = {
      entryTradingFee,
      exitTradingFee,
      gasFeesUSD: networkFees.gasFeesUSD,
      priorityFeesUSD: networkFees.priorityFeesUSD
    };

    return {
      jupiterFees,
      networkFees: networkFees.totalNetworkFeesUSD,
      totalFees: jupiterFees + networkFees.totalNetworkFeesUSD,
      feeBreakdown
    };
  }

  /**
   * Calculate dynamic Jupiter trading fee based on market conditions
   */
  private calculateDynamicJupiterFee(
    notionalValue: number,
    congestion: NetworkCongestion
  ): number {
    let feeRate = this.config.jupiterBaseFee;

    // Adjust for network congestion (affects liquidity and spreads)
    switch (congestion) {
      case 'low':
        feeRate = Math.max(this.config.jupiterPriceImpactRange[0], feeRate * 0.8);
        break;
      case 'high':
        feeRate = Math.min(this.config.jupiterPriceImpactRange[1], feeRate * 1.5);
        break;
      case 'extreme':
        feeRate = Math.min(this.config.jupiterPriceImpactRange[1], feeRate * 2.0);
        break;
      default: // normal
        break;
    }

    // Volume-based fee reduction (larger trades get better rates)
    if (notionalValue > 100000) { // $100k+ trades
      feeRate *= 0.8; // 20% reduction
    } else if (notionalValue > 50000) { // $50k+ trades
      feeRate *= 0.9; // 10% reduction
    }

    return Math.max(this.config.jupiterPriceImpactRange[0], 
           Math.min(this.config.jupiterPriceImpactRange[1], feeRate));
  }

  /**
   * Get priority fee multiplier based on network congestion
   */
  private getPriorityMultiplier(congestion: NetworkCongestion): number {
    switch (congestion) {
      case 'low':
        return 1.0; // No additional priority fees during low congestion
      case 'normal':
        return this.config.priorityFeeMultiplier;
      case 'high':
        return this.config.priorityFeeMultiplier * 3; // 4.5x during high congestion
      default:
        return this.config.priorityFeeMultiplier;
    }
  }

  /**
   * Calculate Solana network fees in USD
   */
  private calculateSolanaNetworkFees(
    congestion: NetworkCongestion
  ): {
    gasFeesUSD: number;
    priorityFeesUSD: number;
    totalNetworkFeesUSD: number;
  } {
    // Base gas fees for transactions (very small on Solana)
    // Note: For Jupiter swaps, we don't need to add compute unit prices
    // Jupiter handles routing and fees internally
    const baseGasSOL = this.config.baseGasFee * this.config.transactionsPerTrade;
    
    // Priority fees based on congestion
    const priorityMultiplier = this.getPriorityMultiplier(congestion);

    // For Jupiter swaps: Keep compute fees at 0 since Jupiter handles all complexity
    // The compute unit price is for on-chain program execution, not relevant for swaps
    const computeFeesSOL = 0; // Jupiter swaps don't need additional compute unit fees

    const totalGasSOL = baseGasSOL + computeFeesSOL;
    const priorityFeesSOL = totalGasSOL * (priorityMultiplier - 1);
    const totalNetworkFeesSOL = totalGasSOL + priorityFeesSOL;

    // Convert to USD
    const gasFeesUSD = totalGasSOL * this.config.solPriceUSD;
    const priorityFeesUSD = priorityFeesSOL * this.config.solPriceUSD;
    const totalNetworkFeesUSD = totalNetworkFeesSOL * this.config.solPriceUSD;

    console.log(`🔍 NETWORK FEE BREAKDOWN: baseGasSOL=${baseGasSOL.toFixed(9)}, priorityMultiplier=${priorityMultiplier}, totalSOL=${totalNetworkFeesSOL.toFixed(9)}, USD=${totalNetworkFeesUSD.toFixed(6)}`);

    return {
      gasFeesUSD,
      priorityFeesUSD,
      totalNetworkFeesUSD
    };
  }

  /**
   * Estimate fees before trade execution (for position sizing)
   */
  async estimateFeesForPosition(
    price: number,
    quantity: number,
    priceMovementPercent: number = 1, // Assume 1% price movement
    leverage: number = 1,
    congestion: NetworkCongestion = 'normal'
  ): Promise<number> {
    const exitPrice = price * (1 + priceMovementPercent / 100);
    const fees = await this.calculateTotalTradingFees(price, exitPrice, quantity, leverage, congestion);
    return fees.totalFees;
  }

  /**
   * Calculate minimum profit needed to overcome fees
   */
  async calculateMinimumProfitThreshold(
    entryPrice: number,
    quantity: number,
    leverage: number = 1,
    congestion: NetworkCongestion = 'normal'
  ): Promise<{
    minimumPriceMove: number;
    minimumPriceMovePercent: number;
    breakEvenPrice: number;
  }> {
    // Estimate fees assuming small price movement
    const estimatedFees = await this.estimateFeesForPosition(entryPrice, quantity, 0.5, leverage, congestion);
    
    // Calculate minimum price movement to overcome fees
    const minimumPriceMove = estimatedFees / quantity;
    const minimumPriceMovePercent = (minimumPriceMove / entryPrice) * 100;
    const breakEvenPrice = entryPrice + minimumPriceMove;

    return {
      minimumPriceMove,
      minimumPriceMovePercent,
      breakEvenPrice
    };
  }

  /**
   * Check if a trade is profitable after fees
   */
  async isTradeProftableAfterFees(
    entryPrice: number,
    currentPrice: number,
    quantity: number,
    side: 'LONG' | 'SHORT',
    leverage: number = 1,
    congestion: NetworkCongestion = 'normal'
  ): Promise<{
    isProftable: boolean;
    grossPnL: number;
    netPnL: number;
    totalFees: number;
    netPnLPercent: number;
  }> {
    // Calculate gross P&L
    let grossPnL: number;
    if (side === 'LONG') {
      grossPnL = (currentPrice - entryPrice) * quantity;
    } else {
      grossPnL = (entryPrice - currentPrice) * quantity;
    }

    // Calculate total fees
    const fees = await this.calculateTotalTradingFees(entryPrice, currentPrice, quantity, leverage, congestion);
    const totalFees = fees.totalFees;

    // Calculate net P&L
    const netPnL = grossPnL - totalFees;
    const netPnLPercent = (netPnL / (entryPrice * quantity / leverage)) * 100; // Based on margin used

    return {
      isProftable: netPnL > 0,
      grossPnL,
      netPnL,
      totalFees,
      netPnLPercent
    };
  }

  /**
   * Get current SOL price for accurate USD conversions
   */
  async getCurrentSolPrice(): Promise<number> {
    try {
      const solanaData = await this.realTimeDataFetcher.getCurrentNetworkData();
      return solanaData.solPrice;
    } catch (error: any) {
      console.warn('⚠️ Could not fetch current SOL price, using cached:', this.config.solPriceUSD);
      return this.config.solPriceUSD;
    }
  }

  /**
   * Check if trade is worth executing given current fees
   * Returns true if expected profit after fees justifies trade
   */
  async shouldExecuteTrade(
    entryPrice: number,
    targetPrice: number,
    quantity: number,
    leverage: number = 1,
    minProfitPercent: number = 1 // Minimum 1% profit after fees
  ): Promise<{
    shouldExecute: boolean;
    reason: string;
    expectedProfitPercent: number;
    totalFees: number;
    networkCongestion: NetworkCongestion;
  }> {
    console.log(`🔍 PROFIT VALIDATION DEBUG: entryPrice=${entryPrice}, targetPrice=${targetPrice}, quantity=${quantity}, leverage=${leverage}, minThreshold=${minProfitPercent}%`);
    
    const fees = await this.getFreshFeesForTrade(quantity, entryPrice, targetPrice, leverage);
    
    console.log(`🔍 FEE CALCULATION: totalFees=${fees.totalFees}, jupiterFees=${fees.jupiterFees}, networkFees=${fees.networkFees}, feePercent=${fees.feePercentage}%`);
    
    // Calculate expected profit
    const grossProfit = (targetPrice - entryPrice) * quantity;
    const netProfit = grossProfit - fees.totalFees;
    const expectedProfitPercent = (netProfit / (entryPrice * quantity)) * 100;
    
    console.log(`🔍 PROFIT CALCULATION: grossProfit=$${grossProfit.toFixed(2)}, netProfit=$${netProfit.toFixed(2)}, expectedProfit%=${expectedProfitPercent.toFixed(3)}%`);
    
    const shouldExecute = expectedProfitPercent >= minProfitPercent;
    const reason = shouldExecute 
      ? `Expected profit ${expectedProfitPercent.toFixed(2)}% exceeds minimum ${minProfitPercent}%`
      : `Expected profit ${expectedProfitPercent.toFixed(2)}% below minimum ${minProfitPercent}% (Fees: ${fees.feePercentage.toFixed(3)}%)`;
    
    console.log(`🔍 SHOULD EXECUTE: ${shouldExecute ? '✅ YES' : '❌ NO'} - Reason: ${reason}`);
    
    return {
      shouldExecute,
      reason,
      expectedProfitPercent,
      totalFees: fees.totalFees,
      networkCongestion: fees.networkCongestion
    };
  }

  /**
   * Update SOL price for accurate fee calculations
   */
  updateSolPrice(newPrice: number): void {
    this.config.solPriceUSD = newPrice;
  }

  /**
   * Update Jupiter fee configuration
   */
  updateJupiterFees(newFeeConfig: Partial<Pick<SolanaFeeConfig, 'jupiterBaseFee' | 'jupiterPriceImpactRange'>>): void {
    if (newFeeConfig.jupiterBaseFee !== undefined) {
      this.config.jupiterBaseFee = newFeeConfig.jupiterBaseFee;
    }
    if (newFeeConfig.jupiterPriceImpactRange !== undefined) {
      this.config.jupiterPriceImpactRange = newFeeConfig.jupiterPriceImpactRange;
    }
  }

  /**
   * Get current fee configuration
   */
  getConfig(): SolanaFeeConfig {
    return { ...this.config };
  }

  /**
   * Get fee summary for logging/display
   */
  async getFeeSummary(
    entryPrice: number,
    quantity: number,
    leverage: number = 1,
    congestion: NetworkCongestion = 'normal'
  ): Promise<string> {
    const fees = await this.estimateFeesForPosition(entryPrice, quantity, 1, leverage, congestion);
    const notional = entryPrice * quantity;
    const feePercent = (fees / notional) * 100;
    
    const networkFees = this.calculateSolanaNetworkFees(congestion);
    
    return `Total Fees: $${fees.toFixed(4)} (${feePercent.toFixed(3)}% of notional) | ` +
           `Jupiter: $${(fees - networkFees.totalNetworkFeesUSD).toFixed(4)} | ` +
           `Solana Gas: $${networkFees.totalNetworkFeesUSD.toFixed(6)}`;
  }
}

export default SolanaJupiterFeeCalculator;
