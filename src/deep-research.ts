import FirecrawlApp, { SearchResponse } from '@mendable/firecrawl-js';
import { generateObject } from 'ai';
import { compact } from 'lodash-es';
import pLimit from 'p-limit';
import { z } from 'zod';

import { getModel, trimPrompt } from './ai/providers';
import { systemPrompt } from './prompt';
import * as path from 'path';
import * as runHelpers from './run';
import { saveAIReflection } from './run';

const DatabaseImpl = require('better-sqlite3');
const db = new DatabaseImpl(path.join(__dirname, '../research.db'));

function log(...args: any[]) {
  console.log(...args);
}

// Helper: get relevant research context from database
async function getResearchContext(query: string | undefined, limit: number = 10): Promise<{
  recentLearnings: string[];
  similarQueryLearnings: string[];
  recentPredictions: Array<{
    predictedPrice: number;
    actualPrice: number;
    timestamp: string;
    accuracy: number;
  }>;
}> {
  // Safety check for undefined query
  if (!query || typeof query !== 'string') {
    console.warn('getResearchContext called with undefined or invalid query:', query);
    return {
      recentLearnings: [],
      similarQueryLearnings: [],
      recentPredictions: []
    };
  }

  // Get recent learnings for exact query
  const recentLearningsStmt = db.prepare(`
    SELECT rl.learning 
    FROM research_learnings rl
    JOIN research_queries rq ON rl.research_query_id = rq.id
    WHERE rq.query = ?
    ORDER BY rl.id DESC
    LIMIT ?
  `);
  const recentLearnings = (recentLearningsStmt.all(query, limit) as { learning: string }[]).map(r => r.learning);

  // Get learnings from similar queries using keyword matching
  const keywords = query.toLowerCase().match(/\w+/g) || [];
  const similarQueryLearnings = keywords.length > 0 
    ? (db.prepare(`
        SELECT DISTINCT rl.learning
        FROM research_learnings rl
        JOIN research_queries rq ON rl.research_query_id = rq.id
        WHERE ${keywords.map(() => 'LOWER(rq.query) LIKE ?').join(' OR ')}
        AND rq.query != ?
        ORDER BY rl.id DESC
        LIMIT ?
      `).all(
        ...keywords.map(k => `%${k}%`),
        query,
        limit
      ) as { learning: string }[]).map(r => r.learning)
    : [];

  // Get recent predictions and their accuracy
  const recentPredictions = (db.prepare(`
    SELECT 
      bp.predicted_price as predictedPrice,
      bp.actual_price as actualPrice,
      bp.prediction_time as timestamp,
      CASE 
        WHEN bp.actual_price > 0 
        THEN (1 - ABS(bp.predicted_price - bp.actual_price) / bp.actual_price) * 100
        ELSE 0 
      END as accuracy
    FROM bitcoin_predictions bp
    WHERE bp.actual_price IS NOT NULL
    ORDER BY bp.prediction_time DESC
    LIMIT ?
  `).all(limit) as { predictedPrice: number; actualPrice: number; timestamp: string; accuracy: number }[]);

  return {
    recentLearnings,
    similarQueryLearnings,
    recentPredictions
  };
}

export type ResearchProgress = {
  currentDepth: number;
  totalDepth: number;
  currentBreadth: number;
  totalBreadth: number;
  currentQuery?: string;
  totalQueries: number;
  completedQueries: number;
};

type ResearchResult = {
  learnings: string[];
  visitedUrls: string[];
};

// increase this if you have higher API rate limits
const ConcurrencyLimit = Number(process.env.FIRECRAWL_CONCURRENCY) || 1;

// Initialize Firecrawl with optional API key and optional base url

const firecrawl = new FirecrawlApp({
  apiKey: process.env.FIRECRAWL_KEY ?? '',
  apiUrl: process.env.FIRECRAWL_BASE_URL,
});

