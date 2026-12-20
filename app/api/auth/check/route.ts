import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
);

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const token = (searchParams.get('token') || '').trim();

  if (!token) return NextResponse.json({ chat_id: null });

  const { data } = await supabase
    .from('telegram_links')
    .select('chat_id')
    .eq('token', token)
    .single();

  if (data?.chat_id) {
    await supabase.from('telegram_links').delete().eq('token', token);
    return NextResponse.json({ chat_id: data.chat_id });
  }

  return NextResponse.json({ chat_id: null });
}