import { NextResponse } from 'next/server';

const POPULAR_SUBS = [
  'ChatGPT Plus',
  'Claude Pro',
  'Midjourney',
  'Spotify Premium',
  'Telegram Premium',
  'YouTube Premium',
  'Adobe Creative Cloud',
  'Netflix',
  'PlayStation Plus',
  'Xbox Game Pass Ultimate',
];

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const query = (searchParams.get('q') || '').trim();

  if (query.length < 2) {
    return NextResponse.json({ suggestions: [] });
  }

  const lower = query.toLowerCase();

  // 1. Сначала ищем совпадения среди популярных подписок и нейросетей
  const matchedSubs = POPULAR_SUBS.filter((sub) =>
    sub.toLowerCase().includes(lower)
  );

  // 2. Параллельно запрашиваем живые подсказки игр из Steam
  let steamGames: string[] = [];
  try {
    const host = ['store', 'steampowered', 'com'].join('.');
    const url = `https://${host}/api/storesearch/?term=${encodeURIComponent(
      query
    )}&l=english&cc=kz`;

    const res = await fetch(url, { cache: 'no-store' });
    if (res.ok) {
      const data = await res.json();
      steamGames = (data?.items || [])
        .slice(0, 6)
        .map((item: { name?: string }) => item.name)
        .filter((name: unknown): name is string => typeof name === 'string');
    }
  } catch {
    // Игнорируем сетевые сбои при вводе
  }

  // Объединяем без дубликатов
  const combined = Array.from(new Set([...matchedSubs, ...steamGames])).slice(
    0,
    7
  );

  return NextResponse.json({ suggestions: combined });
}
