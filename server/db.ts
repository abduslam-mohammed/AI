import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import type {
  AIModeId,
  AppSettings,
  ChatMessage,
  Conversation,
  KnowledgeDocument,
  KnowledgeStats,
  MemoryItem,
  SourceCitation,
} from '../src/types/salom';
import type { StoredChunkRecord } from './rag';

const DEFAULT_SETTINGS: AppSettings = {
  ollamaUrl: process.env.OLLAMA_HOST || 'http://localhost:11434',
  selectedModel: 'llama3.2:3b',
  embeddingModel: 'nomic-embed-text',
  temperature: 0.7,
  maxTokens: 2048,
  contextLength: 8192,
  systemPrompt:
    'You are SALOM, a private, knowledgeable local AI assistant running on the user’s computer. Provide clear, accurate, well-reasoned answers in Arabic or English.',
  language: 'en',
  theme: 'dark',
  memoryEnabled: true,
  ragEnabled: true,
  ragTopK: 5,
  ragMinScore: 0.12,
};

export class SalomDatabase {
  private db: DatabaseSync;

  constructor(dbPath?: string) {
    const resolvedPath =
      dbPath || path.resolve(process.cwd(), 'data', 'salom.db');
    if (resolvedPath !== ':memory:') {
      fs.mkdirSync(path.dirname(resolvedPath), { recursive: true });
    }
    this.db = new DatabaseSync(resolvedPath);
    this.db.exec('PRAGMA journal_mode = WAL;');
    this.db.exec('PRAGMA foreign_keys = ON;');
    this.initSchema();
  }

