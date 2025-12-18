const Database = require('better-sqlite3');
import { Console } from 'console';

interface PerformanceMetrics {
  timestamp: string;
  predictionAccuracy: number;
  signalSuccess: number;
  llmTimeout: boolean;
  fallbackUsed: boolean;
  currentPrice: number;
  predictedPrice: number;
  confidence: number;
  signal: string;
  profitLoss: number;
}

interface SystemHealth {
  overallHealth: 'EXCELLENT' | 'GOOD' | 'FAIR' | 'POOR';
  predictionAccuracy: number;
  signalReliability: number;
  systemUptime: number;
  llmTimeoutRate: number;
  totalTrades: number;
  profitableTrades: number;
  avgProfitPerTrade: number;
}

export class PerformanceMonitor {
  private db: any;
  private startTime: number;
  private lastLogTime: number = 0;

  constructor() {
    this.db = new Database('research.db');
    this.startTime = Date.now();
    this.initializeMonitoringTables();
  }

  private initializeMonitoringTables(): void {
    // Performance metrics table
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS performance_metrics (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        timestamp TEXT NOT NULL,
        prediction_accuracy REAL,
        signal_success REAL,
        llm_timeout INTEGER DEFAULT 0,
        fallback_used INTEGER DEFAULT 0,
        current_price REAL,
        predicted_price REAL,
        confidence REAL,
        signal TEXT,
        profit_loss REAL DEFAULT 0,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP
      )
    `);

    // System alerts table
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS system_alerts (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        timestamp TEXT NOT NULL,
        alert_type TEXT NOT NULL,
        severity TEXT NOT NULL,
        message TEXT NOT NULL,
        resolved INTEGER DEFAULT 0,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP
      )
    `);

