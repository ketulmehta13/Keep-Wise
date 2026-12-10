import Anthropic from '@anthropic-ai/sdk';
import { betaZodOutputFormat } from '@anthropic-ai/sdk/helpers/beta/zod';
import { env } from '../../config/env';
import { AnalysisSchema, ANALYSIS_SYSTEM_PROMPT, buildUserPrompt } from './prompts';
import { estimateCostUsd, logAiUsage } from './usage';
import {
  AiPermanentError,
  type CallContext,
  type ItemAnalysis,
  type ItemForAnalysis,
  type LlmProvider,
} from './types';

/** Models that accept the server-side refusal fallback parameter. */
const FALLBACK_CAPABLE = new Set(['claude-fable-5-2', 'claude-fable-5-1', 'claude-opus-5-5', 'claude-opus-5', 'claude-sonnet-5-5']);

export class AnthropicProvider implements LlmProvider {
  readonly id = `anthropic:${env.aiModel}`;
  // Reads ANTHROPIC_API_KEY (or an `ant auth login` profile) from the environment.
  private readonly client = new Anthropic({ apiKey: env.ANTHROPIC_API_KEY, maxRetries: 2, timeout: 60_000 });

  async analyzeItem(item: ItemForAnalysis, ctx: CallContext): Promise<ItemAnalysis> {
    const started = Date.now();
    const useFallback = env.AI_REFUSAL_FALLBACK === 'default' && FALLBACK_CAPABLE.has(env.aiModel);
    const content: Anthropic.Beta.BetaContentBlockParam[] = [];
    if (item.image) {
      content.push({
        type: 'image',
        source: { type: 'base64', media_type: item.image.mediaType, data: item.image.data.toString('base64') },
      });
    }
    content.push({ type: 'text', text: buildUserPrompt(item, env.AI_MAX_INPUT_CHARS) });

    let response;
    try {
      response = await this.client.beta.messages.parse({
        model: env.aiModel,
        max_tokens: 4000,
        system: ANALYSIS_SYSTEM_PROMPT,
        messages: [{ role: 'user', content }],
        output_config: { effort: env.AI_EFFORT, format: betaZodOutputFormat(AnalysisSchema) },
        ...(useFallback ? { betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' as const } : {}),
      });
    } catch (err) {
      logAiUsage({ ...ctx, feature: 'enrich', provider: 'anthropic', model: env.aiModel, success: false, latencyMs: Date.now() - started, error: (err as Error).message.slice(0, 300) });
      // Bad requests / auth problems won't fix themselves on retry.
      if (err instanceof Anthropic.BadRequestError || err instanceof Anthropic.AuthenticationError || err instanceof Anthropic.PermissionDeniedError) {
        throw new AiPermanentError(`Claude rejected the request: ${err.message}`);
      }
      throw err; // 429 / 5xx / network — let the queue retry
    }

    const u = response.usage;
    logAiUsage({
      ...ctx,
      feature: 'enrich',
      provider: 'anthropic',
      model: response.model,
      inputTokens: u.input_tokens,
      outputTokens: u.output_tokens,
      cacheReadTokens: u.cache_read_input_tokens ?? 0,
      cacheWriteTokens: u.cache_creation_input_tokens ?? 0,
      costUsd: estimateCostUsd(response.model, {
        input: u.input_tokens,
        output: u.output_tokens,
        cacheRead: u.cache_read_input_tokens ?? 0,
        cacheWrite: u.cache_creation_input_tokens ?? 0,
      }),
      latencyMs: Date.now() - started,
      success: response.stop_reason !== 'refusal' && Boolean(response.parsed_output),
    });

    // Always check stop_reason before reading content.
    if (response.stop_reason === 'refusal') throw new AiPermanentError('Claude declined to analyse this item');
    if (!response.parsed_output) throw new AiPermanentError(`Claude returned no usable analysis (${response.stop_reason})`);
    return response.parsed_output;
  }
}

export { buildUserPrompt };
