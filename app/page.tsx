
'use client';

import { useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';

interface PriceAlert {
  id: string;
  item_name: string;
  target_price: number;
  current_price: number | null;
  payment_url: string | null;
  telegram_chat_id: string;
  status: string;
  created_at: string;
}

export default function HomePage() {
  const [alerts, setAlerts] = useState<PriceAlert[]>([]);
  const [itemName, setItemName] = useState('');
  const [targetPrice, setTargetPrice] = useState('');
  const [paymentUrl, setPaymentUrl] = useState('');
  const [telegramChatId, setTelegramChatId] = useState('');
  const [loading, setLoading] = useState(false);
  const [fetching, setFetching] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const fetchAlerts = async () => {
    setFetching(true);
    const { data, error } = await supabase
      .from('price_alerts')
      .select('*')
      .order('created_at', { ascending: false });

    if (error) {
      setErrorMsg(`Ошибка загрузки: ${error.message}`);
    } else {
      setAlerts(data || []);
      setErrorMsg(null);
    }
    setFetching(false);
  };

  useEffect(() => {
    fetchAlerts();
  }, []);

  const handleCreateAlert = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!itemName.trim() || !targetPrice || !telegramChatId.trim()) return;

    setLoading(true);
    setErrorMsg(null);

    const { error } = await supabase.from('price_alerts').insert([
      {
        item_name: itemName.trim(),
        target_price: Number(targetPrice),
        payment_url: paymentUrl.trim() || null,
        telegram_chat_id: telegramChatId.trim(),
        status: 'active',
      },
    ]);

    if (error) {
      setErrorMsg(`Не удалось сохранить цель: ${error.message}`);
    } else {
      setItemName('');
      setTargetPrice('');
      setPaymentUrl('');
      await fetchAlerts();
    }

    setLoading(false);
  };

  const handleDeleteAlert = async (id: string) => {
    const { error } = await supabase.from('price_alerts').delete().eq('id', id);
    if (!error) {
      setAlerts((prev) => prev.filter((item) => item.id !== id));
    }
  };

  return (
    <main className="min-h-screen bg-slate-950 text-slate-100 py-10 px-4">
      <div className="max-w-3xl mx-auto space-y-8">
        <header className="space-y-2">
          <div className="inline-block px-3 py-1 text-xs font-medium rounded-full bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
            Деньги по условию • Без автосписаний
          </div>
          <h1 className="text-3xl font-bold tracking-tight">Радар цен</h1>
          <p className="text-slate-400 text-sm">
            Задайте желаемую цену на игру, подписку или услугу. Когда цена опустится до цели, вы получите ссылку на оплату в Telegram.
          </p>
        </header>

        <section className="bg-slate-900 border border-slate-800 rounded-2xl p-6 shadow-xl">
          <h2 className="text-lg font-semibold mb-4">Новая цель отслеживания</h2>

          {errorMsg && (
            <div className="mb-4 p-3 rounded-lg bg-red-500/10 border border-red-500/30 text-red-300 text-sm">
              {errorMsg}
            </div>
          )}

          <form onSubmit={handleCreateAlert} className="space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-sm text-slate-300 mb-1">
                  Товар или подписка *
                </label>
                <input
                  type="text"
                  required
                  placeholder="Например: Cyberpunk 2077 или ChatGPT Plus"
                  value={itemName}
                  onChange={(e) => setItemName(e.target.value)}
                  className="w-full rounded-xl bg-slate-950 border border-slate-700 px-3.5 py-2.5 text-sm focus:outline-none focus:border-emerald-500"
                />
              </div>

              <div>
                <label className="block text-sm text-slate-300 mb-1">
                  Целевая цена (₽) *
                </label>
                <input
                  type="number"
                  required
                  min="1"
                  placeholder="1500"
                  value={targetPrice}
                  onChange={(e) => setTargetPrice(e.target.value)}
                  className="w-full rounded-xl bg-slate-950 border border-slate-700 px-3.5 py-2.5 text-sm focus:outline-none focus:border-emerald-500"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-sm text-slate-300 mb-1">
                  Ваш Telegram ID или @username *
                </label>
                <input
                  type="text"
                  required
                  placeholder="123456789 или @username"
                  value={telegramChatId}
                  onChange={(e) => setTelegramChatId(e.target.value)}
                  className="w-full rounded-xl bg-slate-950 border border-slate-700 px-3.5 py-2.5 text-sm focus:outline-none focus:border-emerald-500"
                />
              </div>

              <div>
                <label className="block text-sm text-slate-300 mb-1">
                  Ссылка на товар / оплату (необязательно)
                </label>
                <input
                  type="url"
                  placeholder="https://..."
                  value={paymentUrl}
                  onChange={(e) => setPaymentUrl(e.target.value)}
                  className="w-full rounded-xl bg-slate-950 border border-slate-700 px-3.5 py-2.5 text-sm focus:outline-none focus:border-emerald-500"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full md:w-auto px-6 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 text-slate-950 font-semibold text-sm transition cursor-pointer"
            >
              {loading ? 'Сохранение...' : 'Поставить на радар'}
            </button>
          </form>
        </section>

        <section className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-semibold">Активные цели ({alerts.length})</h2>
            <button
              onClick={fetchAlerts}
              className="text-xs text-slate-400 hover:text-slate-200 cursor-pointer"
            >
              Обновить список
            </button>
          </div>

          {fetching ? (
            <p className="text-sm text-slate-400">Загрузка целей из базы...</p>
          ) : alerts.length === 0 ? (
            <div className="bg-slate-900/50 border border-slate-800 rounded-2xl p-8 text-center text-sm text-slate-400">
              Пока нет ни одной цели. Добавьте первый товар выше, чтобы проверить связь с Supabase.
            </div>
          ) : (
            <div className="space-y-3">
              {alerts.map((alert) => (
                <div
                  key={alert.id}
                  className="bg-slate-900 border border-slate-800 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                >
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <span className="font-medium text-slate-100">{alert.item_name}</span>
                      <span
                        className={`text-xs px-2 py-0.5 rounded-full ${
                          alert.status === 'triggered'
                            ? 'bg-emerald-500/20 text-emerald-300'
                            : 'bg-amber-500/15 text-amber-300'
                        }`}
                      >
                        {alert.status === 'triggered' ? 'Цена достигнута' : 'Ожидает снижения'}
                      </span>
                    </div>
                    <p className="text-sm text-slate-400">
                      Цель: <strong className="text-emerald-400">{alert.target_price} ₽</strong>
                      {alert.current_price !== null && ` • Текущая: ${alert.current_price} ₽`}
                      {' • '}Telegram: <span className="text-slate-300">{alert.telegram_chat_id}</span>
                    </p>
                    {alert.payment_url && (
                      <a
                        href={alert.payment_url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-block text-xs text-sky-400 hover:underline"
                      >
                        Открыть страницу товара →
                      </a>
                    )}
                  </div>

                  <button
                    onClick={() => handleDeleteAlert(alert.id)}
                    className="self-start sm:self-center text-xs px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-red-500/20 hover:text-red-300 text-slate-400 transition cursor-pointer"
                  >
                    Удалить
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </main>
  );
}