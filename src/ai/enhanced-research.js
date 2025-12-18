"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.enhancedResearch = exports.EnhancedResearchSystem = exports.enhancedProvider = void 0;
const firecrawl_js_1 = require("@mendable/firecrawl-js");
const p_limit_1 = require("p-limit");
const enhanced_providers_1 = require("./enhanced-providers");
Object.defineProperty(exports, "enhancedProvider", { enumerable: true, get: function () { return enhanced_providers_1.enhancedProvider; } });
const prompt_1 = require("../prompt");
// Enhanced research system that integrates Firecrawl with LLM models
class EnhancedResearchSystem {
    constructor() {
        console.log('🔬 Initializing Enhanced Research System...');
        // Initialize Firecrawl
        const firecrawlKey = process.env.FIRECRAWL_KEY;
        if (!firecrawlKey) {
            console.warn('⚠️ FIRECRAWL_KEY not found - research functionality will be limited');
        }
        this.firecrawl = new firecrawl_js_1.default({
            apiKey: firecrawlKey || '',
            apiUrl: process.env.FIRECRAWL_BASE_URL,
        });
        const concurrency = Number(process.env.FIRECRAWL_CONCURRENCY) || 1;
        this.concurrencyLimit = (0, p_limit_1.default)(concurrency);
        console.log('✅ Enhanced Research System initialized');
    }
    async performResearch(query, options = {}) {
        const { depth = 3, breadth = 3, includeBlockchainData = true, preferReasoning = false } = options;
        console.log('🔍 Starting enhanced research for:', query);
        const insights = [];
        const sources = [];
        let confidence = 0.5;
        try {
            // Step 1: Firecrawl web search
            if (process.env.FIRECRAWL_KEY) {
                console.log('🌐 Performing Firecrawl web search...');
                const webInsights = await this.performFirecrawlSearch(query, breadth);
                insights.push(...webInsights.insights);
                sources.push(...webInsights.sources);
                confidence += 0.2;
            }
            // Step 2: Blockchain/sentiment data (fallback or supplement)
            if (includeBlockchainData) {
                console.log('⛓️ Gathering blockchain and sentiment data...');
                const blockchainInsights = await this.gatherBlockchainData(query);
                insights.push(...blockchainInsights);
                confidence += 0.1;
            }
            // Step 3: AI analysis of gathered data
            console.log('🧠 Performing AI analysis...');
            const analysis = await this.performAIAnalysis(query, insights, preferReasoning);
            confidence += 0.2;
            return {
                insights: insights.slice(0, depth * breadth), // Limit to requested depth/breadth
                sources,
                analysis,
                confidence: Math.min(confidence, 1.0)
            };
        }
        catch (error) {
            console.error('❌ Research failed:', error);
            // Fallback to basic analysis
            const fallbackAnalysis = await this.performFallbackAnalysis(query);
            return {
                insights: [fallbackAnalysis],
                sources: ['fallback-analysis'],
                analysis: fallbackAnalysis,
                confidence: 0.3
            };
        }
    }
    async performFirecrawlSearch(query, breadth) {
        const insights = [];
        const sources = [];
        try {
            // Enhanced search queries for better Bitcoin trading insights
            const searchQueries = [
                `${query} Bitcoin trading analysis`,
                `${query} cryptocurrency market trends`,
                `${query} BTC price prediction technical analysis`,
                `${query} blockchain market sentiment`
            ].slice(0, breadth);
            const searchPromises = searchQueries.map(searchQuery => this.concurrencyLimit(async () => {
                try {
                    console.log(`🔍 Searching: ${searchQuery}`);
                    const result = await this.firecrawl.search(searchQuery, {
                        limit: 5,
                        format: 'markdown'
                    });
                    if (result?.data) {
                        for (const item of result.data) {
                            if (item.markdown && item.url) {
                                // Extract key insights from markdown content
                                const insight = await this.extractInsightFromContent(item.markdown, searchQuery);
                                if (insight) {
                                    insights.push(insight);
                                    sources.push(item.url);
                                }
                            }
                        }
                    }
                }
                catch (error) {
                    console.warn(`⚠️ Search failed for "${searchQuery}":`, error);
                }
            }));
            await Promise.all(searchPromises);
        }
        catch (error) {
            console.error('❌ Firecrawl search failed:', error);
        }
        return { insights, sources };
    }
    async extractInsightFromContent(content, query) {
        try {
            // Use AI to extract relevant insights from content
            const response = await enhanced_providers_1.enhancedProvider.generateForResearch({
                system: `You are an expert at extracting relevant trading insights from web content. 
                Extract only the most relevant information related to Bitcoin trading, price predictions, 
                market analysis, or technical indicators. Focus on actionable insights.`,
                prompt: `Query: ${query}

Content: ${content.substring(0, 2000)}...

Extract the most relevant insight for Bitcoin trading analysis (max 200 chars):`,
                temperature: 0.2
            });
            const insight = response.text.trim();
            return insight.length > 20 ? insight : null;
        }
        catch (error) {
            console.warn('⚠️ Failed to extract insight:', error);
            // Fallback: extract first meaningful sentence
            const sentences = content.split(/[.!?]+/);
            for (const sentence of sentences) {
                if (sentence.length > 50 && sentence.length < 200) {
                    return sentence.trim();
                }
            }
            return null;
        }
    }
    async gatherBlockchainData(query) {
        const insights = [];
        try {
            // Simulate blockchain data gathering (replace with actual APIs)
            const blockchainInsights = [
                'Current network hash rate suggests strong miner confidence',
                'On-chain transaction volume has increased 15% in the last 24 hours',
                'Large wallet movements indicate potential institutional activity',
                'DeFi protocol TVL has shown steady growth this week'
            ];
            // Use AI to make insights relevant to the query
            for (const insight of blockchainInsights) {
                try {
                    const response = await enhanced_providers_1.enhancedProvider.generateForResearch({
                        system: `Relate blockchain data to trading query context. Keep responses brief and actionable.`,
                        prompt: `Query: ${query}
Blockchain data: ${insight}

How does this relate to Bitcoin trading? (max 150 chars):`,
                        temperature: 0.3
                    });
                    insights.push(response.text.trim());
                }
                catch (error) {
                    // Fallback to original insight
                    insights.push(insight);
                }
            }
        }
        catch (error) {
            console.warn('⚠️ Blockchain data gathering failed:', error);
        }
        return insights;
    }
    async performAIAnalysis(query, insights, preferReasoning) {
        try {
            const insightsText = insights.join('\n• ');
            const response = await enhanced_providers_1.enhancedProvider.generateForResearch({
                system: (0, prompt_1.systemPrompt)('BTCUSD'),
                prompt: `Research Query: ${query}

Gathered Insights:
• ${insightsText}

Provide a comprehensive analysis that synthesizes these insights for Bitcoin trading decisions. 
Include market outlook, technical analysis implications, and actionable recommendations.`,
                temperature: 0.4
            });
            return response.text;
        }
        catch (error) {
            console.error('❌ AI analysis failed:', error);
            return `Analysis of ${insights.length} insights related to: ${query}. Limited analysis available due to model constraints.`;
        }
    }
    async performFallbackAnalysis(query) {
        try {
            const response = await enhanced_providers_1.enhancedProvider.generateForResearch({
                system: `You are a Bitcoin trading analyst. Provide brief, actionable insights.`,
                prompt: `Provide a brief analysis for: ${query}
Focus on current market conditions and trading implications.`,
                temperature: 0.5
            });
            return response.text;
        }
        catch (error) {
            console.error('❌ Even fallback analysis failed:', error);
            return `Basic analysis for ${query}: Market conditions require careful monitoring. Consider current technical indicators and risk management.`;
        }
    }
    // Quick research method for trading decisions
    async quickResearch(query) {
        try {
            const result = await this.performResearch(query, {
                depth: 2,
                breadth: 2,
                includeBlockchainData: true,
                preferReasoning: false
            });
            return {
                summary: result.analysis,
                confidence: result.confidence
            };
        }
        catch (error) {
            console.error('❌ Quick research failed:', error);
            return {
                summary: `Limited analysis available for: ${query}`,
                confidence: 0.2
            };
        }
    }
}
exports.EnhancedResearchSystem = EnhancedResearchSystem;
// Export singleton instance
exports.enhancedResearch = new EnhancedResearchSystem();
