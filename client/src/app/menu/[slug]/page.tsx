import { Suspense } from 'react';
import CustomerMenuClient from '@/components/customer/CustomerMenuClient';

export default function PublicMenuPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-gray-50 flex items-center justify-center p-6 text-sm text-gray-600">
          Menu load ho raha hai...
        </div>
      }
    >
      <CustomerMenuClient />
    </Suspense>
  );
}