// take en user query, return a list of SERP queries
async function generateSerpQueries({
  query,
  numQueries = 2,
  learnings,
}: {
  query: string;
  numQueries?: number;

  // optional, if provided, the research will continue from the last learning
  learnings?: string[];
}) {
  // Get relevant context from database
  const context = await getResearchContext(query);
  
  const dbContext = [];
  if (context.recentLearnings.length > 0) {
    dbContext.push(`Previous findings for this query:\n${context.recentLearnings.join('\n')}`);
  }
  if (context.similarQueryLearnings.length > 0) {
    dbContext.push(`Related research findings:\n${context.similarQueryLearnings.join('\n')}`);
  }
  if (context.recentPredictions.length > 0) {
    const avgAccuracy = context.recentPredictions.reduce((acc, p) => acc + p.accuracy, 0) / context.recentPredictions.length;
    dbContext.push(`Recent prediction accuracy: ${avgAccuracy.toFixed(2)}%`);
    const latestPrediction = context.recentPredictions[0];
    if (latestPrediction) {
      dbContext.push(`Last prediction: ${latestPrediction.predictedPrice} (actual: ${latestPrediction.actualPrice})`);
    }
  }

  const payload = {
    model: getModel(),
    system: systemPrompt(),
    prompt: `Given the following prompt and historical context, generate a list of SERP queries to research the topic. Return a maximum of ${numQueries} queries, but feel free to return less if the original prompt is clear. Make sure each query is unique and not similar to each other.

<prompt>${query}</prompt>

${dbContext.length > 0 ? `<historical-context>\n${dbContext.join('\n\n')}\n</historical-context>\n\n` : ''}
${learnings && learnings.length > 0 
  ? `<current-research>\n${learnings.join('\n')}\n</current-research>` 
  : ''}`,
    schema: z.object({
      queries: z
        .array(
          z.object({
            query: z.string().describe('The SERP query'),
            researchGoal: z
              .string()
              .describe(
                'First talk about the goal of the research that this query is meant to accomplish, then go deeper into how to advance the research once the results are found, mention additional research directions. Be as specific as possible, especially for additional research directions.',
              ),
          }),
        )
        .describe(`List of SERP queries, max of ${numQueries}`),
    }),
  };
  console.log('[generateSerpQueries] LLM payload:', JSON.stringify(payload, null, 2));
  const res = await generateObject(payload);
  log(`Created ${res.object.queries.length} queries`, res.object.queries);

  return res.object.queries.slice(0, numQueries);
}

