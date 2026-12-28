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
        <div className="min-h-screen flex items-center justify-center bg-[#FAF9F6] text-sm text-stone-500">
          Loading AECS News...
        </div>
      }
    >
      <FeedLoader />
    </Suspense>
  );
}
