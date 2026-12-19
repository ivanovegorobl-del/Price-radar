import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
);

interface PriceResult {
  price: number;
  url: string;
  source: string;
}

async function findSteamPrice(
  itemName: string,
  existingUrl: string | null
): Promise<PriceResult | null> {
  const host = ['store', 'steampowered', 'com'].join('.');

  try {
    let appId: string | null = null;

    if (existingUrl) {
      const match = existingUrl.match(/steampowered\.com\/app\/(\d+)/i);
      if (match) appId = match[1];
    }

    if (!appId && !existingUrl) {
      const searchUrl =
        'https://' +
        host +
        '/api/storesearch/?term=' +
        encodeURIComponent(itemName) +
        '&l=russian&cc=ru';

      const searchRes = await fetch(searchUrl, { cache: 'no-store' });
      const searchData = await searchRes.json();
      const firstItem = searchData?.items?.[0];

      if (firstItem?.id) {
        appId = String(firstItem.id);
      }
    }

    if (!appId) return null;

    const detailsUrl =
      'https://' +
      host +
      '/api/appdetails?appids=' +
      appId +
      '&cc=ru&filters=price_overview';

    const detailsRes = await fetch(detailsUrl, { cache: 'no-store' });
    const detailsData = await detailsRes.json();

    const priceOverview = detailsData?.[appId]?.data?.price_overview;
    if (priceOverview && typeof priceOverview.final === 'number') {
      return {
        price: Math.round(priceOverview.final / 100),
        url: existingUrl || 'https://' + host + '/app/' + appId,
        source: 'Steam',
      };
    }
  } catch (e) {
    console.error('Ошибка поиска в Steam:', e);
  }

  return null;
}

async function findPlatiPrice(itemName: string): Promise<PriceResult | null> {
  const apiHost = ['api', 'digiseller', 'ru'].join('.');
  const marketHost = ['plati', 'market'].join('.');

  try {
    const apiUrl =
      'https://' +
      apiHost +
      '/api/products/search?query=' +
      encodeURIComponent(itemName) +
      '&currency=RUR&pagesize=5&order=price_asc&lang=ru-RU';

    const res = await fetch(apiUrl, {
      headers: { Accept: 'application/json' },
      cache: 'no-store',
    });

    if (!res.ok) return null;
    const data = await res.json();

    const products = data?.product || data?.products || [];
    const validProduct = products.find(
      (p: { price?: number; id?: number | string }) =>
        typeof p.price === 'number' && p.price > 10 && p.id
    );

    if (validProduct) {
      return {
        price: Math.round(validProduct.price),
        url: 'https://' + marketHost + '/itm/' + validProduct.id,
        source: 'Plati.market',
      };
    }
  } catch (e) {
    console.error('Ошибка поиска в Plati.market:', e);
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
  const tgHost = ['api', 'telegram', 'org'].join('.');

  for (const alert of alerts || []) {
    let found = await findSteamPrice(alert.item_name, alert.payment_url);

    if (!found && !alert.payment_url) {
      found = await findPlatiPrice(alert.item_name);
    }

    if (found) {
      await supabase
        .from('price_alerts')
        .update({
          current_price: found.price,
          payment_url: found.url,
        })
        .eq('id', alert.id);
    }

    const actualPrice = found?.price ?? alert.current_price;
    const finalUrl = found?.url ?? alert.payment_url;
    const sourceLabel = found?.source ? ` (${found.source})` : '';

    if (actualPrice !== null && actualPrice <= alert.target_price) {
      const text = [
        `🎯 *Цена достигла цели!*`,
        ``,
        `📦 *Товар:* ${alert.item_name}${sourceLabel}`,
        `💰 *Текущая цена:* ${actualPrice} ₽ (ваша цель: ${alert.target_price} ₽)`,
        finalUrl ? `🔗 [Перейти к оплате](${finalUrl})` : '',
      ]
        .filter(Boolean)
        .join('\n');

      const telegramUrl =
        'https://' + tgHost + '/bot' + botToken + '/sendMessage';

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