import test from 'node:test';
import assert from 'node:assert/strict';
import { SalomDatabase } from './db';
import { computeLocalFeatureVector, tokenize } from './rag';

test('SalomDatabase persists settings, conversations, documents, and memories', () => {
  const db = new SalomDatabase(':memory:');

  // Settings round-trip
  const initialSettings = db.getSettings();
  assert.equal(initialSettings.ollamaUrl, 'http://localhost:11434');
  const updatedSettings = db.saveSettings({ language: 'ar', theme: 'light', temperature: 0.3 });
  assert.equal(updatedSettings.language, 'ar');
  assert.equal(updatedSettings.theme, 'light');
  assert.equal(updatedSettings.temperature, 0.3);

  // Conversation + messages round-trip
  const conv = db.createConversation({
    title: 'Physics Research',
    mode: 'research',
    model: 'llama3.2:3b',
  });
  db.addMessage({
    conversationId: conv.id,
    role: 'user',
    content: 'Explain wave-particle duality.',
    mode: 'research',
  });
  db.addMessage({
    conversationId: conv.id,
    role: 'assistant',
    content: 'Light exhibits both wave and particle behavior.',
    model: 'llama3.2:3b',
    responseSource: 'model_only',
  });

  const detail = db.getConversation(conv.id);
  assert.ok(detail);
  assert.equal(detail.messages.length, 2);
  assert.equal(db.listConversations('wave-particle').length, 1);

  // Knowledge base document + chunk persistence
  const doc = db.insertDocument({
    title: 'Relativity Notes',
    filename: 'relativity.md',
    fileType: 'md',
    category: 'physics',
    wordCount: 12,
    sizeBytes: 120,
    summary: 'Notes on general relativity and spacetime curvature.',
    embeddingModel: 'local-lexical',
    chunks: [
      {
        content: 'General relativity describes gravity as curvature of spacetime.',
        tokens: tokenize('General relativity describes gravity as curvature of spacetime.'),
        embedding: computeLocalFeatureVector('General relativity describes gravity as curvature of spacetime.'),
        embeddingModel: 'local-lexical',
      },
    ],
  });
  assert.equal(db.getKnowledgeStats().totalDocuments, 1);
  assert.equal(db.getDocumentChunks(doc.id).length, 1);

  // Memory persistence
  const mem = db.addMemory('Prefer formal Arabic explanations', 'preference');
  assert.equal(db.listMemories().length, 1);
  db.toggleMemory(mem.id, false);
  assert.equal(db.listMemories()[0].enabled, false);

  db.close();
});
