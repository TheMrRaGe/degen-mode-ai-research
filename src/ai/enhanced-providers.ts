import { createFireworks } from '@ai-sdk/fireworks';
import { createOpenAI } from '@ai-sdk/openai';
import {
  extractReasoningMiddleware,
  LanguageModelV1,
  wrapLanguageModel,
  generateText,
} from 'ai';
import { systemPrompt } from '../prompt';

// Timeout wrapper for generateText calls - strips LM Studio incompatible params
async function generateTextWithTimeout(options: any, timeoutMs: number = 90000): Promise<any> {
  // LM Studio only supports: model, messages, temperature, max_tokens
  // Strip out everything else that the ai SDK tries to send
  const cleanOptions = {
    model: options.model,
    system: options.system,
    prompt: options.prompt,
    temperature: Math.max(0.1, Math.min(options.temperature ?? 0.3, 1.0)),
    maxTokens: options.maxTokens ?? 2000,
  };
  
  return Promise.race([
    generateText(cleanOptions),
    new Promise<never>((_, reject) => 
      setTimeout(() => reject(new Error(`AI model timeout after ${timeoutMs/1000}s`)), timeoutMs)
    )
  ]);
}

// Conservative promise queue with rate limiting and timers
class ConservativeQueue {
  private readonly queue: (() => Promise<any>)[] = [];
  private processing = false;
  private lastExecution = 0;
  private readonly minInterval: number;

  constructor(minIntervalMs: number = 2000) { // 2 second default interval
    this.minInterval = minIntervalMs;
  }

  async add<T>(operation: () => Promise<T>): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      this.queue.push(async () => {
        try {
          // Conservative rate limiting - wait before execution
          const now = Date.now();
          const timeSinceLastExecution = now - this.lastExecution;
          if (timeSinceLastExecution < this.minInterval) {
            const waitTime = this.minInterval - timeSinceLastExecution;
            console.log(`🕐 Rate limiting: waiting ${waitTime}ms before next request...`);
            await new Promise(resolve => setTimeout(resolve, waitTime));
          }

          this.lastExecution = Date.now();
          const result = await operation();
          resolve(result);
        } catch (error) {
          const errorToReject = error instanceof Error ? error : new Error(String(error));
          reject(errorToReject);
        }
      });
      this.process();
    });
  }

  private async process() {
    if (this.processing || this.queue.length === 0) return;
    
    this.processing = true;
    while (this.queue.length > 0) {
      const operation = this.queue.shift()!;
      await operation();
    }
    this.processing = false;
  }
}

// Enhanced model provider with queue system and better error handling
export class EnhancedModelProvider {
  private primaryModel: LanguageModelV1 | undefined;
  private reasoningModel: LanguageModelV1 | undefined;
  private fallbackModel: LanguageModelV1 | undefined;
  private conservativeModel: LanguageModelV1 | undefined; // For llama-3.2-3b-instruct research tasks
  private readonly primaryQueue = new ConservativeQueue(1500); // 1.5 second intervals
  private readonly reasoningQueue = new ConservativeQueue(3000); // 3 second intervals for reasoning
  private readonly conservativeQueue = new ConservativeQueue(2000); // 2 second intervals for conservative model

  constructor() {
    // Set default environment variables if not set
    this.setupDefaultEnvironment();
  }

  private setupDefaultEnvironment() {
    // Set default LM Studio endpoint if not configured
    if (!process.env.OPENAI_ENDPOINT) {
      process.env.OPENAI_ENDPOINT = 'http://localhost:1234/v1';
      console.log('🔧 Set default OPENAI_ENDPOINT: http://localhost:1234/v1');
    }
    
    // Set default model if not configured
    if (!process.env.CUSTOM_MODEL) {
      process.env.CUSTOM_MODEL = 'llama-3.2-3b-instruct';
      console.log('🔧 Set default CUSTOM_MODEL: llama-3.2-3b-instruct');
    }
  }

