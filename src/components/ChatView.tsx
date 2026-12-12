import { useEffect, useRef, useState, type ChangeEvent, type KeyboardEvent } from 'react';
import {
  AlertTriangle,
  ArrowUp,
  BookOpen,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Download,
  Edit3,
  FileText,
  Menu,
  Paperclip,
  RefreshCw,
  Square,
  X,
} from 'lucide-react';
import { SalomLogo } from './SalomLogo';
import { MarkdownRenderer } from './MarkdownRenderer';
import { t } from '../i18n/translations';
import {
  AI_MODES,
  type AIModeId,
  type AppSettings,
  type ChatMessage,
  type Conversation,
  type Language,
  type OllamaStatus,
  type SourceCitation,
} from '../types/salom';

interface ChatViewProps {
  language: Language;
  settings: AppSettings;
  ollamaStatus: OllamaStatus | null;
  conversation: Conversation | null;
  messages: ChatMessage[];
  activeMode: AIModeId;
  onModeChange: (mode: AIModeId) => void;
  selectedModel: string;
  onModelChange: (model: string) => void;
  useRag: boolean;
  onToggleRag: () => void;
  isStreaming: boolean;
  streamingContent: string;
  streamingThinking: string;
  streamingSources: SourceCitation[];
  streamError: { code: string; message: string } | null;
  onSendPrompt: (
    prompt: string,
    attachment?: { filename: string; text: string } | null
  ) => void;
  onStopGeneration: () => void;
  onRegenerate: (assistantMsgId: string) => void;
  onEditMessage: (userMsgId: string, newContent: string) => void;
  onOpenModels: () => void;
  onOpenSidebar: () => void;
}

