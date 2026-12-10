import { Suspense } from 'react';
import { redirect } from 'next/navigation';
import { getSession } from '@/lib/auth';
import OpsDashboard from '@/components/OpsDashboard';

async function DashboardLoader() {
  const session = await getSession();
  if (!session) {
    redirect('/login');
  }
  return <OpsDashboard user={session} />;
}

export default function HomePage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen flex items-center justify-center bg-slate-100 text-xs font-bold text-slate-600">
          Memuat sesi operasional Baraka Express...
        </div>
      }
    >
      <DashboardLoader />
    </Suspense>
  );
}