  private async initializeModels() {
    if (this.primaryModel) return; // Already initialized
    
    console.log('🔧 Initializing Enhanced Model Provider with Conservative Rate Limiting...');
    
    await this.initializePrimaryModel();
    await this.initializeConservativeModel();
    await this.initializeReasoningModel();
    await this.initializeFallbackModel();
    this.reportAvailableModels();
  }

  private async initializePrimaryModel() {
    // Primary model - Use llama-3.2-3b-instruct directly, no model list lookup
    try {
      console.log('📡 Setting up primary model...');
      
      const endpoint = process.env.OPENAI_ENDPOINT || 'http://localhost:1234/v1';
      console.log('📡 Connecting to LM Studio at:', endpoint);
      
      // Test if LM Studio is running
      const isLMStudioRunning = await this.testLMStudioConnection(endpoint);
      
      if (isLMStudioRunning) {
        const openaiProvider = createOpenAI({
          apiKey: 'lm-studio',
          baseURL: endpoint,
        });
        
        // Use llama-3.2-3b-instruct directly - no model lookup needed
        const modelName = 'llama-3.2-3b-instruct';
        
        console.log(`🎯 Using LM Studio model: ${modelName}`);
        
        // Initialize model
        this.primaryModel = openaiProvider(modelName as any);
        
        await this.testModelReadiness(this.primaryModel, `Primary model (${modelName})`);
        console.log('✅ Primary model initialized successfully');
        return;
      }
      
      throw new Error('LM Studio not accessible');
      
    } catch (error) {
      console.warn('⚠️ LM Studio not available:', error);
      console.log('🛠️ Setting up fallback to technical analysis system');
      this.setupMockModel();
    }
  }

  private async testLMStudioConnection(endpoint: string): Promise<boolean> {
    try {
      const response = await fetch(`${endpoint.replace('/v1', '')}/health`, {
        method: 'GET',
        signal: AbortSignal.timeout(5000) // 5 second timeout
      });
      return response.ok;
    } catch (error) {
      try {
        // Fallback: try the models endpoint directly
        const response = await fetch(`${endpoint}/models`, {
          method: 'GET',
          headers: {
            'Authorization': 'Bearer lm-studio',
            'Content-Type': 'application/json'
          },
          signal: AbortSignal.timeout(5000)
        });
        return response.ok;
      } catch (secondError) {
        console.log('❌ LM Studio connection test failed:', secondError);
        return false;
      }
    }
  }

  private async getLMStudioModels(endpoint: string): Promise<string[]> {
    try {
      const response = await fetch(`${endpoint}/models`, {
        method: 'GET',
        headers: {
          'Authorization': 'Bearer lm-studio',
          'Content-Type': 'application/json'
        },
        signal: AbortSignal.timeout(10000)
      });
      
      if (!response.ok) {
        throw new Error(`HTTP ${response.status}: ${response.statusText}`);
      }
      
      const data = await response.json();
      return data.data?.map((model: any) => model.id) || [];
    } catch (error) {
      console.log('❌ Failed to get LM Studio models:', error);
      return [];
    }
  }

  private setupMockModel() {
    // Create a mock model that will trigger fallback to technical analysis
    console.log('🛠️ Setting up mock model to ensure technical analysis fallback works');
    this.primaryModel = undefined; // This will trigger the fallback system
  }

  private async initializeConservativeModel() {
    // Conservative research model - try stable models first
    if (process.env.OPENAI_ENDPOINT) {
      try {
        console.log('🧠 Setting up conservative research model...');
        
        const openaiProvider = createOpenAI({
          apiKey: 'lm-studio',
          baseURL: process.env.OPENAI_ENDPOINT,
        });
        
        // Use llama-3.2-3b-instruct directly
        const modelName = 'llama-3.2-3b-instruct';
        this.conservativeModel = openaiProvider(modelName);
        console.log(`✅ Conservative research model (${modelName}) initialized successfully`);
      } catch (error) {
        console.warn('⚠️ Conservative model setup failed, will use primary model for research tasks');
        console.error('Details:', error);
      }
    }
  }

