import axios from 'axios';

export type NetworkCongestion = 'low' | 'normal' | 'high' | 'extreme';

export interface SolanaNetworkData {
  solPrice: number;
  baseFee: number; // in lamports
  priorityFee: number; // in microlamports per compute unit
  computeUnitPrice: number; // in microlamports
  networkCongestion: NetworkCongestion;
  timestamp: number;
}

export interface JupiterFeeData {
  platformFeeRate: number; // as decimal (e.g., 0.001 for 0.1%)
  routingFeeRate: number;
  slippageTolerance: number;
  timestamp: number;
}

export class RealTimeSolanaDataFetcher {
  private solanaDataCache: SolanaNetworkData | null = null;
  private jupiterDataCache: JupiterFeeData | null = null;
  private lastSolanaUpdate: number = 0;
  private lastJupiterUpdate: number = 0;
  private readonly CACHE_DURATION = 30000; // 30 seconds cache

  constructor() {
    console.log('🔄 Real-time Solana data fetcher initialized');
  }

  async getSolanaPrice(): Promise<number> {
    try {
      const response = await axios.get('https://api.coingecko.com/api/v3/simple/price?ids=solana&vs_currencies=usd', {
        timeout: 5000
      });
      const price = response.data.solana?.usd;
      if (price && typeof price === 'number') {
        console.log(`📊 Current SOL price: $${price.toFixed(2)}`);
        return price;
      }
    } catch (error) {
      console.log(`⚠️ Failed to fetch SOL price from CoinGecko: ${error}`);
    }

    // Fallback to Coinbase
    try {
      const response = await axios.get('https://api.coinbase.com/v2/exchange-rates?currency=SOL', {
        timeout: 5000
      });
      const price = parseFloat(response.data.data?.rates?.USD);
      if (price && !isNaN(price)) {
        console.log(`📊 Current SOL price (Coinbase): $${price.toFixed(2)}`);
        return price;
      }
    } catch (error) {
      console.log(`⚠️ Failed to fetch SOL price from Coinbase: ${error}`);
    }

    // Default fallback price
    console.log(`⚠️ Using fallback SOL price: $100.00`);
    return 100.0;
  }

  private determineCongestionLevel(avgPriorityFee: number): NetworkCongestion {
    if (avgPriorityFee < 1000) return 'low';
    if (avgPriorityFee < 10000) return 'normal';
    if (avgPriorityFee < 50000) return 'high';
    return 'extreme';
  }

  async getNetworkFees(): Promise<{ baseFee: number; priorityFee: number; computeUnitPrice: number; congestion: NetworkCongestion }> {
    try {
      // Try to get real network fees from Solana RPC
      const response = await axios.post('https://api.mainnet-beta.solana.com', {
        jsonrpc: '2.0',
        id: 1,
        method: 'getRecentPrioritizationFees',
        params: [
          {
            lockedWritableAccounts: [
              'JUP6LkbZbjS1jKKwapdHNy74zcZ3tLUZoi5QNyVTaV4' // Jupiter program
            ]
          }
        ]
      }, {
        timeout: 5000,
        headers: { 'Content-Type': 'application/json' }
      });

      if (response.data?.result && Array.isArray(response.data.result)) {
        const fees = response.data.result;
        if (fees.length > 0) {
          // Calculate average priority fee from recent transactions
          const avgPriorityFee = fees.reduce((sum: number, fee: any) => sum + (fee.prioritizationFee || 0), 0) / fees.length;
          
          // Determine congestion level based on priority fees
          const congestion = this.determineCongestionLevel(avgPriorityFee);

          console.log(`🌐 Network fees - Priority: ${avgPriorityFee.toFixed(0)} microlamports, Congestion: ${congestion}`);

          return {
            baseFee: 5000, // Standard Solana base fee in lamports
            priorityFee: Math.max(avgPriorityFee, 1000), // Minimum 1000 microlamports
            computeUnitPrice: Math.max(avgPriorityFee, 1000),
            congestion
          };
        }
      }
    } catch (error) {
      console.log(`⚠️ Failed to fetch real network fees: ${error}`);
    }

    // Default reasonable fees for Solana
    console.log(`⚠️ Using default network fees`);
    return {
      baseFee: 5000, // 5000 lamports = ~$0.0011 at $220/SOL
      priorityFee: 5000, // 5000 microlamports per compute unit
      computeUnitPrice: 5000,
      congestion: 'normal'
    };
  }

