import type { OllamaModel, OllamaStatus } from '../src/types/salom';

export function normalizeOllamaUrl(rawUrl: string): string {
  const trimmed = rawUrl.trim() || 'http://localhost:11434';
  const parsed = new URL(trimmed);
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('Ollama URL must use http:// or https://');
  }
  return parsed.toString().replace(/\/+$/, '');
}

export async function checkOllamaStatus(rawUrl: string): Promise<OllamaStatus> {
  const checkedAt = new Date().toISOString();
  let baseUrl: string;
  try {
    baseUrl = normalizeOllamaUrl(rawUrl);
  } catch (err) {
    return {
      connected: false,
      url: rawUrl,
      models: [],
      error: err instanceof Error ? err.message : 'Invalid Ollama URL',
      checkedAt,
    };
  }

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 2500);

    const [tagsRes, versionRes] = await Promise.allSettled([
      fetch(`${baseUrl}/api/tags`, { signal: controller.signal }),
      fetch(`${baseUrl}/api/version`, { signal: controller.signal }),
    ]);

    clearTimeout(timer);

    if (tagsRes.status === 'rejected' || !tagsRes.value.ok) {
      const reason =
        tagsRes.status === 'rejected'
          ? tagsRes.reason instanceof Error
            ? tagsRes.reason.message
            : 'Connection refused'
          : `HTTP ${tagsRes.value.status}`;
      return {
        connected: false,
        url: baseUrl,
        models: [],
        error: `Unable to reach Ollama at ${baseUrl} (${reason})`,
        checkedAt,
      };
    }

    const tagsData = (await tagsRes.value.json()) as { models?: OllamaModel[] };
    let version: string | undefined;
    if (versionRes.status === 'fulfilled' && versionRes.value.ok) {
      const vData = (await versionRes.value.json()) as { version?: string };
      version = vData.version;
    }

    return {
      connected: true,
      url: baseUrl,
      version,
      models: Array.isArray(tagsData.models) ? tagsData.models : [],
      checkedAt,
    };
  } catch (err) {
    return {
      connected: false,
      url: baseUrl,
      models: [],
      error:
        err instanceof Error
          ? err.message
          : `Unable to connect to Ollama at ${baseUrl}`,
      checkedAt,
    };
  }
}

export async function generateOllamaEmbeddings(
  rawUrl: string,
  model: string,
  inputs: string[]
): Promise<{ embeddings: number[][]; model: string } | null> {
  if (!model || inputs.length === 0) return null;

  try {
    const baseUrl = normalizeOllamaUrl(rawUrl);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);

    // Ollama /api/embed supports batch input in modern Ollama (>= 0.1.45)
    const res = await fetch(`${baseUrl}/api/embed`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ model, input: inputs }),
      signal: controller.signal,
    });
    clearTimeout(timer);

    if (res.ok) {
      const data = (await res.json()) as { embeddings?: number[][] };
      if (Array.isArray(data.embeddings) && data.embeddings.length === inputs.length) {
        return { embeddings: data.embeddings, model };
      }
    }

    // Fallback to legacy /api/embeddings single-prompt endpoint
    const singleVectors: number[][] = [];
    for (const text of inputs) {
      const singleRes = await fetch(`${baseUrl}/api/embeddings`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ model, prompt: text }),
      });
      if (!singleRes.ok) return null;
      const singleData = (await singleRes.json()) as { embedding?: number[] };
      if (!Array.isArray(singleData.embedding)) return null;
      singleVectors.push(singleData.embedding);
    }
    return { embeddings: singleVectors, model };
  } catch {
    return null;
  }
}

export interface OllamaChatMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

export async function streamOllamaChat(params: {
  url: string;
  model: string;
  messages: OllamaChatMessage[];
  temperature: number;
  maxTokens: number;
  contextLength: number;
  signal: AbortSignal;
  onToken: (chunk: { content?: string; thinking?: string; done?: boolean }) => void;
}): Promise<void> {
  const baseUrl = normalizeOllamaUrl(params.url);

  const response = await fetch(`${baseUrl}/api/chat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model: params.model,
      messages: params.messages,
      stream: true,
      options: {
        temperature: params.temperature,
        num_predict: params.maxTokens,
        num_ctx: params.contextLength,
      },
    }),
    signal: params.signal,
  });

  if (!response.ok) {
    let errorDetail = `Ollama returned HTTP ${response.status}`;
    try {
      const errJson = (await response.json()) as { error?: string };
      if (errJson.error) errorDetail = errJson.error;
    } catch {
      const txt = await response.text().catch(() => '');
      if (txt) errorDetail = txt;
    }
    throw new Error(errorDetail);
  }

  if (!response.body) {
    throw new Error('Ollama returned an empty response stream.');
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';

  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });

    const lines = buffer.split('\n');
    buffer = lines.pop() ?? '';

    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed) continue;
      try {
        const parsed = JSON.parse(trimmed) as {
          message?: { content?: string; thinking?: string };
          done?: boolean;
          error?: string;
        };
        if (parsed.error) {
          throw new Error(parsed.error);
        }
        params.onToken({
          content: parsed.message?.content,
          thinking: parsed.message?.thinking,
          done: parsed.done,
        });
      } catch (err) {
        if (err instanceof SyntaxError) continue;
        throw err;
      }
    }
  }

  if (buffer.trim()) {
    try {
      const parsed = JSON.parse(buffer.trim()) as {
        message?: { content?: string; thinking?: string };
        done?: boolean;
      };
      params.onToken({
        content: parsed.message?.content,
        thinking: parsed.message?.thinking,
        done: parsed.done,
      });
    } catch {
      // ignore trailing partial chunk
    }
  }
}

export async function pullOllamaModel(params: {
  url: string;
  model: string;
  signal: AbortSignal;
  onProgress: (event: {
    status: string;
    total?: number;
    completed?: number;
    digest?: string;
  }) => void;
}): Promise<void> {
  const baseUrl = normalizeOllamaUrl(params.url);
  const response = await fetch(`${baseUrl}/api/pull`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: params.model, stream: true }),
    signal: params.signal,
  });

  if (!response.ok) {
    const txt = await response.text().catch(() => '');
    throw new Error(txt || `Failed to pull model (HTTP ${response.status})`);
  }

  if (!response.body) {
    throw new Error('Ollama returned an empty pull stream.');
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';

  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split('\n');
    buffer = lines.pop() ?? '';

    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed) continue;
      try {
        const parsed = JSON.parse(trimmed) as {
          status?: string;
          total?: number;
          completed?: number;
          digest?: string;
          error?: string;
        };
        if (parsed.error) throw new Error(parsed.error);
        params.onProgress({
          status: parsed.status ?? 'Downloading...',
          total: parsed.total,
          completed: parsed.completed,
          digest: parsed.digest,
        });
      } catch (err) {
        if (err instanceof SyntaxError) continue;
        throw err;
      }
    }
  }
}
