"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.trimPrompt = exports.enhancedProvider = exports.EnhancedModelProvider = void 0;
exports.getModel = getModel;
const fireworks_1 = require("@ai-sdk/fireworks");
const openai_1 = require("@ai-sdk/openai");
const ai_1 = require("ai");
const ai_2 = require("ai");
const prompt_1 = require("../prompt");
// Timeout wrapper for generateText calls
async function generateTextWithTimeout(options, timeoutMs = 300000) {
    return Promise.race([
        (0, ai_2.generateText)(options),
        new Promise((_, reject) => setTimeout(() => reject(new Error(`AI model timeout after ${timeoutMs / 1000}s`)), timeoutMs))
    ]);
}
// Conservative promise queue with rate limiting and timers
class ConservativeQueue {
    constructor(minIntervalMs = 2000) {
        this.queue = [];
        this.processing = false;
        this.lastExecution = 0;
        this.minInterval = minIntervalMs;
    }
    async add(operation) {
        return new Promise((resolve, reject) => {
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
                }
                catch (error) {
                    reject(error);
                }
            });
            this.process();
        });
    }
    async process() {
        if (this.processing || this.queue.length === 0)
            return;
        this.processing = true;
        while (this.queue.length > 0) {
            const operation = this.queue.shift();
            await operation();
        }
        this.processing = false;
    }
}
// Enhanced model provider with queue system and better error handling
class EnhancedModelProvider {
    constructor() {
        this.primaryQueue = new ConservativeQueue(1500); // 1.5 second intervals
        this.reasoningQueue = new ConservativeQueue(3000); // 3 second intervals for reasoning
        this.conservativeQueue = new ConservativeQueue(2000); // 2 second intervals for conservative model
        this.initializeModels();
    }
    initializeModels() {
        console.log('🔧 Initializing Enhanced Model Provider with Conservative Rate Limiting...');
        // Primary model (Main LM Studio model)
        if (process.env.CUSTOM_MODEL && process.env.OPENAI_ENDPOINT) {
            try {
                console.log('📡 Setting up primary model (LM Studio):', {
                    model: process.env.CUSTOM_MODEL,
                    endpoint: process.env.OPENAI_ENDPOINT
                });
                const openaiProvider = (0, openai_1.createOpenAI)({
                    apiKey: 'lm-studio', // LM Studio doesn't need a real key
                    baseURL: process.env.OPENAI_ENDPOINT,
                });
                this.primaryModel = openaiProvider(process.env.CUSTOM_MODEL, {
                    structuredOutputs: false,
                });
                console.log('✅ Primary model initialized successfully');
            }
            catch (error) {
                console.error('❌ Failed to initialize primary model:', error);
            }
        }
        // Conservative reasoning model (phi-4-mini-reasoning via LM Studio)
        if (process.env.OPENAI_ENDPOINT) {
            try {
                console.log('🧠 Setting up conservative reasoning model (phi-4-mini-reasoning)...');
                const openaiProvider = (0, openai_1.createOpenAI)({
                    apiKey: 'lm-studio',
                    baseURL: process.env.OPENAI_ENDPOINT,
                });
                // Try to use phi-4-mini-reasoning if available
                this.conservativeModel = openaiProvider('microsoft/phi-4-mini-reasoning', {
                    structuredOutputs: false,
                });
                console.log('✅ Conservative reasoning model (phi-4-mini-reasoning) initialized successfully');
            }
            catch (error) {
                console.warn('⚠️ phi-4-mini-reasoning not available, will use primary model for conservative tasks');
                console.error('Details:', error);
            }
        }
        // Reasoning model (DeepSeek R1 via Fireworks)
        if (process.env.FIREWORKS_KEY) {
            try {
                console.log('🧠 Setting up advanced reasoning model (DeepSeek R1)...');
                const fireworks = (0, fireworks_1.createFireworks)({
                    apiKey: process.env.FIREWORKS_KEY,
                });
                this.reasoningModel = (0, ai_1.wrapLanguageModel)({
                    model: fireworks('accounts/fireworks/models/deepseek-r1'),
                    middleware: (0, ai_1.extractReasoningMiddleware)({ tagName: 'think' }),
                });
                console.log('✅ Advanced reasoning model initialized successfully');
            }
            catch (error) {
                console.error('❌ Failed to initialize advanced reasoning model:', error);
            }
        }
        // Fallback model (OpenAI O3 Mini)
        if (process.env.OPENAI_KEY) {
            try {
                console.log('🛡️ Setting up fallback model (O3 Mini)...');
                const openai = (0, openai_1.createOpenAI)({
                    apiKey: process.env.OPENAI_KEY,
                    baseURL: process.env.OPENAI_ENDPOINT || 'https://api.openai.com/v1',
                });
                this.fallbackModel = openai('o3-mini', {
                    reasoningEffort: 'medium',
                    structuredOutputs: true,
                });
                console.log('✅ Fallback model initialized successfully');
            }
            catch (error) {
                console.error('❌ Failed to initialize fallback model:', error);
            }
        }
        // Report available models
        const availableModels = [];
        if (this.primaryModel)
            availableModels.push('Primary (LM Studio)');
        if (this.conservativeModel)
            availableModels.push('Conservative (phi-4-mini-reasoning)');
        if (this.reasoningModel)
            availableModels.push('Advanced Reasoning (DeepSeek R1)');
        if (this.fallbackModel)
            availableModels.push('Fallback (O3 Mini)');
        console.log('🎯 Available models:', availableModels.join(', ') || 'None');
        console.log('⏱️ Rate limiting: Primary 1.5s, Reasoning 3s, Conservative 2s');
    }
    async generateWithConservative(options) {
        if (!this.conservativeModel) {
            throw new Error('Conservative model not available');
        }
        return await this.conservativeQueue.add(async () => {
            console.log('🧠 Using conservative reasoning model (phi-4-mini-reasoning)...');
            const response = await generateTextWithTimeout({
                model: this.conservativeModel,
                system: options.system,
                prompt: options.prompt,
                temperature: options.temperature || 0.3,
            }, 300000); // 300 second timeout for conservative model (5 minutes)
            return { text: response.text, model: 'conservative' };
        });
    }
    async generateWithPrimary(options) {
        if (!this.primaryModel) {
            throw new Error('Primary model not available');
        }
        return await this.primaryQueue.add(async () => {
            console.log('📡 Using primary model with rate limiting...');
            const response = await generateTextWithTimeout({
                model: this.primaryModel,
                system: options.system,
                prompt: options.prompt,
                temperature: options.temperature || 0.3,
            }, 300000); // 300 second timeout for primary model (5 minutes)
            return { text: response.text, model: 'primary' };
        });
    }
    async generateWithReasoning(options) {
        if (!this.reasoningModel) {
            throw new Error('Reasoning model not available');
        }
        return await this.reasoningQueue.add(async () => {
            console.log('🧠 Using advanced reasoning model (DeepSeek R1) with rate limiting...');
            const response = await generateTextWithTimeout({
                model: this.reasoningModel,
                system: options.system,
                prompt: options.prompt,
                temperature: options.temperature || 0.3,
            }, 300000); // 300 second timeout for reasoning model (5 minutes)
            return {
                text: response.text,
                reasoning: response.reasoning,
                model: 'reasoning'
            };
        });
    }
    async generateWithFallback(options) {
        if (!this.fallbackModel) {
            throw new Error('Fallback model not available');
        }
        const response = await (0, ai_2.generateText)({
            model: this.fallbackModel,
            system: options.system,
            prompt: options.prompt,
            temperature: options.temperature || 0.3,
        });
        return {
            text: response.text,
            model: 'fallback'
        };
    }
    async generateWithBestAvailable(options) {
        const errors = [];
        // If conservative model is requested and available, use it first
        if (options.useConservative && this.conservativeModel) {
            try {
                console.log('🛡️ Using conservative model for stable predictions...');
                const result = await this.generateWithConservative(options);
                return { ...result, reasoning: undefined }; // Conservative model doesn't have reasoning
            }
            catch (error) {
                console.warn('⚠️ Conservative model failed, trying primary:', error);
                errors.push(error);
            }
        }
        // If reasoning is preferred and available, try it next
        if (options.preferReasoning && this.reasoningModel) {
            try {
                return await this.generateWithReasoning(options);
            }
            catch (error) {
                console.warn('⚠️ Reasoning model failed, trying primary model:', error);
                errors.push(error);
            }
        }
        // Try primary model
        if (this.primaryModel) {
            try {
                const result = await this.generateWithPrimary(options);
                return { ...result, reasoning: undefined }; // Primary model doesn't have reasoning
            }
            catch (error) {
                console.warn('⚠️ Primary model failed, trying fallback:', error);
                errors.push(error);
            }
        }
        // Try reasoning model if not already tried
        if (!options.preferReasoning && this.reasoningModel) {
            try {
                return await this.generateWithReasoning(options);
            }
            catch (error) {
                console.warn('⚠️ Reasoning model failed, trying fallback:', error);
                errors.push(error);
            }
        }
        // Try fallback model
        if (this.fallbackModel) {
            try {
                const result = await this.generateWithFallback(options);
                return { ...result, reasoning: undefined }; // Fallback doesn't have reasoning
            }
            catch (error) {
                console.error('❌ All models failed, including fallback:', error);
                errors.push(error);
            }
        }
        // If all models fail, throw comprehensive error
        throw new Error(`All models failed. Errors: ${errors.map(e => e.message).join('; ')}`);
    }
    // Queue execution for single-prompt models
    async queueExecution(operation) {
        return await this.primaryQueue.add(operation);
    }
    // Enhanced prediction generation with fallback logic and conservative option
    async generatePrediction(options) {
        const { symbol, prompt, temperature = 0.3 } = options;
        try {
            // ALWAYS use liquid model for predictions (primary model)
            console.log('🔮 Using liquid model for prediction...');
            const result = await this.generateWithPrimary({
                system: this.getSystemPrompt(symbol),
                prompt,
                temperature
            });
            return { text: result.text };
        }
        catch (error) {
            console.error('❌ Liquid prediction model failed:', error);
            throw new Error('Liquid prediction model failed');
        }
    }
    // Enhanced text generation with model selection
    async generateTextEnhanced(options) {
        const { prompt, system, temperature = 0.3, preferReasoning = false } = options;
        return await this.queueExecution(async () => {
            try {
                const model = preferReasoning ? this.getReasoningModel() : this.getPrimaryModel();
                const response = await (0, ai_2.generateText)({
                    model,
                    system,
                    prompt,
                    temperature,
                });
                return { text: response.text };
            }
            catch (error) {
                console.warn('⚠️ Primary generation failed, using fallback:', error);
                const fallbackModel = this.getFallbackModel();
                const response = await (0, ai_2.generateText)({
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
    getSystemPrompt(symbol) {
        return (0, prompt_1.systemPrompt)(symbol);
    }
    // Helper methods for model access
    getPrimaryModel() {
        if (!this.primaryModel)
            throw new Error('Primary model not available');
        return this.primaryModel;
    }
    getReasoningModel() {
        if (!this.reasoningModel)
            throw new Error('Reasoning model not available');
        return this.reasoningModel;
    }
    getFallbackModel() {
        if (!this.fallbackModel)
            throw new Error('Fallback model not available');
        return this.fallbackModel;
    }
    getConservativeModel() {
        if (!this.conservativeModel)
            throw new Error('Conservative model not available');
        return this.conservativeModel;
    }
    getAvailableModels() {
        const models = [];
        if (this.primaryModel)
            models.push('primary');
        if (this.conservativeModel)
            models.push('conservative');
        if (this.reasoningModel)
            models.push('reasoning');
        if (this.fallbackModel)
            models.push('fallback');
        return models;
    }
    // Legacy compatibility method
    getModel() {
        if (this.primaryModel)
            return this.primaryModel;
        if (this.reasoningModel)
            return this.reasoningModel;
        if (this.fallbackModel)
            return this.fallbackModel;
        throw new Error('No models available - check your environment variables');
    }
}
exports.EnhancedModelProvider = EnhancedModelProvider;
// Global instance
const enhancedProvider = new EnhancedModelProvider();
exports.enhancedProvider = enhancedProvider;
// Legacy compatibility exports
function getModel() {
    return enhancedProvider.getModel();
}
var providers_1 = require("./providers");
Object.defineProperty(exports, "trimPrompt", { enumerable: true, get: function () { return providers_1.trimPrompt; } });
