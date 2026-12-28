import { revalidateTag } from 'next/cache';
import { NextResponse } from 'next/server';
import { getFreshFeed } from '@/lib/aggregator';

export async function POST() {
  revalidateTag('news-feed', 'max');
  const data = await getFreshFeed();
  return NextResponse.json(data);
}

export async function GET() {
  revalidateTag('news-feed', 'max');
  const data = await getFreshFeed();
  return NextResponse.json(data);
}
