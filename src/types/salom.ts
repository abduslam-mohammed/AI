export type Language = 'en' | 'ar';
export type Theme = 'dark' | 'light';

export type AIModeId =
  | 'standard'
  | 'deep_thinking'
  | 'learning'
  | 'research'
  | 'writing'
  | 'translation'
  | 'coding'
  | 'document_intelligence';

export interface KnowledgeCategory {
  id: string;
  en: string;
  ar: string;
}

export const KNOWLEDGE_CATEGORIES: KnowledgeCategory[] = [
  { id: 'general', en: 'General Knowledge', ar: 'المعرفة العامة' },
  { id: 'science', en: 'Science', ar: 'العلوم' },
  { id: 'technology', en: 'Technology', ar: 'التكنولوجيا' },
  { id: 'history', en: 'History', ar: 'التاريخ' },
  { id: 'geography', en: 'Geography', ar: 'الجغرافيا' },
  { id: 'mathematics', en: 'Mathematics', ar: 'الرياضيات' },
  { id: 'physics', en: 'Physics', ar: 'الفيزياء' },
  { id: 'chemistry', en: 'Chemistry', ar: 'الكيمياء' },
  { id: 'biology', en: 'Biology', ar: 'الأحياء' },
  { id: 'computer_science', en: 'Computer Science', ar: 'علوم الحاسوب' },
  { id: 'programming', en: 'Programming', ar: 'البرمجة' },
  { id: 'languages', en: 'Languages', ar: 'اللغات' },
  { id: 'literature', en: 'Literature', ar: 'الأدب' },
  { id: 'philosophy', en: 'Philosophy', ar: 'الفلسفة' },
  { id: 'economics', en: 'Economics', ar: 'الاقتصاد' },
  { id: 'business', en: 'Business', ar: 'الأعمال' },
  { id: 'psychology', en: 'Psychology', ar: 'علم النفس' },
  { id: 'astronomy', en: 'Astronomy', ar: 'علم الفلك' },
  { id: 'engineering', en: 'Engineering', ar: 'الهندسة' },
  { id: 'artificial_intelligence', en: 'Artificial Intelligence', ar: 'الذكاء الاصطناعي' },
];

export interface AIModeConfig {
  id: AIModeId;
  en: string;
  ar: string;
  descriptionEn: string;
  descriptionAr: string;
  temperatureOffset: number;
  forceRag: boolean;
  systemInstruction: string;
}

