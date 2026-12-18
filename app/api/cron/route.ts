import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
);

async function getSteamPriceRub(url: string | null): Promise<number | null> {
  if (!url) return null;

  const match = url.match(/store\.steampowered\.com\/app\/(\d+)/i);
  if (!match) return null;

  const appId = match[1];

  try {
    const apiUrl = `https://steampowered.com{appId}&cc=ru&filters=price_overview`;
    const res = await fetch(apiUrl, { cache: 'no-store' });
    const data = await res.json();

    const priceOverview = data?.[appId]?.data?.price_overview;
    if (priceOverview && typeof priceOverview.final === 'number') {
      // Steam отдаёт цену в копейках, переводим в рубли
      return Math.round(priceOverview.final / 100);
    }
  } catch (e) {
    console.error('Ошибка получения цены Steam:', e);
  }

  return null;
}

export async function GET() {
  const botToken = process.env.TELEGRAM_BOT_TOKEN;

  if (!botToken) {
    return NextResponse.json(
      { error: 'Не задан TELEGRAM_BOT_TOKEN' },
      { status: 500 }
    );
  }

  const { data: alerts, error } = await supabase
    .from('price_alerts')
    .select('*')
    .eq('status', 'active');

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  let triggeredCount = 0;
  const errors: string[] = [];

  for (const alert of alerts || []) {
    // 1. Пробуем узнать реальную цену из Steam по ссылке
    const steamPrice = await getSteamPriceRub(alert.payment_url);

    // Если это ссылка на Steam — обновляем текущую цену в базе в любом случае
    if (steamPrice !== null) {
      await supabase
        .from('price_alerts')
        .update({ current_price: steamPrice })
        .eq('id', alert.id);
    }

    // Определяем актуальную цену для сравнения (если не Steam — берём current_price из базы)
    const actualPrice = steamPrice ?? alert.current_price;

    // Если актуальная цена известна и она меньше или равна целевой — шлём уведомление
    if (actualPrice !== null && actualPrice <= alert.target_price) {
      const text = [
        `🎯 *Цена достигла цели!*`,
        ``,
        `📦 *Товар:* ${alert.item_name}`,
        `💰 *Текущая цена:* ${actualPrice} ₽ (ваша цель: ${alert.target_price} ₽)`,
        alert.payment_url ? `🔗 [Перейти к оплате](${alert.payment_url})` : '',
      ]
        .filter(Boolean)
        .join('\n');

      const telegramUrl =
        'https://' + 'api.telegram.org/bot' + botToken + '/sendMessage';

      const tgRes = await fetch(telegramUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          chat_id: alert.telegram_chat_id,
          text,
          parse_mode: 'Markdown',
        }),
      });

      const tgData = await tgRes.json();

      if (tgData.ok) {
        await supabase
          .from('price_alerts')
          .update({
            status: 'triggered',
            current_price: actualPrice,
          })
          .eq('id', alert.id);

        triggeredCount++;
      } else {
        errors.push(`ID ${alert.id}: ${tgData.description}`);
      }
    }
  }

  return NextResponse.json({
    ok: true,
    checked: alerts?.length || 0,
    triggered: triggeredCount,
    errors,
  });
}