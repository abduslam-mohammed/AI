import 'dotenv/config';
import path from 'node:path';
import express from 'express';
import multer from 'multer';
import { createServer as createViteServer } from 'vite';
import { SalomDatabase } from './server/db';
import { extractTextFromBuffer, isSupportedFile } from './server/extractors';
import {
  buildDocumentSummary,
  chunkText,
  computeLocalFeatureVector,
  countWords,
  rankChunks,
  tokenize,
} from './server/rag';
import {
  checkOllamaStatus,
  generateOllamaEmbeddings,
  normalizeOllamaUrl,
  pullOllamaModel,
  streamOllamaChat,
  type OllamaChatMessage,
} from './server/ollama';
import { AI_MODES, KNOWLEDGE_CATEGORIES, type AIModeId, type SourceCitation } from './src/types/salom';

const PORT = 3000;
const app = express();
const db = new SalomDatabase();

app.use(express.json({ limit: '12mb' }));

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 25 * 1024 * 1024, // 25 MB per file
    files: 10,
  },
});

function writeSse(res: express.Response, event: string, data: unknown): void {
  if (res.writableEnded) return;
  res.write(`event: ${event}\n`);
  res.write(`data: ${JSON.stringify(data)}\n\n`);
}

function buildConversationTitle(prompt: string): string {
  const cleaned = prompt.replace(/\s+/g, ' ').trim();
  if (!cleaned) return 'New Conversation';
  return cleaned.length > 52 ? `${cleaned.slice(0, 52).trim()}...` : cleaned;
}

// --- Health & Settings ---
app.get('/api/health', (_req, res) => {
  res.json({ status: 'ok', service: 'salom-local-ai' });
});

app.get('/api/settings', (_req, res) => {
  res.json(db.getSettings());
});

app.put('/api/settings', (req, res) => {
  const body = req.body ?? {};
  const patch: Record<string, unknown> = {};

  if (typeof body.ollamaUrl === 'string') {
    try {
      patch.ollamaUrl = normalizeOllamaUrl(body.ollamaUrl);
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Invalid Ollama URL' });
      return;
    }
  }
  if (typeof body.selectedModel === 'string') patch.selectedModel = body.selectedModel.trim();
  if (typeof body.embeddingModel === 'string') patch.embeddingModel = body.embeddingModel.trim();
  if (typeof body.temperature === 'number' && Number.isFinite(body.temperature)) {
    patch.temperature = Math.max(0, Math.min(2, body.temperature));
  }
  if (typeof body.maxTokens === 'number' && Number.isFinite(body.maxTokens)) {
    patch.maxTokens = Math.max(128, Math.min(32768, Math.round(body.maxTokens)));
  }
  if (typeof body.contextLength === 'number' && Number.isFinite(body.contextLength)) {
    patch.contextLength = Math.max(1024, Math.min(131072, Math.round(body.contextLength)));
  }
  if (typeof body.systemPrompt === 'string') patch.systemPrompt = body.systemPrompt;
  if (body.language === 'en' || body.language === 'ar') patch.language = body.language;
  if (body.theme === 'dark' || body.theme === 'light') patch.theme = body.theme;
  if (typeof body.memoryEnabled === 'boolean') patch.memoryEnabled = body.memoryEnabled;
  if (typeof body.ragEnabled === 'boolean') patch.ragEnabled = body.ragEnabled;
  if (typeof body.ragTopK === 'number' && Number.isFinite(body.ragTopK)) {
    patch.ragTopK = Math.max(1, Math.min(12, Math.round(body.ragTopK)));
  }
  if (typeof body.ragMinScore === 'number' && Number.isFinite(body.ragMinScore)) {
    patch.ragMinScore = Math.max(0, Math.min(0.95, body.ragMinScore));
  }

  const saved = db.saveSettings(patch);
  res.json(saved);
});

// --- Ollama Engine Endpoints ---
app.get('/api/ollama/status', async (req, res) => {
  const settings = db.getSettings();
  const targetUrl =
    typeof req.query.url === 'string' && req.query.url.trim()
      ? req.query.url.trim()
      : settings.ollamaUrl;
  const status = await checkOllamaStatus(targetUrl);
  res.json(status);
});

