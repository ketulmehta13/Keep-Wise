import { env } from '../../config/env';
import { CATEGORIES } from './categories';
import { AnalysisSchema, ANALYSIS_SYSTEM_PROMPT, buildUserPrompt } from './prompts';
import { AiUnavailableError, withBackoff } from './retry';
import { estimateCostUsd, logAiUsage } from './usage';
import {
  AiPermanentError,
  type CallContext,
  type ItemAnalysis,
  type ItemForAnalysis,
  type LlmProvider,
} from './types';

/**
 * Google Gemini over its REST API (no SDK needed). Same contract as the Claude provider:
 * JSON output validated by the shared zod schema, untrusted page text kept inside data
 * tags, Ask answers grounded only in the retrieved items.
 */
const API = 'https://generativelanguage.googleapis.com/v1beta/models';
const TIMEOUT_MS = 60_000;

type Part = { text?: string; thought?: boolean; inline_data?: { mime_type: string; data: string } };
interface GeminiResponse {
  candidates?: Array<{ content?: { parts?: Part[] }; finishReason?: string }>;
  promptFeedback?: { blockReason?: string };
  usageMetadata?: { promptTokenCount?: number; candidatesTokenCount?: number; thoughtsTokenCount?: number; cachedContentTokenCount?: number };
  modelVersion?: string;
}

const ANALYSIS_RESPONSE_SCHEMA = {
  type: 'OBJECT',
  properties: {
    summary: { type: 'STRING' },
    category: { type: 'STRING', enum: [...CATEGORIES] },
    tags: { type: 'ARRAY', items: { type: 'STRING' } },
  },
  required: ['summary', 'category', 'tags'],
  propertyOrdering: ['summary', 'category', 'tags'],
};

const PERMANENT_FINISH = new Set(['SAFETY', 'PROHIBITED_CONTENT', 'BLOCKLIST', 'SPII', 'RECITATION', 'IMAGE_SAFETY']);

function retryAfterMs(res: Response, body: string): number | undefined {
  const header = Number(res.headers.get('retry-after'));
  if (header > 0) return header * 1000;
  const m = body.match(/"retryDelay"\s*:\s*"(\d+(?:\.\d+)?)s"/);
  return m ? Number(m[1]) * 1000 : undefined;
}

export class GeminiProvider implements LlmProvider {
  readonly id = `gemini:${env.aiModel}`;

  constructor(
    private readonly apiKey = env.GEMINI_API_KEY ?? '',
    private readonly model = env.aiModel,
  ) {}

  /** One generateContent call with retries on 429/5xx; returns the parsed JSON text. */
  private async generate(
    body: Record<string, unknown>,
    feature: 'enrich',
    ctx: CallContext,
  ): Promise<{ json: unknown; data: GeminiResponse }> {
    const started = Date.now();
    const call = async (): Promise<GeminiResponse> => {
      let res: Response;
      try {
        res = await fetch(`${API}/${encodeURIComponent(this.model)}:generateContent`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'x-goog-api-key': this.apiKey },
          body: JSON.stringify(body),
          signal: AbortSignal.timeout(TIMEOUT_MS),
        });
      } catch (err) {
        throw new AiUnavailableError(`Gemini unreachable: ${(err as Error).message}`);
      }
      if (res.ok) return (await res.json()) as GeminiResponse;
      const text = await res.text().catch(() => '');
      const message = (text.match(/"message"\s*:\s*"([^"]{0,200})/)?.[1] ?? res.statusText).trim();
      if (res.status === 429 || res.status >= 500) {
        throw new AiUnavailableError(`Gemini ${res.status}: ${message}`, res.status, retryAfterMs(res, text));
      }
      // 400 bad request, 401/403 key problems, 404 unknown model: retrying won't help.
      throw new AiPermanentError(`Gemini rejected the request (${res.status}): ${message}`);
    };

    let data: GeminiResponse;
    try {
      data = await withBackoff(call);
    } catch (err) {
      logAiUsage({ ...ctx, feature, provider: 'gemini', model: this.model, success: false, latencyMs: Date.now() - started, error: (err as Error).message.slice(0, 300) });
      throw err;
    }

    const model = data.modelVersion || this.model;
    const u = data.usageMetadata ?? {};
    const input = u.promptTokenCount ?? 0;
    // Thinking tokens are billed as output.
    const output = (u.candidatesTokenCount ?? 0) + (u.thoughtsTokenCount ?? 0);
    const candidate = data.candidates?.[0];
    const finish = candidate?.finishReason ?? '';
    const text = (candidate?.content?.parts ?? [])
      .filter((p) => !p.thought && typeof p.text === 'string')
      .map((p) => p.text)
      .join('');

    let json: unknown;
    let problem: string | undefined;
    if (data.promptFeedback?.blockReason) problem = `Gemini blocked the request (${data.promptFeedback.blockReason})`;
    else if (PERMANENT_FINISH.has(finish)) problem = `Gemini declined to respond (${finish})`;
    else {
      try {
        json = JSON.parse(text);
      } catch {
        problem = `Gemini returned no usable output (${finish || 'empty'})`;
      }
    }

    logAiUsage({
      ...ctx,
      feature,
      provider: 'gemini',
      model,
      inputTokens: input,
      outputTokens: output,
      cacheReadTokens: u.cachedContentTokenCount ?? 0,
      costUsd: estimateCostUsd(model, { input, output }),
      latencyMs: Date.now() - started,
      success: !problem,
      error: problem,
    });
    if (problem) throw new AiPermanentError(problem);
    return { json, data };
  }

  async analyzeItem(item: ItemForAnalysis, ctx: CallContext): Promise<ItemAnalysis> {
    const parts: Part[] = [];
    if (item.image) parts.push({ inline_data: { mime_type: item.image.mediaType, data: item.image.data.toString('base64') } });
    parts.push({ text: buildUserPrompt(item, env.AI_MAX_INPUT_CHARS) });

    const { json } = await this.generate(
      {
        systemInstruction: { parts: [{ text: ANALYSIS_SYSTEM_PROMPT }] },
        contents: [{ role: 'user', parts }],
        generationConfig: {
          responseMimeType: 'application/json',
          responseSchema: ANALYSIS_RESPONSE_SCHEMA,
          temperature: 0.2,
          maxOutputTokens: 2048,
        },
      },
      'enrich',
      ctx,
    );
    const parsed = AnalysisSchema.safeParse(json);
    if (!parsed.success) throw new AiPermanentError('Gemini returned an analysis that didn’t match the schema');
    return parsed.data;
  }
}

