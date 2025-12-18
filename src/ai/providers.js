"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.getModel = getModel;
exports.trimPrompt = trimPrompt;
const fireworks_1 = require("@ai-sdk/fireworks");
const openai_1 = require("@ai-sdk/openai");
const ai_1 = require("ai");
const js_tiktoken_1 = require("js-tiktoken");
const text_splitter_1 = require("./text-splitter");
// Providers
const openai = process.env.OPENAI_KEY
    ? (0, openai_1.createOpenAI)({
        apiKey: process.env.OPENAI_KEY,
        baseURL: process.env.OPENAI_ENDPOINT || 'https://api.openai.com/v1',
    })
    : undefined;
const fireworks = process.env.FIREWORKS_KEY
    ? (0, fireworks_1.createFireworks)({
        apiKey: process.env.FIREWORKS_KEY,
    })
    : undefined;
const customModel = process.env.CUSTOM_MODEL
    ? (() => {
        console.log('[ai/providers] Custom model config:', {
            apiKey: 'lm-studio',
            baseURL: process.env.OPENAI_ENDPOINT || 'http://localhost:1234/v1',
            model: process.env.CUSTOM_MODEL,
            structuredOutputs: false,
        });
        return (0, openai_1.createOpenAI)({
            apiKey: 'lm-studio', // LM Studio doesn't need a real key
            baseURL: process.env.OPENAI_ENDPOINT || 'http://localhost:1234/v1',
        })(process.env.CUSTOM_MODEL, {
            structuredOutputs: false,
        });
    })()
    : undefined;
// Models
const o3MiniModel = openai?.('o3-mini', {
    reasoningEffort: 'medium',
    structuredOutputs: true,
});
const deepSeekR1Model = fireworks
    ? (0, ai_1.wrapLanguageModel)({
        model: fireworks('accounts/fireworks/models/deepseek-r1'),
        middleware: (0, ai_1.extractReasoningMiddleware)({ tagName: 'think' }),
    })
    : undefined;
function getModel() {
    console.log('Checking models...');
    console.log('Custom model:', customModel ? 'available' : 'unavailable');
    console.log('DeepSeek model:', deepSeekR1Model ? 'available' : 'unavailable');
    console.log('O3 Mini model:', o3MiniModel ? 'available' : 'unavailable');
    if (customModel) {
        console.log('Using custom model');
        return customModel;
    }
    const model = deepSeekR1Model ?? o3MiniModel;
    if (!model) {
        throw new Error('No model found - check your environment variables');
    }
    return model;
}
const MinChunkSize = 140;
const encoder = (0, js_tiktoken_1.getEncoding)('o200k_base');
// trim prompt to maximum context size
function trimPrompt(prompt, contextSize = Number(process.env.CONTEXT_SIZE) || 120000) {
    if (!prompt) {
        return '';
    }
    const length = encoder.encode(prompt).length;
    if (length <= contextSize) {
        return prompt;
    }
    const overflowTokens = length - contextSize;
    // on average it's 3 characters per token, so multiply by 3 to get a rough estimate of the number of characters
    const chunkSize = prompt.length - overflowTokens * 3;
    if (chunkSize < MinChunkSize) {
        return prompt.slice(0, MinChunkSize);
    }
    const splitter = new text_splitter_1.RecursiveCharacterTextSplitter({
        chunkSize,
        chunkOverlap: 0,
    });
    const trimmedPrompt = splitter.splitText(prompt)[0] ?? '';
    // last catch, there's a chance that the trimmed prompt is same length as the original prompt, due to how tokens are split & innerworkings of the splitter, handle this case by just doing a hard cut
    if (trimmedPrompt.length === prompt.length) {
        return trimPrompt(prompt.slice(0, chunkSize), contextSize);
    }
    // recursively trim until the prompt is within the context size
    return trimPrompt(trimmedPrompt, contextSize);
}
