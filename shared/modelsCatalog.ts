import type {
  BaseModelRecord,
  ModelCatalogItem,
  ModelCatalogStats,
  ModelNotification,
  ModelVariantSuffix,
  ResponseMode,
} from './types';
import rawBaseModels from './referenceModelsData.json';
import rawNotifications from './modelNotifications.json';

export const AUTO_ROUTER_ID = 'openrouter/auto';

export const AUTO_ROUTER_MODEL: ModelCatalogItem = {
  id: AUTO_ROUTER_ID,
  baseId: AUTO_ROUTER_ID,
  name: 'Auto Router',
  provider: 'openrouter',
  description: 'Memilih model AI terbaik secara otomatis berdasarkan kompleksitas pertanyaan dan mode respons.',
  slogan: 'Intelligent automatic routing',
  contextWindow: 1000000,
  maxOutputTokens: 65536,
  inputPricePerM: 0,
  outputPricePerM: 0,
  supportsVision: true,
  supportsThinking: true,
  supportsReasoning: true,
  category: 'router',
  isActive: true,
  variant: 'base',
};

function parseNotifications(): ModelNotification[] {
  return (rawNotifications as Array<{ id: string; title: string; body: string; created_at: string }>).map(
    (item) => {
      const depMatch = item.title.match(/^(.+?)\s+dihentikan$/i);
      const repMatch = item.body.match(/sekarang dijawab oleh\s+(.+?)\.?$/i);
      const newMatch = item.title.match(/^Model baru:\s+(.+)$/i);
      return {
        id: item.id,
        title: item.title,
        body: item.body,
        created_at: item.created_at,
        kind: depMatch ? 'deprecated' : newMatch ? 'new' : 'update',
        targetModelName: depMatch ? depMatch[1].trim() : newMatch ? newMatch[1].trim() : undefined,
        replacementModelName: repMatch ? repMatch[1].trim() : undefined,
      };
    }
  );
}

export const MODEL_NOTIFICATIONS: ModelNotification[] = parseNotifications();

const deprecationByName = new Map<string, { replacementName: string; notice: string }>();
for (const n of MODEL_NOTIFICATIONS) {
  if (n.kind === 'deprecated' && n.targetModelName && n.replacementModelName) {
    deprecationByName.set(n.targetModelName.toLowerCase(), {
      replacementName: n.replacementModelName,
      notice: `${n.title}. ${n.body}`,
    });
  }
}

export function buildExpandedCatalog(bases: BaseModelRecord[]): ModelCatalogItem[] {
  const nameToId = new Map<string, string>();
  for (const b of bases) {
    nameToId.set(b.name.toLowerCase(), b.id);
  }
  nameToId.set('auto router', AUTO_ROUTER_ID);

  const items: ModelCatalogItem[] = [];

  for (const b of bases) {
    const dep = deprecationByName.get(b.name.toLowerCase());
    const redirectToId = dep ? nameToId.get(dep.replacementName.toLowerCase()) ?? AUTO_ROUTER_ID : undefined;
    const common = {
      ...b,
      baseId: b.id,
      deprecatedNotice: dep?.notice,
      redirectToId,
      redirectToName: dep?.replacementName,
    };

    items.push({
      ...common,
      id: b.id,
      variant: 'base',
    });

    items.push({
      ...common,
      id: `${b.id}::fast`,
      name: `${b.name} (Fast)`,
      description: `${b.name} dioptimalkan untuk kecepatan maksimal`,
      category: 'fast',
      supportsThinking: false,
      supportsReasoning: false,
      variant: 'fast',
      lockedMode: 'fast',
    });

    if (b.supportsThinking) {
      items.push({
        ...common,
        id: `${b.id}::thinking`,
        name: `${b.name} (Thinking)`,
        description: `${b.name} dengan extended thinking diaktifkan`,
        variant: 'thinking',
        lockedMode: 'thinking',
      });
    }

    if (b.supportsReasoning) {
      items.push({
        ...common,
        id: `${b.id}::reasoning`,
        name: `${b.name} (Reasoning)`,
        description: `${b.name} dalam mode penalaran langkah demi langkah`,
        supportsThinking: false,
        variant: 'reasoning',
        lockedMode: 'reasoning',
      });
    }
  }

  return items;
}

