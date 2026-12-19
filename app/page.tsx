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
function getStoreName(url: string | null): string | null {
  if (!url) return null;
  if (url.includes('steampowered.com')) return 'Steam';
  if (url.includes('plati.market')) return 'Plati.market';
  if (url.includes('ggsel.net')) return 'GGSEL';
  if (url.includes('wmcentre.net')) return 'WMcentre';
  return 'Магазин';
}
export default function HomePage() {
  const [alerts, setAlerts] = useState<PriceAlert[]>([]);
  const [itemName, setItemName] = useState('');
  const [targetPrice, setTargetPrice] = useState('');
  const [paymentUrl, setPaymentUrl] = useState('');
  const [telegramChatId, setTelegramChatId] = useState('');
  const [loading, setLoading] = useState(false);
  const [checkingPrices, setCheckingPrices] = useState(false);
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

  const handleCheckNow = async () => {
    setCheckingPrices(true);
    try {
      await fetch('/api/cron');
      await fetchAlerts();
    } finally {
      setCheckingPrices(false);
    }
  };

  const handleDeleteAlert = async (id: string) => {
    const { error } = await supabase.from('price_alerts').delete().eq('id', id);
    if (!error) {
      setAlerts((prev) => prev.filter((item) => item.id !== id));
    }
  };

  return (
    <main className="min-h-screen bg-slate-950 text-slate-100 py-10 px-4">
      <div className="max-w-3xl mx-auto space-y-10">
        <header className="space-y-3">
          <div className="inline-block px-3 py-1 text-xs font-medium rounded-full bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
            Деньги по условию • Без автосписаний и привязки карты
          </div>
          <h1 className="text-3xl sm:text-4xl font-bold tracking-tight">
            Радар цен на игры и подписки в СНГ
          </h1>
          <p className="text-slate-400 text-sm sm:text-base leading-relaxed">
            Умный трекер скидок для Steam и цифровых площадок (Plati.market). Укажите желаемую цену в рублях на игру или подписку на нейросети — бот проверит стоимость и пришлёт прямую ссылку на оплату в Telegram, когда цена снизится.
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
                  Название игры или подписки *
                </label>
                <input
                  type="text"
                  required
                  placeholder="Например: Rust, Cyberpunk 2077 или ChatGPT Plus"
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
                  Ваш числовой Telegram ID *
                </label>
                <input
                  type="text"
                  required
                  placeholder="Например: 8021562772 (узнать в @userinfobot)"
                  value={telegramChatId}
                  onChange={(e) => setTelegramChatId(e.target.value)}
                  className="w-full rounded-xl bg-slate-950 border border-slate-700 px-3.5 py-2.5 text-sm focus:outline-none focus:border-emerald-500"
                />
              </div>

              <div>
                <label className="block text-sm text-slate-300 mb-1">
                  Прямая ссылка (необязательно — найдём сами)
                </label>
                <input
                  type="url"
                  placeholder="https://steampowered.com..."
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
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-lg font-semibold">Активные цели ({alerts.length})</h2>
            <div className="flex items-center gap-3">
              <button
                onClick={handleCheckNow}
                disabled={checkingPrices}
                className="text-xs px-3 py-1.5 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 border border-emerald-500/30 transition cursor-pointer disabled:opacity-50"
              >
                {checkingPrices ? 'Проверяем цены...' : 'Проверить цены сейчас'}
              </button>
              <button
                onClick={fetchAlerts}
                className="text-xs text-slate-400 hover:text-slate-200 cursor-pointer"
              >
                Обновить список
              </button>
            </div>
          </div>

          {fetching ? (
            <p className="text-sm text-slate-400">Загрузка целей из базы...</p>
          ) : alerts.length === 0 ? (
            <div className="bg-slate-900/50 border border-slate-800 rounded-2xl p-8 text-center text-sm text-slate-400">
              Пока нет ни одной цели. Добавьте игру (например, Rust) или подписку (ChatGPT Plus) выше.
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
                      <div className="flex items-center gap-2 pt-0.5">
                        <span className="text-xs px-2 py-0.5 rounded bg-sky-500/15 text-sky-300 border border-sky-500/20">
                          Лучшая цена: {getStoreName(alert.payment_url)}
                        </span>
                        <a
                          href={alert.payment_url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-xs text-sky-400 hover:underline"
                        >
                         Перейти к покупке →
                        </a>
                      </div>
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

        <section className="bg-slate-900/60 border border-slate-800 rounded-2xl p-6 space-y-6">
          <div className="space-y-2">
            <h2 className="text-lg font-semibold text-slate-100">
              Как работает «Радар цен»
            </h2>
            <p className="text-sm text-slate-400 leading-relaxed">
              Сервис работает по принципу «деньги по условию»: вы не привязываете банковскую карту и не замораживаете средства на счёте. Система автоматически мониторит стоимость игр в Steam (регион РФ) и цифровых подписок на нейросети и сервисы в СНГ через Plati.market. Как только цена опускается до вашего порога, Telegram-бот отправляет уведомление со ссылкой на покупку.
            </p>
          </div>

          <div className="space-y-4">
            <h2 className="text-lg font-semibold text-slate-100">
              Частые вопросы (FAQ)
            </h2>

            <div className="space-y-3 text-sm">
              <div className="p-4 rounded-xl bg-slate-950/70 border border-slate-800/80 space-y-1">
                <h3 className="font-medium text-slate-200">
                  Как отследить скидку на игру в Steam в рублях?
                </h3>
                <p className="text-slate-400">
                  Введите точное название игры на латинице (например, Rust или Cyberpunk 2077), укажите желаемую цену в рублях и свой Telegram ID. Радар сам найдёт игру в российском Steam и уведомит о снижении цены.
                </p>
              </div>

              <div className="p-4 rounded-xl bg-slate-950/70 border border-slate-800/80 space-y-1">
                <h3 className="font-medium text-slate-200">
                  Можно ли отслеживать подписки на нейросети (ChatGPT, Claude, Midjourney)?
                </h3>
                <p className="text-slate-400">
                  Да. Если товара нет в российском Steam, радар автоматически ищет минимальную цену в рублях среди проверенных продавцов цифровых подписок на Plati.market и присылает прямую ссылку на оплату.
                </p>
              </div>

              <div className="p-4 rounded-xl bg-slate-950/70 border border-slate-800/80 space-y-1">
                <h3 className="font-medium text-slate-200">
                  Списываются ли деньги автоматически при срабатывании цели?
                </h3>
                <p className="text-slate-400">
                  Нет. Сервис не запрашивает данные банковских карт и не удерживает средства. Вы получаете сообщение в Telegram и сами решаете, переходить ли по ссылке для оплаты.
                </p>
              </div>

              <div className="p-4 rounded-xl bg-slate-950/70 border border-slate-800/80 space-y-1">
                <h3 className="font-medium text-slate-200">
                  Как узнать свой числовой Telegram ID и включить уведомления?
                </h3>
                <p className="text-slate-400">
                  Откройте бота @userinfobot в Telegram, чтобы скопировать ваш числовой ID, а затем обязательно нажмите «Запустить» (/start) в диалоге с ботом @price_radafd_bot, чтобы он мог присылать вам сообщения.
                </p>
              </div>
            </div>
          </div>
        </section>
      </div>
    </main>
  );
}    