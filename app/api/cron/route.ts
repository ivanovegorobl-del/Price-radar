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

// Актуальный курс KZT -> RUB (с резервным значением)
async function getKztToRubRate(): Promise<number> {
  try {
    const host = ['www', 'cbr-xml-daily', 'ru'].join('.');
    const res = await fetch(`https://${host}/daily_json.js`, {
      next: { revalidate: 3600 },
    });
    if (res.ok) {
      const data = await res.json();
      const kzt = data?.Valute?.KZT;
      if (kzt?.Value && kzt?.Nominal) {
        return kzt.Value / kzt.Nominal;
      }
    }
  } catch {
    // Используем резервный курс, если ЦБ РФ временно недоступен
  }
  return 0.19;
}

// Источники 1 и 2: Steam РФ (RUB) и Steam Казахстан (KZT -> RUB)
async function searchSteamRegions(
  itemName: string,
  existingUrl: string | null,
  kztRate: number
): Promise<PriceResult[]> {
  const host = ['store', 'steampowered', 'com'].join('.');
  const results: PriceResult[] = [];

  try {
    let appId: string | null = null;

    if (existingUrl) {
      const match = existingUrl.match(/steampowered\.com\/app\/(\d+)/i);
      if (match) appId = match[1];
    }

    if (!appId && !existingUrl) {
      const searchUrl = `https://${host}/api/storesearch/?term=${encodeURIComponent(
        itemName
      )}&l=russian&cc=kz`;
      const searchRes = await fetch(searchUrl, { cache: 'no-store' });
      const searchData = await searchRes.json();
      if (searchData?.items?.[0]?.id) {
        appId = String(searchData.items[0].id);
      }
    }

    if (!appId) return results;

    const gameUrl = existingUrl || `https://${host}/app/${appId}`;

    // Параллельно запрашиваем цену в РФ и Казахстане
    const [ruRes, kzRes] = await Promise.all([
      fetch(
        `https://${host}/api/appdetails?appids=${appId}&cc=ru&filters=price_overview`,
        { cache: 'no-store' }
      ),
      fetch(
        `https://${host}/api/appdetails?appids=${appId}&cc=kz&filters=price_overview`,
        { cache: 'no-store' }
      ),
    ]);

    const [ruData, kzData] = await Promise.all([ruRes.json(), kzRes.json()]);

    const ruPrice = ruData?.[appId]?.data?.price_overview?.final;
    if (typeof ruPrice === 'number') {
      results.push({
        price: Math.round(ruPrice / 100),
        url: gameUrl,
        source: 'Steam РФ',
      });
    }

    const kzPrice = kzData?.[appId]?.data?.price_overview?.final;
    if (typeof kzPrice === 'number') {
      const rubFromKzt = Math.round((kzPrice / 100) * kztRate);
      results.push({
        price: rubFromKzt,
        url: gameUrl,
        source: 'Steam КЗ (~₽)',
      });
    }
  } catch (e) {
    console.error('Ошибка Steam API:', e);
  }

  return results;
}

// Источник 3: Plati.market
async function searchPlati(itemName: string): Promise<PriceResult | null> {
  const host = ['plati', 'market'].join('.');
  try {
    const url = `https://${host}/api/search.ashx?query=${encodeURIComponent(
      itemName
    )}&pagesize=8&visibleOnly=true&response=json`;

    const res = await fetch(url, {
      headers: { Accept: 'application/json', 'User-Agent': 'Mozilla/5.0' },
      cache: 'no-store',
    });
    if (!res.ok) return null;

    const data = await res.json();
    const valid = (data?.items || [])
      .filter(
        (i: { price_rur?: number; id?: number | string }) =>
          typeof i.price_rur === 'number' && i.price_rur >= 100 && i.id
      )
      .sort(
        (a: { price_rur: number }, b: { price_rur: number }) =>
          a.price_rur - b.price_rur
      );

    if (valid.length > 0) {
      return {
        price: Math.round(valid[0].price_rur),
        url: `https://${host}/itm/${valid[0].id}`,
        source: 'Plati.market',
      };
    }
  } catch (e) {
    console.error('Ошибка Plati.market:', e);
  }
  return null;
}

