import { Suspense } from 'react';
import BookingClient from '@/components/customer/BookingClient';

export default function PublicBookingPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-orange-50 flex items-center justify-center p-6 text-sm text-gray-600">
          Loading booking page...
        </div>
      }
    >
      <BookingClient />
    </Suspense>
  );
}