async function processSerpResult({
  query,
  result,
  numLearnings = 1,
  numFollowUpQuestions = 1,
}: {
  query: string;
  result: SearchResponse;
  numLearnings?: number;
  numFollowUpQuestions?: number;
}) {
  const contents = compact(result.data.map(item => item.markdown)).map(content =>
    trimPrompt(content, 25_000),
  );
  log(`Ran ${query}, found ${contents.length} contents`);

  // Get relevant context from database
  const context = await getResearchContext(query);
  let dbContext = '';
  
  if (context.recentLearnings.length > 0 || context.similarQueryLearnings.length > 0 || context.recentPredictions.length > 0) {
    const contextParts = [];
    
    if (context.recentLearnings.length > 0) {
      contextParts.push(`Previous findings:\n${context.recentLearnings.join('\n')}`);
    }
    
    if (context.similarQueryLearnings.length > 0) {
      contextParts.push(`Related research:\n${context.similarQueryLearnings.join('\n')}`);
    }
    
    if (context.recentPredictions.length > 0) {
      const avgAccuracy = context.recentPredictions.reduce((acc, p) => acc + p.accuracy, 0) / context.recentPredictions.length;
      const latestPrediction = context.recentPredictions[0];
      contextParts.push(`Prediction history:\n- Average accuracy: ${avgAccuracy.toFixed(2)}%${
        latestPrediction 
          ? `\n- Last prediction: ${latestPrediction.predictedPrice} (actual: ${latestPrediction.actualPrice})`
          : ''
      }`);
    }
    
    dbContext = `\n\n<historical-context>\n${contextParts.join('\n\n')}\n</historical-context>`;
  }

  // Retry logic for generateObject
  let lastError;
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      const payload = {
        model: getModel(),
        abortSignal: AbortSignal.timeout(120_000),
        system: systemPrompt(),
        prompt: trimPrompt(
          `Given the following contents and historical context, generate a list of learnings. ONLY extract learnings that are directly relevant to Bitcoin, cryptocurrency, blockchain, trading, or financial markets. IGNORE and discard any content about unrelated topics (e.g., insurance, health, cars, etc). 

Your task for query: <query>${query}</query>

Return a maximum of ${numLearnings} learnings, ensuring each is:
1. Unique and distinct from previous findings
2. Concise and information-dense
3. Includes specific entities (people, companies, products)
4. Contains exact metrics, numbers, or dates when available
5. Builds upon or validates historical knowledge${dbContext}

<contents>${contents.map(content => `<content>\n${content}\n</content>`).join('\n')}</contents>`,
        ),
        schema: z.object({
          learnings: z.array(z.string()).describe(`List of learnings, max of ${numLearnings}`),
          followUpQuestions: z
            .array(z.string())
            .describe(
              `List of follow-up questions to research the topic further, max of ${numFollowUpQuestions}`,
            ),
        }),
      };
      console.log(`[processSerpResult] Attempt ${attempt} - LLM payload:`, JSON.stringify(payload, null, 2));
      const res = await generateObject(payload);
      // Filter learnings for Bitcoin/crypto relevance
      const relevantKeywords = /bitcoin|btc|crypto|blockchain|price|trading|market|wallet|on-chain|defi|exchange|satoshi|halving|mining|hash|address|token|coin|usd|volatility|liquidity|order book|volume|rsi|macd|bollinger|arima|lstm|prophet|sentiment|institutional|spot|futures|derivative|leverage|margin|trend|indicator|supply|demand|halving|hashrate|transaction|fee|address|wallet/i;
      const filteredLearnings = res.object.learnings.filter(l => relevantKeywords.test(l));
      log(`Created ${filteredLearnings.length} relevant learnings (filtered from ${res.object.learnings.length})`, filteredLearnings);
      return { ...res.object, learnings: filteredLearnings };
    } catch (err) {
      lastError = err;
      log(`generateObject attempt ${attempt} failed:`, (err as Error).message);
      if (attempt < 3) await new Promise(res => setTimeout(res, 1000 * Math.pow(2, attempt)));
    }
  }
  log('All generateObject attempts failed, returning empty learnings.');
  return { learnings: [], followUpQuestions: [] };
}

export async function writeFinalReport({
  prompt,
  learnings,
  visitedUrls,
}: {
  prompt: string;
  learnings: string[];
  visitedUrls: string[];
}) {
  const learningsString = learnings
    .map(learning => `<learning>\n${learning}\n</learning>`)
    .join('\n');

  const payload = {
    model: getModel(),
    system: systemPrompt(),
    prompt: trimPrompt(
      `Given the following prompt from the user, write a final report on the topic using the learnings from research. Make it as short as possible. Preferably just a specified price estimate of bitcoin in the next 1 hour, include ALL the learnings from research:\n\n<prompt>${prompt}</prompt>\n\nHere are all the learnings from previous research:\n\n<learnings>\n${learningsString}\n</learnings>`,
    ),
    schema: z.object({
      reportMarkdown: z.string().describe('Final report on the topic in Markdown'),
    }),
  };
  console.log('[writeFinalReport] LLM payload:', JSON.stringify(payload, null, 2));
  const res = await generateObject(payload);

  // Append the visited URLs section to the report
  const urlsSection = `\n\n## Sources\n\n${visitedUrls.map(url => `- ${url}`).join('\n')}`;
  return res.object.reportMarkdown + urlsSection;
}

