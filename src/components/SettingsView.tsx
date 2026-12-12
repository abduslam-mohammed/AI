import { useEffect, useState } from 'react';
import {
  Check,
  Download,
  Menu,
  Moon,
  Plus,
  Sun,
  Trash2,
} from 'lucide-react';
import { t } from '../i18n/translations';
import type {
  AppSettings,
  Language,
  MemoryItem,
  Theme,
} from '../types/salom';

interface SettingsViewProps {
  language: Language;
  settings: AppSettings;
  onUpdateSettings: (patch: Partial<AppSettings>) => Promise<void>;
  onClearConversations: () => Promise<void>;
  onOpenSidebar: () => void;
}

export function SettingsView({
  language,
  settings,
  onUpdateSettings,
  onClearConversations,
  onOpenSidebar,
}: SettingsViewProps) {
  const copy = t(language);
  const [draft, setDraft] = useState<AppSettings>(settings);
  const [savedNotice, setSavedNotice] = useState(false);
  const [memories, setMemories] = useState<MemoryItem[]>([]);
  const [newMemory, setNewMemory] = useState('');
  const [memoryCategory, setMemoryCategory] = useState('preference');
  const [confirmClear, setConfirmClear] = useState(false);

  useEffect(() => {
    setDraft(settings);
  }, [settings]);

  const loadMemories = async () => {
    const resp = await fetch('/api/memories');
    if (resp.ok) {
      setMemories(await resp.json());
    }
  };

  useEffect(() => {
    void loadMemories();
  }, []);

  const handleSave = async () => {
    await onUpdateSettings(draft);
    setSavedNotice(true);
    setTimeout(() => setSavedNotice(false), 2000);
  };

  const handleThemeSwitch = async (theme: Theme) => {
    setDraft((prev) => ({ ...prev, theme }));
    await onUpdateSettings({ theme });
  };

  const handleLanguageSwitch = async (lang: Language) => {
    setDraft((prev) => ({ ...prev, language: lang }));
    await onUpdateSettings({ language: lang });
  };

  const handleAddMemory = async () => {
    const trimmed = newMemory.trim();
    if (!trimmed) return;
    const resp = await fetch('/api/memories', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ content: trimmed, category: memoryCategory }),
    });
    if (resp.ok) {
      setNewMemory('');
      await loadMemories();
    }
  };

  const handleToggleMemory = async (item: MemoryItem) => {
    const resp = await fetch(`/api/memories/${item.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ enabled: !item.enabled }),
    });
    if (resp.ok) {
      await loadMemories();
    }
  };

  const handleDeleteMemory = async (id: string) => {
    const resp = await fetch(`/api/memories/${id}`, { method: 'DELETE' });
    if (resp.ok) {
      await loadMemories();
    }
  };

  const handleExportAll = async () => {
    const resp = await fetch('/api/export');
    if (!resp.ok) return;
    const data = await resp.json();
    const blob = new Blob([JSON.stringify(data, null, 2)], {
      type: 'application/json;charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `salom-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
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
          <h1 className="text-base font-semibold text-slate-900 dark:text-slate-100 truncate">
            {copy.settingsTitle}
          </h1>
        </div>

        <button
          type="button"
          onClick={() => void handleSave()}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold transition-colors whitespace-nowrap"
        >
          {savedNotice ? <Check className="w-3.5 h-3.5" /> : null}
          <span>{savedNotice ? copy.settingsSaved : copy.saveSettingsBtn}</span>
        </button>
      </header>

      <div className="flex-1 overflow-y-auto px-4 sm:px-6 py-6">
        <div className="max-w-3xl mx-auto space-y-6">
          <p className="text-sm text-slate-600 dark:text-slate-300">{copy.settingsSubtitle}</p>

          {/* 1. Appearance & Language */}
          <section className="rounded-xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#15181E] p-5 space-y-5">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
              {copy.appearanceSection}
            </h2>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-2">
                <div className="text-xs font-medium text-slate-600 dark:text-slate-300">
                  {copy.themeLabel}
                </div>
                <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-[#0E1013] border border-slate-200 dark:border-white/[0.07]">
                  <button
                    type="button"
                    onClick={() => void handleThemeSwitch('dark')}
                    aria-pressed={draft.theme === 'dark'}
                    className={`flex-1 inline-flex items-center justify-center gap-2 px-3 py-2 rounded-md text-xs font-medium transition-colors ${
                      draft.theme === 'dark'
                        ? 'bg-white dark:bg-[#1E232D] text-slate-900 dark:text-white shadow-sm'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    <Moon className="w-3.5 h-3.5" />
                    <span>{copy.darkMode}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleThemeSwitch('light')}
                    aria-pressed={draft.theme === 'light'}
                    className={`flex-1 inline-flex items-center justify-center gap-2 px-3 py-2 rounded-md text-xs font-medium transition-colors ${
                      draft.theme === 'light'
                        ? 'bg-white dark:bg-[#1E232D] text-slate-900 dark:text-white shadow-sm'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    <Sun className="w-3.5 h-3.5" />
                    <span>{copy.lightMode}</span>
                  </button>
                </div>
              </div>

              <div className="space-y-2">
                <div className="text-xs font-medium text-slate-600 dark:text-slate-300">
                  {copy.languageLabel}
                </div>
                <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-[#0E1013] border border-slate-200 dark:border-white/[0.07]">
                  <button
                    type="button"
                    onClick={() => void handleLanguageSwitch('en')}
                    aria-pressed={draft.language === 'en'}
                    className={`flex-1 px-3 py-2 rounded-md text-xs font-medium transition-colors ${
                      draft.language === 'en'
                        ? 'bg-white dark:bg-[#1E232D] text-slate-900 dark:text-white shadow-sm'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    {copy.englishLtr}
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleLanguageSwitch('ar')}
                    aria-pressed={draft.language === 'ar'}
                    className={`flex-1 px-3 py-2 rounded-md text-xs font-medium transition-colors ${
                      draft.language === 'ar'
                        ? 'bg-white dark:bg-[#1E232D] text-slate-900 dark:text-white shadow-sm'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    {copy.arabicRtl}
                  </button>
                </div>
              </div>
            </div>
          </section>

          {/* 2. AI Engine Parameters */}
          <section className="rounded-xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#15181E] p-5 space-y-4">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
              {copy.engineSection}
            </h2>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label
                  htmlFor="settings-ollama-url"
                  className="block text-xs text-slate-600 dark:text-slate-300 mb-1.5"
                >
                  {copy.endpointLabel}
                </label>
                <input
                  id="settings-ollama-url"
                  type="url"
                  value={draft.ollamaUrl}
                  onChange={(e) => setDraft((p) => ({ ...p, ollamaUrl: e.target.value }))}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-white/[0.09] bg-slate-50 dark:bg-[#0E1013] font-mono text-xs text-slate-900 dark:text-slate-100"
                />
              </div>

              <div>
                <label
                  htmlFor="settings-embed-model"
                  className="block text-xs text-slate-600 dark:text-slate-300 mb-1.5"
                >
                  {copy.embeddingModelLabel}
                </label>
                <input
                  id="settings-embed-model"
                  type="text"
                  value={draft.embeddingModel}
                  onChange={(e) => setDraft((p) => ({ ...p, embeddingModel: e.target.value }))}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-white/[0.09] bg-slate-50 dark:bg-[#0E1013] font-mono text-xs text-slate-900 dark:text-slate-100"
                />
              </div>

              <div>
                <div className="flex items-center justify-between text-xs text-slate-600 dark:text-slate-300 mb-1.5">
                  <label htmlFor="settings-temperature">{copy.temperatureLabel}</label>
                  <span className="font-mono tabular-nums">{draft.temperature.toFixed(2)}</span>
                </div>
                <input
                  id="settings-temperature"
                  type="range"
                  min={0}
                  max={1.5}
                  step={0.05}
                  value={draft.temperature}
                  onChange={(e) =>
                    setDraft((p) => ({ ...p, temperature: parseFloat(e.target.value) }))
                  }
                  className="w-full accent-blue-600"
                />
              </div>

              <div>
                <label
                  htmlFor="settings-max-tokens"
                  className="block text-xs text-slate-600 dark:text-slate-300 mb-1.5"
                >
                  {copy.maxTokensLabel}
                </label>
                <input
                  id="settings-max-tokens"
                  type="number"
                  min={128}
                  max={32768}
                  step={128}
                  value={draft.maxTokens}
                  onChange={(e) =>
                    setDraft((p) => ({
                      ...p,
                      maxTokens: Number(e.target.value) || 2048,
                    }))
                  }
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-white/[0.09] bg-slate-50 dark:bg-[#0E1013] font-mono tabular-nums text-xs text-slate-900 dark:text-slate-100"
                />
              </div>

              <div>
                <label
                  htmlFor="settings-context-length"
                  className="block text-xs text-slate-600 dark:text-slate-300 mb-1.5"
                >
                  {copy.contextLengthLabel}
                </label>
                <select
                  id="settings-context-length"
                  value={draft.contextLength}
                  onChange={(e) =>
                    setDraft((p) => ({ ...p, contextLength: Number(e.target.value) }))
                  }
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-white/[0.09] bg-slate-50 dark:bg-[#0E1013] font-mono tabular-nums text-xs text-slate-900 dark:text-slate-100"
                >
                  <option value={2048}>2048 (Low RAM)</option>
                  <option value={4096}>4096 (Balanced)</option>
                  <option value={8192}>8192 (Recommended)</option>
                  <option value={16384}>16384 (Extended)</option>
                  <option value={32768}>32768 (Long Context)</option>
                </select>
              </div>
            </div>

            <div>
              <label
                htmlFor="settings-system-prompt"
                className="block text-xs text-slate-600 dark:text-slate-300 mb-1.5"
              >
                {copy.systemPromptLabel}
              </label>
              <textarea
                id="settings-system-prompt"
                rows={3}
                value={draft.systemPrompt}
                onChange={(e) => setDraft((p) => ({ ...p, systemPrompt: e.target.value }))}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-white/[0.09] bg-slate-50 dark:bg-[#0E1013] text-xs text-slate-900 dark:text-slate-100 leading-relaxed"
              />
            </div>
          </section>

          {/* 3. RAG Settings */}
          <section className="rounded-xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#15181E] p-5 space-y-4">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
              {copy.ragSection}
            </h2>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <div className="flex items-center justify-between text-xs text-slate-600 dark:text-slate-300 mb-1.5">
                  <label htmlFor="settings-rag-topk">{copy.ragTopKLabel}</label>
                  <span className="font-mono tabular-nums">{draft.ragTopK}</span>
                </div>
                <input
                  id="settings-rag-topk"
                  type="range"
                  min={1}
                  max={10}
                  step={1}
                  value={draft.ragTopK}
                  onChange={(e) => setDraft((p) => ({ ...p, ragTopK: Number(e.target.value) }))}
                  className="w-full accent-blue-600"
                />
              </div>

              <div>
                <div className="flex items-center justify-between text-xs text-slate-600 dark:text-slate-300 mb-1.5">
                  <label htmlFor="settings-rag-minscore">{copy.ragMinScoreLabel}</label>
                  <span className="font-mono tabular-nums">{draft.ragMinScore.toFixed(2)}</span>
                </div>
                <input
                  id="settings-rag-minscore"
                  type="range"
                  min={0.05}
                  max={0.6}
                  step={0.05}
                  value={draft.ragMinScore}
                  onChange={(e) =>
                    setDraft((p) => ({ ...p, ragMinScore: parseFloat(e.target.value) }))
                  }
                  className="w-full accent-blue-600"
                />
              </div>
            </div>
          </section>

          {/* 4. Memory Settings */}
          <section className="rounded-xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#15181E] p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                {copy.memorySection}
              </h2>

              <label className="inline-flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={draft.memoryEnabled}
                  onChange={(e) => {
                    const next = e.target.checked;
                    setDraft((p) => ({ ...p, memoryEnabled: next }));
                    void onUpdateSettings({ memoryEnabled: next });
                  }}
                  className="rounded border-slate-300 dark:border-slate-700 accent-blue-600"
                />
                <span>{copy.memoryToggleLabel}</span>
              </label>
            </div>

            <div className="flex flex-col sm:flex-row gap-2">
              <input
                type="text"
                value={newMemory}
                onChange={(e) => setNewMemory(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') void handleAddMemory();
                }}
                placeholder={copy.memoryPlaceholder}
                aria-label="New memory fact"
                className="flex-1 px-3 py-2 rounded-lg border border-slate-200 dark:border-white/[0.09] bg-slate-50 dark:bg-[#0E1013] text-xs text-slate-900 dark:text-slate-100"
              />
              <select
                value={memoryCategory}
                onChange={(e) => setMemoryCategory(e.target.value)}
                aria-label="Memory category"
                className="px-3 py-2 rounded-lg border border-slate-200 dark:border-white/[0.09] bg-slate-50 dark:bg-[#0E1013] text-xs text-slate-800 dark:text-slate-200"
              >
                <option value="preference">{language === 'ar' ? 'تفضيل' : 'Preference'}</option>
                <option value="profile">{language === 'ar' ? 'ملف شخصي' : 'Profile'}</option>
                <option value="project">{language === 'ar' ? 'سياق المشروع' : 'Project Context'}</option>
              </select>
              <button
                type="button"
                onClick={() => void handleAddMemory()}
                disabled={!newMemory.trim()}
                className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-lg bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-xs font-semibold disabled:opacity-40 whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{copy.addMemory}</span>
              </button>
            </div>

            {memories.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400">{copy.noMemories}</p>
            ) : (
              <ul className="divide-y divide-slate-100 dark:divide-white/[0.06]">
                {memories.map((item) => (
                  <li key={item.id} className="py-2.5 flex items-center justify-between gap-3">
                    <label className="flex items-start gap-2.5 cursor-pointer flex-1 min-w-0">
                      <input
                        type="checkbox"
                        checked={item.enabled}
                        onChange={() => void handleToggleMemory(item)}
                        className="mt-0.5 accent-blue-600"
                      />
                      <span
                        className={`text-xs leading-relaxed ${
                          item.enabled
                            ? 'text-slate-800 dark:text-slate-200'
                            : 'text-slate-400 line-through'
                        }`}
                      >
                        <span className="font-medium text-slate-500 dark:text-slate-400">
                          {item.category} ·{' '}
                        </span>
                        {item.content}
                      </span>
                    </label>
                    <button
                      type="button"
                      onClick={() => void handleDeleteMemory(item.id)}
                      aria-label={`Delete memory ${item.content}`}
                      className="p-1.5 rounded-lg text-slate-400 hover:text-red-500 hover:bg-red-500/10 shrink-0"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>

          {/* 5. Privacy & Data Management */}
          <section className="rounded-xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#15181E] p-5 space-y-4">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
              {copy.dataSection}
            </h2>
            <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
              All conversations, indexed documents, vector chunks, and user memories are stored locally in SQLite on your machine (`./data/salom.db`). SALOM never transmits prompts to cloud AI APIs.
            </p>
            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => void handleExportAll()}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-slate-200 dark:border-white/[0.1] text-xs font-medium text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/[0.06]"
              >
                <Download className="w-3.5 h-3.5" />
                <span>{copy.exportAllBtn}</span>
              </button>

              {!confirmClear ? (
                <button
                  type="button"
                  onClick={() => setConfirmClear(true)}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-red-500/30 text-xs font-medium text-red-600 dark:text-red-400 hover:bg-red-500/10"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>{copy.clearHistoryBtn}</span>
                </button>
              ) : (
                <div className="inline-flex items-center gap-2">
                  <button
                    type="button"
                    onClick={async () => {
                      await onClearConversations();
                      setConfirmClear(false);
                    }}
                    className="px-3.5 py-2 rounded-lg bg-red-600 text-white text-xs font-semibold hover:bg-red-500"
                  >
                    Confirm Clear
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmClear(false)}
                    className="px-3 py-2 rounded-lg text-xs text-slate-500 hover:text-slate-900 dark:hover:text-white"
                  >
                    {copy.cancel}
                  </button>
                </div>
              )}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
