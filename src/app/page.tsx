import { Suspense } from 'react';
import NewsDashboard from '@/components/NewsDashboard';
import { getCachedFeed } from '@/lib/aggregator';

async function FeedLoader() {
  const initialData = await getCachedFeed();
  return <NewsDashboard initialData={initialData} />;
}

export default function HomePage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen flex items-center justify-center bg-slate-50 text-sm text-slate-500">
          Loading EduPulse Radar...
        </div>
      }
    >
      <FeedLoader />
    </Suspense>
  );
}
