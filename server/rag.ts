import type { SourceCitation } from '../src/types/salom';

const STOP_WORDS = new Set([
  'the', 'a', 'an', 'and', 'or', 'but', 'in', 'on', 'at', 'to', 'for', 'of',
  'with', 'by', 'from', 'as', 'is', 'was', 'are', 'were', 'be', 'been', 'being',
  'have', 'has', 'had', 'do', 'does', 'did', 'will', 'would', 'should', 'could',
  'may', 'might', 'must', 'can', 'this', 'that', 'these', 'those', 'it', 'its',
  'what', 'which', 'who', 'whom', 'where', 'when', 'why', 'how', 'not', 'no',
  'في', 'من', 'إلى', 'على', 'عن', 'مع', 'هذا', 'هذه', 'ذلك', 'تلك', 'التي',
  'الذي', 'أن', 'إن', 'كان', 'كانت', 'هو', 'هي', 'هم', 'ما', 'لا', 'لم', 'لن',
  'أو', 'و', 'ثم', 'كما', 'بين', 'قد', 'كل', 'بعض', 'عند', 'حتى',
]);

/**
 * Normalizes Arabic characters (alef variants, teh marbuta, alef maksura)
 * and strips diacritics so Arabic search works naturally without strict tashkeel.
 */
export function normalizeText(input: string): string {
  return input
    .toLowerCase()
    .replace(/[\u064B-\u065F\u0670]/g, '') // Strip Arabic diacritics
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/\u0640/g, '') // Strip tatweel
    .trim();
}

export function tokenize(input: string): string[] {
  const normalized = normalizeText(input);
  const matches = normalized.match(/[\p{L}\p{N}_]+/gu) ?? [];
  return matches.filter((token) => token.length > 1 && !STOP_WORDS.has(token));
}

export function countWords(input: string): number {
  const trimmed = input.trim();
  if (!trimmed) return 0;
  return trimmed.split(/\s+/).length;
}

/**
 * Splits a document into overlapping chunks respecting paragraph and sentence boundaries.
 */
