import type { Metadata } from 'next';
import { Geist, Geist_Mono } from 'next/font/google';
import './globals.css';

const geistSans = Geist({
  variable: '--font-geist-sans',
  subsets: ['latin', 'cyrillic'],
});

const geistMono = Geist_Mono({
  variable: '--font-geist-mono',
  subsets: ['latin'],
});

export const metadata: Metadata = {
  title: 'Радар цен — отслеживание скидок на игры Steam и подписки на нейросети в СНГ',
  description:
    'Бесплатный трекер цен на игры в Steam (РФ) и подписки на нейросети (ChatGPT Plus, Claude, Midjourney) через Plati.market. Уведомления в Telegram со ссылкой на оплату без привязки карты.',
  keywords: [
    'радар цен',
    'отслеживание цен steam',
    'трекер скидок steam россия',
    'купить подписку chatgpt plus дешево',
    'уведомления о скидках telegram',
    'мониторинг цен плати маркет',
  ],
  openGraph: {
    title: 'Радар цен — умный трекер скидок на игры и подписки в СНГ',
    description:
      'Задайте желаемую цену в рублях на игру или нейросеть — бот проверит стоимость и пришлёт ссылку на покупку в Telegram без автосписаний.',
    type: 'website',
    locale: 'ru_RU',
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="ru">
      <body
        className={`${geistSans.variable} ${geistMono.variable} antialiased bg-slate-950 text-slate-100`}
      >
        {children}
      </body>
    </html>
  );
}