import * as fs from 'fs';
import * as path from 'path';

// Utility to load WBTC (Wrapped Bitcoin) CSV data for a given timeframe (e.g., '5' for 5m, '1440' for daily)
export function loadBTCUSDFromCSV(timeframe: string = '5', maxRows: number = 1000) {
  // Try WBTC first (Wrapped Bitcoin), fallback to BTCUSD
  let csvPath = path.join(__dirname, '../Kraken_OHLCVT/WBTCUSD_' + timeframe + '.csv');
  if (!fs.existsSync(csvPath)) {
    csvPath = path.join(__dirname, '../Kraken_OHLCVT/BTCUSD_' + timeframe + '.csv');
  }
  if (!fs.existsSync(csvPath)) {
    throw new Error(`CSV file not found: ${csvPath}`);
  }
  const lines = fs.readFileSync(csvPath, 'utf-8').split(/\r?\n/).filter(Boolean);
  if (!lines[0]) throw new Error('CSV file is empty or missing header');
  const header = lines[0].split(',').map(s => s.trim().toLowerCase());
  const rows = lines.slice(1, maxRows + 1).map(line => {
    const parts = line.split(',');
    const obj: any = {};
    header.forEach((col, i) => {
      obj[col] = parts[i];
    });
    return obj;
  });
  return rows;
}

// Example usage (uncomment to test):
// const data = loadBTCUSDFromCSV('5', 10);
// console.log(data);
