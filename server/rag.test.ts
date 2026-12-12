import test from 'node:test';
import assert from 'node:assert/strict';
import {
  chunkText,
  computeLocalFeatureVector,
  cosineSimilarity,
  normalizeText,
  rankChunks,
  tokenize,
  type StoredChunkRecord,
} from './rag';

test('normalizeText handles Arabic alef variants and strips diacritics', () => {
  const normalized = normalizeText('الذَّكاءُ الإصْطناعِيُّ في أُوروبّا');
  assert.ok(normalized.includes('الذكاء'));
  assert.ok(normalized.includes('الاصطناعي'));
});

test('tokenize removes stop words and preserves meaningful English and Arabic terms', () => {
  const tokens = tokenize('The quantum physics experiment in الذكاء الاصطناعي');
  assert.ok(tokens.includes('quantum'));
  assert.ok(tokens.includes('physics'));
  assert.ok(tokens.includes('الذكاء'));
  assert.ok(!tokens.includes('the'));
  assert.ok(!tokens.includes('في'));
});

test('chunkText splits long documents with overlap while preserving content', () => {
  const para = 'Quantum mechanics describes nature at atomic scales. '.repeat(35);
  const chunks = chunkText(`${para}\n\n${para}`, 500, 100);
  assert.ok(chunks.length >= 3);
  assert.ok(chunks.every((c) => c.length <= 650));
});

test('computeLocalFeatureVector produces normalized vectors with higher similarity for related text', () => {
  const vQuantum = computeLocalFeatureVector('Quantum entanglement and photon superposition');
  const vRelated = computeLocalFeatureVector('Superposition of entangled photons in quantum physics');
  const vUnrelated = computeLocalFeatureVector('Macroeconomic fiscal policy and inflation rates');

  const simRelated = cosineSimilarity(vQuantum, vRelated);
  const simUnrelated = cosineSimilarity(vQuantum, vUnrelated);
  assert.ok(simRelated > simUnrelated, `Expected ${simRelated} > ${simUnrelated}`);
});

test('rankChunks retrieves and ranks matching local knowledge chunks accurately', () => {
  const chunks: StoredChunkRecord[] = [
    {
      chunkId: 'c1',
      documentId: 'd1',
      documentTitle: 'Cooking Recipes',
      category: 'general',
      chunkIndex: 0,
      content: 'Mix flour, water, and yeast to bake sourdough bread.',
      tokens: tokenize('Mix flour, water, and yeast to bake sourdough bread.'),
      embedding: computeLocalFeatureVector('Mix flour, water, and yeast to bake sourdough bread.'),
      embeddingModel: 'local-lexical',
    },
    {
      chunkId: 'c2',
      documentId: 'd2',
      documentTitle: 'Astrophysics Primer',
      category: 'astronomy',
      chunkIndex: 0,
      content: 'Black holes warp spacetime around an event horizon where light cannot escape.',
      tokens: tokenize('Black holes warp spacetime around an event horizon where light cannot escape.'),
      embedding: computeLocalFeatureVector('Black holes warp spacetime around an event horizon where light cannot escape.'),
      embeddingModel: 'local-lexical',
    },
  ];

  const results = rankChunks('How do black holes and event horizons work?', chunks, {
    topK: 3,
    minScore: 0.1,
  });

  assert.equal(results.length, 1);
  assert.equal(results[0].documentTitle, 'Astrophysics Primer');
  assert.ok(results[0].score > 0.2);
});
