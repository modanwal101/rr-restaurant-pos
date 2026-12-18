import { Suspense } from 'react';
import ResetPasswordClient from '@/components/auth/ResetPasswordClient';

export default function ResetPasswordPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-gray-50 flex items-center justify-center p-6 text-sm text-gray-600">
          Loading reset form...
        </div>
      }
    >
      <ResetPasswordClient />
    </Suspense>
  );
}