app.post('/api/ollama/pull', async (req, res) => {
  const model = typeof req.body?.model === 'string' ? req.body.model.trim() : '';
  if (!model) {
    res.status(400).json({ error: 'Model name is required.' });
    return;
  }

  const settings = db.getSettings();
  const targetUrl =
    typeof req.body?.url === 'string' && req.body.url.trim()
      ? req.body.url.trim()
      : settings.ollamaUrl;

  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');

  const controller = new AbortController();
  req.on('close', () => controller.abort());

  try {
    await pullOllamaModel({
      url: targetUrl,
      model,
      signal: controller.signal,
      onProgress: (ev) => writeSse(res, 'progress', ev),
    });
    writeSse(res, 'done', { model });
  } catch (err) {
    if (!controller.signal.aborted) {
      writeSse(res, 'error', {
        error: err instanceof Error ? err.message : 'Failed to pull model from Ollama',
      });
    }
  } finally {
    res.end();
  }
});

app.delete('/api/ollama/models', async (req, res) => {
  const model = typeof req.body?.model === 'string' ? req.body.model.trim() : '';
  if (!model) {
    res.status(400).json({ error: 'Model name is required.' });
    return;
  }
  const settings = db.getSettings();
  try {
    const baseUrl = normalizeOllamaUrl(settings.ollamaUrl);
    const resp = await fetch(`${baseUrl}/api/delete`, {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: model }),
    });
    if (!resp.ok) {
      const txt = await resp.text().catch(() => '');
      res.status(resp.status).json({ error: txt || 'Failed to delete Ollama model' });
      return;
    }
    res.json({ deleted: model });
  } catch (err) {
    res.status(502).json({
      error: err instanceof Error ? err.message : 'Unable to reach Ollama server',
    });
  }
});

// --- Conversations ---
app.get('/api/conversations', (req, res) => {
  const q = typeof req.query.q === 'string' ? req.query.q : undefined;
  res.json(db.listConversations(q));
});

app.post('/api/conversations', (req, res) => {
  const settings = db.getSettings();
  const title =
    typeof req.body?.title === 'string' && req.body.title.trim()
      ? req.body.title.trim()
      : 'New Conversation';
  const mode = (req.body?.mode as AIModeId) || 'standard';
  const model =
    typeof req.body?.model === 'string' && req.body.model.trim()
      ? req.body.model.trim()
      : settings.selectedModel;

  const created = db.createConversation({ title, mode, model });
  res.status(201).json(created);
});

app.get('/api/conversations/:id', (req, res) => {
  const data = db.getConversation(req.params.id);
  if (!data) {
    res.status(404).json({ error: 'Conversation not found.' });
    return;
  }
  res.json(data);
});

app.patch('/api/conversations/:id', (req, res) => {
  const existing = db.getConversation(req.params.id);
  if (!existing) {
    res.status(404).json({ error: 'Conversation not found.' });
    return;
  }
  db.updateConversation(req.params.id, {
    title: typeof req.body?.title === 'string' ? req.body.title.trim() : undefined,
    mode: req.body?.mode as AIModeId | undefined,
    model: typeof req.body?.model === 'string' ? req.body.model.trim() : undefined,
  });
  res.json(db.getConversation(req.params.id));
});

app.delete('/api/conversations/:id', (req, res) => {
  const deleted = db.deleteConversation(req.params.id);
  if (!deleted) {
    res.status(404).json({ error: 'Conversation not found.' });
    return;
  }
  res.json({ deleted: true });
});

app.delete('/api/conversations', (_req, res) => {
  db.clearAllConversations();
  res.json({ cleared: true });
});

