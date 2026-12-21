'use client';

import { useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { TelegramQrAuth } from '@/components/TelegramQrAuth';
import { LiveDeals } from '@/components/LiveDeals';

interface PricePoint {
  price: number;
  date: string;
}

interface PriceAlert {
  id: string;
  item_name: string;
  target_price: number;
  current_price: number | null;
  payment_url: string | null;
  telegram_chat_id: string;
  status: string;
  created_at: string;
  price_history?: PricePoint[];
}

const QUICK_EXAMPLES = ['Rust', 'Cyberpunk 2077', 'ChatGPT Plus', 'Claude Pro'];

function getStoreName(url: string | null): string | null {
  if (!url) return null;
  if (url.includes('steampowered.com')) return 'Steam';
  if (url.includes('plati.market')) return 'Plati.market';
  if (url.includes('ggsel.net')) return 'GGSEL';
  if (url.includes('wmcentre.net')) return 'WMcentre';
  return 'Магазин';
}

function PriceChart({
  history,
  targetPrice,
}: {
  history?: PricePoint[];
  targetPrice: number;
}) {
  if (!history || history.length < 2) {
    return (
      <p className="text-xs text-slate-500 pt-1">
        График появится после 2-й проверки цены
      </p>
    );
  }

  const prices = history.map((h) => h.price);
  const min = Math.min(...prices, targetPrice);
  const max = Math.max(...prices, targetPrice);
  const range = max - min || 1;
  const w = 220;
  const h = 44;
  const pad = 4;

  const points = history
    .map((item, idx) => {
      const x = pad + (idx / (history.length - 1)) * (w - pad * 2);
      const y = h - pad - ((item.price - min) / range) * (h - pad * 2);
      return `${x},${y}`;
    })
    .join(' ');

  const targetY = h - pad - ((targetPrice - min) / range) * (h - pad * 2);

  return (
    <div className="pt-2 flex items-center gap-3">
      <svg
        width={w}
        height={h}
        className="bg-slate-950/80 rounded-lg border border-slate-800 overflow-visible"
      >
        <line
          x1={pad}
          y1={targetY}
          x2={w - pad}
          y2={targetY}
          stroke="#10b981"
          strokeWidth="1"
          strokeDasharray="3 3"
          opacity="0.6"
        />
        <polyline
          fill="none"
          stroke="#38bdf8"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          points={points}
        />
      </svg>
      <div className="text-[11px] text-slate-400 leading-tight">
        <div>Мин: {Math.min(...prices)} ₽</div>
        <div>Макс: {Math.max(...prices)} ₽</div>
      </div>
    </div>
  );
}
export default function HomePage() {
  const [alerts, setAlerts] = useState<PriceAlert[]>([]);
  const [itemName, setItemName] = useState('');
  const [targetPrice, setTargetPrice] = useState('');
  const [telegramChatId, setTelegramChatId] = useState('');
  const [savedChatId, setSavedChatId] = useState('');
  const [showManualId, setShowManualId] = useState(false);
  const [loading, setLoading] = useState(false);
  const [checkingPrices, setCheckingPrices] = useState(false);
  const [fetching, setFetching] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [suggestions, setSuggestions] = useState<string[]>([]);
  const [showSuggestions, setShowSuggestions] = useState(false);

  const fetchAlerts = async (chatIdToLoad: string) => {
    const cleanId = chatIdToLoad.trim();
    if (!cleanId) {
      setAlerts([]);
      return;
    }
    setFetching(true);
    const { data, error } = await supabase
      .from('price_alerts')
      .select('*')
      .eq('telegram_chat_id', cleanId)
      .order('created_at', { ascending: false });

    if (error) setErrorMsg(`Ошибка загрузки: ${error.message}`);
    else {
      setAlerts(data || []);
      setErrorMsg(null);
    }
    setFetching(false);
  };

  useEffect(() => {
    const storedId = localStorage.getItem('radar_telegram_id') || '';
    if (storedId) {
      setTelegramChatId(storedId);
      setSavedChatId(storedId);
      fetchAlerts(storedId);
    }
  }, []);

  useEffect(() => {
    const q = itemName.trim();
    if (q.length < 2 || !showSuggestions) {
      setSuggestions([]);
      return;
    }
    const timer = setTimeout(async () => {
      try {
        const res = await fetch(`/api/suggest?q=${encodeURIComponent(q)}`);
        const data = await res.json();
        setSuggestions(data.suggestions || []);
      } catch {
        setSuggestions([]);
      }
    }, 250);
    return () => clearTimeout(timer);
  }, [itemName, showSuggestions]);

  const handleApplyFilter = (newId: string) => {
    const cleanId = newId.trim();
    setSavedChatId(cleanId);
    setTelegramChatId(cleanId);
    if (cleanId) {
      localStorage.setItem('radar_telegram_id', cleanId);
      fetchAlerts(cleanId);
    } else {
      localStorage.removeItem('radar_telegram_id');
      setAlerts([]);
    }
  };

  const handleCreateAlert = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanId = (savedChatId || telegramChatId).trim();
    if (!itemName.trim() || !targetPrice) return;

    if (!cleanId) {
      setErrorMsg('Сначала привяжите Telegram по QR-коду или введите ID вручную.');
      return;
    }

    setLoading(true);
    setErrorMsg(null);

    const { error } = await supabase.from('price_alerts').insert([
      {
        item_name: itemName.trim(),
        target_price: Number(targetPrice),
        payment_url: null,
        telegram_chat_id: cleanId,
        status: 'active',
        price_history: [],
      },
    ]);

    if (error) setErrorMsg(`Не удалось сохранить цель: ${error.message}`);
    else {
      localStorage.setItem('radar_telegram_id', cleanId);
      setSavedChatId(cleanId);
      setItemName('');
      setTargetPrice('');
      setShowSuggestions(false);
      await fetchAlerts(cleanId);
    }
    setLoading(false);
  };

  const handleCheckNow = async () => {
    if (!savedChatId) return;
    setCheckingPrices(true);
    try {
      await fetch('/api/cron');
      await fetchAlerts(savedChatId);
    } finally {
      setCheckingPrices(false);
    }
  };

  const handleDeleteAlert = async (id: string) => {
    const { error } = await supabase
      .from('price_alerts')
      .delete()
      .eq('id', id)
      .eq('telegram_chat_id', savedChatId);
    if (!error) setAlerts((prev) => prev.filter((item) => item.id !== id));
  };
  return (
    <main className="min-h-screen bg-slate-950 text-slate-100 py-10 px-4">
      <div className="max-w-3xl mx-auto space-y-10">
        <header className="space-y-3">
          <div className="inline-block px-3 py-1 text-xs font-medium rounded-full bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
            Бесплатный трекер скидок • Уведомления в Telegram без привязки карт
          </div>
          <h1 className="text-3xl sm:text-4xl font-bold tracking-tight">Радар цен на игры и подписки</h1>
          <p className="text-slate-400 text-sm sm:text-base leading-relaxed">
            Укажите желаемую цену в рублях на игру в Steam или подписку на нейросети — бот проверит 5 площадок и пришлёт прямую ссылку на самую низкую цену в Telegram.
          </p>
        </header>
<LiveDeals
          onSelectDeal={(title, price) => {
            setItemName(title);
            setTargetPrice(String(price));
            setShowSuggestions(false);
            window.scrollTo({ top: 0, behavior: 'smooth' });
          }}
        />
        <section className="bg-slate-900 border border-slate-800 rounded-2xl p-6 shadow-xl">
          <h2 className="text-lg font-semibold mb-4">Новая цель отслеживания</h2>
          {errorMsg && <div className="mb-4 p-3 rounded-lg bg-red-500/10 border border-red-500/30 text-red-300 text-sm">{errorMsg}</div>}
          <form onSubmit={handleCreateAlert} className="space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="relative space-y-2">
                <div>
                  <label className="block text-sm text-slate-300 mb-1">Название игры или подписки *</label>
                  <input
                    type="text" required autoComplete="off" placeholder="Начните вводить название..."
                    value={itemName}
                    onChange={(e) => { setItemName(e.target.value); setShowSuggestions(true); }}
                    onBlur={() => setTimeout(() => setShowSuggestions(false), 150)}
                    className="w-full rounded-xl bg-slate-950 border border-slate-700 px-3.5 py-2.5 text-sm focus:outline-none focus:border-emerald-500"
                  />
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-[11px] text-slate-500">Например:</span>
                  {QUICK_EXAMPLES.map((example) => (
                    <button key={example} type="button" onClick={() => { setItemName(example); setShowSuggestions(false); }} className="text-[11px] px-2 py-0.5 rounded-md bg-slate-800/80 hover:bg-slate-700 text-slate-300 transition cursor-pointer">
                      {example}
                    </button>
                  ))}
                </div>
                {showSuggestions && suggestions.length > 0 && (
                  <ul className="absolute z-20 left-0 right-0 top-[68px] bg-slate-900 border border-slate-700 rounded-xl shadow-2xl overflow-hidden">
                    {suggestions.map((title) => (
                      <li key={title}>
                        <button type="button" onMouseDown={() => { setItemName(title); setShowSuggestions(false); }} className="w-full text-left px-3.5 py-2 text-sm text-slate-200 hover:bg-emerald-500/20 hover:text-emerald-300 transition cursor-pointer">
                          {title}
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              <div>
                <label className="block text-sm text-slate-300 mb-1">Желаемая цена (₽) *</label>
                <input type="number" required min="1" placeholder="1500" value={targetPrice} onChange={(e) => setTargetPrice(e.target.value)} className="w-full rounded-xl bg-slate-950 border border-slate-700 px-3.5 py-2.5 text-sm focus:outline-none focus:border-emerald-500" />
              </div>
            </div>

            {!savedChatId ? (
              <div className="space-y-2">
                <TelegramQrAuth onLinked={(id) => handleApplyFilter(id)} />
                <button type="button" onClick={() => setShowManualId((prev) => !prev)} className="text-xs text-slate-400 hover:text-slate-200 underline cursor-pointer">
                  {showManualId ? 'Скрыть ручной ввод ID' : 'У меня уже есть числовой Telegram ID (ввести вручную)'}
                </button>
                {showManualId && (
                  <div className="flex gap-2 max-w-sm">
                    <input type="text" placeholder="Например: 8021562772" value={telegramChatId} onChange={(e) => setTelegramChatId(e.target.value)} className="flex-1 rounded-xl bg-slate-950 border border-slate-700 px-3.5 py-2 text-sm focus:outline-none focus:border-emerald-500" />
                    <button type="button" onClick={() => handleApplyFilter(telegramChatId)} className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-medium cursor-pointer">Войти</button>
                  </div>
                )}
              </div>
            ) : (
              <div className="flex items-center justify-between bg-emerald-500/10 border border-emerald-500/25 rounded-xl px-4 py-2.5 text-xs text-emerald-300">
                <span>✅ Telegram привязан (ID: <strong>{savedChatId}</strong>)</span>
                <button type="button" onClick={() => handleApplyFilter('')} className="underline hover:text-white cursor-pointer">Отвязать / сменить</button>
              </div>
            )}

            <button type="submit" disabled={loading} className="w-full md:w-auto px-6 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 text-slate-950 font-semibold text-sm transition cursor-pointer">
              {loading ? 'Сохранение...' : 'Поставить на радар'}
            </button>
          </form>
        </section>

        <section className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-lg font-semibold">Мои цели {savedChatId ? `(${alerts.length})` : ''}</h2>
            {savedChatId && (
              <div className="flex items-center gap-3">
                <button onClick={handleCheckNow} disabled={checkingPrices} className="text-xs px-3 py-1.5 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 border border-emerald-500/30 transition cursor-pointer disabled:opacity-50">
                  {checkingPrices ? 'Проверяем цены...' : 'Проверить цены сейчас'}
                </button>
                <button onClick={() => fetchAlerts(savedChatId)} className="text-xs text-slate-400 hover:text-slate-200 cursor-pointer">Обновить список</button>
              </div>
            )}
          </div>

          {!savedChatId ? (
            <div className="bg-slate-900/50 border border-slate-800 rounded-2xl p-6 text-center text-sm text-slate-400">
              Отсканируйте QR-код выше, чтобы привязать Telegram и увидеть ваши отслеживаемые цели.
            </div>
          ) : fetching ? (
            <p className="text-sm text-slate-400">Загрузка ваших целей...</p>
          ) : alerts.length === 0 ? (
            <div className="bg-slate-900/50 border border-slate-800 rounded-2xl p-8 text-center text-sm text-slate-400">
              У вас пока нет активных целей. Выберите игру или подписку из примеров выше и поставьте на радар.
            </div>
          ) : (
            <div className="space-y-3">
              {alerts.map((alert) => (
                <div key={alert.id} className="bg-slate-900 border border-slate-800 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <span className="font-medium text-slate-100">{alert.item_name}</span>
                      <span className={`text-xs px-2 py-0.5 rounded-full ${alert.status === 'triggered' ? 'bg-emerald-500/20 text-emerald-300' : 'bg-amber-500/15 text-amber-300'}`}>
                        {alert.status === 'triggered' ? 'Цена достигнута' : 'Ожидает снижения'}
                      </span>
                    </div>
                    <p className="text-sm text-slate-400">
                      Цель: <strong className="text-emerald-400">{alert.target_price} ₽</strong>
                      {alert.current_price !== null && ` • Текущая: ${alert.current_price} ₽`}
                    </p>
                    {alert.payment_url && (
                      <div className="flex items-center gap-2 pt-0.5">
                        <span className="text-xs px-2 py-0.5 rounded bg-sky-500/15 text-sky-300 border border-sky-500/20">Лучшая цена: {getStoreName(alert.payment_url)}</span>
                        <a href={alert.payment_url} target="_blank" rel="noopener noreferrer" className="text-xs text-sky-400 hover:underline">Перейти к покупке →</a>
                      </div>
                    )}
                    <PriceChart history={alert.price_history} targetPrice={alert.target_price} />
                  </div>
                  <button onClick={() => handleDeleteAlert(alert.id)} className="self-start sm:self-center text-xs px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-red-500/20 hover:text-red-300 text-slate-400 transition cursor-pointer">Удалить</button>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="border-t border-slate-800 pt-8 space-y-4 text-sm text-slate-400">
          <h2 className="text-lg font-semibold text-slate-200">Как работает «Радар цен» и частые вопросы (FAQ)</h2>
          <p>
            Сервис работает без привязки банковских карт и автосписаний. Система мониторит цены на игры в Steam (РФ и Казахстан) и подписки на нейросети (ChatGPT Plus, Claude, Midjourney) через Plati.market, GGSEL и WMcentre. Когда цена достигает цели, бот @price_radafd_bot присылает ссылку на оплату в Telegram.
          </p>
        </section>
      </div>
    </main>
  );
}