  private async initializeReasoningModel() {
    // Reasoning model (DeepSeek R1 via Fireworks)
    if (process.env.FIREWORKS_KEY) {
      try {
        console.log('🧠 Setting up advanced reasoning model (DeepSeek R1)...');
        
        const fireworks = createFireworks({
          apiKey: process.env.FIREWORKS_KEY,
        });

        this.reasoningModel = wrapLanguageModel({
          model: fireworks('accounts/fireworks/models/deepseek-r1') as LanguageModelV1,
          middleware: extractReasoningMiddleware({ tagName: 'think' }),
        });
        
        console.log('✅ Advanced reasoning model initialized successfully');
      } catch (error) {
        console.error('❌ Failed to initialize advanced reasoning model:', error);
      }
    }
  }

  private async initializeFallbackModel() {
    // Fallback model (OpenAI O3 Mini)
    if (process.env.OPENAI_KEY) {
      try {
        console.log('🛡️ Setting up fallback model (O3 Mini)...');
        
        const openai = createOpenAI({
          apiKey: process.env.OPENAI_KEY,
          baseURL: process.env.OPENAI_ENDPOINT || 'https://api.openai.com/v1',
        });

        this.fallbackModel = openai('o3-mini', {
          reasoningEffort: 'medium',
          structuredOutputs: true,
        });
        
        console.log('✅ Fallback model initialized successfully');
      } catch (error) {
        console.error('❌ Failed to initialize fallback model:', error);
      }
    }
  }

  private async testModelReadiness(model: LanguageModelV1, modelName: string) {
    // Quick readiness probe to surface issues early
    try {
      await generateTextWithTimeout({
        model,
        system: 'noop',
        prompt: 'ping',
        temperature: 0,
      }, 5000);
      console.log(`✅ ${modelName} responded to readiness probe`);
    } catch (probeErr) {
      console.warn(`⚠️ ${modelName} readiness probe failed (LM Studio up?):`, (probeErr as Error).message);
    }
  }

  private reportAvailableModels() {
    // Report available models
    const availableModels = [];
    if (this.primaryModel) availableModels.push('Primary (llama-3.2-3b-instruct)');
    if (this.conservativeModel) availableModels.push('Conservative (llama-3.2-3b-instruct)');
    if (this.reasoningModel) availableModels.push('Advanced Reasoning (DeepSeek R1)');
    if (this.fallbackModel) availableModels.push('Fallback (O3 Mini)');
    
    console.log('🎯 Available models:', availableModels.join(', ') || 'None');
    console.log('⏱️ Rate limiting: Primary 1.5s, Reasoning 3s, Conservative 2s');
  }

  async generateWithConservative(options: {
    system: string;
    prompt: string;
    temperature?: number;
  }): Promise<{ text: string; model: string }> {
    await this.initializeModels();
    
    if (!this.conservativeModel) {
      throw new Error('Conservative model not available');
    }

    return await this.conservativeQueue.add(async () => {
      console.log('🧠 Using conservative research model (llama-3.2-3b-instruct)...');
      
      // LM Studio compatible request - only send parameters it understands
      const response = await generateTextWithTimeout({
        model: this.conservativeModel!,
        system: options.system,
        prompt: options.prompt,
        temperature: Math.max(0.1, Math.min(options.temperature || 0.3, 1.0)), // Clamp temperature
        maxTokens: 2000, // Reasonable limit for predictions
      }, 300000); // 300 second timeout for conservative model (5 minutes)

      return { text: response.text, model: 'conservative' };
    });
  }

  async generateWithPrimary(options: {
    system: string;
    prompt: string;
    temperature?: number;
  }): Promise<{ text: string; model: string }> {
    await this.initializeModels();
    
    if (!this.primaryModel) {
      throw new Error('Primary model not available');
    }

    return await this.primaryQueue.add(async () => {
      console.log('📡 Using primary model with rate limiting...');
      
      // LM Studio compatible request - only send parameters it understands
      const response = await generateTextWithTimeout({
        model: this.primaryModel!,
        system: options.system,
        prompt: options.prompt,
        temperature: Math.max(0.1, Math.min(options.temperature || 0.3, 1.0)), // Clamp temperature
        maxTokens: 2000, // Reasonable limit for predictions
      }, 300000); // 300 second timeout for primary model (5 minutes)

      return { text: response.text, model: 'primary' };
    });
  }