export const BASE_MODELS: BaseModelRecord[] = rawBaseModels as BaseModelRecord[];
export const EXPANDED_MODELS: ModelCatalogItem[] = buildExpandedCatalog(BASE_MODELS);

const MODEL_MAP = new Map<string, ModelCatalogItem>();
MODEL_MAP.set(AUTO_ROUTER_ID, AUTO_ROUTER_MODEL);
for (const m of EXPANDED_MODELS) {
  MODEL_MAP.set(m.id, m);
}

const UNIQUE_PROVIDERS = Array.from(new Set(BASE_MODELS.map((m) => m.provider))).sort((a, b) =>
  a.localeCompare(b)
);

export const CATALOG_PROVIDERS: string[] = UNIQUE_PROVIDERS;

export const CATALOG_STATS: ModelCatalogStats = {
  total: EXPANDED_MODELS.length,
  active: EXPANDED_MODELS.filter((m) => m.isActive).length,
  inactive: EXPANDED_MODELS.filter((m) => !m.isActive).length,
  providers: UNIQUE_PROVIDERS.length,
  baseCount: BASE_MODELS.length,
};

export function getModelById(id: string | undefined | null): ModelCatalogItem {
  if (!id || id === AUTO_ROUTER_ID) return AUTO_ROUTER_MODEL;
  const direct = MODEL_MAP.get(id);
  if (direct) return direct;
  const lower = id.toLowerCase();
  const byName = EXPANDED_MODELS.find((m) => m.name.toLowerCase() === lower);
  if (byName) return byName;
  return AUTO_ROUTER_MODEL;
}

export function resolveEffectiveMode(
  model: ModelCatalogItem,
  requestedMode: ResponseMode
): ResponseMode {
  if (model.lockedMode) return model.lockedMode;
  if (/\(Thinking\)$/i.test(model.name)) return 'thinking';
  if (/\(Reasoning\)$/i.test(model.name)) return 'reasoning';
  if (/\(Fast\)$/i.test(model.name)) return 'fast';
  return requestedMode;
}

export function resolveModelRedirect(modelId: string): {
  model: ModelCatalogItem;
  redirectedFrom?: string;
  notice?: string;
} {
  const original = getModelById(modelId);
  if (original.redirectToId && original.redirectToId !== original.id) {
    const replacement = getModelById(original.redirectToId);
    return {
      model: replacement,
      redirectedFrom: original.name,
      notice: original.deprecatedNotice,
    };
  }
  return { model: original };
}

export function selectAutoRouterModel(prompt: string, mode: ResponseMode): ModelCatalogItem {
  const p = prompt.toLowerCase();
  const isCode = /\b(code|kode|function|fungsi|typescript|python|react|sql|bug|debug|api|html|css|algorithm|algoritma)\b/.test(p);
  const isMathOrLogic = /\b(math|matematika|hitung|prove|bukti|integral|matrix|persamaan|logika|reasoning|penalaran)\b/.test(p);
  const isCreative = /\b(story|cerita|puisi|poem|novel|slogan|essay|artikel|kreatif|copywriting)\b/.test(p);

  const pick = (needle: string): ModelCatalogItem =>
    EXPANDED_MODELS.find((m) => m.isActive && m.id === needle) ??
    EXPANDED_MODELS.find((m) => m.isActive && m.name.toLowerCase().includes(needle.toLowerCase())) ??
    EXPANDED_MODELS[0];

  if (mode === 'thinking' || isMathOrLogic) return pick('anthropic/claude-opus-5.6') ?? pick('Claude Opus 5.6');
  if (isCode) return pick('google/gemini-4-neon') ?? pick('Claude Sonnet 5.6');
  if (isCreative) return pick('anthropic/claude-sonnet-5.6') ?? pick('GPT-6.2 Astra');
  if (mode === 'fast') return pick('moonshotai/kimi-k3.2-flash') ?? pick('Gemini 3.5 Flash');
  return pick('openai/gpt-6.2-astra') ?? pick('Gemini 4 Neon');
}

