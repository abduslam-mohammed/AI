import {
  BookOpen,
  Cpu,
  MessageSquarePlus,
  Search,
  Settings,
  Trash2,
  X,
  CheckCircle2,
  AlertCircle,
} from 'lucide-react';
import { SalomLogo } from './SalomLogo';
import { t } from '../i18n/translations';
import type { Conversation, Language, OllamaStatus } from '../types/salom';

export type ActiveTab = 'chat' | 'knowledge' | 'models' | 'settings';

interface SidebarProps {
  language: Language;
  activeTab: ActiveTab;
  onSelectTab: (tab: ActiveTab) => void;
  conversations: Conversation[];
  activeConversationId: string | null;
  onSelectConversation: (id: string) => void;
  onNewChat: () => void;
  onDeleteConversation: (id: string) => void;
  searchQuery: string;
  onSearchChange: (q: string) => void;
  ollamaStatus: OllamaStatus | null;
  isOpenMobile: boolean;
  onCloseMobile: () => void;
}

export function Sidebar({
  language,
  activeTab,
  onSelectTab,
  conversations,
  activeConversationId,
  onSelectConversation,
  onNewChat,
  onDeleteConversation,
  searchQuery,
  onSearchChange,
  ollamaStatus,
  isOpenMobile,
  onCloseMobile,
}: SidebarProps) {
  const copy = t(language);

  const navItems: Array<{ id: ActiveTab; label: string; icon: typeof BookOpen }> = [
    { id: 'knowledge', label: copy.navKnowledge, icon: BookOpen },
    { id: 'models', label: copy.navModels, icon: Cpu },
    { id: 'settings', label: copy.navSettings, icon: Settings },
  ];

  return (
    <>
      {isOpenMobile && (
        <div
          className="fixed inset-0 z-30 bg-black/50 lg:hidden"
          onClick={onCloseMobile}
          aria-hidden="true"
        />
      )}

      <aside
        aria-label="Primary navigation"
        className={`fixed inset-y-0 start-0 z-40 w-[268px] shrink-0 flex-col border-e border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#12151B] lg:static lg:flex ${
          isOpenMobile ? 'flex shadow-2xl' : 'hidden lg:flex'
        }`}
      >
        {/* Brand Header */}
        <div className="flex items-center justify-between px-4 h-16 border-b border-slate-200 dark:border-white/[0.07]">
          <button
            type="button"
            onClick={() => {
              onSelectTab('chat');
              onCloseMobile();
            }}
            className="flex items-center gap-2.5 text-start focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 rounded-lg py-1 pe-2"
          >
            <SalomLogo size={28} />
            <span className="text-base font-bold tracking-tight text-slate-900 dark:text-slate-100 whitespace-nowrap">
              {copy.brandName}
            </span>
          </button>

          <button
            type="button"
            onClick={onCloseMobile}
            className="lg:hidden p-2 rounded-lg text-slate-500 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-white/5 min-w-[40px] min-h-[40px] flex items-center justify-center"
            aria-label="Close sidebar"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* New Chat + Search */}
        <div className="p-3 space-y-2.5 border-b border-slate-200 dark:border-white/[0.07]">
          <button
            type="button"
            onClick={() => {
              onNewChat();
              onSelectTab('chat');
              onCloseMobile();
            }}
            className="w-full flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-sm font-medium transition-colors whitespace-nowrap min-h-[40px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400"
          >
            <MessageSquarePlus className="w-4 h-4 shrink-0" />
            <span>{copy.newChat}</span>
          </button>

          <div className="relative">
            <Search
              className="w-3.5 h-3.5 text-slate-400 absolute top-1/2 -translate-y-1/2 start-3 pointer-events-none"
              aria-hidden="true"
            />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder={copy.searchChats}
              aria-label={copy.searchChats}
              className="w-full ps-8 pe-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-white/[0.08] bg-slate-50 dark:bg-[#0E1013] text-slate-800 dark:text-slate-200 placeholder:text-slate-400 focus:outline-none focus:border-blue-500"
            />
          </div>
        </div>

        {/* Conversations List */}
        <div className="flex-1 overflow-y-auto px-2.5 py-3">
          <div className="px-2 pb-2 text-xs font-medium text-slate-500 dark:text-slate-400">
            {copy.chatHistory}
          </div>

          {conversations.length === 0 ? (
            <p className="px-2 py-4 text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
              {copy.noConversations}
            </p>
          ) : (
            <ul className="space-y-1">
              {conversations.map((conv) => {
                const isActive = activeTab === 'chat' && conv.id === activeConversationId;
                return (
                  <li key={conv.id} className="group flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => {
                        onSelectConversation(conv.id);
                        onSelectTab('chat');
                        onCloseMobile();
                      }}
                      className={`flex-1 min-w-0 text-start px-2.5 py-2 rounded-lg text-[13px] transition-colors truncate min-h-[38px] ${
                        isActive
                          ? 'bg-slate-100 dark:bg-white/[0.08] text-slate-900 dark:text-white font-medium'
                          : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100/70 dark:hover:bg-white/[0.04] hover:text-slate-900 dark:hover:text-white'
                      }`}
                    >
                      {conv.title}
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteConversation(conv.id)}
                      aria-label={`Delete conversation ${conv.title}`}
                      className="opacity-0 group-hover:opacity-100 focus:opacity-100 p-1.5 rounded-md text-slate-400 hover:text-red-500 hover:bg-red-500/10 transition-opacity shrink-0"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        {/* Workspace Navigation */}
        <nav
          aria-label="Workspace sections"
          className="px-2.5 py-2.5 border-t border-slate-200 dark:border-white/[0.07] space-y-1"
        >
          {navItems.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  onSelectTab(item.id);
                  onCloseMobile();
                }}
                className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-sm transition-colors whitespace-nowrap min-h-[40px] ${
                  isActive
                    ? 'bg-slate-100 dark:bg-white/[0.08] text-slate-900 dark:text-white font-medium'
                    : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100/70 dark:hover:bg-white/[0.04]'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0 text-slate-500 dark:text-slate-400" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        {/* Real Ollama Engine Status Action */}
        <div className="px-3 py-3 border-t border-slate-200 dark:border-white/[0.07]">
          <button
            type="button"
            onClick={() => {
              onSelectTab('models');
              onCloseMobile();
            }}
            className="w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg text-xs text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/[0.05] transition-colors"
          >
            <span className="flex items-center gap-2 min-w-0 truncate">
              {ollamaStatus?.connected ? (
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
              ) : (
                <AlertCircle className="w-3.5 h-3.5 text-amber-500 shrink-0" />
              )}
              <span className="truncate">
                {ollamaStatus?.connected
                  ? `${copy.ollamaConnected} · ${ollamaStatus.models.length}`
                  : copy.ollamaOffline}
              </span>
            </span>
            <span className="text-blue-600 dark:text-blue-400 font-medium shrink-0">
              {ollamaStatus?.connected ? copy.navModels : copy.setupOllamaCta}
            </span>
          </button>
        </div>
      </aside>
    </>
  );
}