// --- Chat Streaming + Local RAG ---
app.post('/api/chat/stream', async (req, res) => {
  const settings = db.getSettings();
  const rawPrompt = typeof req.body?.prompt === 'string' ? req.body.prompt.trim() : '';
  const modeId: AIModeId = AI_MODES.some((m) => m.id === req.body?.mode)
    ? req.body.mode
    : 'standard';
  const requestedModel =
    typeof req.body?.model === 'string' && req.body.model.trim()
      ? req.body.model.trim()
      : settings.selectedModel;
  const conversationIdInput =
    typeof req.body?.conversationId === 'string' && req.body.conversationId.trim()
      ? req.body.conversationId.trim()
      : null;
  const attachmentText =
    typeof req.body?.attachmentText === 'string' ? req.body.attachmentText.trim() : '';
  const attachmentName =
    typeof req.body?.attachmentName === 'string' ? req.body.attachmentName.trim() : '';
  const useRag =
    typeof req.body?.useRag === 'boolean' ? req.body.useRag : settings.ragEnabled;
  const editMessageId =
    typeof req.body?.editMessageId === 'string' ? req.body.editMessageId.trim() : '';
  const regenerateFromMessageId =
    typeof req.body?.regenerateFromMessageId === 'string'
      ? req.body.regenerateFromMessageId.trim()
      : '';

  if (!rawPrompt && !regenerateFromMessageId) {
    res.status(400).json({ error: 'Prompt is required.' });
    return;
  }

  let conversationId = conversationIdInput;
  if (!conversationId) {
    const conv = db.createConversation({
      title: buildConversationTitle(rawPrompt),
      mode: modeId,
      model: requestedModel,
    });
    conversationId = conv.id;
  } else {
    const existing = db.getConversation(conversationId);
    if (!existing) {
      const conv = db.createConversation({
        title: buildConversationTitle(rawPrompt),
        mode: modeId,
        model: requestedModel,
      });
      conversationId = conv.id;
    } else {
      db.updateConversation(conversationId, { mode: modeId, model: requestedModel });
    }
  }

  if (editMessageId) {
    const detail = db.getConversation(conversationId);
    const targetIndex = detail?.messages.findIndex((m) => m.id === editMessageId) ?? -1;
    if (detail && targetIndex >= 0) {
      db.updateMessageContent(editMessageId, rawPrompt);
      const nextMsg = detail.messages[targetIndex + 1];
      if (nextMsg) {
        db.deleteMessagesFrom(conversationId, nextMsg.id);
      }
    }
  } else if (regenerateFromMessageId) {
    db.deleteMessagesFrom(conversationId, regenerateFromMessageId);
  } else {
    const userDisplayContent = attachmentName
      ? `${rawPrompt}\n\n[Attached Document: ${attachmentName}]`
      : rawPrompt;

    db.addMessage({
      conversationId,
      role: 'user',
      content: userDisplayContent,
      mode: modeId,
    });
  }

  const convState = db.getConversation(conversationId)!;
  const historyMessages = convState.messages;
  const latestUserMsg = [...historyMessages].reverse().find((m) => m.role === 'user');
  const effectiveQuery = rawPrompt || latestUserMsg?.content || '';

  const modeConfig = AI_MODES.find((m) => m.id === modeId) ?? AI_MODES[0];
  const shouldRetrieve = useRag || modeConfig.forceRag;

  // Retrieve relevant chunks from local SQLite RAG index
  let sources: SourceCitation[] = [];
  let retrievedContextBlock = '';

  if (shouldRetrieve && effectiveQuery) {
    const allChunks = db.getDocumentChunks();
    if (allChunks.length > 0) {
      const hasOllamaVectors = allChunks.some(
        (c) => c.embedding && c.embeddingModel !== 'local-lexical'
      );
      let queryOllamaEmbedding: number[] | null = null;
      if (hasOllamaVectors && settings.embeddingModel) {
        const embResult = await generateOllamaEmbeddings(
          settings.ollamaUrl,
          settings.embeddingModel,
          [effectiveQuery]
        );
        queryOllamaEmbedding = embResult?.embeddings[0] ?? null;
      }

      const ranked = rankChunks(effectiveQuery, allChunks, {
        queryOllamaEmbedding,
        topK: settings.ragTopK,
        minScore: settings.ragMinScore,
      });

      sources = ranked.map((r) => ({
        documentId: r.documentId,
        documentTitle: r.documentTitle,
        category: r.category,
        chunkIndex: r.chunkIndex,
        score: r.score,
        excerpt: r.excerpt,
        matchType: r.matchType,
      }));

      if (ranked.length > 0) {
        retrievedContextBlock = ranked
          .map(
            (r, idx) =>
              `[Local Source ${idx + 1}: "${r.documentTitle}" | Category: ${r.category} | Relevance: ${(r.score * 100).toFixed(0)}%]\n${r.content}`
          )
          .join('\n\n---\n\n');
      }
    }
  }

  const activeMemories = settings.memoryEnabled
    ? db.listMemories().filter((m) => m.enabled)
    : [];

  const systemSections: string[] = [
    settings.systemPrompt,
    `Active Mode: ${modeConfig.en}\n${modeConfig.systemInstruction}`,
  ];

  if (activeMemories.length > 0) {
    systemSections.push(
      `User Memory & Preferences:\n${activeMemories.map((m) => `- (${m.category}) ${m.content}`).join('\n')}`
    );
  }

  if (retrievedContextBlock) {
    systemSections.push(
      `Local Knowledge Base Excerpts (cite as [Source: Document Title] when using these facts, and clearly distinguish retrieved document facts from general model knowledge):\n\n${retrievedContextBlock}`
    );
  } else if (modeConfig.forceRag) {
    systemSections.push(
      'No matching excerpts were found in the local Knowledge Base for this query. Explicitly inform the user that no local documents matched, and distinguish any general reasoning from verified local sources.'
    );
  }

  if (attachmentText) {
    const truncatedAttachment =
      attachmentText.length > 16000
        ? `${attachmentText.slice(0, 16000)}\n\n[Truncated for context window]`
        : attachmentText;
    systemSections.push(
      `User-Attached Document ("${attachmentName || 'Uploaded file'}"):\n\n${truncatedAttachment}`
    );
  }

  const ollamaMessages: OllamaChatMessage[] = [
    { role: 'system', content: systemSections.join('\n\n') },
    ...historyMessages
      .filter((m) => m.role === 'user' || m.role === 'assistant')
      .slice(-16)
      .map((m) => ({
        role: m.role as 'user' | 'assistant',
        content: m.content,
      })),
  ];

  const responseSource =
    sources.length > 0
      ? 'local_rag_and_model'
      : attachmentText
      ? 'attachment_and_model'
      : 'model_only';

  // Setup SSE response
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');

  writeSse(res, 'meta', {
    conversationId,
    conversationTitle: convState.conversation.title,
    model: requestedModel,
    mode: modeId,
    sources,
    responseSource,
  });

  const controller = new AbortController();
  let clientDisconnected = false;
  req.on('close', () => {
    clientDisconnected = true;
    controller.abort();
  });

  const effectiveTemp = Math.max(
    0,
    Math.min(2, Number((settings.temperature + modeConfig.temperatureOffset).toFixed(2)))
  );

  // Check Ollama reachability before starting stream so errors are crisp and immediate
  const status = await checkOllamaStatus(settings.ollamaUrl);
  if (!status.connected) {
    writeSse(res, 'error', {
      code: 'OLLAMA_UNAVAILABLE',
      error: status.error || `Ollama is not reachable at ${settings.ollamaUrl}`,
      conversationId,
    });
    res.end();
    return;
  }

  const modelInstalled = status.models.some(
    (m) => m.name === requestedModel || m.model === requestedModel || m.name.startsWith(`${requestedModel}:`)
  );
  if (!modelInstalled) {
    writeSse(res, 'error', {
      code: 'MODEL_NOT_FOUND',
      error:
        status.models.length === 0
          ? `Ollama is running, but no local models are installed yet. Pull "${requestedModel}" in AI Models.`
          : `Model "${requestedModel}" is not installed locally. Select an installed model or pull it in AI Models.`,
      conversationId,
    });
    res.end();
    return;
  }

  let accumulatedContent = '';
  let accumulatedThinking = '';

  try {
    await streamOllamaChat({
      url: settings.ollamaUrl,
      model: requestedModel,
      messages: ollamaMessages,
      temperature: effectiveTemp,
      maxTokens: settings.maxTokens,
      contextLength: settings.contextLength,
      signal: controller.signal,
      onToken: ({ content, thinking }) => {
        if (thinking) {
          accumulatedThinking += thinking;
          writeSse(res, 'token', { thinking });
        }
        if (content) {
          accumulatedContent += content;
          writeSse(res, 'token', { content });
        }
      },
    });
  } catch (err) {
    if (!clientDisconnected && !controller.signal.aborted) {
      writeSse(res, 'error', {
        code: 'OLLAMA_ERROR',
        error: err instanceof Error ? err.message : 'Streaming failed from Ollama',
        conversationId,
      });
      res.end();
      return;
    }
  }

  // Persist assistant response (including partial text if stopped mid-stream)
  if (accumulatedContent.trim() || accumulatedThinking.trim()) {
    const savedMsg = db.addMessage({
      conversationId,
      role: 'assistant',
      content: accumulatedContent || '[Generation stopped before text output]',
      thinking: accumulatedThinking || undefined,
      sources: sources.length > 0 ? sources : undefined,
      model: requestedModel,
      mode: modeId,
      responseSource,
    });
    if (!clientDisconnected) {
      writeSse(res, 'done', {
        message: savedMsg,
        conversationId,
      });
    }
  } else if (!clientDisconnected) {
    writeSse(res, 'done', { conversationId });
  }

  res.end();
});