  async generateWithReasoning(options: {
    system: string;
    prompt: string;
    temperature?: number;
  }): Promise<{ text: string; reasoning?: string; model: string }> {
    if (!this.reasoningModel) {
      throw new Error('Reasoning model not available');
    }

    return await this.reasoningQueue.add(async () => {
      console.log('🧠 Using advanced reasoning model (DeepSeek R1) with rate limiting...');
      
      // LM Studio compatible request - only send parameters it understands
      const response = await generateTextWithTimeout({
        model: this.reasoningModel!,
        system: options.system,
        prompt: options.prompt,
        temperature: Math.max(0.1, Math.min(options.temperature || 0.3, 1.0)), // Clamp temperature
        maxTokens: 2000, // Reasonable limit for predictions
      }, 300000); // 300 second timeout for reasoning model (5 minutes)

      return {
        text: response.text,
        reasoning: response.reasoning,
        model: 'reasoning'
      };
    });
  }

  async generateWithFallback(options: {
    system: string;
    prompt: string;
    temperature?: number;
  }): Promise<{ text: string; model: string }> {
    if (!this.fallbackModel) {
      throw new Error('Fallback model not available');
    }

    // LM Studio compatible request - only send parameters it understands
    const response = await generateText({
      model: this.fallbackModel,
      system: options.system,
      prompt: options.prompt,
      temperature: Math.max(0.1, Math.min(options.temperature || 0.3, 1.0)), // Clamp temperature
      maxTokens: 2000, // Reasonable limit for predictions
    });

    return {
      text: response.text,
      model: 'fallback'
    };
  }

  async generateWithBestAvailable(options: {
    system: string;
    prompt: string;
    temperature?: number;
    preferReasoning?: boolean;
    useConservative?: boolean;
  }): Promise<{ text: string; reasoning?: string; model: string }> {
    // Initialize models if not already done
    await this.initializeModels();
    
    const errors: Error[] = [];

    // Try models in priority order
    const result = await this.tryModelInOrder(options, errors);
    if (result) return result;

    // If all models fail, throw comprehensive error
    throw new Error(`All models failed. Errors: ${errors.map(e => e.message).join('; ')}`);
  }

  private async tryModelInOrder(
    options: {
      system: string;
      prompt: string;
      temperature?: number;
      preferReasoning?: boolean;
      useConservative?: boolean;
    },
    errors: Error[]
  ): Promise<{ text: string; reasoning?: string; model: string } | null> {
    // Conservative model first if requested
    if (options.useConservative) {
      const result = await this.tryConservativeModel(options, errors);
      if (result) return result;
    }

    // Reasoning model if preferred
    if (options.preferReasoning) {
      const result = await this.tryReasoningModel(options, errors);
      if (result) return result;
    }

    // Primary model
    const primaryResult = await this.tryPrimaryModel(options, errors);
    if (primaryResult) return primaryResult;

    // Reasoning model if not already tried
    if (!options.preferReasoning) {
      const result = await this.tryReasoningModel(options, errors);
      if (result) return result;
    }

    // Fallback model
    return await this.tryFallbackModel(options, errors);
  }

  private async tryConservativeModel(
    options: { system: string; prompt: string; temperature?: number },
    errors: Error[]
  ): Promise<{ text: string; reasoning?: string; model: string } | null> {
    if (!this.conservativeModel) return null;

    try {
      console.log('🛡️ Using conservative model for stable predictions...');
      const result = await this.generateWithConservative(options);
      return { ...result, reasoning: undefined };
    } catch (error) {
      console.warn('⚠️ Conservative model failed, trying primary:', error);
      errors.push(error as Error);
      return null;
    }
  }