export interface CatalogFilterOptions {
  search?: string;
  provider?: string;
  capability?: 'all' | 'vision' | 'thinking' | 'reasoning' | 'active' | 'inactive' | 'deprecated';
  variant?: 'all' | ModelVariantSuffix;
  sort?: 'catalog' | 'name' | 'context' | 'price_asc' | 'price_desc';
  offset?: number;
  limit?: number;
}

export function filterCatalogModels(opts: CatalogFilterOptions = {}): {
  items: ModelCatalogItem[];
  total: number;
} {
  const search = (opts.search ?? '').trim().toLowerCase();
  const provider = (opts.provider ?? '').trim().toLowerCase();
  const capability = opts.capability ?? 'all';
  const variant = opts.variant ?? 'all';
  const sort = opts.sort ?? 'catalog';

  let list = EXPANDED_MODELS;

  if (provider && provider !== 'all') {
    list = list.filter((m) => m.provider.toLowerCase() === provider);
  }

  if (variant !== 'all') {
    list = list.filter((m) => m.variant === variant);
  }

  if (capability === 'vision') list = list.filter((m) => m.supportsVision);
  else if (capability === 'thinking') list = list.filter((m) => m.supportsThinking);
  else if (capability === 'reasoning') list = list.filter((m) => m.supportsReasoning);
  else if (capability === 'active') list = list.filter((m) => m.isActive);
  else if (capability === 'inactive') list = list.filter((m) => !m.isActive);
  else if (capability === 'deprecated') list = list.filter((m) => Boolean(m.deprecatedNotice));

  if (search) {
    list = list.filter(
      (m) =>
        m.name.toLowerCase().includes(search) ||
        m.id.toLowerCase().includes(search) ||
        m.provider.toLowerCase().includes(search) ||
        m.description.toLowerCase().includes(search)
    );
  }

  if (sort !== 'catalog') {
    list = [...list].sort((a, b) => {
      if (sort === 'name') return a.name.localeCompare(b.name);
      if (sort === 'context') return b.contextWindow - a.contextWindow;
      if (sort === 'price_asc') return a.inputPricePerM - b.inputPricePerM;
      if (sort === 'price_desc') return b.outputPricePerM - a.outputPricePerM;
      return 0;
    });
  }

  const total = list.length;
  const offset = Math.max(0, opts.offset ?? 0);
  const limit = opts.limit ?? 30;
  return {
    items: list.slice(offset, offset + limit),
    total,
  };
}

export function pickRandomBattlePair(excludeIds: string[] = []): [ModelCatalogItem, ModelCatalogItem] {
  const pool = EXPANDED_MODELS.filter(
    (m) => m.isActive && m.variant === 'base' && !excludeIds.includes(m.id) && m.inputPricePerM >= 0
  );
  // Bias toward well-known strong models for compelling blind battles while still drawing from active catalog
  const flagship = pool.filter((m) =>
    /claude|gpt|gemini|deepseek|qwen|llama|grok|mistral|kimi|command|nova|palmyra/i.test(m.id)
  );
  const source = flagship.length >= 10 ? flagship : pool;
  const i = Math.floor(Math.random() * source.length);
  let j = Math.floor(Math.random() * source.length);
  let attempts = 0;
  while ((j === i || source[j].provider === source[i].provider) && attempts < 20) {
    j = Math.floor(Math.random() * source.length);
    attempts++;
  }
  return [source[i], source[j]];
}

export function formatContextWindow(tokens: number): string {
  if (!tokens || tokens <= 0) return '—';
  if (tokens >= 1000000) return `${Math.round(tokens / 1000)}k Context`;
  return `${Math.round(tokens / 1000)}k Context`;
}

export function formatPricePerM(price: number): string {
  if (!Number.isFinite(price) || price <= 0) return '$0.00/M';
  if (price < 0.1) return `$${price.toFixed(2)}/M`;
  return `$${price.toFixed(2)}/M`;
}