// Источники 4 и 5: GGSEL и WMcentre (через витрины Digiseller)
async function searchDigisellerPartner(
  itemName: string,
  domainParts: string[],
  sourceName: string,
  agentId: string
): Promise<PriceResult | null> {
  const host = domainParts.join('.');
  const apiHost = ['api', 'digiseller', 'ru'].join('.');

  try {
    const url = `https://${apiHost}/api/products/search?query=${encodeURIComponent(
      itemName
    )}&currency=RUR&pagesize=8&order=price_asc&lang=ru-RU&agent=${agentId}`;

    const res = await fetch(url, {
      headers: { Accept: 'application/json' },
      cache: 'no-store',
    });
    if (!res.ok) return null;

    const data = await res.json();
    const products = data?.product || data?.products || [];
    const valid = products.find(
      (p: { price?: number; id?: number | string }) =>
        typeof p.price === 'number' && p.price >= 100 && p.id
    );

    if (valid) {
      return {
        price: Math.round(valid.price),
        url: `https://${host}/itm/${valid.id}`,
        source: sourceName,
      };
    }
  } catch (e) {
    console.error(`Ошибка ${sourceName}:`, e);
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

  const kztRate = await getKztToRubRate();
  let triggeredCount = 0;
  const errors: string[] = [];
  const tgHost = ['api', 'telegram', 'org'].join('.');

  for (const alert of alerts || []) {
    // Запускаем поиск по всем 5 источникам одновременно
    const [steamResults, platiResult, ggselResult, wmResult] =
      await Promise.all([
        searchSteamRegions(alert.item_name, alert.payment_url, kztRate),
        alert.payment_url ? Promise.resolve(null) : searchPlati(alert.item_name),
        alert.payment_url
          ? Promise.resolve(null)
          : searchDigisellerPartner(
              alert.item_name,
              ['ggsel', 'net'],
              'GGSEL',
              '639434'
            ),
        alert.payment_url
          ? Promise.resolve(null)
          : searchDigisellerPartner(
              alert.item_name,
              ['wmcentre', 'net'],
              'WMcentre',
              '14132'
            ),
      ]);

    const allCandidates: PriceResult[] = [
      ...steamResults,
      ...(platiResult ? [platiResult] : []),
      ...(ggselResult ? [ggselResult] : []),
      ...(wmResult ? [wmResult] : []),
    ];

    // Выбираем самое дешёвое предложение из всех 5 площадок
    allCandidates.sort((a, b) => a.price - b.price);
    const bestOffer = allCandidates[0] || null;

    if (bestOffer) {
      await supabase
        .from('price_alerts')
        .update({
          current_price: bestOffer.price,
          payment_url: bestOffer.url,
        })
        .eq('id', alert.id);
    }

    const actualPrice = bestOffer?.price ?? alert.current_price;
    const finalUrl = bestOffer?.url ?? alert.payment_url;
    const sourceLabel = bestOffer?.source ? ` (${bestOffer.source})` : '';

    if (actualPrice !== null && actualPrice <= alert.target_price) {
      const text = [
        `🎯 *Цена достигла цели!*`,
        ``,
        `📦 *Товар:* ${alert.item_name}${sourceLabel}`,
        `💰 *Лучшая цена:* ${actualPrice} ₽ (ваша цель: ${alert.target_price} ₽)`,
        finalUrl ? `🔗 [Перейти к оплате](${finalUrl})` : '',
      ]
        .filter(Boolean)
        .join('\n');

      const telegramUrl = `https://${tgHost}/bot${botToken}/sendMessage`;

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
    sources: 5,
    checked: alerts?.length || 0,
    triggered: triggeredCount,
    errors,
  });
}