export const AI_MODES: AIModeConfig[] = [
  {
    id: 'standard',
    en: 'Standard Chat',
    ar: 'محادثة قياسية',
    descriptionEn: 'Balanced reasoning, general knowledge, and natural dialogue.',
    descriptionAr: 'تفكير متوازن ومعرفة عامة وحوار طبيعي.',
    temperatureOffset: 0,
    forceRag: false,
    systemInstruction:
      'Provide clear, accurate, well-structured responses. Match the user language (Arabic or English). Be honest about uncertainty.',
  },
  {
    id: 'deep_thinking',
    en: 'Deep Thinking',
    ar: 'تفكير عميق',
    descriptionEn: 'Structured step-by-step analysis for complex problems.',
    descriptionAr: 'تحليل منهجي خطوة بخطوة للمسائل المعقدة.',
    temperatureOffset: -0.2,
    forceRag: false,
    systemInstruction:
      'Use Deep Thinking mode. Break down the problem from first principles, examine assumptions, explore alternative hypotheses, verify edge cases, and present a rigorous, structured conclusion inside a clear reasoning outline before the final answer.',
  },
  {
    id: 'learning',
    en: 'Learning Mode',
    ar: 'وضع التعلّم',
    descriptionEn: 'Step-by-step explanations with intuitive analogies and examples.',
    descriptionAr: 'شرح تدريجي مع أمثلة وتشبيهات واضحة.',
    temperatureOffset: 0,
    forceRag: false,
    systemInstruction:
      'Act as an expert tutor. Explain concepts progressively from foundational intuition to technical depth, use concrete real-world examples, check understanding with 1-2 short practice questions at the end, and avoid skipping steps.',
  },
  {
    id: 'research',
    en: 'Research Mode',
    ar: 'وضع البحث',
    descriptionEn: 'Synthesize local knowledge sources with explicit citations.',
    descriptionAr: 'تحليل مصادر المعرفة المحلية وإعداد إجابات موثقة.',
    temperatureOffset: -0.25,
    forceRag: true,
    systemInstruction:
      'Operate in Research Mode. Prioritize retrieved local knowledge chunks, synthesize findings into an organized brief with sections, explicitly cite document titles as [Source: Document Title], and clearly distinguish facts grounded in local documents from general model knowledge.',
  },
  {
    id: 'writing',
    en: 'Writing Assistant',
    ar: 'مساعد الكتابة',
    descriptionEn: 'Draft, rewrite, summarize, and refine prose with clarity.',
    descriptionAr: 'صياغة وإعادة كتابة وتلخيص وتحسين النصوص.',
    temperatureOffset: 0.1,
    forceRag: false,
    systemInstruction:
      'Act as a senior editorial writer. Produce crisp, natural prose in the requested tone, structure arguments clearly, and when asked to improve or rewrite text, preserve the original meaning while elevating clarity and rhythm.',
  },
  {
    id: 'translation',
    en: 'Translation',
    ar: 'الترجمة',
    descriptionEn: 'Nuanced multilingual translation preserving tone and terminology.',
    descriptionAr: 'ترجمة دقيقة متعددة اللغات تحافظ على الأسلوب والمصطلحات.',
    temperatureOffset: -0.3,
    forceRag: false,
    systemInstruction:
      'Act as a professional bilingual translator specializing in Arabic, English, and technical/literary domains. Deliver faithful, idiomatic translations preserving register, technical terms, and cultural nuance without unnecessary commentary unless asked.',
  },
  {
    id: 'coding',
    en: 'Coding Assistant',
    ar: 'مساعد البرمجة',
    descriptionEn: 'Write, explain, debug, and optimize production code.',
    descriptionAr: 'كتابة وشرح وتصحيح وتحسين الشيفرة البرمجية.',
    temperatureOffset: -0.25,
    forceRag: false,
    systemInstruction:
      'Act as a senior software engineer. Write clean, idiomatic, well-typed code, explain architectural trade-offs concisely, identify edge cases or bugs when debugging, and format all code in fenced blocks with language tags.',
  },
  {
    id: 'document_intelligence',
    en: 'Document Intelligence',
    ar: 'ذكاء المستندات',
    descriptionEn: 'Deep Q&A grounded strictly in uploaded local documents.',
    descriptionAr: 'استجواب وتحليل معمق للمستندات المحلية المرفوعة.',
    temperatureOffset: -0.35,
    forceRag: true,
    systemInstruction:
      'Operate in Document Intelligence Mode. Base your answer primarily on the attached or retrieved local document excerpts. Quote relevant passages accurately, cite exact document names, and explicitly state if the local documents do not contain the requested information.',
  },
];

export interface SourceCitation {
  documentId: string;
  documentTitle: string;
  category: string;
  chunkIndex: number;
  score: number;
  excerpt: string;
  matchType: 'vector' | 'hybrid' | 'lexical';
}

export interface ChatMessage {
  id: string;
  conversationId: string;
  role: 'user' | 'assistant' | 'system';
  content: string;
  thinking?: string;
  sources?: SourceCitation[];
  model?: string;
  mode?: AIModeId;
  responseSource?: 'local_rag_and_model' | 'model_only' | 'attachment_and_model';
  createdAt: string;
}

export interface Conversation {
  id: string;
  title: string;
  mode: AIModeId;
  model: string;
  createdAt: string;
  updatedAt: string;
  messageCount?: number;
}

export interface KnowledgeDocument {
  id: string;
  title: string;
  filename: string;
  fileType: string;
  category: string;
  wordCount: number;
  chunkCount: number;
  sizeBytes: number;
  summary: string;
  embeddingModel: string;
  createdAt: string;
}