export function ChatView({
  language,
  settings,
  ollamaStatus,
  conversation,
  messages,
  activeMode,
  onModeChange,
  selectedModel,
  onModelChange,
  useRag,
  onToggleRag,
  isStreaming,
  streamingContent,
  streamingThinking,
  streamingSources,
  streamError,
  onSendPrompt,
  onStopGeneration,
  onRegenerate,
  onEditMessage,
  onOpenModels,
  onOpenSidebar,
}: ChatViewProps) {
  const copy = t(language);
  const [input, setInput] = useState('');
  const [attachment, setAttachment] = useState<{
    filename: string;
    wordCount: number;
    text: string;
  } | null>(null);
  const [attaching, setAttaching] = useState(false);
  const [attachError, setAttachError] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState('');
  const [expandedThinking, setExpandedThinking] = useState<Record<string, boolean>>({});
  const [expandedSources, setExpandedSources] = useState<Record<string, boolean>>({});

  const fileInputRef = useRef<HTMLInputElement>(null);
  const scrollBottomRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    scrollBottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length, streamingContent, streamingThinking]);

  const handleTextareaInput = (val: string) => {
    setInput(val);
    if (textareaRef.current) {
      textareaRef.current.style.height = 'auto';
      textareaRef.current.style.height = `${Math.min(textareaRef.current.scrollHeight, 200)}px`;
    }
  };

  const submitPrompt = () => {
    const trimmed = input.trim();
    if (!trimmed || isStreaming) return;
    onSendPrompt(
      trimmed,
      attachment ? { filename: attachment.filename, text: attachment.text } : null
    );
    setInput('');
    setAttachment(null);
    if (textareaRef.current) {
      textareaRef.current.style.height = 'auto';
    }
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      submitPrompt();
    }
  };

  const handleAttachFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setAttaching(true);
    setAttachError(null);
    try {
      const formData = new FormData();
      formData.append('file', file);
      const resp = await fetch('/api/knowledge/extract-inline', {
        method: 'POST',
        body: formData,
      });
      const data = await resp.json();
      if (!resp.ok) {
        setAttachError(data.error || 'Failed to read attachment.');
      } else {
        setAttachment({
          filename: data.filename,
          wordCount: data.wordCount,
          text: data.text,
        });
      }
    } catch {
      setAttachError('Network error while reading document.');
    } finally {
      setAttaching(false);
    }
  };

  const copyText = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      setTimeout(() => setCopiedId(null), 1600);
    } catch {
      // ignore clipboard errors
    }
  };

  const exportConversation = (format: 'md' | 'json') => {
    if (!conversation || messages.length === 0) return;
    let content = '';
    let mime = 'text/plain;charset=utf-8';
    const slug = conversation.title.toLowerCase().replace(/[^a-z0-9]+/gi, '-').slice(0, 40) || 'chat';

    if (format === 'json') {
      content = JSON.stringify({ conversation, messages }, null, 2);
      mime = 'application/json;charset=utf-8';
    } else {
      content = [
        `# ${conversation.title}`,
        `Model: ${conversation.model} · Mode: ${conversation.mode}`,
        '',
        ...messages.map(
          (m) => `## ${m.role === 'user' ? 'User' : 'SALOM'}\n\n${m.content}\n`
        ),
      ].join('\n');
      mime = 'text/markdown;charset=utf-8';
    }

    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `salom-${slug}.${format}`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const availableModels = ollamaStatus?.models ?? [];
  const modelOptions = availableModels.length > 0
    ? availableModels.map((m) => m.name)
    : [selectedModel || settings.selectedModel];

  const activeModeObj = AI_MODES.find((m) => m.id === activeMode) ?? AI_MODES[0];
  const isWelcome = messages.length === 0 && !isStreaming;

  return (
    <div className="flex-1 flex flex-col min-w-0 h-full">
      {/* Top Bar Contract: Mobile menu + Context Title — Export Action */}
      <header className="h-16 shrink-0 flex items-center justify-between gap-6 px-4 sm:px-6 border-b border-slate-200 dark:border-white/[0.07] bg-white/80 dark:bg-[#0E1013]/85 backdrop-blur-sm">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={onOpenSidebar}
            className="lg:hidden p-2 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/5 min-w-[40px] min-h-[40px] flex items-center justify-center"
            aria-label="Open navigation sidebar"
          >
            <Menu className="w-5 h-5" />
          </button>
          <h1 className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
            {conversation ? conversation.title : copy.navChat}
          </h1>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {messages.length > 0 && (
            <>
              <button
                type="button"
                onClick={() => exportConversation('md')}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-white/[0.09] text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/[0.06] transition-colors whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5" />
                <span>{copy.exportMd}</span>
              </button>
              <button
                type="button"
                onClick={() => exportConversation('json')}
                className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-white/[0.09] text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/[0.06] transition-colors whitespace-nowrap"
              >
                <span>{copy.exportJson}</span>
              </button>
            </>
          )}
        </div>
      </header>

      {/* Main Scroll Viewport */}
      <div className="flex-1 overflow-y-auto">
        {isWelcome ? (
          <div className="max-w-3xl mx-auto px-4 sm:px-6 pt-6 sm:pt-12 pb-6 flex flex-col items-center text-center">
            <SalomLogo size={44} className="mb-4 sm:mb-5" />
            <h2 className="text-2xl sm:text-4xl font-bold tracking-tight text-slate-900 dark:text-white text-balance">
              {copy.welcomeTitle}
            </h2>
            <p className="mt-2 text-sm sm:text-base text-slate-600 dark:text-slate-300 max-w-xl">
              {copy.welcomeSubtitle}
            </p>
            <p className="mt-1.5 text-xs font-medium tracking-wider text-slate-400 dark:text-slate-500">
              {copy.tagline}
            </p>

            {/* Ollama Offline Notice on Welcome Screen (honest, actionable, non-blocking) */}
            {ollamaStatus && !ollamaStatus.connected && (
              <div className="mt-6 w-full max-w-2xl rounded-xl border border-amber-500/30 bg-amber-500/[0.06] p-4 text-start flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="space-y-1">
                  <div className="flex items-center gap-2 text-sm font-semibold text-amber-700 dark:text-amber-300">
                    <AlertTriangle className="w-4 h-4 shrink-0" />
                    <span>{copy.ollamaUnavailableTitle}</span>
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                    {copy.ollamaUnavailableBody}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={onOpenModels}
                  className="px-4 py-2 rounded-lg bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-xs font-semibold hover:opacity-90 transition-opacity whitespace-nowrap shrink-0"
                >
                  {copy.openModelsView}
                </button>
              </div>
            )}

            {/* Suggested Example Prompts */}
            <div className="mt-10 w-full max-w-2xl text-start">
              <div className="text-xs font-medium text-slate-500 dark:text-slate-400 mb-3">
                {copy.suggestedHeading}
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {copy.suggestedPrompts.map((promptText) => (
                  <button
                    key={promptText}
                    type="button"
                    onClick={() => handleTextareaInput(promptText)}
                    className="text-start px-4 py-3 rounded-xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#15181E] hover:border-blue-500/50 dark:hover:border-blue-400/40 hover:bg-slate-50 dark:hover:bg-[#191D24] text-sm text-slate-700 dark:text-slate-200 transition-colors"
                  >
                    {promptText}
                  </button>
                ))}
              </div>
            </div>
          </div>
        ) : (
          <div className="max-w-3xl mx-auto px-4 sm:px-6 py-6 space-y-6">
            {messages.map((msg) => {
              const isUser = msg.role === 'user';
              const isEditing = editingId === msg.id;

              if (isUser) {
                return (
                  <div key={msg.id} className="flex justify-end">
                    <div className="max-w-[85%] rounded-2xl px-4 py-3 bg-slate-100 dark:bg-[#1B1F27] border border-slate-200 dark:border-white/[0.07] text-slate-900 dark:text-slate-100">
                      {isEditing ? (
                        <div className="space-y-2.5 min-w-[260px]">
                          <textarea
                            value={editDraft}
                            onChange={(e) => setEditDraft(e.target.value)}
                            rows={3}
                            aria-label="Edit message"
                            className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0E1013] p-2.5 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:border-blue-500"
                          />
                          <div className="flex items-center justify-end gap-2">
                            <button
                              type="button"
                              onClick={() => setEditingId(null)}
                              className="px-3 py-1.5 rounded-lg text-xs text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-white/10"
                            >
                              {copy.cancel}
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                if (editDraft.trim()) {
                                  onEditMessage(msg.id, editDraft.trim());
                                }
                                setEditingId(null);
                              }}
                              className="px-3 py-1.5 rounded-lg text-xs font-medium bg-blue-600 text-white hover:bg-blue-500"
                            >
                              {copy.saveAndSend}
                            </button>
                          </div>
                        </div>
                      ) : (
                        <div>
                          <div className="text-[15px] whitespace-pre-wrap leading-relaxed">
                            {msg.content}
                          </div>
                          <div className="mt-2 flex items-center justify-end gap-2">
                            <button
                              type="button"
                              onClick={() => {
                                setEditingId(msg.id);
                                setEditDraft(msg.content);
                              }}
                              aria-label="Edit this prompt"
                              className="inline-flex items-center gap-1 text-xs text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white transition-colors"
                            >
                              <Edit3 className="w-3 h-3" />
                              <span>{copy.edit}</span>
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                );
              }

              const showThinking = expandedThinking[msg.id] ?? false;
              const showSources = expandedSources[msg.id] ?? false;
              const provenanceText =
                msg.responseSource === 'local_rag_and_model'
                  ? copy.provenanceRag
                  : msg.responseSource === 'attachment_and_model'
                  ? copy.provenanceAttachment
                  : copy.provenanceModel;

              return (
                <article key={msg.id} className="space-y-2.5">
                  {/* Unboxed Metadata Line (Zero-Pill Rule) */}
                  <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                    <span className="font-semibold text-slate-900 dark:text-slate-100">SALOM</span>
                    <span aria-hidden="true">·</span>
                    <span>{provenanceText}</span>
                    {msg.model && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono">{msg.model}</span>
                      </>
                    )}
                  </div>

                  {/* Reasoning Trace Disclosure */}
                  {msg.thinking && (
                    <div className="rounded-lg border border-slate-200 dark:border-white/[0.08] bg-slate-50 dark:bg-[#14171D]">
                      <button
                        type="button"
                        aria-expanded={showThinking}
                        onClick={() =>
                          setExpandedThinking((prev) => ({
                            ...prev,
                            [msg.id]: !showThinking,
                          }))
                        }
                        className="w-full flex items-center justify-between px-3.5 py-2 text-xs font-medium text-slate-600 dark:text-slate-300"
                      >
                        <span>{copy.thinkingLabel}</span>
                        {showThinking ? (
                          <ChevronUp className="w-4 h-4" />
                        ) : (
                          <ChevronDown className="w-4 h-4" />
                        )}
                      </button>
                      {showThinking && (
                        <div className="px-3.5 pb-3 pt-1 text-xs text-slate-600 dark:text-slate-300 whitespace-pre-wrap leading-relaxed border-t border-slate-200 dark:border-white/[0.06]">
                          {msg.thinking}
                        </div>
                      )}
                    </div>
                  )}

                  {/* Assistant Markdown Response */}
                  <MarkdownRenderer content={msg.content} />

                  {/* Retrieved Local Sources */}
                  {msg.sources && msg.sources.length > 0 && (
                    <div className="pt-1">
                      <button
                        type="button"
                        aria-expanded={showSources}
                        onClick={() =>
                          setExpandedSources((prev) => ({
                            ...prev,
                            [msg.id]: !showSources,
                          }))
                        }
                        className="inline-flex items-center gap-1.5 text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline"
                      >
                        <BookOpen className="w-3.5 h-3.5" />
                        <span>
                          {copy.sourcesLabel} ({msg.sources.length})
                        </span>
                        {showSources ? (
                          <ChevronUp className="w-3.5 h-3.5" />
                        ) : (
                          <ChevronDown className="w-3.5 h-3.5" />
                        )}
                      </button>

                      {showSources && (
                        <div className="mt-2 space-y-2">
                          {msg.sources.map((src, idx) => (
                            <div
                              key={`${src.documentId}-${src.chunkIndex}-${idx}`}
                              className="p-3 rounded-lg border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#14171D] text-xs space-y-1"
                            >
                              <div className="flex items-center justify-between gap-2 text-slate-700 dark:text-slate-200 font-medium">
                                <span className="truncate">{src.documentTitle}</span>
                                <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400 shrink-0">
                                  {(src.score * 100).toFixed(0)}% · {src.matchType}
                                </span>
                              </div>
                              <p className="text-slate-600 dark:text-slate-400 leading-relaxed">
                                {src.excerpt}
                              </p>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}

                  {/* Message Actions */}
                  <div className="flex items-center gap-3 pt-1">
                    <button
                      type="button"
                      onClick={() => copyText(msg.id, msg.content)}
                      className="inline-flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white transition-colors"
                    >
                      {copiedId === msg.id ? (
                        <Check className="w-3.5 h-3.5 text-emerald-500" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" />
                      )}
                      <span>{copiedId === msg.id ? copy.copied : copy.copy}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => onRegenerate(msg.id)}
                      disabled={isStreaming}
                      className="inline-flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white transition-colors disabled:opacity-40"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                      <span>{copy.regenerate}</span>
                    </button>
                  </div>
                </article>
              );
            })}

            {/* Live Streaming Bubble */}
            {isStreaming && (
              <article className="space-y-2.5">
                <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                  <span className="font-semibold text-slate-900 dark:text-slate-100">SALOM</span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono">{selectedModel}</span>
                  {streamingSources.length > 0 && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span>
                        {streamingSources.length} {copy.sourcesLabel}
                      </span>
                    </>
                  )}
                </div>
                {streamingThinking && (
                  <div className="p-3 rounded-lg border border-slate-200 dark:border-white/[0.08] bg-slate-50 dark:bg-[#14171D] text-xs text-slate-600 dark:text-slate-300 whitespace-pre-wrap">
                    {streamingThinking}
                  </div>
                )}
                {streamingContent ? (
                  <MarkdownRenderer content={streamingContent} />
                ) : (
                  <div className="text-sm text-slate-500 dark:text-slate-400">...</div>
                )}
              </article>
            )}

            {/* Real Ollama Error Notice */}
            {streamError && (
              <div
                role="alert"
                className="rounded-xl border border-red-500/30 bg-red-500/[0.06] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="space-y-1">
                  <div className="flex items-center gap-2 text-sm font-semibold text-red-600 dark:text-red-400">
                    <AlertTriangle className="w-4 h-4 shrink-0" />
                    <span>
                      {streamError.code === 'OLLAMA_UNAVAILABLE'
                        ? copy.ollamaUnavailableTitle
                        : 'Local Inference Error'}
                    </span>
                  </div>
                  <p className="text-xs text-slate-700 dark:text-slate-300">
                    {streamError.message}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={onOpenModels}
                  className="px-4 py-2 rounded-lg bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-xs font-semibold hover:opacity-90 whitespace-nowrap shrink-0"
                >
                  {copy.openModelsView}
                </button>
              </div>
            )}

            <div ref={scrollBottomRef} />
          </div>
        )}
      </div>

      {/* Intelligent Prompt Composer */}
      <div className="shrink-0 px-4 sm:px-6 pb-4 pt-2 bg-gradient-to-t from-[#F8F9FB] via-[#F8F9FB] to-transparent dark:from-[#0E1013] dark:via-[#0E1013]">
        <div className="max-w-3xl mx-auto">
          {/* Attachment Preview */}
          {attachment && (
            <div className="mb-2 inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-white/[0.09] bg-white dark:bg-[#15181E] text-xs text-slate-700 dark:text-slate-200">
              <FileText className="w-3.5 h-3.5 text-blue-500" />
              <span className="font-medium truncate max-w-[220px]">{attachment.filename}</span>
              <span className="text-slate-400 tabular-nums">· {attachment.wordCount} words</span>
              <button
                type="button"
                onClick={() => setAttachment(null)}
                aria-label="Remove attached document"
                className="p-0.5 text-slate-400 hover:text-slate-900 dark:hover:text-white"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {attachError && (
            <p className="mb-2 text-xs text-red-500">{attachError}</p>
          )}

          <div className="rounded-2xl border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-[#15181E] p-3 shadow-sm focus-within:border-blue-500/60 transition-colors">
            <textarea
              ref={textareaRef}
              rows={2}
              value={input}
              onChange={(e) => handleTextareaInput(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder={copy.inputPlaceholder}
              aria-label="Message prompt"
              className="w-full resize-none bg-transparent text-[15px] text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none max-h-[200px] leading-relaxed"
            />

            {/* Composer Toolbar */}
            <div className="mt-2.5 pt-2.5 border-t border-slate-100 dark:border-white/[0.06] flex items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1.5 sm:gap-2 min-w-0">
                {/* Attachment Button */}
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".pdf,.docx,.txt,.md,.markdown"
                  onChange={handleAttachFile}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={attaching}
                  title={copy.attachDoc}
                  aria-label={copy.attachDoc}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/[0.06] transition-colors whitespace-nowrap shrink-0"
                >
                  <Paperclip className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">
                    {attaching ? '...' : copy.attachDoc}
                  </span>
                </button>

                {/* Mode Selector */}
                <label className="sr-only" htmlFor="salom-mode-select">
                  AI Mode
                </label>
                <select
                  id="salom-mode-select"
                  value={activeMode}
                  onChange={(e) => onModeChange(e.target.value as AIModeId)}
                  title={language === 'ar' ? activeModeObj.descriptionAr : activeModeObj.descriptionEn}
                  className="px-2 py-1.5 rounded-lg border border-slate-200 dark:border-white/[0.08] bg-slate-50 dark:bg-[#0E1013] text-xs font-medium text-slate-700 dark:text-slate-200 focus:outline-none focus:border-blue-500 max-w-[130px] sm:max-w-none"
                >
                  {AI_MODES.map((m) => (
                    <option key={m.id} value={m.id}>
                      {language === 'ar' ? m.ar : m.en}
                    </option>
                  ))}
                </select>

                {/* Model Selector */}
                <label className="sr-only" htmlFor="salom-model-select">
                  Local Model
                </label>
                <select
                  id="salom-model-select"
                  value={selectedModel}
                  onChange={(e) => onModelChange(e.target.value)}
                  className="px-2 py-1.5 rounded-lg border border-slate-200 dark:border-white/[0.08] bg-slate-50 dark:bg-[#0E1013] text-xs font-mono text-slate-700 dark:text-slate-200 focus:outline-none focus:border-blue-500 max-w-[115px] sm:max-w-[170px]"
                >
                  {modelOptions.map((name) => (
                    <option key={name} value={name}>
                      {name}
                    </option>
                  ))}
                </select>

                {/* Local RAG Toggle */}
                <button
                  type="button"
                  onClick={onToggleRag}
                  aria-pressed={useRag}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                    useRag
                      ? 'bg-blue-600/12 text-blue-600 dark:text-blue-400 border border-blue-500/30'
                      : 'text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-white/[0.06] border border-transparent'
                  }`}
                >
                  <BookOpen className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">{useRag ? copy.ragToggleOn : copy.ragToggleOff}</span>
                  <span className="sm:hidden">{useRag ? 'RAG' : 'RAG Off'}</span>
                </button>
              </div>

              {/* Send or Stop Button */}
              {isStreaming ? (
                <button
                  type="button"
                  onClick={onStopGeneration}
                  className="inline-flex items-center gap-1.5 px-3.5 sm:px-4 py-2 rounded-xl bg-red-600 hover:bg-red-500 text-white text-xs font-semibold transition-colors whitespace-nowrap shrink-0"
                >
                  <Square className="w-3.5 h-3.5 fill-current" />
                  <span>{copy.stop}</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={submitPrompt}
                  disabled={!input.trim()}
                  aria-label={copy.send}
                  className="inline-flex items-center gap-1.5 px-3.5 sm:px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 disabled:opacity-40 disabled:hover:bg-blue-600 text-white text-xs font-semibold transition-colors whitespace-nowrap shrink-0"
                >
                  <ArrowUp className="w-4 h-4" />
                  <span>{copy.send}</span>
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
