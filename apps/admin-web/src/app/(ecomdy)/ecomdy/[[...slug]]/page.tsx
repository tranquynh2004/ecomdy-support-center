import { Suspense } from 'react';
import { AdminRoutes } from '@/kelly/admin/routes';

export default function EcomdyPage() {
  return (
    <Suspense fallback={<p role="status">Loading page…</p>}>
      <AdminRoutes />
    </Suspense>
  );
}