// --- Knowledge Base & RAG ---
app.get('/api/knowledge/stats', (_req, res) => {
  res.json(db.getKnowledgeStats());
});

app.get('/api/knowledge/documents', (req, res) => {
  const category = typeof req.query.category === 'string' ? req.query.category : undefined;
  const q = typeof req.query.q === 'string' ? req.query.q : undefined;
  res.json(db.listDocuments(category, q));
});

app.get('/api/knowledge/documents/:id/chunks', (req, res) => {
  const chunks = db.getDocumentChunks(req.params.id);
  res.json(
    chunks.map((c) => ({
      chunkId: c.chunkId,
      chunkIndex: c.chunkIndex,
      content: c.content,
      embeddingModel: c.embeddingModel,
    }))
  );
});

app.patch('/api/knowledge/documents/:id', (req, res) => {
  const category = typeof req.body?.category === 'string' ? req.body.category : '';
  const validCat = KNOWLEDGE_CATEGORIES.some((c) => c.id === category);
  if (!validCat) {
    res.status(400).json({ error: 'Invalid knowledge category.' });
    return;
  }
  const ok = db.updateDocumentCategory(req.params.id, category);
  if (!ok) {
    res.status(404).json({ error: 'Document not found.' });
    return;
  }
  res.json({ updated: true, category });
});