  private async tryReasoningModel(
    options: { system: string; prompt: string; temperature?: number },
    errors: Error[]
  ): Promise<{ text: string; reasoning?: string; model: string } | null> {
    if (!this.reasoningModel) return null;

    try {
      return await this.generateWithReasoning(options);
    } catch (error) {
      console.warn('⚠️ Reasoning model failed, trying next model:', error);
      errors.push(error as Error);
      return null;
    }
  }

  private async tryPrimaryModel(
    options: { system: string; prompt: string; temperature?: number },
    errors: Error[]
  ): Promise<{ text: string; reasoning?: string; model: string } | null> {
    if (!this.primaryModel) return null;

    try {
      const result = await this.generateWithPrimary(options);
      return { ...result, reasoning: undefined };
    } catch (error) {
      console.warn('⚠️ Primary model failed, trying fallback:', error);
      errors.push(error as Error);
      return null;
    }
  }

  private async tryFallbackModel(
    options: { system: string; prompt: string; temperature?: number },
    errors: Error[]
  ): Promise<{ text: string; reasoning?: string; model: string } | null> {
    if (!this.fallbackModel) return null;

    try {
      const result = await this.generateWithFallback(options);
      return { ...result, reasoning: undefined };
    } catch (error) {
      console.error('❌ All models failed, including fallback:', error);
      errors.push(error as Error);
      return null;
    }
  }

  // Queue execution for single-prompt models
  private async queueExecution<T>(operation: () => Promise<T>): Promise<T> {
    return await this.primaryQueue.add(operation);
  }

  // Enhanced prediction generation with fallback logic and conservative option
  async generatePrediction(options: {
    symbol: string;
    prompt: string;
    temperature?: number;
    preferReasoning?: boolean;
    useConservative?: boolean;
  }): Promise<{ text: string }> {
    const { symbol, prompt, temperature = 0.3, preferReasoning = false, useConservative = false } = options;
    
    // Initialize models if not already done
    await this.initializeModels();
    
    try {
      // Choose model path based on flags and availability
      if (useConservative && this.conservativeModel) {
        console.log('🔮 Using conservative model for prediction...');
        const result = await this.generateWithConservative({
          system: this.getSystemPrompt(symbol),
          prompt,
          temperature: Math.min(temperature, 0.3)
        });
        return { text: result.text };
      }

      if (preferReasoning && this.reasoningModel) {
        console.log('🔮 Using reasoning model for prediction...');
        const result = await this.generateWithReasoning({
          system: this.getSystemPrompt(symbol),
          prompt,
          temperature
        });
        return { text: result.text };
      }

      if (this.primaryModel) {
        console.log('🔮 Using primary model for prediction...');
        const result = await this.generateWithPrimary({
          system: this.getSystemPrompt(symbol),
          prompt,
          temperature
        });
        return { text: result.text };
      }

      // Fallback if primary not available
      console.log('🛡️ Primary/selected model unavailable, using best-available...');
      const best = await this.generateWithBestAvailable({
        system: this.getSystemPrompt(symbol),
        prompt,
        temperature,
        preferReasoning,
        useConservative
      });
      return { text: best.text };
      
    } catch (error) {
      console.error('❌ Prediction generation failed:', error);
      // Try a last-chance fallback if available
      try {
        const best = await this.generateWithBestAvailable({
          system: this.getSystemPrompt(symbol),
          prompt,
          temperature,
          preferReasoning,
          useConservative
        });
        return { text: best.text };
      } catch (e) {
        console.error('❌ All LLM models failed, using emergency fallback...');
        // Emergency fallback: Generate a realistic prediction without LLM
        const fallbackPrediction = this.generateFallbackPrediction(symbol, 100000, 'NEUTRAL');
        console.log('🛟 Emergency fallback prediction generated:', fallbackPrediction);
        return { text: fallbackPrediction };
      }
    }
  }

