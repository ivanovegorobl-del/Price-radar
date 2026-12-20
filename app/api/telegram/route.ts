import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
);

export async function POST(request: Request) {
  const botToken = process.env.TELEGRAM_BOT_TOKEN;
  if (!botToken) return NextResponse.json({ ok: false }, { status: 500 });

  try {
    const body = await request.json();
    const message = body?.message;
    const chatId = message?.chat?.id ? String(message.chat.id) : null;
    const textInput: string = message?.text || '';
    const firstName = message?.from?.first_name || 'Друг';

    if (chatId) {
      const match = textInput.match(/^\/start\s+(link_[a-zA-Z0-9_-]+)/);
      let replyText = '';

      if (match) {
        const linkToken = match[1];
        await supabase
          .from('telegram_links')
          .upsert({ token: linkToken, chat_id: chatId });

        replyText = [
          `✅ *Готово, ${firstName}!*`,
          ``,
          `Ваш Telegram успешно привязан к «Радару цен».`,
          `Вернитесь на страницу сайта — вход выполнится автоматически через пару секунд.`,
        ].join('\n');
      } else {
        replyText = [
          `👋 Привет, ${firstName}!`,
          `Бот «Радар цен» активен. Отсканируйте QR-код на сайте, чтобы привязать аккаунт в 1 клик, или используйте ваш ID: \`${chatId}\``,
        ].join('\n');
      }

      const tgHost = ['api', 'telegram', 'org'].join('.');
      await fetch(`https://${tgHost}/bot${botToken}/sendMessage`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          chat_id: chatId,
          text: replyText,
          parse_mode: 'Markdown',
        }),
      });
    }
  } catch (e) {
    console.error('Ошибка Telegram webhook:', e);
  }

  return NextResponse.json({ ok: true });
}