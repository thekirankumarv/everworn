import Anthropic from '@anthropic-ai/sdk';
import { AiError, ProviderError, type Question } from './providers';

/** The key is the person's own and never leaves their browser except to reach Anthropic, so browser use is safe. */
export async function askClaude({
  key,
  model,
  prompt,
  photo,
}: Question & { key: string; model: string }): Promise<string> {
  const client = new Anthropic({ apiKey: key, dangerouslyAllowBrowser: true, maxRetries: 1, timeout: 90_000 });
  const image = photo && {
    type: 'image' as const,
    source: { type: 'base64' as const, media_type: photo.type as 'image/jpeg', data: photo.data },
  };
  try {
    const reply = await client.beta.messages.create({
      model,
      max_tokens: 16_000,
      output_config: { effort: 'low' },
      // Haiku has no server-side fallback for a declined request.
      ...(!model.includes('haiku') && { betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' as const }),
      messages: [{ role: 'user', content: [...(image ? [image] : []), { type: 'text', text: prompt }] }],
    });
    if (reply.stop_reason === 'refusal') {
      throw new AiError('Claude declined this one. Fill the details in yourself, or try another AI.');
    }
    return reply.content.map((block) => (block.type === 'text' ? block.text : '')).join('');
  } catch (e) {
    if (e instanceof Anthropic.APIConnectionError) throw new ProviderError(0, '');
    if (e instanceof Anthropic.APIError) throw new ProviderError(e.status ?? 500, e.message);
    throw e;
  }
}