app.delete('/api/knowledge/documents/:id', (req, res) => {
  const ok = db.deleteDocument(req.params.id);
  if (!ok) {
    res.status(404).json({ error: 'Document not found.' });
    return;
  }
  res.json({ deleted: true });
});

app.post('/api/knowledge/upload', upload.array('files', 10), async (req, res) => {
  const files = req.files as Express.Multer.File[] | undefined;
  if (!files || files.length === 0) {
    res.status(400).json({ error: 'No files uploaded.' });
    return;
  }

  const category =
    typeof req.body?.category === 'string' &&
    KNOWLEDGE_CATEGORIES.some((c) => c.id === req.body.category)
      ? req.body.category
      : 'general';

  const settings = db.getSettings();
  const createdDocs = [];
  const failures: Array<{ filename: string; error: string }> = [];

  for (const file of files) {
    const safeName = path.basename(file.originalname);
    if (!isSupportedFile(safeName)) {
      failures.push({
        filename: safeName,
        error: 'Unsupported format. Use PDF, DOCX, TXT, or Markdown.',
      });
      continue;
    }

    try {
      const extracted = await extractTextFromBuffer(file.buffer, safeName);
      if (!extracted.text) {
        failures.push({
          filename: safeName,
          error: 'No readable text could be extracted from this file.',
        });
        continue;
      }

      const chunksText = chunkText(extracted.text, 900, 160);
      let ollamaEmbeddings: number[][] | null = null;
      let usedModel = 'local-lexical';

      if (settings.embeddingModel) {
        const embResp = await generateOllamaEmbeddings(
          settings.ollamaUrl,
          settings.embeddingModel,
          chunksText
        );
        if (embResp) {
          ollamaEmbeddings = embResp.embeddings;
          usedModel = embResp.model;
        }
      }

      const chunkPayloads = chunksText.map((content, idx) => ({
        content,
        tokens: tokenize(content),
        embedding: ollamaEmbeddings ? ollamaEmbeddings[idx] : computeLocalFeatureVector(content),
        embeddingModel: usedModel,
      }));

      const title = safeName.replace(/\.[^.]+$/, '');
      const doc = db.insertDocument({
        title,
        filename: safeName,
        fileType: extracted.fileType,
        category,
        wordCount: countWords(extracted.text),
        sizeBytes: file.size,
        summary: buildDocumentSummary(extracted.text),
        embeddingModel: usedModel,
        chunks: chunkPayloads,
      });

      createdDocs.push(doc);
    } catch (err) {
      failures.push({
        filename: safeName,
        error: err instanceof Error ? err.message : 'Extraction failed',
      });
    }
  }

  if (createdDocs.length === 0 && failures.length > 0) {
    res.status(400).json({ error: failures[0].error, failures });
    return;
  }

  res.status(201).json({
    documents: createdDocs,
    failures,
    stats: db.getKnowledgeStats(),
  });
});

