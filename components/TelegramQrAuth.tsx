'use client';

import { useEffect, useState } from 'react';

export function TelegramQrAuth({
  onLinked,
}: {
  onLinked: (chatId: string) => void;
}) {
  const [linkToken, setLinkToken] = useState('');

  useEffect(() => {
    const randomPart = Math.random().toString(36).substring(2, 10);
    setLinkToken(`link_${randomPart}`);
  }, []);

  useEffect(() => {
    if (!linkToken) return;

    const interval = setInterval(async () => {
      try {
        const res = await fetch(
          `/api/auth/check?token=${encodeURIComponent(linkToken)}`
        );
        const data = await res.json();
        if (data?.chat_id) {
          clearInterval(interval);
          onLinked(String(data.chat_id));
        }
      } catch {
        // Игнорируем сетевые задержки при опросе
      }
    }, 2500);

    return () => clearInterval(interval);
  }, [linkToken, onLinked]);

  if (!linkToken) return null;

  const tgHost = ['t', 'me'].join('.');
  const qrHost = ['api', 'qrserver', 'com'].join('.');
  const botDeepLink = `https://${tgHost}/price_radafd_bot?start=${linkToken}`;
  const qrImageUrl = `https://${qrHost}/v1/create-qr-code/?size=160x160&bgcolor=020617&color=34d399&data=${encodeURIComponent(
    botDeepLink
  )}`;

  return (
    <div className="flex items-center gap-4 bg-slate-950 border border-emerald-500/30 rounded-xl p-3.5">
      <img
        src={qrImageUrl}
        alt="QR-код для входа через Telegram"
        width={84}
        height={84}
        className="rounded-lg border border-slate-800 shrink-0"
      />
      <div className="text-xs space-y-1.5">
        <div className="font-semibold text-emerald-400">
          Привязка Telegram в 1 клик
        </div>
        <p className="text-slate-400 leading-relaxed">
          Наведите камеру на QR-код или{' '}
          <a
            href={botDeepLink}
            target="_blank"
            rel="noopener noreferrer"
            className="text-sky-400 underline font-medium"
          >
            откройте бота
          </a>{' '}
          и нажмите <strong>«Запустить»</strong> — сайт сам привяжет ваш аккаунт.
        </p>
      </div>
    </div>
  );
}