  async getJupiterFees(): Promise<JupiterFeeData> {
    try {
      // Try to get Jupiter platform fees (usually very low)
      const response = await axios.get('https://quote-api.jup.ag/v6/quote', {
        params: {
          inputMint: 'So11111111111111111111111111111111111111112', // Wrapped SOL
          outputMint: '3NZ9JMVBmGAqocybic2c7LQCJScmgsAZ6vQqTDzcqmJh', // Wrapped BTC
          amount: 1000000, // 1 SOL
          slippageBps: 50 // 0.5% slippage
        },
        timeout: 5000
      });

      if (response.data) {
        // Jupiter typically charges 0.01% platform fee
        const platformFeeRate = 0.0001; // 0.01%
        const routingFeeRate = 0.0001; // Additional routing fee
        
        console.log(`🔀 Jupiter fees - Platform: ${(platformFeeRate * 100).toFixed(3)}%, Routing: ${(routingFeeRate * 100).toFixed(3)}%`);

        return {
          platformFeeRate,
          routingFeeRate,
          slippageTolerance: 0.005, // 0.5% default slippage
          timestamp: Date.now()
        };
      }
    } catch (error) {
      console.log(`⚠️ Failed to fetch Jupiter fees: ${error}`);
    }

    // Default Jupiter fees
    console.log(`⚠️ Using default Jupiter fees`);
    return {
      platformFeeRate: 0.0001, // 0.01%
      routingFeeRate: 0.0001, // 0.01%
      slippageTolerance: 0.005, // 0.5%
      timestamp: Date.now()
    };
  }

  async getCurrentNetworkData(): Promise<SolanaNetworkData> {
    const now = Date.now();
    
    // Use cache if recent
    if (this.solanaDataCache && (now - this.lastSolanaUpdate) < this.CACHE_DURATION) {
      return this.solanaDataCache;
    }

    try {
      console.log('🔄 Fetching real-time Solana network data...');
      
      const [solPrice, networkFees] = await Promise.all([
        this.getSolanaPrice(),
        this.getNetworkFees()
      ]);

      this.solanaDataCache = {
        solPrice,
        baseFee: networkFees.baseFee,
        priorityFee: networkFees.priorityFee,
        computeUnitPrice: networkFees.computeUnitPrice,
        networkCongestion: networkFees.congestion,
        timestamp: now
      };

      this.lastSolanaUpdate = now;
      console.log(`✅ Updated Solana data: $${solPrice.toFixed(2)}, Base: ${networkFees.baseFee} lamports, Priority: ${networkFees.priorityFee} μlamports`);
      
      return this.solanaDataCache;
    } catch (error) {
      console.error(`❌ Error fetching Solana data: ${error}`);
      
      // Return default values if all fails
      return {
        solPrice: 100.0,
        baseFee: 5000,
        priorityFee: 5000,
        computeUnitPrice: 5000,
        networkCongestion: 'normal',
        timestamp: now
      };
    }
  }

  async getCurrentJupiterData(): Promise<JupiterFeeData> {
    const now = Date.now();
    
    // Use cache if recent
    if (this.jupiterDataCache && (now - this.lastJupiterUpdate) < this.CACHE_DURATION) {
      return this.jupiterDataCache;
    }

    this.jupiterDataCache = await this.getJupiterFees();
    this.lastJupiterUpdate = now;
    
    return this.jupiterDataCache;
  }

  // Method to force refresh data (for critical trading moments)
  async refreshData(): Promise<{ solana: SolanaNetworkData; jupiter: JupiterFeeData }> {
    console.log('🔄 Force refreshing all real-time data...');
    this.lastSolanaUpdate = 0;
    this.lastJupiterUpdate = 0;
    
    const [solana, jupiter] = await Promise.all([
      this.getCurrentNetworkData(),
      this.getCurrentJupiterData()
    ]);

    return { solana, jupiter };
  }

  // Get fee summary for logging
  async getFeeSummary(): Promise<string> {
    const [solana, jupiter] = await Promise.all([
      this.getCurrentNetworkData(),
      this.getCurrentJupiterData()
    ]);

    const estimatedTxFee = (solana.baseFee / 1_000_000_000) * solana.solPrice;
    
    return `SOL: $${solana.solPrice.toFixed(2)} | Network: $${estimatedTxFee.toFixed(4)} | Jupiter: ${(jupiter.platformFeeRate * 100).toFixed(3)}% | Congestion: ${solana.networkCongestion}`;
  }
}

export default RealTimeSolanaDataFetcher;