app.post('/api/knowledge/extract-inline', upload.single('file'), async (req, res) => {
  const file = req.file;
  if (!file) {
    res.status(400).json({ error: 'No file attached.' });
    return;
  }
  const safeName = path.basename(file.originalname);
  if (!isSupportedFile(safeName)) {
    res.status(400).json({ error: 'Unsupported format. Use PDF, DOCX, TXT, or Markdown.' });
    return;
  }
  try {
    const extracted = await extractTextFromBuffer(file.buffer, safeName);
    if (!extracted.text) {
      res.status(400).json({ error: 'No readable text found in file.' });
      return;
    }
    res.json({
      filename: safeName,
      fileType: extracted.fileType,
      wordCount: countWords(extracted.text),
      text: extracted.text,
    });
  } catch (err) {
    res.status(400).json({
      error: err instanceof Error ? err.message : 'Failed to extract document text.',
    });
  }
});

app.post('/api/knowledge/search', async (req, res) => {
  const query = typeof req.body?.query === 'string' ? req.body.query.trim() : '';
  const category = typeof req.body?.category === 'string' ? req.body.category : 'all';
  if (!query) {
    res.json({ results: [] });
    return;
  }

  const settings = db.getSettings();
  let chunks = db.getDocumentChunks();
  if (category && category !== 'all') {
    chunks = chunks.filter((c) => c.category === category);
  }

  const hasOllamaVectors = chunks.some(
    (c) => c.embedding && c.embeddingModel !== 'local-lexical'
  );
  let queryOllamaEmbedding: number[] | null = null;
  if (hasOllamaVectors && settings.embeddingModel) {
    const embResp = await generateOllamaEmbeddings(
      settings.ollamaUrl,
      settings.embeddingModel,
      [query]
    );
    queryOllamaEmbedding = embResp?.embeddings[0] ?? null;
  }

  const results = rankChunks(query, chunks, {
    queryOllamaEmbedding,
    topK: 10,
    minScore: 0.08,
  });

  res.json({ results });
});

// --- Memories ---
app.get('/api/memories', (_req, res) => {
  res.json(db.listMemories());
});

app.post('/api/memories', (req, res) => {
  const content = typeof req.body?.content === 'string' ? req.body.content.trim() : '';
  const category = typeof req.body?.category === 'string' ? req.body.category.trim() : 'preference';
  if (!content) {
    res.status(400).json({ error: 'Memory content is required.' });
    return;
  }
  res.status(201).json(db.addMemory(content, category));
});

app.patch('/api/memories/:id', (req, res) => {
  const enabled = Boolean(req.body?.enabled);
  const ok = db.toggleMemory(req.params.id, enabled);
  if (!ok) {
    res.status(404).json({ error: 'Memory item not found.' });
    return;
  }
  res.json({ updated: true, enabled });
});

app.delete('/api/memories/:id', (req, res) => {
  const ok = db.deleteMemory(req.params.id);
  if (!ok) {
    res.status(404).json({ error: 'Memory item not found.' });
    return;
  }
  res.json({ deleted: true });
});

// --- Export ---
app.get('/api/export', (_req, res) => {
  res.json(db.exportAllData());
});

// Multer & generic API error handler
app.use('/api', (err: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  if (err instanceof multer.MulterError) {
    res.status(400).json({ error: `Upload error: ${err.message}` });
    return;
  }
  res.status(500).json({
    error: err instanceof Error ? err.message : 'Internal server error',
  });
});

async function startServer(): Promise<void> {
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`SALOM local AI server running on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start SALOM server:', err);
  process.exit(1);
});
