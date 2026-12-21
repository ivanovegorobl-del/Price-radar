'use client';

interface DealItem {
  title: string;
  category: string;
  foundPrice: number;
  oldPrice: number;
  targetSuggest: number;
  store: string;
}

const FEATURED_DEALS: DealItem[] = [
  {
    title: 'Cyberpunk 2077',
    category: 'Игра • Steam КЗ',
    foundPrice: 1650,
    oldPrice: 2999,
    targetSuggest: 1500,
    store: 'Steam КЗ (~₽)',
  },
  {
    title: 'ChatGPT Plus',
    category: 'Подписка • 1 мес.',
    foundPrice: 1890,
    oldPrice: 2450,
    targetSuggest: 1800,
    store: 'Plati.market',
  },
  {
    title: 'Rust',
    category: 'Игра • Выживание',
    foundPrice: 546,
    oldPrice: 1100,
    targetSuggest: 500,
    store: 'Steam РФ',
  },
];

export function LiveDeals({
  onSelectDeal,
}: {
  onSelectDeal: (title: string, targetPrice: number) => void;
}) {
  return (
    <section className="space-y-3">
      <div className="flex items-center justify-between">
        <h2 className="text-sm font-semibold uppercase tracking-wider text-slate-400">
          🔥 Живые находки радара
        </h2>
        <span className="text-xs text-slate-500">
          Нажмите, чтобы отследить такой же
        </span>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        {FEATURED_DEALS.map((deal) => (
          <div
            key={deal.title}
            className="bg-slate-900/80 border border-slate-800 hover:border-emerald-500/40 rounded-2xl p-4 flex flex-col justify-between gap-3 transition"
          >
            <div className="space-y-1">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] text-slate-400">{deal.category}</span>
                <span className="text-[10px] px-2 py-0.5 rounded bg-sky-500/15 text-sky-300">
                  {deal.store}
                </span>
              </div>
              <div className="font-semibold text-slate-100">{deal.title}</div>
              <div className="flex items-baseline gap-2 pt-1">
                <span className="text-lg font-bold text-emerald-400">
                  {deal.foundPrice} ₽
                </span>
                <span className="text-xs text-slate-500 line-through">
                  {deal.oldPrice} ₽
                </span>
              </div>
            </div>

            <button
              type="button"
              onClick={() => onSelectDeal(deal.title, deal.targetSuggest)}
              className="w-full py-2 px-3 rounded-xl bg-slate-800 hover:bg-emerald-500 hover:text-slate-950 text-xs font-medium text-slate-200 transition cursor-pointer"
            >
              Отследить за {deal.targetSuggest} ₽
            </button>
          </div>
        ))}
      </div>
    </section>
  );
}