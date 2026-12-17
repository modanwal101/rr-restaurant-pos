import Link from 'next/link';
import { UtensilsCrossed } from 'lucide-react';

export default function HomePage() {
  return (
    <main className="min-h-screen bg-orange-50 flex flex-col items-center justify-center p-6">
      <div className="max-w-md w-full bg-white rounded-2xl shadow-sm border border-orange-100 p-8 text-center">
        <div className="w-14 h-14 rounded-2xl bg-orange-600 text-white flex items-center justify-center mx-auto mb-5">
          <UtensilsCrossed className="w-7 h-7" />
        </div>
        <h1 className="text-2xl font-bold text-gray-900">QR Menu & Billing POS</h1>
        <p className="text-sm text-gray-600 mt-2">
          Multi-tenant restaurant ordering, live KOT, billing aur WhatsApp receipts platform.
        </p>

        <div className="mt-7 flex flex-col gap-3">
          <Link
            href="/login"
            className="w-full py-3 rounded-xl bg-orange-600 text-white font-semibold hover:bg-orange-700 transition"
          >
            Login to Dashboard
          </Link>
          <Link
            href="/register"
            className="w-full py-3 rounded-xl border border-gray-300 text-gray-800 font-semibold hover:bg-gray-50 transition"
          >
            Register New Restaurant
          </Link>
        </div>
      </div>
    </main>
  );
}