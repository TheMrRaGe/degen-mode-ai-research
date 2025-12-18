/**
 * LM Studio Connection Recovery System
 * Automatically detects connection issues and implements fallback strategies
 */

import { enhancedProvider } from './ai/enhanced-providers';

export class LMStudioRecovery {
  private static isRecovering = false;
  private static lastHealthCheck = 0;
  private static healthCheckInterval = 30000; // Check every 30 seconds
  private static recoveryAttempts = 0;
  private static maxRecoveryAttempts = 3;

  /**
   * Check LM Studio health and attempt recovery if needed
   */
  static async checkAndRecover(): Promise<boolean> {
    const now = Date.now();
    
    // Skip if we just checked
    if (now - this.lastHealthCheck < this.healthCheckInterval) {
      return true;
    }

    this.lastHealthCheck = now;

    try {
      const isHealthy = await enhancedProvider.checkLMStudioHealth();
      
      if (!isHealthy && !this.isRecovering) {
        console.warn('⚠️ LM Studio health check failed, attempting recovery...');
        return await this.attemptRecovery();
      }

      if (isHealthy && this.recoveryAttempts > 0) {
        console.log('✅ LM Studio recovered successfully!');
        this.recoveryAttempts = 0;
      }

      return isHealthy;
    } catch (error) {
      console.error('❌ Health check error:', error);
      return false;
    }
  }

  /**
   * Attempt to recover LM Studio connection
   */
  private static async attemptRecovery(): Promise<boolean> {
    if (this.isRecovering || this.recoveryAttempts >= this.maxRecoveryAttempts) {
      return false;
    }

    this.isRecovering = true;
    this.recoveryAttempts++;

    try {
      console.log(`🔧 Recovery attempt ${this.recoveryAttempts}/${this.maxRecoveryAttempts}`);

      // Wait with exponential backoff
      const backoffMs = Math.pow(2, this.recoveryAttempts) * 1000;
      console.log(`⏳ Waiting ${backoffMs}ms before retry...`);
      await new Promise(resolve => setTimeout(resolve, backoffMs));

      // Test connection again
      const isHealthy = await enhancedProvider.checkLMStudioHealth();

      if (isHealthy) {
        console.log('✅ LM Studio connection recovered!');
        this.isRecovering = false;
        return true;
      }

      if (this.recoveryAttempts < this.maxRecoveryAttempts) {
        console.log('🔄 Retrying recovery...');
        return await this.attemptRecovery();
      }

    } catch (error) {
      console.error('❌ Recovery attempt failed:', error);
    } finally {
      this.isRecovering = false;
    }

    return false;
  }

  /**
   * Get recovery status
   */
  static getStatus(): {
    isRecovering: boolean;
    recoveryAttempts: number;
    maxAttempts: number;
    lastCheck: number;
  } {
    return {
      isRecovering: this.isRecovering,
      recoveryAttempts: this.recoveryAttempts,
      maxAttempts: this.maxRecoveryAttempts,
      lastCheck: this.lastHealthCheck
    };
  }

  /**
   * Reset recovery state (useful after restart)
   */
  static reset(): void {
    console.log('🔄 Resetting LM Studio recovery state');
    this.isRecovering = false;
    this.recoveryAttempts = 0;
    this.lastHealthCheck = 0;
  }
}

/**
 * Start periodic health checks
 */
export function startLMStudioHealthMonitoring(intervalMs: number = 30000): any {
  console.log('🏥 Starting LM Studio health monitoring...');
  
  return setInterval(async () => {
    try {
      await LMStudioRecovery.checkAndRecover();
    } catch (error) {
      console.error('Health monitoring error:', error);
    }
  }, intervalMs);
}

/**
 * Stop health monitoring
 */
export function stopLMStudioHealthMonitoring(interval: any): void {
  if (interval) {
    clearInterval(interval);
  }
  console.log('🛑 Stopped LM Studio health monitoring');
}
