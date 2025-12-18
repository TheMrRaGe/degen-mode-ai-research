// Simple model usage tracking for smart alternation
import * as fs from 'fs';
import * as path from 'path';

const MODEL_STATE_FILE = path.join(__dirname, '../../model-state.json');

interface ModelState {
  lastResearchModel: string;
  lastResearchTime: number;
  lastPredictionModel: string;
  lastPredictionTime: number;
}

export class ModelTracker {
  private static instance: ModelTracker;
  
  static getInstance(): ModelTracker {
    if (!ModelTracker.instance) {
      ModelTracker.instance = new ModelTracker();
    }
    return ModelTracker.instance;
  }

  private getState(): ModelState {
    try {
      if (fs.existsSync(MODEL_STATE_FILE)) {
        const data = fs.readFileSync(MODEL_STATE_FILE, 'utf8');
        return JSON.parse(data);
      }
    } catch (error) {
      console.warn('⚠️ Could not read model state file:', error);
    }
    
    return {
      lastResearchModel: 'primary',
      lastResearchTime: 0,
      lastPredictionModel: 'primary', 
      lastPredictionTime: 0
    };
  }

  private saveState(state: ModelState): void {
    try {
      fs.writeFileSync(MODEL_STATE_FILE, JSON.stringify(state, null, 2));
    } catch (error) {
      console.warn('⚠️ Could not save model state file:', error);
    }
  }

  public setLastResearchModel(model: string): void {
    const state = this.getState();
    state.lastResearchModel = model;
    state.lastResearchTime = Date.now();
    this.saveState(state);
    console.log(`📝 Research model tracked: ${model}`);
  }

  public setLastPredictionModel(model: string): void {
    const state = this.getState();
    state.lastPredictionModel = model;
    state.lastPredictionTime = Date.now();
    this.saveState(state);
    console.log(`📝 Prediction model tracked: ${model}`);
  }

  public getLastResearchModel(): string {
    return this.getState().lastResearchModel;
  }

  public getLastResearchTime(): number {
    return this.getState().lastResearchTime;
  }

  public getLastPredictionModel(): string {
    return this.getState().lastPredictionModel;
  }

  public getLastPredictionTime(): number {
    return this.getState().lastPredictionTime;
  }

  public shouldAlternateForPrediction(): { useConservative: boolean; reason: string } {
    const state = this.getState();
    const timeSinceResearch = Date.now() - state.lastResearchTime;
    const recentResearch = timeSinceResearch < 300000; // 5 minutes

    if (recentResearch) {
      const useConservative = state.lastResearchModel === 'primary';
      const reason = `Research used ${state.lastResearchModel} ${Math.round(timeSinceResearch/1000)}s ago`;
      return { useConservative, reason };
    }

    return { useConservative: false, reason: 'No recent research activity' };
  }
}

export const modelTracker = ModelTracker.getInstance();
