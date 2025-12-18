// Fixed Bitcoin Predictor with proper LLM retry logic and no fallback predictions
// Eliminates problematic fallback predictions and ensures proper AI response waiting

import { EnhancedBitcoinPredictor, BitcoinPrediction } from './enhanced-bitcoin-predictor';



export class FixedBitcoinPredictor extends EnhancedBitcoinPredictor {
  private readonly MAX_RETRY_ATTEMPTS = 3;
  private readonly RETRY_DELAY_MS = 2000; // 2 seconds between retries
  private fallbackSystemEnabled = false; // DISABLED - forces proper LLM responses
  private isInitialized = false;

  constructor() {
    super();
    console.log('🔧 Fixed Bitcoin Predictor initialized - No fallback predictions, proper LLM retry logic only');
  }

  // Ensure initialization before making predictions
  async ensureInitialized(): Promise<void> {
    if (!this.isInitialized) {
      try {
        // Set up LM Studio environment if not set
        if (!process.env.OPENAI_ENDPOINT) {
          process.env.OPENAI_ENDPOINT = 'http://localhost:1234/v1';
          console.log('🔧 Set LM Studio endpoint: http://localhost:1234/v1');
        }
        if (!process.env.OPENAI_API_KEY) {
          process.env.OPENAI_API_KEY = 'lm-studio';
          console.log('🔧 Set LM Studio API key');
        }
        
        // Call parent class initialization if it exists
        if (typeof (this as any).initialize === 'function') {
          await (this as any).initialize();
        }
        this.isInitialized = true;
        console.log('✅ Fixed Bitcoin Predictor fully initialized with LM Studio');
      } catch (error) {
        console.error('❌ Failed to initialize Fixed Bitcoin Predictor:', error);
        const errorMessage = error instanceof Error ? error.message : 'Unknown error';
        throw new Error(`EnhancedBitcoinPredictor not initialized: ${errorMessage}`);
      }
    }
  }

  // Override the main prediction method with proper retry logic
  async makePrediction(symbol: string, marketData: any): Promise<BitcoinPrediction> {
    // Ensure initialization before attempting predictions
    await this.ensureInitialized();
    
    let lastError: Error | null = null;
    
    for (let attempt = 1; attempt <= this.MAX_RETRY_ATTEMPTS; attempt++) {
      try {
        console.log(`🔄 LLM Prediction Attempt ${attempt}/${this.MAX_RETRY_ATTEMPTS}`);
        
        // Call the parent method directly (super.makePrediction)
        const prediction = await super.makePrediction(symbol, marketData);
        
        console.log(`🔍 Received prediction:`, {
          price: prediction?.prediction,
          confidence: prediction?.confidence,
          signal: prediction?.signal,
          reasoning: prediction?.reasoning?.substring(0, 50),
          hasPrediction: !!prediction
        });
        
        // Validate this is a proper LLM prediction, not a fallback
        try {
          const isValid = prediction && this.isValidLLMPrediction(prediction);
          if (isValid) {
            console.log(`✅ Valid LLM prediction received on attempt ${attempt}`);
            return prediction;
          } else {
            throw new Error('Prediction validation returned false');
          }
        } catch (validationError) {
          throw new Error(`Validation error: ${validationError instanceof Error ? validationError.message : 'Unknown validation error'}`);
        }
        
      } catch (error) {
        lastError = error as Error;
        console.warn(`⚠️ LLM prediction attempt ${attempt} failed:`, error instanceof Error ? error.message : 'Unknown error');
        
        if (attempt < this.MAX_RETRY_ATTEMPTS) {
          console.log(`⏱️ Waiting ${this.RETRY_DELAY_MS}ms before retry...`);
          await this.delay(this.RETRY_DELAY_MS);
        }
      }
    }
    
    // After all retries failed, throw error instead of using fallback
    console.error(`❌ All ${this.MAX_RETRY_ATTEMPTS} LLM prediction attempts failed`);
    throw new Error(`LLM prediction failed after ${this.MAX_RETRY_ATTEMPTS} attempts. Last error: ${lastError?.message || 'Unknown error'}`);
  }

  // Check if prediction is from actual LLM (not fallback)
  private isValidLLMPrediction(prediction: BitcoinPrediction): boolean {
    // Prediction should have reasonable confidence and proper structure
    if (!prediction) {
      console.warn('🚫 Prediction is null or undefined');
      return false;
    }
    
    if (typeof prediction.confidence !== 'number') {
      console.warn('🚫 Confidence is not a number:', typeof prediction.confidence);
      return false;
    }
    
    // Confidence can be in decimal (0-1) or percentage (0-100) format
    // Normalize to percentage for validation
    const confidencePercent = prediction.confidence > 1 ? prediction.confidence : prediction.confidence * 100;
    
    if (confidencePercent < 10 || confidencePercent > 100) {
      console.warn(`🚫 Confidence out of range: ${confidencePercent}% (decimal: ${prediction.confidence})`);
      return false;
    }
    
    if (!prediction.prediction || prediction.prediction <= 0) {
      console.warn(`🚫 Invalid price prediction: ${prediction.prediction}`);
      return false;
    }
    
    if (!prediction.reasoning || prediction.reasoning.length === 0) {
      console.warn(`🚫 Missing reasoning`);
      return false;
    }
    
    // Check for fallback indicators
    if (this.isFromFallbackSystem(prediction)) {
      console.warn('🚫 Detected fallback prediction - rejecting');
      return false;
    }
    
    console.log(`✅ Prediction is valid - Price: $${prediction.prediction.toFixed(2)}, Confidence: ${confidencePercent.toFixed(1)}%`);
    return true;
  }

  // Detect if prediction came from fallback system
  private isFromFallbackSystem(prediction: BitcoinPrediction): boolean {
    // Check for typical fallback characteristics
    const reasoning = prediction.reasoning || '';
    const fallbackIndicators = [
      'technical analysis fallback',
      'using fallback',
      'fallback system',
      'emergency prediction',
      'no ai response'
    ];
    
    return fallbackIndicators.some(indicator => 
      reasoning.toLowerCase().includes(indicator)
    );
  }

  // Utility delay function
  private delay(ms: number): Promise<void> {
    return new Promise(resolve => setTimeout(resolve, ms));
  }

  // Override method to disable fallback system usage
  protected async handlePredictionError(error: Error): Promise<never> {
    console.error('🚫 Prediction error - NO FALLBACK ALLOWED:', error.message);
    throw error; // Always throw, never use fallback
  }
}

// Export singleton instance
export const fixedBitcoinPredictor = new FixedBitcoinPredictor();