export async function writeFinalAnswer({
  prompt,
  learnings,
}: {
  prompt: string;
  learnings: string[];
}) {
  const learningsString = learnings
    .map(learning => `<learning>\n${learning}\n</learning>`)
    .join('\n');

  const payload = {
    model: getModel(),
    system: systemPrompt(),
    prompt: trimPrompt(
      `Given the following prompt from the user, write a final answer on the topic using the learnings from research. Follow the format specified in the prompt. Do not yap or babble or include any other text than the answer besides the format specified in the prompt. Keep the answer as concise as possible - usually it should be just a few words or maximum a sentence. Try to follow the format specified in the prompt (for example, if the prompt is using Latex, the answer should be in Latex. If the prompt gives multiple answer choices, the answer should be one of the choices).\n\n<prompt>${prompt}</prompt>\n\nHere are all the learnings from research on the topic that you can use to help answer the prompt:\n\n<learnings>\n${learningsString}\n</learnings>`,
    ),
    schema: z.object({
      exactAnswer: z
        .string()
        .describe('The final answer, make it short and concise, just the answer, no other text'),
    }),
  };
  console.log('[writeFinalAnswer] LLM payload:', JSON.stringify(payload, null, 2));
  const res = await generateObject(payload);

  return res.object.exactAnswer;
}

