'use client';

import { useEffect, Suspense } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { DashboardLoader } from '@/components/dashboard/dashboard-loader';

function ReproductorRedirectContent() {
  const router = useRouter();
  const searchParams = useSearchParams();

  useEffect(() => {
    const slug = searchParams.get('slug');
    if (slug) {
      router.replace(`/dashboard/diplomados/${encodeURIComponent(slug)}`);
    } else {
      router.replace('/dashboard/diplomados');
    }
  }, [router, searchParams]);

  return <DashboardLoader />;
}

export default function ReproductorRedirectPage() {
  return (
    <Suspense fallback={<DashboardLoader />}>
      <ReproductorRedirectContent />
    </Suspense>
  );
}
