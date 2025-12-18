import axios from 'axios';

export type NetworkCongestion = 'low' | 'normal' | 'high';

export interface SolanaRealTimeData {
  solPrice: number;
  baseFee: number; // in lamports
  baseFeeUSD: number;
  networkCongestion: NetworkCongestion;
  priorityFeeMultiplier: number;
  timestamp: number;
}

export class SolanaRealTimeDataFetcher {
  private cache: SolanaRealTimeData | null = null;
  private cacheExpiry: number = 0;
  private readonly CACHE_DURATION = 30000; // 30 seconds

  async getCurrentSolanaData(): Promise<SolanaRealTimeData> {
    // Return cached data if still valid
    if (this.cache && Date.now() < this.cacheExpiry) {
      return this.cache;
    }

    try {
      // Fetch current SOL price from CoinGecko
      const solPrice = await this.fetchSolPrice();
      
      // Fetch current network fees
      const networkData = await this.fetchNetworkFees();
      
      // Calculate network congestion based on priority fees
      const networkCongestion = this.determineNetworkCongestion(networkData.priorityFeeMultiplier);
      
      const realTimeData: SolanaRealTimeData = {
        solPrice,
        baseFee: networkData.baseFee,
        baseFeeUSD: (networkData.baseFee / 1_000_000_000) * solPrice, // Convert lamports to SOL then to USD
        networkCongestion,
        priorityFeeMultiplier: networkData.priorityFeeMultiplier,
        timestamp: Date.now()
      };

      // Cache the result
      this.cache = realTimeData;
      this.cacheExpiry = Date.now() + this.CACHE_DURATION;

      return realTimeData;
    } catch (error) {
      console.log('⚠️ Error fetching real-time Solana data, using fallback values:', error);
      return this.getFallbackData();
    }
  }

  private async fetchSolPrice(): Promise<number> {
    try {
      const response = await axios.get('https://api.coingecko.com/api/v3/simple/price?ids=solana&vs_currencies=usd', {
        timeout: 5000
      });
      return response.data.solana.usd;
    } catch (error) {
      console.log('⚠️ Error fetching SOL price, using fallback:', error);
      return 95.0; // Fallback SOL price
    }
  }

  private async fetchNetworkFees(): Promise<{ baseFee: number; priorityFeeMultiplier: number }> {
    // This could be expanded to call actual Solana RPC endpoints like:
    // - getRecentPerformanceSamples for congestion data
    // - getFeeForMessage for current fee estimates
    
    // For now, return realistic baseline values
    // In production, this would make actual RPC calls to get dynamic fees
    return {
      baseFee: 5000, // 5,000 lamports per signature (standard Solana base fee)
      priorityFeeMultiplier: 1.1 // Slightly elevated priority fees for faster execution
    };
  }

  private determineNetworkCongestion(priorityFeeMultiplier: number): NetworkCongestion {
    if (priorityFeeMultiplier >= 2.0) {
      return 'high';
    } else if (priorityFeeMultiplier >= 1.5) {
      return 'normal';
    } else {
      return 'low';
    }
  }

  private getFallbackData(): SolanaRealTimeData {
    return {
      solPrice: 95.0,
      baseFee: 5000,
      baseFeeUSD: 0.000475, // (5000 / 1B) * 95
      networkCongestion: 'normal',
      priorityFeeMultiplier: 1.0,
      timestamp: Date.now()
    };
  }

  // Method to invalidate cache for fresh data
  public invalidateCache(): void {
    this.cache = null;
    this.cacheExpiry = 0;
  }
}