export async function deepResearch({
  query,
  breadth,
  depth,
  learnings = [],
  visitedUrls = [],
  onProgress,
}: {
  query: string;
  breadth: number;
  depth: number;
  learnings?: string[];
  visitedUrls?: string[];
  onProgress?: (progress: ResearchProgress) => void;
}): Promise<ResearchResult> {
  const progress: ResearchProgress = {
    currentDepth: depth,
    totalDepth: depth,
    currentBreadth: breadth,
    totalBreadth: breadth,
    totalQueries: 0,
    completedQueries: 0,
  };

  const reportProgress = (update: Partial<ResearchProgress>) => {
    Object.assign(progress, update);
    onProgress?.(progress);
  };

  let serpQueries: any[] = [];
  try {
    serpQueries = await generateSerpQueries({
      query,
      learnings,
      numQueries: breadth,
    });
  } catch (e) {
    // If LLM fails, return empty
    return { learnings: [], visitedUrls: [] };
  }

  reportProgress({
    totalQueries: serpQueries.length,
    currentQuery: serpQueries[0]?.query,
  });

  let accumulatedLearnings = [...learnings];
  let accumulatedUrls = [...visitedUrls];
  
  for (const serpQuery of serpQueries) {
    try {
      // Safety check for undefined query and handle both object and string formats
      let queryString: string | undefined;
      
      if (typeof serpQuery === 'string') {
        queryString = serpQuery;
      } else if (serpQuery && typeof serpQuery === 'object' && 'query' in serpQuery) {
        queryString = serpQuery.query;
      }
      
      if (!queryString) {
        log(`Skipping undefined query: ${JSON.stringify(serpQuery)}`);
        continue;
      }
      
      log(`Processing query: ${queryString}`);
      
      let result: SearchResponse;
      try {
        result = await firecrawl.search(queryString, {
          timeout: 15000,
          limit: 5,
          scrapeOptions: { formats: ['markdown'] },
        });
      } catch (firecrawlError) {
        log(`Error running query: ${queryString}: `, firecrawlError);
        // Continue with empty result if Firecrawl fails
        result = { 
          success: true,
          data: [],
          total: 0
        } as SearchResponse;
      }

      // Collect URLs from this search
      const newUrls = compact(result.data.map(item => item.url));
      accumulatedUrls.push(...newUrls);
      
      const newBreadth = Math.ceil(breadth / 2);
      const newDepth = depth - 1;

      log(`Processing search results for query: ${queryString}`);
      const newLearnings = await processSerpResult({
        query: queryString,
        result,
        numFollowUpQuestions: newBreadth,
      });
      
      // Wait for LLM response and accumulate learnings
      accumulatedLearnings.push(...newLearnings.learnings);
      log(`Got ${newLearnings.learnings.length} new learnings`);

      // Generate AI reflections based on the new learnings


  // Get research context for this query
  const context = await getResearchContext(queryString);
  const dbContext = `Recent Learnings:\n${context.recentLearnings.join('\n')}\nSimilar Query Learnings:\n${context.similarQueryLearnings.join('\n')}\nRecent Predictions:\n${context.recentPredictions.map((p: any) => `Time: ${p.timestamp}, Predicted: ${p.predictedPrice}, Actual: ${p.actualPrice}, Accuracy: ${p.accuracy.toFixed(2)}%`).join('\n')}`;

  const reflectionPayload = {
        model: getModel(),
        system: systemPrompt(),
        prompt: trimPrompt(`
Based on the new learnings, historical context, and the following performance metrics, identify important patterns, strategies, suggestions, improvements, mistakes, successes, failures, anomalies, or meta-insights for improving our analysis. Consider:

1. Market Trends: Recurring patterns in price movements or market behavior
2. Strategy Effectiveness: Which research approaches yield the most accurate predictions
3. Technical Indicators: Which combinations of indicators are most reliable
4. Improvement Ideas: How to enhance our analysis methodology
5. Mistakes or failures to avoid
6. Notable successes or anomalies
7. Meta-insights about the research process

Historical Context:${dbContext}

New Learnings:
${newLearnings.learnings.join('\n')}

Generate 1-2 high-confidence reflections that could improve our future analysis.

Format each reflection as:
{type}: [trend/strategy/suggestion/pattern/improvement/mistake/success/failure/anomaly/meta-insight]
{content}: [detailed explanation]
{confidence}: [0.0-1.0]
{tags}: [relevant,comma,separated,tags]`),
        schema: z.object({
          reflections: z.array(z.object({
            type: z.enum(['trend', 'strategy', 'suggestion', 'pattern', 'improvement', 'mistake', 'success', 'failure', 'anomaly', 'meta-insight']),
            content: z.string(),
            confidence: z.number().min(0).max(1),
            tags: z.array(z.string())
          }))
        })
      };

      log('Generating AI reflections...');
      try {
        const reflectionRes = await generateObject(reflectionPayload);
        for (const reflection of reflectionRes.object.reflections) {
          saveAIReflection({
            reflectionType: reflection.type,
            content: reflection.content,
            sourceQuery: query,
            confidenceScore: reflection.confidence,
            tags: reflection.tags
          });
          log(`Saved ${reflection.type} reflection with confidence ${reflection.confidence}`);
        }
      } catch (e) {
        log('Failed to generate reflections:', e);
      }

      // Wait for LLM response and accumulate learnings
      accumulatedLearnings.push(...newLearnings.learnings);
      log(`Got ${newLearnings.learnings.length} new learnings`);

      if (newDepth > 0) {
        log(`Researching deeper, breadth: ${newBreadth}, depth: ${newDepth}`);

        reportProgress({
          currentDepth: newDepth,
          currentBreadth: newBreadth,
          completedQueries: progress.completedQueries + 1,
          currentQuery: serpQuery.query,
        });

        const nextQuery = `
            Previous research goal: ${serpQuery.researchGoal}
            Follow-up research directions: ${newLearnings.followUpQuestions.map(q => `\n${q}`).join('')}
          `.trim();

        return deepResearch({
          query: nextQuery,
          breadth: newBreadth,
          depth: newDepth,
          learnings: accumulatedLearnings,
          visitedUrls: accumulatedUrls,
          onProgress,
        });
      } else {
        reportProgress({
          currentDepth: 0,
          completedQueries: progress.completedQueries + 1,
          currentQuery: serpQuery.query,
        });
        return {
          learnings: accumulatedLearnings,
          visitedUrls: accumulatedUrls,
        };
      }
    } catch (e: any) {
      if (e.message && e.message.includes('Timeout')) {
        log(`Timeout error running query: ${serpQuery.query}: `, e);
      } else {
        log(`Error running query: ${serpQuery.query}: `, e);
      }
      // Continue to next query instead of returning empty results
      continue;
    }
  }

  // Return accumulated results even if some queries failed
  return {
    learnings: Array.from(new Set(accumulatedLearnings)),
    visitedUrls: Array.from(new Set(accumulatedUrls)),
  };
}