    console.log('📊 Performance monitoring system initialized');
  }

  logPerformanceMetric(metric: PerformanceMetrics): void {
    try {
      const stmt = this.db.prepare(`
        INSERT INTO performance_metrics (
          timestamp, prediction_accuracy, signal_success, llm_timeout, 
          fallback_used, current_price, predicted_price, confidence, 
          signal, profit_loss
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `);

      stmt.run(
        metric.timestamp,
        metric.predictionAccuracy,
        metric.signalSuccess,
        metric.llmTimeout ? 1 : 0,
        metric.fallbackUsed ? 1 : 0,
        metric.currentPrice,
        metric.predictedPrice,
        metric.confidence,
        metric.signal,
        metric.profitLoss
      );

      // Log alert if performance drops
      if (metric.predictionAccuracy < 95 || metric.llmTimeout) {
        this.logAlert(
          metric.llmTimeout ? 'LLM_TIMEOUT' : 'LOW_ACCURACY',
          metric.llmTimeout ? 'HIGH' : 'MEDIUM',
          metric.llmTimeout 
            ? 'LLM request timed out, using fallback signals'
            : `Prediction accuracy dropped to ${metric.predictionAccuracy.toFixed(2)}%`
        );
      }

    } catch (error) {
      console.error('❌ Failed to log performance metric:', error);
    }
  }

  logAlert(type: string, severity: 'LOW' | 'MEDIUM' | 'HIGH', message: string): void {
    try {
      const stmt = this.db.prepare(`
        INSERT INTO system_alerts (timestamp, alert_type, severity, message)
        VALUES (?, ?, ?, ?)
      `);

      stmt.run(
        new Date().toISOString(),
        type,
        severity,
        message
      );

      const icon = severity === 'HIGH' ? '🚨' : severity === 'MEDIUM' ? '⚠️' : '💡';
      console.log(`${icon} ALERT [${severity}]: ${message}`);

    } catch (error) {
      console.error('❌ Failed to log alert:', error);
    }
  }

  getSystemHealth(): SystemHealth {
    try {
      // Get metrics from last 24 hours
      const twentyFourHoursAgo = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
      
      const metrics = this.db.prepare(`
        SELECT 
          AVG(prediction_accuracy) as avg_accuracy,
          AVG(signal_success) as avg_signal_success,
          COUNT(*) as total_metrics,
          SUM(llm_timeout) as timeout_count,
          SUM(fallback_used) as fallback_count,
          COUNT(CASE WHEN profit_loss > 0 THEN 1 END) as profitable_trades,
          AVG(profit_loss) as avg_profit
        FROM performance_metrics 
        WHERE timestamp > ?
      `).get(twentyFourHoursAgo);

      const systemUptime = (Date.now() - this.startTime) / 1000 / 60; // minutes
      const timeoutRate = metrics?.timeout_count ? (metrics.timeout_count / metrics.total_metrics) * 100 : 0;
      
      let overallHealth: 'EXCELLENT' | 'GOOD' | 'FAIR' | 'POOR' = 'EXCELLENT';
      
      if (metrics?.avg_accuracy < 95 || timeoutRate > 20) {
        overallHealth = 'POOR';
      } else if (metrics?.avg_accuracy < 98 || timeoutRate > 10) {
        overallHealth = 'FAIR';
      } else if (metrics?.avg_accuracy < 99.5 || timeoutRate > 5) {
        overallHealth = 'GOOD';
      }

      return {
        overallHealth,
        predictionAccuracy: metrics?.avg_accuracy || 0,
        signalReliability: metrics?.avg_signal_success || 0,
        systemUptime,
        llmTimeoutRate: timeoutRate,
        totalTrades: metrics?.total_metrics || 0,
        profitableTrades: metrics?.profitable_trades || 0,
        avgProfitPerTrade: metrics?.avg_profit || 0
      };

    } catch (error) {
      console.error('❌ Failed to get system health:', error);
      return {
        overallHealth: 'POOR',
        predictionAccuracy: 0,
        signalReliability: 0,
        systemUptime: 0,
        llmTimeoutRate: 100,
        totalTrades: 0,
        profitableTrades: 0,
        avgProfitPerTrade: 0
      };
    }
  }

  displayPerformanceDashboard(): void {
    const now = Date.now();
    
    // Only display dashboard every 5 minutes to avoid spam
    if (now - this.lastLogTime < 5 * 60 * 1000) {
      return;
    }
    
    this.lastLogTime = now;
    
    const health = this.getSystemHealth();
    
    console.log('\n' + '='.repeat(60));
    console.log('📊 DEGEN MODE PERFORMANCE DASHBOARD');
    console.log('='.repeat(60));
    
    const healthIcon = health.overallHealth === 'EXCELLENT' ? '🟢' : 
                      health.overallHealth === 'GOOD' ? '🟡' : 
                      health.overallHealth === 'FAIR' ? '🟠' : '🔴';
    
    console.log(`\n${healthIcon} SYSTEM HEALTH: ${health.overallHealth}`);
    console.log(`📈 Prediction Accuracy: ${health.predictionAccuracy.toFixed(2)}%`);
    console.log(`🎯 Signal Reliability: ${health.signalReliability.toFixed(2)}%`);
    console.log(`⏱️  System Uptime: ${health.systemUptime.toFixed(1)} minutes`);
    console.log(`⚡ LLM Timeout Rate: ${health.llmTimeoutRate.toFixed(1)}%`);
    
    if (health.totalTrades > 0) {
      const profitRate = (health.profitableTrades / health.totalTrades) * 100;
      console.log(`\n💰 TRADING PERFORMANCE`);
      console.log(`📊 Total Signals: ${health.totalTrades}`);
      console.log(`✅ Profitable: ${health.profitableTrades} (${profitRate.toFixed(1)}%)`);
      console.log(`💵 Avg Profit/Trade: $${health.avgProfitPerTrade.toFixed(2)}`);
    }
    
    // Display recent alerts
    const recentAlerts = this.db.prepare(`
      SELECT alert_type, severity, message, timestamp 
      FROM system_alerts 
      WHERE datetime(timestamp) > datetime('now', '-1 hour')
      ORDER BY timestamp DESC 
      LIMIT 3
    `).all();
    
    if (recentAlerts.length > 0) {
      console.log(`\n🚨 RECENT ALERTS (Last Hour)`);
      recentAlerts.forEach((alert: any) => {
        const icon = alert.severity === 'HIGH' ? '🚨' : alert.severity === 'MEDIUM' ? '⚠️' : '💡';
        console.log(`${icon} [${alert.severity}] ${alert.message}`);
      });
    }
    
    console.log('\n' + '='.repeat(60) + '\n');
  }

  getOptimizationRecommendations(): string[] {
    const health = this.getSystemHealth();
    const recommendations: string[] = [];
    
    if (health.llmTimeoutRate > 10) {
      recommendations.push('Consider increasing LLM timeout duration or optimizing prompts');
    }
    
    if (health.predictionAccuracy < 98) {
      recommendations.push('Review prediction model parameters - accuracy below optimal');
    }
    
    if (health.signalReliability < 70) {
      recommendations.push('Signal generation needs improvement - consider strategy refinement');
    }
    
    if (health.avgProfitPerTrade < 0) {
      recommendations.push('Negative average profit - review risk management and thresholds');
    }
    
    if (recommendations.length === 0) {
      recommendations.push('System performing optimally - no immediate recommendations');
    }
    
    return recommendations;
  }
}