export function chunkText(
  rawText: string,
  targetChars = 900,
  overlapChars = 160
): string[] {
  const cleaned = rawText
    .replace(/\r\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

  if (!cleaned) return [];
  if (cleaned.length <= targetChars) return [cleaned];

  const paragraphs = cleaned.split(/\n\n+/);
  const segments: string[] = [];

  for (const para of paragraphs) {
    const trimmed = para.trim();
    if (!trimmed) continue;
    if (trimmed.length <= targetChars) {
      segments.push(trimmed);
    } else {
      // Split overly long paragraphs by sentence boundaries (Latin + Arabic punctuation)
      const sentences = trimmed.split(/(?<=[.!?؟۔])\s+/);
      let buffer = '';
      for (const sentence of sentences) {
        if ((buffer + ' ' + sentence).trim().length > targetChars && buffer) {
          segments.push(buffer.trim());
          buffer = sentence;
        } else {
          buffer = buffer ? `${buffer} ${sentence}` : sentence;
        }
      }
      if (buffer.trim()) {
        // Hard wrap extremely long single sentences if needed
        if (buffer.length > targetChars * 1.4) {
          for (let i = 0; i < buffer.length; i += targetChars - overlapChars) {
            segments.push(buffer.slice(i, i + targetChars).trim());
          }
        } else {
          segments.push(buffer.trim());
        }
      }
    }
  }

  const chunks: string[] = [];
  let current = '';

  for (const segment of segments) {
    if (!current) {
      current = segment;
      continue;
    }
    if (current.length + segment.length + 2 <= targetChars) {
      current = `${current}\n\n${segment}`;
    } else {
      chunks.push(current.trim());
      const overlapSeed = current.slice(-overlapChars).trim();
      const firstBreak = overlapSeed.indexOf(' ');
      const cleanOverlap = firstBreak > 0 ? overlapSeed.slice(firstBreak + 1) : overlapSeed;
      current = cleanOverlap && segment.length + cleanOverlap.length + 2 <= targetChars * 1.25
        ? `${cleanOverlap}\n\n${segment}`
        : segment;
    }
  }

  if (current.trim()) {
    chunks.push(current.trim());
  }

  return chunks;
}

/**
 * Deterministic 256-dim local feature-hashed embedding vector (L2 normalized)
 * used as a zero-dependency local vector representation when no Ollama embedding model is pulled.
 */
export function computeLocalFeatureVector(text: string, dimensions = 256): number[] {
  const vec = new Array<number>(dimensions).fill(0);
  const tokens = tokenize(text);
  if (tokens.length === 0) return vec;

  for (const token of tokens) {
    // Word-level hash
    const h1 = fnv1aHash(token);
    const idx1 = Math.abs(h1) % dimensions;
    const sign1 = h1 % 2 === 0 ? 1 : -1;
    vec[idx1] += sign1 * 1.0;

    // Character trigram hashes for morphological / Arabic root resilience
    if (token.length >= 3) {
      for (let i = 0; i <= token.length - 3; i++) {
        const gram = token.slice(i, i + 3);
        const h2 = fnv1aHash(gram);
        const idx2 = Math.abs(h2) % dimensions;
        const sign2 = h2 % 2 === 0 ? 1 : -1;
        vec[idx2] += sign2 * 0.45;
      }
    }
  }

  return normalizeVector(vec);
}

function fnv1aHash(str: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) {
    hash ^= str.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash | 0;
}

export function normalizeVector(vec: number[]): number[] {
  let sumSq = 0;
  for (let i = 0; i < vec.length; i++) {
    sumSq += vec[i] * vec[i];
  }
  const mag = Math.sqrt(sumSq);
  if (mag === 0) return vec;
  return vec.map((v) => Number((v / mag).toFixed(6)));
}

export function cosineSimilarity(a: number[], b: number[]): number {
  if (a.length === 0 || b.length === 0 || a.length !== b.length) return 0;
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  const denom = Math.sqrt(normA) * Math.sqrt(normB);
  if (denom === 0) return 0;
  return Math.max(0, Math.min(1, dot / denom));
}

export interface StoredChunkRecord {
  chunkId: string;
  documentId: string;
  documentTitle: string;
  category: string;
  chunkIndex: number;
  content: string;
  tokens: string[];
  embedding: number[] | null;
  embeddingModel: string;
}

export interface RankedChunk extends SourceCitation {
  chunkId: string;
  content: string;
}

/**
 * Ranks local document chunks using hybrid retrieval:
 * - Dense Ollama vector similarity (if queryEmbedding & chunk embedding dimensions match)
 * - Local sparse/trigram vector similarity + BM25-inspired term overlap + exact phrase boost
 */
export function rankChunks(
  query: string,
  chunks: StoredChunkRecord[],
  options: {
    queryOllamaEmbedding?: number[] | null;
    topK?: number;
    minScore?: number;
  } = {}
): RankedChunk[] {
  const topK = options.topK ?? 5;
  const minScore = options.minScore ?? 0.12;
  const normalizedQuery = normalizeText(query);
  const queryTokens = tokenize(query);
  if (queryTokens.length === 0 && !options.queryOllamaEmbedding) return [];

  const localQueryVec = computeLocalFeatureVector(query);
  const totalDocs = Math.max(1, chunks.length);

  // Document frequency across chunks for IDF weighting
  const dfMap = new Map<string, number>();
  for (const qt of new Set(queryTokens)) {
    let df = 0;
    for (const c of chunks) {
      if (c.tokens.includes(qt)) df++;
    }
    dfMap.set(qt, df);
  }

  const scored: RankedChunk[] = [];

  for (const chunk of chunks) {
    const chunkTokenSet = new Set(chunk.tokens);
    let lexicalScore = 0;
    let maxPossibleIdf = 0;

    for (const qt of new Set(queryTokens)) {
      const df = dfMap.get(qt) ?? 0;
      const idf = Math.log(1 + (totalDocs - df + 0.5) / (df + 0.5));
      maxPossibleIdf += idf;

      if (chunkTokenSet.has(qt)) {
        const tf = chunk.tokens.filter((t) => t === qt).length;
        const tfNorm = (tf * 2.2) / (tf + 1.2 * (0.25 + 0.75 * (chunk.tokens.length / 120)));
        lexicalScore += idf * Math.min(1.5, tfNorm);
      }
    }

    const normalizedLexical = maxPossibleIdf > 0 ? Math.min(1, lexicalScore / (maxPossibleIdf * 1.15)) : 0;

    // Exact phrase match bonus
    const normalizedContent = normalizeText(chunk.content);
    const phraseBonus =
      normalizedQuery.length >= 4 && normalizedContent.includes(normalizedQuery) ? 0.22 : 0;

    let vectorScore = 0;
    let matchType: 'vector' | 'hybrid' | 'lexical' = 'lexical';

    if (
      options.queryOllamaEmbedding &&
      chunk.embedding &&
      chunk.embeddingModel !== 'local-lexical' &&
      options.queryOllamaEmbedding.length === chunk.embedding.length
    ) {
      vectorScore = cosineSimilarity(options.queryOllamaEmbedding, chunk.embedding);
      matchType = normalizedLexical > 0.1 ? 'hybrid' : 'vector';
    } else if (chunk.embedding && chunk.embeddingModel === 'local-lexical' && chunk.embedding.length === localQueryVec.length) {
      vectorScore = cosineSimilarity(localQueryVec, chunk.embedding);
      matchType = vectorScore > 0.15 && normalizedLexical > 0.1 ? 'hybrid' : 'lexical';
    }

    const combinedScore =
      matchType === 'vector' || (options.queryOllamaEmbedding && chunk.embeddingModel !== 'local-lexical')
        ? Math.min(1, vectorScore * 0.65 + normalizedLexical * 0.35 + phraseBonus)
        : Math.min(1, normalizedLexical * 0.72 + vectorScore * 0.28 + phraseBonus);

    if (combinedScore >= minScore) {
      const snippet =
        chunk.content.length > 260 ? `${chunk.content.slice(0, 260).trim()}...` : chunk.content;
      scored.push({
        chunkId: chunk.chunkId,
        documentId: chunk.documentId,
        documentTitle: chunk.documentTitle,
        category: chunk.category,
        chunkIndex: chunk.chunkIndex,
        content: chunk.content,
        excerpt: snippet,
        score: Number(combinedScore.toFixed(3)),
        matchType,
      });
    }
  }

  scored.sort((a, b) => b.score - a.score);
  return scored.slice(0, topK);
}

export function buildDocumentSummary(text: string): string {
  const cleaned = text.replace(/\s+/g, ' ').trim();
  if (!cleaned) return '';
  return cleaned.length > 220 ? `${cleaned.slice(0, 220).trim()}...` : cleaned;
}
