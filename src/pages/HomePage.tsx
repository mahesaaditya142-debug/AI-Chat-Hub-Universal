import { ArrowRight, Columns2, MessageSquare, Swords, Zap } from 'lucide-react';
import { CATALOG_STATS } from '../../shared/modelsCatalog';
import type { AppRoute } from '../components/Sidebar';

interface HomePageProps {
  onNavigate: (route: AppRoute) => void;
}

const MODES = [
  {
    id: 'chat' as AppRoute,
    title: 'Direct Chat',
    description: 'One-on-one conversation with the model of your choice.',
    linkLabel: 'Enter',
    ariaLabel: 'Enter Direct Chat',
    icon: MessageSquare,
  },
  {
    id: 'battle' as AppRoute,
    title: 'Battle Arena',
    description: 'Two anonymous models compete. You vote for the winner.',
    linkLabel: 'Enter',
    ariaLabel: 'Enter Battle Arena',
    icon: Swords,
  },
  {
    id: 'compare' as AppRoute,
    title: 'Side-by-Side',
    description: 'Compare outputs from two specific models simultaneously.',
    linkLabel: 'Enter',
    ariaLabel: 'Enter Side-by-Side',
    icon: Columns2,
  },
];

export function HomePage({ onNavigate }: HomePageProps) {
  return (
    <div className="mx-auto max-w-6xl px-6 py-8 md:px-10 md:py-10 space-y-10">
      {/* Hero section matching model-matchup-chat-hub.lovable.app */}
      <section className="rounded-2xl border border-violet-200/70 bg-gradient-to-b from-white via-violet-50/35 to-white px-6 py-16 text-center md:px-12 md:py-20">
        <h1 className="mx-auto max-w-3xl text-4xl font-extrabold tracking-tight text-slate-950 sm:text-5xl md:text-6xl text-balance">
          The Ultimate{' '}
          <span className="bg-gradient-to-r from-violet-600 to-purple-400 bg-clip-text text-transparent">
            AI Arena
          </span>
        </h1>
        <p className="mx-auto mt-5 max-w-xl text-base leading-relaxed text-slate-600 md:text-lg">
          Chat, compare, and battle with the world&apos;s most powerful AI models. All in one sleek command center.
        </p>
        <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
          <button
            type="button"
            onClick={() => onNavigate('chat')}
            className="inline-flex items-center gap-2 rounded-full bg-violet-600 px-6 py-3 text-sm font-semibold text-white shadow-sm hover:bg-violet-700 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-500"
          >
            <span>Start Chatting</span>
            <ArrowRight className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => onNavigate('models')}
            className="inline-flex items-center gap-2 rounded-full border border-slate-200 bg-white px-6 py-3 text-sm font-semibold text-slate-900 shadow-xs hover:bg-slate-50 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-500"
          >
            <span>Explore Library</span>
          </button>
        </div>
      </section>

      {/* Modes of Engagement */}
      <section className="space-y-5">
        <h2 className="flex items-center gap-2.5 text-xl font-bold tracking-[-0.01em] text-slate-950 md:text-2xl">
          <Zap className="h-5 w-5 text-violet-600" />
          <span>Modes of Engagement</span>
        </h2>
        <div className="grid grid-cols-1 gap-5 md:grid-cols-3">
          {MODES.map((mode) => {
            const Icon = mode.icon;
            return (
              <div
                key={mode.id}
                className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-6 transition-shadow hover:shadow-sm"
              >
                <div>
                  <div className="mb-5 inline-flex h-11 w-11 items-center justify-center rounded-lg bg-violet-50 text-violet-700">
                    <Icon className="h-5 w-5" />
                  </div>
                  <h3 className="text-base font-bold text-slate-950">{mode.title}</h3>
                  <p className="mt-1.5 text-sm leading-relaxed text-slate-600">{mode.description}</p>
                </div>
                <button
                  type="button"
                  aria-label={mode.ariaLabel}
                  onClick={() => onNavigate(mode.id)}
                  className="mt-6 flex w-full items-center justify-between pt-4 border-t border-slate-100 text-sm font-semibold text-slate-900 hover:text-violet-700 transition-colors cursor-pointer"
                >
                  <span>{mode.linkLabel}</span>
                  <ArrowRight className="h-4 w-4" />
                </button>
              </div>
            );
          })}
        </div>
      </section>

      {/* The Arsenal */}
      <section className="rounded-2xl border border-slate-200 bg-white px-6 py-10 text-center md:px-10">
        <h2 className="text-xl font-bold tracking-tight text-slate-950 md:text-2xl">
          The Arsenal
        </h2>
        <p className="mt-1.5 text-sm text-slate-500">
          Katalog lengkap model bahasa aktif beserta varian mode respons cepat, penalaran, dan thinking.
        </p>
        <div className="mt-8 grid grid-cols-1 gap-8 divide-y divide-slate-100 sm:grid-cols-3 sm:divide-y-0 sm:divide-x">
          <div className="pt-4 sm:pt-0">
            <div className="text-4xl font-extrabold tracking-tight text-violet-600 tabular-nums md:text-5xl">
              {CATALOG_STATS.total}
            </div>
            <div className="mt-2 text-sm font-medium text-slate-600">Total Models</div>
          </div>
          <div className="pt-6 sm:pt-0">
            <div className="text-4xl font-extrabold tracking-tight text-violet-600 tabular-nums md:text-5xl">
              {CATALOG_STATS.active}
            </div>
            <div className="mt-2 text-sm font-medium text-slate-600">Active Now</div>
          </div>
          <div className="pt-6 sm:pt-0">
            <div className="text-4xl font-extrabold tracking-tight text-violet-600 tabular-nums md:text-5xl">
              {CATALOG_STATS.providers}
            </div>
            <div className="mt-2 text-sm font-medium text-slate-600">Providers</div>
          </div>
        </div>
      </section>
    </div>
  );
}
