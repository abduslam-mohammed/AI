import { useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  Menu,
  RefreshCw,
  Terminal,
  Trash2,
} from 'lucide-react';
import { t } from '../i18n/translations';
import {
  RECOMMENDED_MODELS,
  type AppSettings,
  type Language,
  type OllamaStatus,
} from '../types/salom';

interface ModelsViewProps {
  language: Language;
  settings: AppSettings;
  ollamaStatus: OllamaStatus | null;
  onRefreshStatus: (overrideUrl?: string) => Promise<void>;
  onUpdateSettings: (patch: Partial<AppSettings>) => Promise<void>;
  onOpenSidebar: () => void;
}

function formatGb(bytes: number): string {
  if (!bytes) return '—';
  const gb = bytes / (1024 * 1024 * 1024);
  if (gb < 1) return `${(bytes / (1024 * 1024)).toFixed(0)} MB`;
  return `${gb.toFixed(2)} GB`;
}

export function ModelsView({
  language,
  settings,
  ollamaStatus,
  onRefreshStatus,
  onUpdateSettings,
  onOpenSidebar,
}: ModelsViewProps) {
  const copy = t(language);
  const [endpointInput, setEndpointInput] = useState(settings.ollamaUrl);
  const [checking, setChecking] = useState(false);
  const [pullModelInput, setPullModelInput] = useState('');
  const [pullingModel, setPullingModel] = useState<string | null>(null);
  const [pullStatusText, setPullStatusText] = useState('');
  const [pullPercent, setPullPercent] = useState<number | null>(null);
  const [pullError, setPullError] = useState<string | null>(null);

  const handleTestAndSaveUrl = async () => {
    setChecking(true);
    setPullError(null);
    try {
      await onUpdateSettings({ ollamaUrl: endpointInput.trim() || 'http://localhost:11434' });
      await onRefreshStatus(endpointInput.trim() || 'http://localhost:11434');
    } finally {
      setChecking(false);
    }
  };

  const handlePullModel = async (modelName: string) => {
    const clean = modelName.trim();
    if (!clean || pullingModel) return;
    setPullingModel(clean);
    setPullStatusText('Connecting to Ollama...');
    setPullPercent(0);
    setPullError(null);

    try {
      const resp = await fetch('/api/ollama/pull', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ model: clean, url: endpointInput }),
      });

      if (!resp.ok || !resp.body) {
        const data = await resp.json().catch(() => ({}));
        setPullError(data.error || 'Failed to start model download.');
        setPullingModel(null);
        return;
      }

      const reader = resp.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';

      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const events = buffer.split('\n\n');
        buffer = events.pop() ?? '';

        for (const rawEvent of events) {
          const lines = rawEvent.split('\n');
          const eventLine = lines.find((l) => l.startsWith('event:'));
          const dataLine = lines.find((l) => l.startsWith('data:'));
          if (!eventLine || !dataLine) continue;
          const evName = eventLine.replace('event:', '').trim();
          const payload = JSON.parse(dataLine.replace('data:', '').trim());

          if (evName === 'progress') {
            setPullStatusText(payload.status || 'Downloading...');
            if (payload.total && payload.completed) {
              setPullPercent(Math.round((payload.completed / payload.total) * 100));
            }
          } else if (evName === 'error') {
            setPullError(payload.error || 'Pull failed');
          } else if (evName === 'done') {
            setPullPercent(100);
            setPullStatusText(`Installed ${clean}`);
            await onRefreshStatus();
          }
        }
      }
    } catch (err) {
      setPullError(err instanceof Error ? err.message : 'Failed to pull model.');
    } finally {
      setPullingModel(null);
    }
  };

  const handleDeleteModel = async (modelName: string) => {
    const resp = await fetch('/api/ollama/models', {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ model: modelName }),
    });
    if (resp.ok) {
      await onRefreshStatus();
    }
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
            {copy.modelsTitle}
          </h1>
        </div>
      </header>

      <div className="flex-1 overflow-y-auto px-4 sm:px-6 py-6">
        <div className="max-w-5xl mx-auto space-y-6">
          <p className="text-sm text-slate-600 dark:text-slate-300">{copy.modelsSubtitle}</p>

          {/* Ollama Connection Panel */}
          <section className="rounded-xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#15181E] p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                {ollamaStatus?.connected ? (
                  <CheckCircle2 className="w-5 h-5 text-emerald-500" />
                ) : (
                  <AlertTriangle className="w-5 h-5 text-amber-500" />
                )}
                <div>
                  <div className="text-sm font-semibold text-slate-900 dark:text-white">
                    {ollamaStatus?.connected
                      ? `${copy.ollamaConnected}${ollamaStatus.version ? ` (v${ollamaStatus.version})` : ''}`
                      : copy.ollamaOffline}
                  </div>
                  {ollamaStatus?.error && (
                    <div className="text-xs text-slate-500 dark:text-slate-400">
                      {ollamaStatus.error}
                    </div>
                  )}
                </div>
              </div>
            </div>

            <div className="flex flex-col sm:flex-row gap-3">
              <div className="flex-1">
                <label
                  htmlFor="ollama-endpoint-input"
                  className="block text-xs text-slate-500 dark:text-slate-400 mb-1.5"
                >
                  {copy.endpointLabel}
                </label>
                <input
                  id="ollama-endpoint-input"
                  type="url"
                  value={endpointInput}
                  onChange={(e) => setEndpointInput(e.target.value)}
                  className="w-full px-3.5 py-2 rounded-lg border border-slate-200 dark:border-white/[0.09] bg-slate-50 dark:bg-[#0E1013] font-mono text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:border-blue-500"
                />
              </div>
              <div className="flex items-end">
                <button
                  type="button"
                  onClick={() => void handleTestAndSaveUrl()}
                  disabled={checking}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold transition-colors whitespace-nowrap min-h-[36px]"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${checking ? 'animate-spin' : ''}`} />
                  <span>{copy.checkConnection}</span>
                </button>
              </div>
            </div>
          </section>

          {/* Local Setup Instructions when Ollama is not reachable */}
          {(!ollamaStatus || !ollamaStatus.connected) && (
            <section className="rounded-xl border border-amber-500/30 bg-amber-500/[0.05] p-5 space-y-4">
              <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white">
                <Terminal className="w-4 h-4 text-amber-500" />
                <span>{copy.setupGuideTitle}</span>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
                <div className="p-4 rounded-lg border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#15181E] space-y-2">
                  <div className="font-semibold text-slate-900 dark:text-white">
                    01. Install Ollama
                  </div>
                  <p className="text-slate-600 dark:text-slate-300 leading-relaxed">
                    Download Ollama for macOS, Windows, or Linux from ollama.com, or run on Linux:
                  </p>
                  <pre className="p-2.5 rounded bg-slate-100 dark:bg-[#0B0D10] font-mono text-[11px] whitespace-pre-wrap break-all text-slate-800 dark:text-slate-200">
                    curl -fsSL https://ollama.com/install.sh | sh
                  </pre>
                </div>

                <div className="p-4 rounded-lg border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#15181E] space-y-2">
                  <div className="font-semibold text-slate-900 dark:text-white">
                    02. Pull a Local Model
                  </div>
                  <p className="text-slate-600 dark:text-slate-300 leading-relaxed">
                    Start with a fast 3B chat model and the lightweight embedding model for RAG:
                  </p>
                  <pre className="p-2.5 rounded bg-slate-100 dark:bg-[#0B0D10] font-mono text-[11px] overflow-x-auto text-slate-800 dark:text-slate-200">
                    {`ollama pull llama3.2:3b\nollama pull nomic-embed-text`}
                  </pre>
                </div>

                <div className="p-4 rounded-lg border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#15181E] space-y-2">
                  <div className="font-semibold text-slate-900 dark:text-white">
                    03. Start Local Server
                  </div>
                  <p className="text-slate-600 dark:text-slate-300 leading-relaxed">
                    Ensure the Ollama background service is listening on port 11434, then click Test Connection above.
                  </p>
                  <pre className="p-2.5 rounded bg-slate-100 dark:bg-[#0B0D10] font-mono text-[11px] overflow-x-auto text-slate-800 dark:text-slate-200">
                    ollama serve
                  </pre>
                </div>
              </div>
            </section>
          )}

          {/* Installed Models Table */}
          <section className="rounded-xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#15181E] overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 dark:border-white/[0.07] flex items-center justify-between">
              <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                {copy.installedModels}
              </h2>
              <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
                {ollamaStatus?.models.length ?? 0} models
              </span>
            </div>

            {!ollamaStatus?.models.length ? (
              <div className="p-6 text-sm text-slate-500 dark:text-slate-400">
                {copy.noInstalledModels}
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-start border-collapse text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-white/[0.08] text-xs text-slate-500 dark:text-slate-400">
                      <th className="py-3 px-4 text-start font-medium">Model</th>
                      <th className="py-3 px-4 text-start font-medium">Parameters</th>
                      <th className="py-3 px-4 text-start font-medium">Quantization</th>
                      <th className="py-3 px-4 text-end font-medium">Size</th>
                      <th className="py-3 px-4 text-end font-medium">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-white/[0.06]">
                    {ollamaStatus.models.map((m) => {
                      const isActive = settings.selectedModel === m.name;
                      return (
                        <tr key={m.name} className="hover:bg-slate-50/70 dark:hover:bg-white/[0.02]">
                          <td className="py-3 px-4 font-mono text-xs font-medium text-slate-900 dark:text-slate-100">
                            {m.name}
                          </td>
                          <td className="py-3 px-4 font-mono text-xs text-slate-600 dark:text-slate-300">
                            {m.details?.parameter_size || '—'}
                          </td>
                          <td className="py-3 px-4 font-mono text-xs text-slate-600 dark:text-slate-300">
                            {m.details?.quantization_level || '—'}
                          </td>
                          <td className="py-3 px-4 text-end font-mono tabular-nums text-xs text-slate-600 dark:text-slate-300">
                            {formatGb(m.size)}
                          </td>
                          <td className="py-3 px-4 text-end">
                            <div className="inline-flex items-center gap-2">
                              <button
                                type="button"
                                onClick={() => void onUpdateSettings({ selectedModel: m.name })}
                                className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                                  isActive
                                    ? 'bg-blue-600 text-white'
                                    : 'border border-slate-200 dark:border-white/[0.1] text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/[0.06]'
                                }`}
                              >
                                {isActive ? copy.activeModel : copy.useModel}
                              </button>
                              <button
                                type="button"
                                onClick={() => void handleDeleteModel(m.name)}
                                aria-label={`Delete model ${m.name}`}
                                className="p-1.5 rounded-lg text-slate-400 hover:text-red-500 hover:bg-red-500/10"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          {/* Pull Custom Model */}
          <section className="rounded-xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#15181E] p-5 space-y-4">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
              {copy.pullModelTitle}
            </h2>

            <div className="flex flex-col sm:flex-row gap-3">
              <input
                type="text"
                value={pullModelInput}
                onChange={(e) => setPullModelInput(e.target.value)}
                placeholder={copy.pullModelPlaceholder}
                aria-label={copy.pullModelTitle}
                className="flex-1 px-3.5 py-2 rounded-lg border border-slate-200 dark:border-white/[0.09] bg-slate-50 dark:bg-[#0E1013] font-mono text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:border-blue-500"
              />
              <button
                type="button"
                disabled={!pullModelInput.trim() || Boolean(pullingModel)}
                onClick={() => void handlePullModel(pullModelInput)}
                className="inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 disabled:opacity-40 text-white text-xs font-semibold whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5" />
                <span>{pullingModel ? `Pulling ${pullingModel}...` : copy.pullBtn}</span>
              </button>
            </div>

            {pullingModel && (
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-xs text-slate-600 dark:text-slate-300">
                  <span>{pullStatusText}</span>
                  {pullPercent !== null && (
                    <span className="font-mono tabular-nums">{pullPercent}%</span>
                  )}
                </div>
                <div className="h-1.5 w-full rounded-full bg-slate-200 dark:bg-white/[0.08] overflow-hidden">
                  <div
                    className="h-full bg-blue-600 transition-all"
                    style={{ width: `${pullPercent ?? 10}%` }}
                  />
                </div>
              </div>
            )}

            {pullError && (
              <p role="alert" className="text-xs text-red-600 dark:text-red-400">
                {pullError}
              </p>
            )}
          </section>

          {/* Recommended Hardware-Tiered Models */}
          <section className="space-y-3">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
              {copy.recommendedTitle}
            </h2>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
              {RECOMMENDED_MODELS.map((rec) => {
                const installed = ollamaStatus?.models.some((m) => m.name.startsWith(rec.name));
                return (
                  <div
                    key={rec.name}
                    className="p-4 rounded-xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#15181E] flex flex-col justify-between gap-3"
                  >
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-semibold text-slate-900 dark:text-white">
                          {rec.label}
                        </span>
                        <span className="text-xs font-mono text-slate-500 dark:text-slate-400">
                          {rec.sizeHint}
                        </span>
                      </div>
                      <div className="text-xs text-slate-500 dark:text-slate-400">
                        {rec.ramRequired} · {rec.kind}
                      </div>
                      <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                        {language === 'ar' ? rec.purposeAr : rec.purposeEn}
                      </p>
                    </div>

                    <div className="flex items-center justify-between pt-2 border-t border-slate-100 dark:border-white/[0.06]">
                      <code className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                        {rec.name}
                      </code>
                      <button
                        type="button"
                        disabled={Boolean(pullingModel) || !ollamaStatus?.connected}
                        onClick={() => void handlePullModel(rec.name)}
                        className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-white/[0.1] text-xs font-medium text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/[0.06] disabled:opacity-40"
                      >
                        {installed ? 'Re-pull' : copy.pullBtn}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
