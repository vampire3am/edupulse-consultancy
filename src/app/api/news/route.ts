import { NextResponse } from 'next/server';
import { getCachedFeed } from '@/lib/aggregator';

export async function GET() {
  const data = await getCachedFeed();
  return NextResponse.json(data);
}