export interface KnowledgeSearchResult {
  chunkId: string;
  documentId: string;
  documentTitle: string;
  category: string;
  chunkIndex: number;
  content: string;
  score: number;
  matchType: 'vector' | 'hybrid' | 'lexical';
}

export interface KnowledgeStats {
  totalDocuments: number;
  totalChunks: number;
  totalWords: number;
  totalBytes: number;
  categoryCounts: Record<string, number>;
}

export interface MemoryItem {
  id: string;
  content: string;
  category: string;
  enabled: boolean;
  createdAt: string;
}

export interface AppSettings {
  ollamaUrl: string;
  selectedModel: string;
  embeddingModel: string;
  temperature: number;
  maxTokens: number;
  contextLength: number;
  systemPrompt: string;
  language: Language;
  theme: Theme;
  memoryEnabled: boolean;
  ragEnabled: boolean;
  ragTopK: number;
  ragMinScore: number;
}

export interface OllamaModel {
  name: string;
  model: string;
  modified_at: string;
  size: number;
  digest: string;
  details?: {
    parent_model?: string;
    format?: string;
    family?: string;
    families?: string[];
    parameter_size?: string;
    quantization_level?: string;
  };
}

export interface OllamaStatus {
  connected: boolean;
  url: string;
  version?: string;
  models: OllamaModel[];
  error?: string;
  checkedAt: string;
}

export interface RecommendedModel {
  name: string;
  label: string;
  sizeHint: string;
  ramRequired: string;
  purposeEn: string;
  purposeAr: string;
  kind: 'chat' | 'reasoning' | 'coding' | 'embedding';
}

export const RECOMMENDED_MODELS: RecommendedModel[] = [
  {
    name: 'llama3.2:1b',
    label: 'Llama 3.2 1B',
    sizeHint: '1.3 GB',
    ramRequired: '4 GB RAM',
    purposeEn: 'Ultra-lightweight general chat for everyday laptops.',
    purposeAr: 'نموذج خفيف جداً للمحادثات العامة على الأجهزة العادية.',
    kind: 'chat',
  },
  {
    name: 'llama3.2:3b',
    label: 'Llama 3.2 3B',
    sizeHint: '2.0 GB',
    ramRequired: '8 GB RAM',
    purposeEn: 'Fast, capable bilingual assistant for 8 GB systems.',
    purposeAr: 'مساعد سريع ومتوازن لأنظمة 8 جيجابايت.',
    kind: 'chat',
  },
  {
    name: 'qwen2.5:7b',
    label: 'Qwen 2.5 7B',
    sizeHint: '4.7 GB',
    ramRequired: '16 GB RAM',
    purposeEn: 'Strong multilingual (Arabic & English) and reasoning.',
    purposeAr: 'أداء قوي جداً في العربية والإنجليزية والاستدلال.',
    kind: 'chat',
  },
  {
    name: 'deepseek-r1:8b',
    label: 'DeepSeek R1 8B',
    sizeHint: '4.9 GB',
    ramRequired: '16 GB RAM',
    purposeEn: 'Dedicated step-by-step reasoning for Deep Thinking mode.',
    purposeAr: 'نموذج متخصص في التفكير العميق والتحليل المنطقي.',
    kind: 'reasoning',
  },
  {
    name: 'qwen2.5-coder:7b',
    label: 'Qwen 2.5 Coder 7B',
    sizeHint: '4.7 GB',
    ramRequired: '16 GB RAM',
    purposeEn: 'Focused code generation, debugging, and refactoring.',
    purposeAr: 'متخصص في كتابة وتصحيح ومراجعة الشيفرة البرمجية.',
    kind: 'coding',
  },
  {
    name: 'nomic-embed-text',
    label: 'Nomic Embed Text',
    sizeHint: '274 MB',
    ramRequired: '2 GB RAM',
    purposeEn: 'Local neural embeddings for semantic RAG knowledge retrieval.',
    purposeAr: 'نموذج تضمين محلي للبحث الدلالي في قاعدة المعرفة.',
    kind: 'embedding',
  },
];
