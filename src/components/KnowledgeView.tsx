import { useEffect, useRef, useState, type ChangeEvent, type DragEvent } from 'react';
import {
  FileText,
  Menu,
  Search,
  Trash2,
  Upload,
  Eye,
  X,
} from 'lucide-react';
import { t } from '../i18n/translations';
import {
  KNOWLEDGE_CATEGORIES,
  type KnowledgeDocument,
  type KnowledgeSearchResult,
  type KnowledgeStats,
  type Language,
} from '../types/salom';

interface KnowledgeViewProps {
  language: Language;
  onOpenSidebar: () => void;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function KnowledgeView({ language, onOpenSidebar }: KnowledgeViewProps) {
  const copy = t(language);
  const [documents, setDocuments] = useState<KnowledgeDocument[]>([]);
  const [stats, setStats] = useState<KnowledgeStats>({
    totalDocuments: 0,
    totalChunks: 0,
    totalWords: 0,
    totalBytes: 0,
    categoryCounts: {},
  });
  const [uploadCategory, setUploadCategory] = useState('general');
  const [filterCategory, setFilterCategory] = useState('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<KnowledgeSearchResult[] | null>(null);
  const [searching, setSearching] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [inspectDoc, setInspectDoc] = useState<{
    doc: KnowledgeDocument;
    chunks: Array<{ chunkId: string; chunkIndex: number; content: string; embeddingModel: string }>;
  } | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);

  const loadKnowledge = async (category = filterCategory) => {
    const [docsRes, statsRes] = await Promise.all([
      fetch(`/api/knowledge/documents?category=${encodeURIComponent(category)}`),
      fetch('/api/knowledge/stats'),
    ]);
    if (docsRes.ok) {
      setDocuments(await docsRes.json());
    }
    if (statsRes.ok) {
      setStats(await statsRes.json());
    }
  };

  useEffect(() => {
    void loadKnowledge(filterCategory);
  }, [filterCategory]);

  const uploadFiles = async (fileList: FileList | File[]) => {
    const files = Array.from(fileList);
    if (files.length === 0) return;
    setUploading(true);
    setErrorMessage(null);
    setStatusMessage(null);

    try {
      const formData = new FormData();
      formData.append('category', uploadCategory);
      files.forEach((f) => formData.append('files', f));

      const resp = await fetch('/api/knowledge/upload', {
        method: 'POST',
        body: formData,
      });
      const data = await resp.json();
      if (!resp.ok) {
        setErrorMessage(data.error || 'Failed to upload documents.');
      } else {
        const count = data.documents?.length ?? 0;
        const failCount = data.failures?.length ?? 0;
        setStatusMessage(
          failCount > 0
            ? `Indexed ${count} document(s). ${failCount} file(s) skipped: ${data.failures[0].error}`
            : `Indexed ${count} document(s) into local RAG store.`
        );
        if (data.stats) setStats(data.stats);
        await loadKnowledge(filterCategory);
      }
    } catch {
      setErrorMessage('Network error during document indexing.');
    } finally {
      setUploading(false);
    }
  };

  const handleFileInput = (e: ChangeEvent<HTMLInputElement>) => {
    if (e.target.files) {
      void uploadFiles(e.target.files);
      e.target.value = '';
    }
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragOver(false);
    if (e.dataTransfer.files?.length) {
      void uploadFiles(e.dataTransfer.files);
    }
  };

  const handleSearch = async () => {
    const q = searchQuery.trim();
    if (!q) {
      setSearchResults(null);
      return;
    }
    setSearching(true);
    try {
      const resp = await fetch('/api/knowledge/search', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ query: q, category: filterCategory }),
      });
      if (resp.ok) {
        const data = await resp.json();
        setSearchResults(data.results ?? []);
      }
    } finally {
      setSearching(false);
    }
  };

  const handleDelete = async (doc: KnowledgeDocument) => {
    const resp = await fetch(`/api/knowledge/documents/${doc.id}`, {
      method: 'DELETE',
    });
    if (resp.ok) {
      await loadKnowledge(filterCategory);
      if (inspectDoc?.doc.id === doc.id) setInspectDoc(null);
    }
  };

  const handleCategoryUpdate = async (docId: string, newCat: string) => {
    const resp = await fetch(`/api/knowledge/documents/${docId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ category: newCat }),
    });
    if (resp.ok) {
      await loadKnowledge(filterCategory);
    }
  };

  const openInspector = async (doc: KnowledgeDocument) => {
    const resp = await fetch(`/api/knowledge/documents/${doc.id}/chunks`);
    if (resp.ok) {
      const chunks = await resp.json();
      setInspectDoc({ doc, chunks });
    }
  };

  const getCategoryLabel = (catId: string) => {
    const found = KNOWLEDGE_CATEGORIES.find((c) => c.id === catId);
    return found ? (language === 'ar' ? found.ar : found.en) : catId;
  };

  return (
    <div className="flex-1 flex flex-col min-w-0 h-full overflow-hidden">
      <header className="h-16 shrink-0 flex items-center justify-between gap-4 px-4 sm:px-6 border-b border-slate-200 dark:border-white/[0.07] bg-white/80 dark:bg-[#0E1013]/85">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={onOpenSidebar}
            className="lg:hidden p-2 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/5 min-w-[40px] min-h-[40px] flex items-center justify-center"
            aria-label="Open navigation sidebar"
          >
            <Menu className="w-5 h-5" />
          </button>
          <div>
            <h1 className="text-base font-semibold text-slate-900 dark:text-slate-100 truncate">
              {copy.knowledgeTitle}
            </h1>
          </div>
        </div>
      </header>

      <div className="flex-1 overflow-y-auto px-4 sm:px-6 py-6">
        <div className="max-w-5xl mx-auto space-y-6">
          <p className="text-sm text-slate-600 dark:text-slate-300">{copy.knowledgeSubtitle}</p>

          {/* Database Stats Strip */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="p-4 rounded-xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#15181E]">
              <div className="text-xs text-slate-500 dark:text-slate-400">{copy.totalDocs}</div>
              <div className="mt-1 text-2xl font-semibold tabular-nums text-slate-900 dark:text-white">
                {stats.totalDocuments}
              </div>
            </div>
            <div className="p-4 rounded-xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#15181E]">
              <div className="text-xs text-slate-500 dark:text-slate-400">{copy.totalChunks}</div>
              <div className="mt-1 text-2xl font-semibold tabular-nums text-slate-900 dark:text-white">
                {stats.totalChunks}
              </div>
            </div>
            <div className="p-4 rounded-xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#15181E]">
              <div className="text-xs text-slate-500 dark:text-slate-400">{copy.totalWords}</div>
              <div className="mt-1 text-2xl font-semibold tabular-nums text-slate-900 dark:text-white">
                {stats.totalWords.toLocaleString()}
              </div>
            </div>
            <div className="p-4 rounded-xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#15181E]">
              <div className="text-xs text-slate-500 dark:text-slate-400">{copy.storageSize}</div>
              <div className="mt-1 text-2xl font-semibold tabular-nums text-slate-900 dark:text-white">
                {formatBytes(stats.totalBytes)}
              </div>
            </div>
          </div>

          {/* Document Import Section */}
          <section className="rounded-xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#15181E] p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                {copy.uploadTitle}
              </h2>

              <div className="flex items-center gap-2">
                <label
                  htmlFor="upload-category-select"
                  className="text-xs text-slate-500 dark:text-slate-400"
                >
                  {copy.selectCategory}:
                </label>
                <select
                  id="upload-category-select"
                  value={uploadCategory}
                  onChange={(e) => setUploadCategory(e.target.value)}
                  className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-white/[0.09] bg-slate-50 dark:bg-[#0E1013] text-xs font-medium text-slate-800 dark:text-slate-200"
                >
                  {KNOWLEDGE_CATEGORIES.map((cat) => (
                    <option key={cat.id} value={cat.id}>
                      {language === 'ar' ? cat.ar : cat.en}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div
              onDragOver={(e) => {
                e.preventDefault();
                setDragOver(true);
              }}
              onDragLeave={() => setDragOver(false)}
              onDrop={handleDrop}
              className={`rounded-xl border border-dashed p-6 text-center transition-colors ${
                dragOver
                  ? 'border-blue-500 bg-blue-500/10'
                  : 'border-slate-300 dark:border-white/[0.14] bg-slate-50/70 dark:bg-[#0E1013]/60'
              }`}
            >
              <input
                ref={fileInputRef}
                type="file"
                multiple
                accept=".pdf,.docx,.txt,.md,.markdown"
                onChange={handleFileInput}
                className="hidden"
              />
              <Upload className="w-6 h-6 mx-auto text-slate-400 mb-2" />
              <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 mb-3">
                {copy.uploadHint}
              </p>
              <button
                type="button"
                disabled={uploading}
                onClick={() => fileInputRef.current?.click()}
                className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white text-xs font-semibold transition-colors"
              >
                {uploading ? 'Indexing...' : copy.uploadTitle}
              </button>
            </div>

            {statusMessage && (
              <p className="text-xs text-emerald-600 dark:text-emerald-400">{statusMessage}</p>
            )}
            {errorMessage && (
              <p role="alert" className="text-xs text-red-600 dark:text-red-400">
                {errorMessage}
              </p>
            )}
          </section>

          {/* Search & Category Filter */}
          <section className="space-y-4">
            <div className="flex flex-col sm:flex-row gap-3">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-slate-400 absolute top-1/2 -translate-y-1/2 start-3.5 pointer-events-none" />
                <input
                  type="search"
                  value={searchQuery}
                  onChange={(e) => {
                    setSearchQuery(e.target.value);
                    if (!e.target.value.trim()) setSearchResults(null);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') void handleSearch();
                  }}
                  placeholder={copy.searchKnowledgePlaceholder}
                  aria-label={copy.searchKnowledgePlaceholder}
                  className="w-full ps-10 pe-3 py-2.5 rounded-lg border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#15181E] text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:border-blue-500"
                />
              </div>

              <select
                value={filterCategory}
                onChange={(e) => setFilterCategory(e.target.value)}
                aria-label="Filter by knowledge category"
                className="px-3 py-2.5 rounded-lg border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#15181E] text-sm text-slate-800 dark:text-slate-200"
              >
                <option value="all">{copy.allCategories}</option>
                {KNOWLEDGE_CATEGORIES.map((cat) => (
                  <option key={cat.id} value={cat.id}>
                    {language === 'ar' ? cat.ar : cat.en}
                    {stats.categoryCounts[cat.id] ? ` (${stats.categoryCounts[cat.id]})` : ''}
                  </option>
                ))}
              </select>

              <button
                type="button"
                onClick={() => void handleSearch()}
                disabled={searching || !searchQuery.trim()}
                className="px-4 py-2.5 rounded-lg bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-xs font-semibold hover:opacity-90 disabled:opacity-40 whitespace-nowrap"
              >
                {searching ? '...' : copy.searchBtn}
              </button>
            </div>

            {/* Live Retrieval Results */}
            {searchResults !== null && (
              <div className="rounded-xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#15181E] p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-semibold text-slate-900 dark:text-white">
                    Retrieved Chunks ({searchResults.length})
                  </h3>
                  <button
                    type="button"
                    onClick={() => setSearchResults(null)}
                    className="text-xs text-slate-500 hover:text-slate-900 dark:hover:text-white"
                  >
                    Clear
                  </button>
                </div>

                {searchResults.length === 0 ? (
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    No matching chunks found in the selected category.
                  </p>
                ) : (
                  <div className="divide-y divide-slate-100 dark:divide-white/[0.06]">
                    {searchResults.map((res) => (
                      <div key={res.chunkId} className="py-3 first:pt-0 last:pb-0 space-y-1">
                        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                          <span className="font-semibold text-slate-900 dark:text-slate-100">
                            {res.documentTitle} · {getCategoryLabel(res.category)}
                          </span>
                          <span className="font-mono tabular-nums text-blue-600 dark:text-blue-400">
                            {(res.score * 100).toFixed(0)}% · {res.matchType}
                          </span>
                        </div>
                        <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                          {res.content}
                        </p>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* Indexed Documents Table */}
            <div className="rounded-xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#15181E] overflow-hidden">
              {documents.length === 0 ? (
                <div className="p-8 text-center text-sm text-slate-500 dark:text-slate-400">
                  {copy.emptyDocs}
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-start border-collapse text-sm">
                    <thead>
                      <tr className="border-b border-slate-200 dark:border-white/[0.08] text-xs text-slate-500 dark:text-slate-400">
                        <th className="py-3 px-4 text-start font-medium">Document</th>
                        <th className="py-3 px-4 text-start font-medium">Category</th>
                        <th className="py-3 px-4 text-end font-medium">Words</th>
                        <th className="py-3 px-4 text-end font-medium">Chunks</th>
                        <th className="py-3 px-4 text-start font-medium">Index</th>
                        <th className="py-3 px-4 text-end font-medium">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-white/[0.06]">
                      {documents.map((doc) => (
                        <tr
                          key={doc.id}
                          className="hover:bg-slate-50/80 dark:hover:bg-white/[0.02] transition-colors"
                        >
                          <td className="py-3 px-4">
                            <div className="flex items-center gap-2.5">
                              <FileText className="w-4 h-4 text-slate-400 shrink-0" />
                              <div className="min-w-0">
                                <div className="font-medium text-slate-900 dark:text-slate-100 truncate max-w-[240px]">
                                  {doc.title}
                                </div>
                                <div className="text-xs text-slate-500 dark:text-slate-400">
                                  {doc.fileType.toUpperCase()} · {formatBytes(doc.sizeBytes)}
                                </div>
                              </div>
                            </div>
                          </td>
                          <td className="py-3 px-4">
                            <select
                              value={doc.category}
                              onChange={(e) => void handleCategoryUpdate(doc.id, e.target.value)}
                              aria-label={`Category for ${doc.title}`}
                              className="px-2 py-1 rounded border border-slate-200 dark:border-white/[0.08] bg-transparent text-xs text-slate-700 dark:text-slate-200"
                            >
                              {KNOWLEDGE_CATEGORIES.map((cat) => (
                                <option
                                  key={cat.id}
                                  value={cat.id}
                                  className="bg-white dark:bg-[#15181E]"
                                >
                                  {language === 'ar' ? cat.ar : cat.en}
                                </option>
                              ))}
                            </select>
                          </td>
                          <td className="py-3 px-4 text-end font-mono tabular-nums text-xs text-slate-600 dark:text-slate-300">
                            {doc.wordCount.toLocaleString()}
                          </td>
                          <td className="py-3 px-4 text-end font-mono tabular-nums text-xs text-slate-600 dark:text-slate-300">
                            {doc.chunkCount}
                          </td>
                          <td className="py-3 px-4 font-mono text-xs text-slate-500 dark:text-slate-400">
                            {doc.embeddingModel}
                          </td>
                          <td className="py-3 px-4 text-end">
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => void openInspector(doc)}
                                aria-label={`Inspect chunks for ${doc.title}`}
                                title={copy.inspectChunks}
                                className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-white/[0.06]"
                              >
                                <Eye className="w-4 h-4" />
                              </button>
                              <button
                                type="button"
                                onClick={() => void handleDelete(doc)}
                                aria-label={`Delete ${doc.title}`}
                                title={copy.delete}
                                className="p-1.5 rounded-lg text-slate-500 hover:text-red-500 hover:bg-red-500/10"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </section>
        </div>
      </div>

      {/* Chunk Inspector Modal */}
      {inspectDoc && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`Chunks for ${inspectDoc.doc.title}`}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
        >
          <div className="w-full max-w-2xl max-h-[80vh] flex flex-col rounded-2xl border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-[#15181E] overflow-hidden">
            <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200 dark:border-white/[0.08]">
              <div>
                <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                  {inspectDoc.doc.title}
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {inspectDoc.chunks.length} indexed chunks
                </p>
              </div>
              <button
                type="button"
                onClick={() => setInspectDoc(null)}
                aria-label="Close chunk inspector"
                className="p-2 rounded-lg text-slate-500 hover:text-slate-900 dark:hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-5 space-y-3">
              {inspectDoc.chunks.map((c) => (
                <div
                  key={c.chunkId}
                  className="p-3.5 rounded-lg border border-slate-200 dark:border-white/[0.07] bg-slate-50 dark:bg-[#0E1013] space-y-1.5"
                >
                  <div className="text-xs font-mono text-slate-500 dark:text-slate-400">
                    Chunk #{c.chunkIndex + 1} · {c.embeddingModel}
                  </div>
                  <p className="text-xs text-slate-700 dark:text-slate-200 whitespace-pre-wrap leading-relaxed">
                    {c.content}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
