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

const ALWAYS_BANNED_WORDS = [
  'аккаунт',
  'account',
  'аренда',
  'оффлайн',
  'offline',
  'общий',
  'rent',
  'пополнение',
  'макрос',
  'macro',
  'чит',
  'cheat',
  'hack',
  'гайд',
  'guide',
  'скин',
  'skin',
  'буст',
  'boost',
  'валюта',
  'coins',
];

const ADDON_WORDS = [
  'dlc',
  'дополнение',
  'phantom liberty',
  'pack',
  'пак',
  'bundle',
  'набор',
  'set',
  'soundtrack',
  'ost',
  'season pass',
];

const GAME_REQUIRED_WORDS = ['steam', 'гифт', 'gift', 'ключ', 'key'];

function isCleanOffer(
  title: string | undefined,
  mustBeGame: boolean,
  userQuery: string
): boolean {
  if (!title) return !mustBeGame;
  const lowerTitle = title.toLowerCase();
  const lowerQuery = userQuery.toLowerCase();

  if (ALWAYS_BANNED_WORDS.some((word) => lowerTitle.includes(word))) {
    return false;
  }

  for (const addon of ADDON_WORDS) {
    if (lowerTitle.includes(addon) && !lowerQuery.includes(addon)) {
      return false;
    }
  }

  if (mustBeGame) {
    return GAME_REQUIRED_WORDS.some((word) => lowerTitle.includes(word));
  }

  return true;
}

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
    // Резервный курс ЦБ РФ
  }
  return 0.19;
}

async function searchSteamRegions(
  itemName: string,
  existingUrl: string | null,
  kztRate: number
): Promise<PriceResult[]> {
  const host = ['store', 'steampowered', 'com'].join('.');
  const results: PriceResult[] = [];

  try {
    const candidateIds: string[] = [];

    if (existingUrl) {
      const match = existingUrl.match(/steampowered\.com\/app\/(\d+)/i);
      if (match) candidateIds.push(match[1]);
    }

    if (candidateIds.length === 0 && !existingUrl) {
      const searchUrl = `https://${host}/api/storesearch/?term=${encodeURIComponent(
        itemName
      )}&l=english&cc=kz`;
      const searchRes = await fetch(searchUrl, { cache: 'no-store' });
      const searchData = await searchRes.json();

      for (const item of (searchData?.items || []).slice(0, 5)) {
        if (item?.id) candidateIds.push(String(item.id));
      }
    }

    for (const appId of candidateIds) {
      const gameUrl = existingUrl || `https://${host}/app/${appId}`;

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
        results.push({
          price: Math.round((kzPrice / 100) * kztRate),
          url: gameUrl,
          source: 'Steam КЗ (~₽)',
        });
      }

      if (results.length > 0) break;
    }
  } catch (e) {
    console.error('Ошибка Steam API:', e);
  }

  return results;
}

async function searchPlati(
  query: string,
  mustBeGame: boolean,
  originalQuery: string
): Promise<PriceResult[]> {
  const host = ['plati', 'market'].join('.');
  try {
    const url = `https://${host}/api/search.ashx?query=${encodeURIComponent(
      query
    )}&pagesize=50&visibleOnly=true&response=json`;

    const res = await fetch(url, {
      headers: { Accept: 'application/json', 'User-Agent': 'Mozilla/5.0' },
      cache: 'no-store',
    });
    if (!res.ok) return [];

    const data = await res.json();
    return (data?.items || [])
      .filter(
        (i: { price_rur?: number; id?: number | string; name?: string }) =>
          typeof i.price_rur === 'number' &&
          i.price_rur >= 100 &&
          i.id &&
          isCleanOffer(i.name, mustBeGame, originalQuery)
      )
      .map((i: { price_rur: number; id: number | string }) => ({
        price: Math.round(i.price_rur),
        url: `https://${host}/itm/${i.id}`,
        source: 'Plati.market',
      }));
  } catch (e) {
    console.error('Ошибка Plati.market:', e);
  }
  return [];
}

async function searchDigisellerPartner(
  query: string,
  domainParts: string[],
  sourceName: string,
  agentId: string,
  mustBeGame: boolean,
  originalQuery: string
): Promise<PriceResult[]> {
  const host = domainParts.join('.');
  const apiHost = ['api', 'digiseller', 'ru'].join('.');

  try {
    const url = `https://${apiHost}/api/products/search?query=${encodeURIComponent(
      query
    )}&currency=RUR&pagesize=50&order=price_asc&lang=ru-RU&agent=${agentId}`;

    const res = await fetch(url, {
      headers: { Accept: 'application/json' },
      cache: 'no-store',
    });
    if (!res.ok) return [];

    const data = await res.json();
    const products = data?.product || data?.products || [];
    return products
      .filter(
        (p: { price?: number; id?: number | string; name?: string }) =>
          typeof p.price === 'number' &&
          p.price >= 100 &&
          p.id &&
          isCleanOffer(p.name, mustBeGame, originalQuery)
      )
      .map((p: { price: number; id: number | string }) => ({
        price: Math.round(p.price),
        url: `https://${host}/itm/${p.id}`,
        source: sourceName,
      }));
  } catch (e) {
    console.error(`Ошибка ${sourceName}:`, e);
  }
  return [];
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
    const normalizedQuery = alert.item_name
      .trim()
      .replace(/^gta\s*5$/i, 'Grand Theft Auto V')
      .replace(/^cs\s*2$/i, 'Counter-Strike 2');

    const steamResults = await searchSteamRegions(
      normalizedQuery,
      alert.payment_url,
      kztRate
    );

    const isGame = steamResults.length > 0;
    const marketQuery = isGame ? `${normalizedQuery} steam` : normalizedQuery;

    const [platiResults, ggselResults, wmResults] = await Promise.all([
      alert.payment_url
        ? Promise.resolve([])
        : searchPlati(marketQuery, isGame, normalizedQuery),
      alert.payment_url
        ? Promise.resolve([])
        : searchDigisellerPartner(
            marketQuery,
            ['ggsel', 'net'],
            'GGSEL',
            '639434',
            isGame,
            normalizedQuery
          ),
      alert.payment_url
        ? Promise.resolve([])
        : searchDigisellerPartner(
            marketQuery,
            ['wmcentre', 'net'],
            'WMcentre',
            '14132',
            isGame,
            normalizedQuery
          ),
    ]);

    const minSteamPrice = isGame
      ? Math.min(...steamResults.map((r) => r.price))
      : null;

    const cleanMarketResults = [
      ...platiResults,
      ...ggselResults,
      ...wmResults,
    ].filter((offer) => {
      if (minSteamPrice !== null) {
        return offer.price >= minSteamPrice * 0.6;
      }
      return true;
    });

    const allCandidates: PriceResult[] = [
      ...steamResults,
      ...cleanMarketResults,
    ].sort((a, b) => a.price - b.price);

    const bestOffer = allCandidates[0] || null;

    if (bestOffer) {
      const existingHistory = Array.isArray(alert.price_history)
        ? alert.price_history
        : [];

      const newPoint = {
        price: bestOffer.price,
        date: new Date().toLocaleDateString('ru-RU', {
          day: '2-digit',
          month: '2-digit',
        }),
      };

      const updatedHistory = [...existingHistory, newPoint].slice(-20);

      await supabase
        .from('price_alerts')
        .update({
          current_price: bestOffer.price,
          payment_url: bestOffer.url,
          price_history: updatedHistory,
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
