import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { Sidebar, type ActiveTab } from './components/Sidebar';
import { ChatView } from './components/ChatView';
import type {
  AIModeId,
  AppSettings,
  ChatMessage,
  Conversation,
  OllamaStatus,
  SourceCitation,
} from './types/salom';

const KnowledgeView = lazy(() =>
  import('./components/KnowledgeView').then((m) => ({ default: m.KnowledgeView }))
);
const ModelsView = lazy(() =>
  import('./components/ModelsView').then((m) => ({ default: m.ModelsView }))
);
const SettingsView = lazy(() =>
  import('./components/SettingsView').then((m) => ({ default: m.SettingsView }))
);

const INITIAL_SETTINGS: AppSettings = {
  ollamaUrl: 'http://localhost:11434',
  selectedModel: 'llama3.2:3b',
  embeddingModel: 'nomic-embed-text',
  temperature: 0.7,
  maxTokens: 2048,
  contextLength: 8192,
  systemPrompt:
    'You are SALOM, a private, knowledgeable local AI assistant running on the user’s computer.',
  language: 'en',
  theme: 'dark',
  memoryEnabled: true,
  ragEnabled: true,
  ragTopK: 5,
  ragMinScore: 0.12,
};

export default function App() {
  const [settings, setSettings] = useState<AppSettings>(INITIAL_SETTINGS);
  const [activeTab, setActiveTab] = useState<ActiveTab>('chat');
  const [sidebarOpenMobile, setSidebarOpenMobile] = useState(false);

  const [ollamaStatus, setOllamaStatus] = useState<OllamaStatus | null>(null);
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [activeConversation, setActiveConversation] = useState<Conversation | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);

  const [activeMode, setActiveMode] = useState<AIModeId>('standard');
  const [selectedModel, setSelectedModel] = useState<string>(INITIAL_SETTINGS.selectedModel);
  const [useRag, setUseRag] = useState<boolean>(true);

  const [isStreaming, setIsStreaming] = useState(false);
  const [streamingContent, setStreamingContent] = useState('');
  const [streamingThinking, setStreamingThinking] = useState('');
  const [streamingSources, setStreamingSources] = useState<SourceCitation[]>([]);
  const [streamError, setStreamError] = useState<{ code: string; message: string } | null>(null);

  const streamAbortRef = useRef<AbortController | null>(null);

  // Sync HTML theme & RTL direction whenever settings change
  useEffect(() => {
    const root = document.documentElement;
    root.classList.toggle('dark', settings.theme === 'dark');
    root.lang = settings.language;
    root.dir = settings.language === 'ar' ? 'rtl' : 'ltr';
  }, [settings.theme, settings.language]);

  const refreshOllamaStatus = useCallback(async (overrideUrl?: string) => {
    try {
      const qs = overrideUrl ? `?url=${encodeURIComponent(overrideUrl)}` : '';
      const resp = await fetch(`/api/ollama/status${qs}`);
      if (resp.ok) {
        const data = (await resp.json()) as OllamaStatus;
        setOllamaStatus(data);
        if (data.connected && data.models.length > 0) {
          setSelectedModel((prev) => {
            const exists = data.models.some((m) => m.name === prev);
            return exists ? prev : data.models[0].name;
          });
        }
      }
    } catch {
      // ignore transient poll failures
    }
  }, []);

  const loadConversations = useCallback(async (q = '') => {
    const qs = q.trim() ? `?q=${encodeURIComponent(q.trim())}` : '';
    const resp = await fetch(`/api/conversations${qs}`);
    if (resp.ok) {
      setConversations(await resp.json());
    }
  }, []);

  const loadConversationDetail = useCallback(async (id: string, preserveError = false) => {
    const resp = await fetch(`/api/conversations/${id}`);
    if (resp.ok) {
      const data = (await resp.json()) as {
        conversation: Conversation;
        messages: ChatMessage[];
      };
      setActiveConversation(data.conversation);
      setMessages(data.messages);
      setActiveMode(data.conversation.mode);
      setSelectedModel(data.conversation.model);
      if (!preserveError) {
        setStreamError(null);
      }
    }
  }, []);

  // Initial Hydration
  useEffect(() => {
    const boot = async () => {
      try {
        const settingsRes = await fetch('/api/settings');
        if (settingsRes.ok) {
          const loaded = (await settingsRes.json()) as AppSettings;
          setSettings(loaded);
          setSelectedModel(loaded.selectedModel);
          setUseRag(loaded.ragEnabled);
        }
      } catch {
        // fallback to defaults
      }
      await Promise.all([loadConversations(), refreshOllamaStatus()]);
    };
    void boot();
  }, [loadConversations, refreshOllamaStatus]);

  // Search conversations live
  useEffect(() => {
    const timer = setTimeout(() => {
      void loadConversations(searchQuery);
    }, 150);
    return () => clearTimeout(timer);
  }, [searchQuery, loadConversations]);

  // Periodic Ollama health check every 25s
  useEffect(() => {
    const id = setInterval(() => {
      void refreshOllamaStatus();
    }, 25000);
    return () => clearInterval(id);
  }, [refreshOllamaStatus]);

  const handleUpdateSettings = async (patch: Partial<AppSettings>) => {
    const resp = await fetch('/api/settings', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(patch),
    });
    if (resp.ok) {
      const next = (await resp.json()) as AppSettings;
      setSettings(next);
      if (patch.selectedModel) setSelectedModel(next.selectedModel);
      if (typeof patch.ragEnabled === 'boolean') setUseRag(next.ragEnabled);
    }
  };

  const handleNewChat = () => {
    streamAbortRef.current?.abort();
    setIsStreaming(false);
    setActiveConversation(null);
    setMessages([]);
    setStreamingContent('');
    setStreamingThinking('');
    setStreamingSources([]);
    setStreamError(null);
  };

  const handleDeleteConversation = async (id: string) => {
    const resp = await fetch(`/api/conversations/${id}`, { method: 'DELETE' });
    if (resp.ok) {
      if (activeConversation?.id === id) {
        handleNewChat();
      }
      await loadConversations(searchQuery);
    }
  };

  const handleClearConversations = async () => {
    const resp = await fetch('/api/conversations', { method: 'DELETE' });
    if (resp.ok) {
      handleNewChat();
      await loadConversations();
    }
  };

  const runChatStream = async (payload: {
    prompt: string;
    attachment?: { filename: string; text: string } | null;
    editMessageId?: string;
    regenerateFromMessageId?: string;
    conversationId?: string | null;
  }) => {
    if (isStreaming) return;
    setStreamError(null);
    setIsStreaming(true);
    setStreamingContent('');
    setStreamingThinking('');
    setStreamingSources([]);

    const controller = new AbortController();
    streamAbortRef.current = controller;

    // Optimistically reflect user message on new turns
    if (!payload.regenerateFromMessageId && !payload.editMessageId) {
      const optimisticUser: ChatMessage = {
        id: `temp-user-${Date.now()}`,
        conversationId: payload.conversationId || 'pending',
        role: 'user',
        content: payload.attachment
          ? `${payload.prompt}\n\n[Attached Document: ${payload.attachment.filename}]`
          : payload.prompt,
        mode: activeMode,
        createdAt: new Date().toISOString(),
      };
      setMessages((prev) => [...prev, optimisticUser]);
    }

    let resolvedConvId = payload.conversationId || activeConversation?.id || null;

    try {
      const resp = await fetch('/api/chat/stream', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          conversationId: resolvedConvId,
          prompt: payload.prompt,
          mode: activeMode,
          model: selectedModel,
          useRag,
          attachmentText: payload.attachment?.text,
          attachmentName: payload.attachment?.filename,
          editMessageId: payload.editMessageId,
          regenerateFromMessageId: payload.regenerateFromMessageId,
        }),
      });

      if (!resp.ok || !resp.body) {
        const errData = await resp.json().catch(() => ({}));
        setStreamError({
          code: 'REQUEST_ERROR',
          message: errData.error || 'Failed to connect to SALOM backend.',
        });
        setIsStreaming(false);
        return;
      }

      const reader = resp.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';

      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const rawEvents = buffer.split('\n\n');
        buffer = rawEvents.pop() ?? '';

        for (const block of rawEvents) {
          const lines = block.split('\n');
          const eventLine = lines.find((l) => l.startsWith('event:'));
          const dataLine = lines.find((l) => l.startsWith('data:'));
          if (!eventLine || !dataLine) continue;
          const evType = eventLine.replace('event:', '').trim();
          const data = JSON.parse(dataLine.replace('data:', '').trim());

          if (evType === 'meta') {
            if (data.conversationId) resolvedConvId = data.conversationId;
            if (Array.isArray(data.sources)) setStreamingSources(data.sources);
          } else if (evType === 'token') {
            if (data.thinking) setStreamingThinking((prev) => prev + data.thinking);
            if (data.content) setStreamingContent((prev) => prev + data.content);
          } else if (evType === 'error') {
            setStreamError({
              code: data.code || 'OLLAMA_ERROR',
              message: data.error || 'Local model error.',
            });
          } else if (evType === 'done') {
            if (data.conversationId) resolvedConvId = data.conversationId;
          }
        }
      }
    } catch (err) {
      if ((err as Error).name !== 'AbortError') {
        setStreamError({
          code: 'STREAM_ERROR',
          message: err instanceof Error ? err.message : 'Streaming connection interrupted.',
        });
      }
    } finally {
      setIsStreaming(false);
      setStreamingContent('');
      setStreamingThinking('');
      setStreamingSources([]);
      streamAbortRef.current = null;
      if (resolvedConvId) {
        await Promise.all([
          loadConversationDetail(resolvedConvId, true),
          loadConversations(searchQuery),
        ]);
      }
    }
  };

  const handleStopGeneration = () => {
    streamAbortRef.current?.abort();
  };

  const handleRegenerate = (assistantMsgId: string) => {
    if (!activeConversation) return;
    const idx = messages.findIndex((m) => m.id === assistantMsgId);
    const precedingUser = idx > 0 ? [...messages.slice(0, idx)].reverse().find((m) => m.role === 'user') : null;
    if (!precedingUser) return;
    setMessages((prev) => prev.slice(0, idx));
    void runChatStream({
      prompt: precedingUser.content,
      conversationId: activeConversation.id,
      regenerateFromMessageId: assistantMsgId,
    });
  };

  const handleEditMessage = (userMsgId: string, newContent: string) => {
    if (!activeConversation) return;
    const idx = messages.findIndex((m) => m.id === userMsgId);
    if (idx >= 0) {
      setMessages((prev) =>
        prev.slice(0, idx + 1).map((m) => (m.id === userMsgId ? { ...m, content: newContent } : m))
      );
    }
    void runChatStream({
      prompt: newContent,
      conversationId: activeConversation.id,
      editMessageId: userMsgId,
    });
  };

  return (
    <div className="flex h-screen w-full overflow-hidden bg-[#F8F9FB] dark:bg-[#0E1013] text-slate-900 dark:text-slate-100">
      <Sidebar
        language={settings.language}
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        conversations={conversations}
        activeConversationId={activeConversation?.id ?? null}
        onSelectConversation={(id) => void loadConversationDetail(id)}
        onNewChat={handleNewChat}
        onDeleteConversation={(id) => void handleDeleteConversation(id)}
        searchQuery={searchQuery}
        onSearchChange={setSearchQuery}
        ollamaStatus={ollamaStatus}
        isOpenMobile={sidebarOpenMobile}
        onCloseMobile={() => setSidebarOpenMobile(false)}
      />

      <main className="flex-1 flex flex-col min-w-0 h-full">
        {activeTab === 'chat' && (
          <ChatView
            language={settings.language}
            settings={settings}
            ollamaStatus={ollamaStatus}
            conversation={activeConversation}
            messages={messages}
            activeMode={activeMode}
            onModeChange={setActiveMode}
            selectedModel={selectedModel}
            onModelChange={(model) => {
              setSelectedModel(model);
              void handleUpdateSettings({ selectedModel: model });
            }}
            useRag={useRag}
            onToggleRag={() => {
              const next = !useRag;
              setUseRag(next);
              void handleUpdateSettings({ ragEnabled: next });
            }}
            isStreaming={isStreaming}
            streamingContent={streamingContent}
            streamingThinking={streamingThinking}
            streamingSources={streamingSources}
            streamError={streamError}
            onSendPrompt={(prompt, attachment) =>
              void runChatStream({
                prompt,
                attachment,
                conversationId: activeConversation?.id ?? null,
              })
            }
            onStopGeneration={handleStopGeneration}
            onRegenerate={handleRegenerate}
            onEditMessage={handleEditMessage}
            onOpenModels={() => setActiveTab('models')}
            onOpenSidebar={() => setSidebarOpenMobile(true)}
          />
        )}

        {activeTab !== 'chat' && (
          <Suspense
            fallback={
              <div className="flex-1 flex items-center justify-center text-sm text-slate-500">
                Loading workspace...
              </div>
            }
          >
            {activeTab === 'knowledge' && (
              <KnowledgeView
                language={settings.language}
                onOpenSidebar={() => setSidebarOpenMobile(true)}
              />
            )}

            {activeTab === 'models' && (
              <ModelsView
                language={settings.language}
                settings={settings}
                ollamaStatus={ollamaStatus}
                onRefreshStatus={refreshOllamaStatus}
                onUpdateSettings={handleUpdateSettings}
                onOpenSidebar={() => setSidebarOpenMobile(true)}
              />
            )}

            {activeTab === 'settings' && (
              <SettingsView
                language={settings.language}
                settings={settings}
                onUpdateSettings={handleUpdateSettings}
                onClearConversations={handleClearConversations}
                onOpenSidebar={() => setSidebarOpenMobile(true)}
              />
            )}
          </Suspense>
        )}
      </main>
    </div>
  );
}
