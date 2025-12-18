const Database = require('better-sqlite3');
import * as fs from 'fs';
import * as path from 'path';

const db = new Database('research.db', { fileMustExist: true });

interface AccuracyMetrics {
  totalPredictions: number;
  mae: number;
  rmse: number;
  mape: number;
  directionalAccuracy: number;
  recentAccuracy: {
    last24h: number;
    last7d: number;
    last30d: number;
  };
}

interface PredictionStats {
  timestamp: string;
  predicted: number;
  actual: number;
  error: number;
  percentageError: number;
}

function calculateAccuracyMetrics(): AccuracyMetrics {
  const allRows = db.prepare(`
    SELECT pc.predicted_price, pc.actual_price, pc.error, bp.prediction_time
    FROM prediction_context pc
    JOIN bitcoin_predictions bp ON pc.prediction_id = bp.id
    WHERE pc.actual_price IS NOT NULL AND pc.error IS NOT NULL
    ORDER BY bp.prediction_time DESC
  `).all() as { predicted_price: number, actual_price: number, error: number, prediction_time: string }[];

  if (allRows.length === 0) {
    return {
      totalPredictions: 0,
      mae: 0,
      rmse: 0,
      mape: 0,
      directionalAccuracy: 0,
      recentAccuracy: { last24h: 0, last7d: 0, last30d: 0 }
    };
  }

  const totalPredictions = allRows.length;
  
  // Overall metrics
  const mae = allRows.reduce((sum, row) => sum + Math.abs(row.error), 0) / totalPredictions;
  const rmse = Math.sqrt(allRows.reduce((sum, row) => sum + Math.pow(row.error, 2), 0) / totalPredictions);
  const mape = allRows.reduce((sum, row) => sum + (Math.abs(row.error) / row.actual_price * 100), 0) / totalPredictions;

  // Directional accuracy
  const directionalAccuracy = allRows.reduce((sum, row) => {
    const predictedDirection = row.predicted_price > row.actual_price ? 'up' : 'down';
    const actualDirection = row.actual_price > row.predicted_price ? 'up' : 'down';
    return sum + (predictedDirection === actualDirection ? 1 : 0);
  }, 0) / totalPredictions * 100;

  // Recent accuracy calculations
  const now = new Date();
  const last24h = allRows.filter(row => {
    const predictionTime = new Date(row.prediction_time);
    return (now.getTime() - predictionTime.getTime()) <= 24 * 60 * 60 * 1000;
  });

  const last7d = allRows.filter(row => {
    const predictionTime = new Date(row.prediction_time);
    return (now.getTime() - predictionTime.getTime()) <= 7 * 24 * 60 * 60 * 1000;
  });

  const last30d = allRows.filter(row => {
    const predictionTime = new Date(row.prediction_time);
    return (now.getTime() - predictionTime.getTime()) <= 30 * 24 * 60 * 60 * 1000;
  });

  const calculateRecentMape = (rows: any[]) => {
    if (rows.length === 0) return 0;
    return rows.reduce((sum, row) => sum + (Math.abs(row.error) / row.actual_price * 100), 0) / rows.length;
  };

  return {
    totalPredictions,
    mae: parseFloat(mae.toFixed(2)),
    rmse: parseFloat(rmse.toFixed(2)),
    mape: parseFloat(mape.toFixed(2)),
    directionalAccuracy: parseFloat(directionalAccuracy.toFixed(2)),
    recentAccuracy: {
      last24h: parseFloat((100 - calculateRecentMape(last24h)).toFixed(2)),
      last7d: parseFloat((100 - calculateRecentMape(last7d)).toFixed(2)),
      last30d: parseFloat((100 - calculateRecentMape(last30d)).toFixed(2))
    }
  };
}

function generateAccuracyReport() {
  const metrics = calculateAccuracyMetrics();
  
  console.log('\n' + '='.repeat(60));
  console.log('BITCOIN PREDICTION ACCURACY DASHBOARD');
  console.log('='.repeat(60));
  
  if (metrics.totalPredictions === 0) {
    console.log('No predictions found in database.');
    return;
  }

  console.log(`\n📊 OVERALL METRICS`);
  console.log(`Total Predictions: ${metrics.totalPredictions}`);
  console.log(`Mean Absolute Error (MAE): $${metrics.mae}`);
  console.log(`Root Mean Square Error (RMSE): $${metrics.rmse}`);
  console.log(`Mean Absolute Percentage Error (MAPE): ${metrics.mape}%`);
  console.log(`Directional Accuracy: ${metrics.directionalAccuracy}%`);

  console.log(`\n📈 RECENT PERFORMANCE`);
  console.log(`Last 24 Hours: ${metrics.recentAccuracy.last24h}% accuracy`);
  console.log(`Last 7 Days: ${metrics.recentAccuracy.last7d}% accuracy`);
  console.log(`Last 30 Days: ${metrics.recentAccuracy.last30d}% accuracy`);

  // Get recent predictions
  const recentPredictions = db.prepare(`
    SELECT bp.prediction_time, pc.predicted_price, pc.actual_price, pc.error
    FROM prediction_context pc
    JOIN bitcoin_predictions bp ON pc.prediction_id = bp.id
    WHERE pc.actual_price IS NOT NULL
    ORDER BY bp.prediction_time DESC
    LIMIT 10
  `).all() as { prediction_time: string, predicted_price: number, actual_price: number, error: number }[];

  if (recentPredictions.length > 0) {
    console.log(`\n🎯 RECENT PREDICTIONS (Last 10)`);
    console.log('Time\t\t\tPredicted\tActual\t\tError');
    console.log('-'.repeat(60));
    recentPredictions.forEach(pred => {
      const time = new Date(pred.prediction_time).toLocaleString();
      console.log(`${time}\t$${pred.predicted_price.toFixed(2)}\t\t$${pred.actual_price.toFixed(2)}\t\t$${pred.error.toFixed(2)}`);
    });
  }

  // Save report to file
  const report = {
    timestamp: new Date().toISOString(),
    metrics,
    recentPredictions: recentPredictions.slice(0, 5)
  };

  fs.writeFileSync('accuracy_report.json', JSON.stringify(report, null, 2));
  console.log(`\n📄 Report saved to accuracy_report.json`);
}

// Run the dashboard
if (require.main === module) {
  generateAccuracyReport();
}

// New function to start the accuracy dashboard alongside other services
function startAccuracyDashboard() {
  console.log('🎯 Starting Accuracy Dashboard...');
  
  // Generate initial accuracy report
  generateAccuracyReport();
  
  // Set up periodic updates every 5 minutes
  const updateInterval = 5 * 60 * 1000; // 5 minutes in milliseconds
  
  const updateDashboard = () => {
    try {
      console.log('📊 Updating accuracy dashboard metrics...');
      generateAccuracyReport();
    } catch (error) {
      console.error('Error updating accuracy dashboard:', error);
    }
  };
  
  // Initial update
  updateDashboard();
  
  // Schedule periodic updates
  setInterval(updateDashboard, updateInterval);
  
  console.log('✅ Accuracy Dashboard started and updating every 5 minutes');
  
  // Return cleanup function
  return () => {
    console.log('🛑 Stopping Accuracy Dashboard...');
    // Any cleanup logic here
  };
}

export { calculateAccuracyMetrics, generateAccuracyReport, startAccuracyDashboard };