  // Enhanced text generation with model selection
  async generateTextEnhanced(options: {
    prompt: string;
    system?: string;
    temperature?: number;
    preferReasoning?: boolean;
  }): Promise<{ text: string }> {
    const { prompt, system, temperature = 0.3, preferReasoning = false } = options;
    
    return await this.queueExecution(async () => {
      try {
        const model = preferReasoning ? this.getReasoningModel() : this.getPrimaryModel();
        
        const response = await generateText({
          model,
          system,
          prompt,
          temperature,
        });
        
        return { text: response.text };
        
      } catch (error) {
        console.warn('⚠️ Primary generation failed, using fallback:', error);
        
        const fallbackModel = this.getFallbackModel();
        const response = await generateText({
          model: fallbackModel,
          system,
          prompt,
          temperature,
        });
        
        return { text: response.text };
      }
    });
  }

  // Helper method to get system prompt
  private getSystemPrompt(symbol: string): string {
    // Use a simpler system prompt for liquid model
    if (this.primaryModel) {
      return `You are a Bitcoin price analyst. Predict Bitcoin price changes based on market data. Always respond with valid JSON in the exact format requested. Keep responses brief and focused.`;
    }
    return systemPrompt(symbol);
  }

  // Helper methods for model access
  private getPrimaryModel(): LanguageModelV1 {
    if (!this.primaryModel) throw new Error('Primary model not available');
    return this.primaryModel;
  }

  private getReasoningModel(): LanguageModelV1 {
    if (!this.reasoningModel) throw new Error('Reasoning model not available');
    return this.reasoningModel;
  }

  private getFallbackModel(): LanguageModelV1 {
    if (!this.fallbackModel) throw new Error('Fallback model not available');
    return this.fallbackModel;
  }

  private getConservativeModel(): LanguageModelV1 {
    if (!this.conservativeModel) throw new Error('Conservative model not available');
    return this.conservativeModel;
  }

  getAvailableModels(): string[] {
    const models = [];
    if (this.primaryModel) models.push('primary');
    if (this.conservativeModel) models.push('conservative');
    if (this.reasoningModel) models.push('reasoning');
    if (this.fallbackModel) models.push('fallback');
    return models;
  }

  // Legacy compatibility method
  getModel(): LanguageModelV1 {
    if (this.primaryModel) return this.primaryModel;
    if (this.reasoningModel) return this.reasoningModel;
    if (this.fallbackModel) return this.fallbackModel;
    
    throw new Error('No models available - check your environment variables');
  }

  // Health check for LM Studio endpoint
  async checkLMStudioHealth(): Promise<boolean> {
    try {
      const endpoint = process.env.OPENAI_ENDPOINT || 'http://localhost:1234/v1';
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 5000);
      
      const response = await fetch(`${endpoint}/models`, { 
        signal: controller.signal
      });
      clearTimeout(timeoutId);
      return response.ok;
    } catch (error) {
      console.warn('⚠️ LM Studio health check failed:', error instanceof Error ? error.message : 'Unknown error');
      return false;
    }
  }

  // Fallback prediction when LM Studio is unavailable
  generateFallbackPrediction(symbol: string, currentPrice: number, trend: 'BULLISH' | 'BEARISH' | 'NEUTRAL' = 'NEUTRAL'): string {
    const movePercent = Math.random() * 2 - 1; // -1% to +1%
    const predictedPrice = currentPrice * (1 + movePercent / 100);
    const signal = movePercent > 0.3 ? 'BUY' : movePercent < -0.3 ? 'SELL' : 'HOLD';
    const confidence = 0.5 + Math.random() * 0.2; // 0.5 to 0.7
    
    return JSON.stringify({
      predicted_price: predictedPrice.toFixed(2),
      confidence: confidence.toFixed(2),
      signal,
      timeframe: '5-30-minutes',
      reasoning: `Fallback prediction: Market trend is ${trend}. Generated realistic move of ${movePercent.toFixed(2)}% for scalp trading.`,
      key_factors: ['fallback_mode', 'awaiting_llm_recovery']
    });
  }
}

// Global instance
const enhancedProvider = new EnhancedModelProvider();

// Export enhanced provider and legacy compatibility functions
export { enhancedProvider };

// Legacy compatibility exports
export function getModel(): LanguageModelV1 {
  return enhancedProvider.getModel();
}

export { trimPrompt } from './providers';