  private initSchema(): void {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS settings (
        key TEXT PRIMARY KEY,
        value_json TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS conversations (
        id TEXT PRIMARY KEY,
        title TEXT NOT NULL,
        mode TEXT NOT NULL,
        model TEXT NOT NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS messages (
        id TEXT PRIMARY KEY,
        conversation_id TEXT NOT NULL,
        role TEXT NOT NULL,
        content TEXT NOT NULL,
        thinking TEXT,
        sources_json TEXT,
        model TEXT,
        mode TEXT,
        response_source TEXT,
        created_at TEXT NOT NULL,
        FOREIGN KEY (conversation_id) REFERENCES conversations(id) ON DELETE CASCADE
      );

      CREATE INDEX IF NOT EXISTS idx_messages_conversation ON messages(conversation_id, created_at);

      CREATE TABLE IF NOT EXISTS documents (
        id TEXT PRIMARY KEY,
        title TEXT NOT NULL,
        filename TEXT NOT NULL,
        file_type TEXT NOT NULL,
        category TEXT NOT NULL,
        word_count INTEGER NOT NULL,
        chunk_count INTEGER NOT NULL,
        size_bytes INTEGER NOT NULL,
        summary TEXT NOT NULL,
        embedding_model TEXT NOT NULL,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS document_chunks (
        id TEXT PRIMARY KEY,
        document_id TEXT NOT NULL,
        chunk_index INTEGER NOT NULL,
        content TEXT NOT NULL,
        tokens_json TEXT NOT NULL,
        embedding_json TEXT,
        embedding_model TEXT NOT NULL,
        FOREIGN KEY (document_id) REFERENCES documents(id) ON DELETE CASCADE
      );

      CREATE INDEX IF NOT EXISTS idx_chunks_document ON document_chunks(document_id, chunk_index);

      CREATE TABLE IF NOT EXISTS memories (
        id TEXT PRIMARY KEY,
        content TEXT NOT NULL,
        category TEXT NOT NULL,
        enabled INTEGER NOT NULL DEFAULT 1,
        created_at TEXT NOT NULL
      );
    `);
  }

  close(): void {
    this.db.close();
  }

  // --- Settings ---
  getSettings(): AppSettings {
    const row = this.db
      .prepare('SELECT value_json FROM settings WHERE key = ?')
      .get('app_settings') as { value_json: string } | undefined;

    if (!row) {
      this.saveSettings(DEFAULT_SETTINGS);
      return { ...DEFAULT_SETTINGS };
    }

    try {
      return { ...DEFAULT_SETTINGS, ...JSON.parse(row.value_json) };
    } catch {
      return { ...DEFAULT_SETTINGS };
    }
  }

  saveSettings(partial: Partial<AppSettings>): AppSettings {
    const existingRow = this.db
      .prepare('SELECT value_json FROM settings WHERE key = ?')
      .get('app_settings') as { value_json: string } | undefined;

    let current = { ...DEFAULT_SETTINGS };
    if (existingRow) {
      try {
        current = { ...DEFAULT_SETTINGS, ...JSON.parse(existingRow.value_json) };
      } catch {
        current = { ...DEFAULT_SETTINGS };
      }
    }

    const next: AppSettings = {
      ...current,
      ...partial,
    };

    const now = new Date().toISOString();
    this.db
      .prepare(
        `INSERT INTO settings (key, value_json, updated_at)
         VALUES (?, ?, ?)
         ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json, updated_at = excluded.updated_at`
      )
      .run('app_settings', JSON.stringify(next), now);

    return next;
  }

  // --- Conversations & Messages ---
  listConversations(searchQuery?: string): Conversation[] {
    const baseSql = `
      SELECT c.id, c.title, c.mode, c.model, c.created_at, c.updated_at,
             (SELECT COUNT(*) FROM messages m WHERE m.conversation_id = c.id) AS message_count
      FROM conversations c
    `;

    let rows: Array<{
      id: string;
      title: string;
      mode: string;
      model: string;
      created_at: string;
      updated_at: string;
      message_count: number;
    }>;

    if (searchQuery && searchQuery.trim()) {
      const pattern = `%${searchQuery.trim()}%`;
      rows = this.db
        .prepare(
          `${baseSql}
           WHERE c.title LIKE ?
              OR EXISTS (SELECT 1 FROM messages m2 WHERE m2.conversation_id = c.id AND m2.content LIKE ?)
           ORDER BY c.updated_at DESC`
        )
        .all(pattern, pattern) as typeof rows;
    } else {
      rows = this.db
        .prepare(`${baseSql} ORDER BY c.updated_at DESC`)
        .all() as typeof rows;
    }

    return rows.map((r) => ({
      id: r.id,
      title: r.title,
      mode: r.mode as AIModeId,
      model: r.model,
      createdAt: r.created_at,
      updatedAt: r.updated_at,
      messageCount: Number(r.message_count ?? 0),
    }));
  }

  getConversation(id: string): { conversation: Conversation; messages: ChatMessage[] } | null {
    const row = this.db
      .prepare('SELECT id, title, mode, model, created_at, updated_at FROM conversations WHERE id = ?')
      .get(id) as
      | {
          id: string;
          title: string;
          mode: string;
          model: string;
          created_at: string;
          updated_at: string;
        }
      | undefined;

    if (!row) return null;

    const msgRows = this.db
      .prepare(
        `SELECT id, conversation_id, role, content, thinking, sources_json, model, mode, response_source, created_at
         FROM messages WHERE conversation_id = ? ORDER BY created_at ASC`
      )
      .all(id) as Array<{
      id: string;
      conversation_id: string;
      role: string;
      content: string;
      thinking: string | null;
      sources_json: string | null;
      model: string | null;
      mode: string | null;
      response_source: string | null;
      created_at: string;
    }>;

    const messages: ChatMessage[] = msgRows.map((m) => ({
      id: m.id,
      conversationId: m.conversation_id,
      role: m.role as ChatMessage['role'],
      content: m.content,
      thinking: m.thinking ?? undefined,
      sources: m.sources_json ? (JSON.parse(m.sources_json) as SourceCitation[]) : undefined,
      model: m.model ?? undefined,
      mode: (m.mode as AIModeId) ?? undefined,
      responseSource: (m.response_source as ChatMessage['responseSource']) ?? undefined,
      createdAt: m.created_at,
    }));

    return {
      conversation: {
        id: row.id,
        title: row.title,
        mode: row.mode as AIModeId,
        model: row.model,
        createdAt: row.created_at,
        updatedAt: row.updated_at,
        messageCount: messages.length,
      },
      messages,
    };
  }

  createConversation(input: { title: string; mode: AIModeId; model: string }): Conversation {
    const id = crypto.randomUUID();
    const now = new Date().toISOString();
    this.db
      .prepare(
        `INSERT INTO conversations (id, title, mode, model, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?)`
      )
      .run(id, input.title, input.mode, input.model, now, now);

    return {
      id,
      title: input.title,
      mode: input.mode,
      model: input.model,
      createdAt: now,
      updatedAt: now,
      messageCount: 0,
    };
  }

  updateConversation(id: string, patch: { title?: string; mode?: AIModeId; model?: string }): void {
    const existing = this.getConversation(id);
    if (!existing) return;
    const now = new Date().toISOString();
    this.db
      .prepare(
        `UPDATE conversations
         SET title = ?, mode = ?, model = ?, updated_at = ?
         WHERE id = ?`
      )
      .run(
        patch.title ?? existing.conversation.title,
        patch.mode ?? existing.conversation.mode,
        patch.model ?? existing.conversation.model,
        now,
        id
      );
  }

  deleteConversation(id: string): boolean {
    const info = this.db.prepare('DELETE FROM conversations WHERE id = ?').run(id);
    return Number(info.changes) > 0;
  }

  clearAllConversations(): void {
    this.db.exec('DELETE FROM messages; DELETE FROM conversations;');
  }

  addMessage(msg: Omit<ChatMessage, 'id' | 'createdAt'> & { id?: string; createdAt?: string }): ChatMessage {
    const id = msg.id || crypto.randomUUID();
    const createdAt = msg.createdAt || new Date().toISOString();
    this.db
      .prepare(
        `INSERT INTO messages (id, conversation_id, role, content, thinking, sources_json, model, mode, response_source, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        id,
        msg.conversationId,
        msg.role,
        msg.content,
        msg.thinking ?? null,
        msg.sources ? JSON.stringify(msg.sources) : null,
        msg.model ?? null,
        msg.mode ?? null,
        msg.responseSource ?? null,
        createdAt
      );

    this.db
      .prepare('UPDATE conversations SET updated_at = ? WHERE id = ?')
      .run(createdAt, msg.conversationId);

    return {
      id,
      conversationId: msg.conversationId,
      role: msg.role,
      content: msg.content,
      thinking: msg.thinking,
      sources: msg.sources,
      model: msg.model,
      mode: msg.mode,
      responseSource: msg.responseSource,
      createdAt,
    };
  }

  deleteMessagesFrom(conversationId: string, fromMessageId: string): void {
    const target = this.db
      .prepare('SELECT created_at FROM messages WHERE id = ? AND conversation_id = ?')
      .get(fromMessageId, conversationId) as { created_at: string } | undefined;

    if (!target) return;
    this.db
      .prepare('DELETE FROM messages WHERE conversation_id = ? AND created_at >= ?')
      .run(conversationId, target.created_at);
  }

  updateMessageContent(messageId: string, content: string): void {
    this.db
      .prepare('UPDATE messages SET content = ? WHERE id = ?')
      .run(content, messageId);
  }

  // --- Knowledge Base & Vectors ---
  insertDocument(input: {
    title: string;
    filename: string;
    fileType: string;
    category: string;
    wordCount: number;
    sizeBytes: number;
    summary: string;
    embeddingModel: string;
    chunks: Array<{
      content: string;
      tokens: string[];
      embedding: number[];
      embeddingModel: string;
    }>;
  }): KnowledgeDocument {
    const id = crypto.randomUUID();
    const now = new Date().toISOString();

    this.db.exec('BEGIN');
    try {
      this.db
        .prepare(
          `INSERT INTO documents (id, title, filename, file_type, category, word_count, chunk_count, size_bytes, summary, embedding_model, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          id,
          input.title,
          input.filename,
          input.fileType,
          input.category,
          input.wordCount,
          input.chunks.length,
          input.sizeBytes,
          input.summary,
          input.embeddingModel,
          now
        );

      const insertChunk = this.db.prepare(
        `INSERT INTO document_chunks (id, document_id, chunk_index, content, tokens_json, embedding_json, embedding_model)
         VALUES (?, ?, ?, ?, ?, ?, ?)`
      );

      input.chunks.forEach((chunk, index) => {
        insertChunk.run(
          crypto.randomUUID(),
          id,
          index,
          chunk.content,
          JSON.stringify(chunk.tokens),
          JSON.stringify(chunk.embedding),
          chunk.embeddingModel
        );
      });

      this.db.exec('COMMIT');
    } catch (err) {
      this.db.exec('ROLLBACK');
      throw err;
    }

    return {
      id,
      title: input.title,
      filename: input.filename,
      fileType: input.fileType,
      category: input.category,
      wordCount: input.wordCount,
      chunkCount: input.chunks.length,
      sizeBytes: input.sizeBytes,
      summary: input.summary,
      embeddingModel: input.embeddingModel,
      createdAt: now,
    };
  }

  listDocuments(category?: string, query?: string): KnowledgeDocument[] {
    let sql = `
      SELECT id, title, filename, file_type, category, word_count, chunk_count, size_bytes, summary, embedding_model, created_at
      FROM documents
    `;
    const conditions: string[] = [];
    const params: string[] = [];

    if (category && category !== 'all') {
      conditions.push('category = ?');
      params.push(category);
    }

    if (query && query.trim()) {
      conditions.push('(title LIKE ? OR filename LIKE ? OR summary LIKE ?)');
      const pat = `%${query.trim()}%`;
      params.push(pat, pat, pat);
    }

    if (conditions.length > 0) {
      sql += ` WHERE ${conditions.join(' AND ')}`;
    }
    sql += ' ORDER BY created_at DESC';

    const rows = this.db.prepare(sql).all(...params) as Array<{
      id: string;
      title: string;
      filename: string;
      file_type: string;
      category: string;
      word_count: number;
      chunk_count: number;
      size_bytes: number;
      summary: string;
      embedding_model: string;
      created_at: string;
    }>;

    return rows.map((r) => ({
      id: r.id,
      title: r.title,
      filename: r.filename,
      fileType: r.file_type,
      category: r.category,
      wordCount: Number(r.word_count),
      chunkCount: Number(r.chunk_count),
      sizeBytes: Number(r.size_bytes),
      summary: r.summary,
      embeddingModel: r.embedding_model,
      createdAt: r.created_at,
    }));
  }

  updateDocumentCategory(id: string, category: string): boolean {
    const info = this.db
      .prepare('UPDATE documents SET category = ? WHERE id = ?')
      .run(category, id);
    return Number(info.changes) > 0;
  }

  deleteDocument(id: string): boolean {
    const info = this.db.prepare('DELETE FROM documents WHERE id = ?').run(id);
    return Number(info.changes) > 0;
  }

  getDocumentChunks(documentId?: string): StoredChunkRecord[] {
    const baseSql = `
      SELECT dc.id AS chunk_id, dc.document_id, d.title AS document_title, d.category,
             dc.chunk_index, dc.content, dc.tokens_json, dc.embedding_json, dc.embedding_model
      FROM document_chunks dc
      JOIN documents d ON d.id = dc.document_id
    `;

    const rows = (
      documentId
        ? this.db.prepare(`${baseSql} WHERE dc.document_id = ? ORDER BY dc.chunk_index ASC`).all(documentId)
        : this.db.prepare(`${baseSql} ORDER BY d.created_at DESC, dc.chunk_index ASC`).all()
    ) as Array<{
      chunk_id: string;
      document_id: string;
      document_title: string;
      category: string;
      chunk_index: number;
      content: string;
      tokens_json: string;
      embedding_json: string | null;
      embedding_model: string;
    }>;

    return rows.map((r) => ({
      chunkId: r.chunk_id,
      documentId: r.document_id,
      documentTitle: r.document_title,
      category: r.category,
      chunkIndex: Number(r.chunk_index),
      content: r.content,
      tokens: JSON.parse(r.tokens_json) as string[],
      embedding: r.embedding_json ? (JSON.parse(r.embedding_json) as number[]) : null,
      embeddingModel: r.embedding_model,
    }));
  }

  getKnowledgeStats(): KnowledgeStats {
    const agg = this.db
      .prepare(
        `SELECT COUNT(*) AS total_documents,
                COALESCE(SUM(chunk_count), 0) AS total_chunks,
                COALESCE(SUM(word_count), 0) AS total_words,
                COALESCE(SUM(size_bytes), 0) AS total_bytes
         FROM documents`
      )
      .get() as {
      total_documents: number;
      total_chunks: number;
      total_words: number;
      total_bytes: number;
    };

    const catRows = this.db
      .prepare('SELECT category, COUNT(*) AS cnt FROM documents GROUP BY category')
      .all() as Array<{ category: string; cnt: number }>;

    const categoryCounts: Record<string, number> = {};
    for (const row of catRows) {
      categoryCounts[row.category] = Number(row.cnt);
    }

    return {
      totalDocuments: Number(agg.total_documents),
      totalChunks: Number(agg.total_chunks),
      totalWords: Number(agg.total_words),
      totalBytes: Number(agg.total_bytes),
      categoryCounts,
    };
  }

  // --- Memory ---
  listMemories(): MemoryItem[] {
    const rows = this.db
      .prepare('SELECT id, content, category, enabled, created_at FROM memories ORDER BY created_at DESC')
      .all() as Array<{
      id: string;
      content: string;
      category: string;
      enabled: number;
      created_at: string;
    }>;

    return rows.map((r) => ({
      id: r.id,
      content: r.content,
      category: r.category,
      enabled: Boolean(r.enabled),
      createdAt: r.created_at,
    }));
  }

  addMemory(content: string, category = 'preference'): MemoryItem {
    const id = crypto.randomUUID();
    const now = new Date().toISOString();
    this.db
      .prepare('INSERT INTO memories (id, content, category, enabled, created_at) VALUES (?, ?, ?, 1, ?)')
      .run(id, content.trim(), category, now);

    return {
      id,
      content: content.trim(),
      category,
      enabled: true,
      createdAt: now,
    };
  }

  toggleMemory(id: string, enabled: boolean): boolean {
    const info = this.db
      .prepare('UPDATE memories SET enabled = ? WHERE id = ?')
      .run(enabled ? 1 : 0, id);
    return Number(info.changes) > 0;
  }

  deleteMemory(id: string): boolean {
    const info = this.db.prepare('DELETE FROM memories WHERE id = ?').run(id);
    return Number(info.changes) > 0;
  }

  exportAllData(): {
    exportedAt: string;
    settings: AppSettings;
    conversations: Array<Conversation & { messages: ChatMessage[] }>;
    documents: KnowledgeDocument[];
    memories: MemoryItem[];
  } {
    const convs = this.listConversations();
    const fullConvs = convs.map((c) => {
      const detail = this.getConversation(c.id);
      return {
        ...c,
        messages: detail?.messages ?? [],
      };
    });

    return {
      exportedAt: new Date().toISOString(),
      settings: this.getSettings(),
      conversations: fullConvs,
      documents: this.listDocuments(),
      memories: this.listMemories(),
    };
  }
}
