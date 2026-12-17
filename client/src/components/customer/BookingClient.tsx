'use client';

import { useEffect, useState, FormEvent } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { AlertCircle, CalendarClock, CheckCircle2, Users } from 'lucide-react';
import { api } from '@/lib/api';

interface RestaurantSummary {
  name: string;
  slug: string;
}

interface CreatedBooking {
  guestName: string;
  phone: string;
  partySize: number;
  reservationDate: string;
  reservationTime: string;
  status: string;
}

function todayIST(): string {
  return new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
}

function extractError(err: unknown, fallback: string): string {
  return (
    (err as { response?: { data?: { message?: string } } })?.response?.data?.message ||
    fallback
  );
}

export default function BookingClient() {
  const params = useParams<{ slug: string }>();
  const slug =
    typeof params?.slug === 'string'
      ? params.slug
      : Array.isArray(params?.slug)
      ? params.slug[0] || ''
      : '';

  const [restaurant, setRestaurant] = useState<RestaurantSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');

  const [form, setForm] = useState({
    guestName: '',
    phone: '',
    partySize: '4',
    reservationDate: '',
    reservationTime: '20:00',
    notes: '',
  });
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState('');
  const [confirmed, setConfirmed] = useState<CreatedBooking | null>(null);

  useEffect(() => {
    setForm((prev) => ({ ...prev, reservationDate: todayIST() }));
  }, []);

  useEffect(() => {
    if (!slug) return;
    let cancelled = false;

    const loadRestaurant = async () => {
      setLoading(true);
      setLoadError('');
      try {
        const { data } = await api.get(`/public/${encodeURIComponent(slug)}`);
        if (!cancelled) setRestaurant(data.restaurant);
      } catch (err) {
        if (!cancelled) {
          setLoadError(extractError(err, 'Restaurant nahi mila.'));
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    loadRestaurant();
    return () => {
      cancelled = true;
    };
  }, [slug]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setSubmitError('');

    try {
      const { data } = await api.post<{ reservation: CreatedBooking }>(
        `/reservations/public/${encodeURIComponent(slug)}`,
        {
          guestName: form.guestName.trim(),
          phone: form.phone.trim(),
          partySize: Number(form.partySize),
          reservationDate: form.reservationDate,
          reservationTime: form.reservationTime,
          notes: form.notes.trim() || undefined,
        }
      );
      setConfirmed(data.reservation);
    } catch (err) {
      setSubmitError(extractError(err, 'Booking submit nahi ho payi.'));
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-orange-50 flex items-center justify-center p-6 text-sm text-gray-600">
        Loading booking page...
      </div>
    );
  }

  if (loadError || !restaurant) {
    return (
      <main className="min-h-screen bg-orange-50 flex items-center justify-center p-6">
        <div className="max-w-sm w-full bg-white rounded-2xl border border-gray-200 p-6 text-center shadow-sm">
          <AlertCircle className="w-10 h-10 text-red-500 mx-auto mb-3" />
          <h1 className="text-lg font-bold text-gray-900">Booking Link Invalid</h1>
          <p className="text-sm text-gray-600 mt-1">
            {loadError || 'Link verify karke dobara try karein.'}
          </p>
        </div>
      </main>
    );
  }

  return (
    <div className="min-h-screen bg-orange-50 flex items-center justify-center p-4">
      <main className="w-full max-w-md bg-white rounded-3xl border border-orange-100 shadow-sm p-6 space-y-5">
        <div className="text-center space-y-1">
          <div className="w-12 h-12 rounded-2xl bg-orange-100 text-orange-600 flex items-center justify-center mx-auto mb-2">
            <CalendarClock className="w-6 h-6" />
          </div>
          <h1 className="text-xl font-bold text-gray-900">{restaurant.name}</h1>
          <p className="text-sm text-gray-600">Apni table advance mein book karein</p>
        </div>

        {confirmed ? (
          <div className="bg-green-50 border border-green-200 rounded-2xl p-5 text-center space-y-3">
            <CheckCircle2 className="w-10 h-10 text-green-600 mx-auto" />
            <h2 className="text-base font-bold text-green-900">
              Booking Request Received!
            </h2>
            <div className="text-xs text-green-900 space-y-1 bg-white/80 rounded-xl p-3 border border-green-100">
              <p>
                <strong>Name:</strong> {confirmed.guestName}
              </p>
              <p>
                <strong>Date & Time:</strong> {confirmed.reservationDate} at{' '}
                {confirmed.reservationTime}
              </p>
              <p>
                <strong>Guests:</strong> {confirmed.partySize}
              </p>
              <p>
                <strong>Status:</strong> {confirmed.status}
              </p>
            </div>
            <p className="text-xs text-green-800">
              Restaurant counter se confirmation jaldi aapke mobile ({confirmed.phone}) par bheja jayega.
            </p>
            <div className="flex flex-col gap-2 pt-1">
              <Link
                href={`/menu/${encodeURIComponent(restaurant.slug)}`}
                className="w-full py-2.5 rounded-xl bg-orange-600 text-white text-sm font-bold hover:bg-orange-700"
              >
                Menu Dekhein
              </Link>
              <button
                onClick={() => setConfirmed(null)}
                className="w-full py-2 rounded-xl border border-green-300 text-green-800 text-xs font-semibold"
              >
                Ek Aur Booking Karein
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-3.5">
            {submitError && (
              <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700">
                {submitError}
              </div>
            )}

            <div>
              <label className="block text-xs font-semibold text-gray-700 mb-1">
                Aapka Naam *
              </label>
              <input
                type="text"
                required
                value={form.guestName}
                onChange={(e) => setForm((p) => ({ ...p, guestName: e.target.value }))}
                placeholder="e.g. Rohit Kumar"
                className="w-full px-3.5 py-2.5 rounded-xl border border-gray-300 bg-white text-sm text-gray-900 placeholder:text-gray-400 focus:outline-none focus:ring-2 focus:ring-orange-500"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-gray-700 mb-1">
                Mobile Number (WhatsApp) *
              </label>
              <input
                type="tel"
                required
                value={form.phone}
                onChange={(e) => setForm((p) => ({ ...p, phone: e.target.value }))}
                placeholder="9876543210"
                className="w-full px-3.5 py-2.5 rounded-xl border border-gray-300 bg-white text-sm text-gray-900 placeholder:text-gray-400 focus:outline-none focus:ring-2 focus:ring-orange-500"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-gray-700 mb-1">
                <Users className="w-3.5 h-3.5 inline mr-1" />
                Kitne Log? *
              </label>
              <select
                value={form.partySize}
                onChange={(e) => setForm((p) => ({ ...p, partySize: e.target.value }))}
                className="w-full px-3.5 py-2.5 rounded-xl border border-gray-300 bg-white text-sm text-gray-900 focus:outline-none focus:ring-2 focus:ring-orange-500"
              >
                {[1, 2, 3, 4, 5, 6, 8, 10, 12, 15, 20].map((n) => (
                  <option key={n} value={String(n)}>
                    {n} {n === 1 ? 'Guest' : 'Guests'}
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">
                  Date *
                </label>
                <input
                  type="date"
                  required
                  min={todayIST()}
                  value={form.reservationDate}
                  onChange={(e) =>
                    setForm((p) => ({ ...p, reservationDate: e.target.value }))
                  }
                  className="w-full px-3 py-2.5 rounded-xl border border-gray-300 bg-white text-sm text-gray-900 focus:outline-none focus:ring-2 focus:ring-orange-500"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">
                  Time *
                </label>
                <input
                  type="time"
                  required
                  value={form.reservationTime}
                  onChange={(e) =>
                    setForm((p) => ({ ...p, reservationTime: e.target.value }))
                  }
                  className="w-full px-3 py-2.5 rounded-xl border border-gray-300 bg-white text-sm text-gray-900 focus:outline-none focus:ring-2 focus:ring-orange-500"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-gray-700 mb-1">
                Special Request (Optional)
              </label>
              <input
                type="text"
                value={form.notes}
                onChange={(e) => setForm((p) => ({ ...p, notes: e.target.value }))}
                placeholder="e.g. Birthday table / Family seating"
                className="w-full px-3.5 py-2.5 rounded-xl border border-gray-300 bg-white text-sm text-gray-900 placeholder:text-gray-400 focus:outline-none focus:ring-2 focus:ring-orange-500"
              />
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full py-3 rounded-xl bg-orange-600 text-white text-sm font-bold hover:bg-orange-700 disabled:opacity-60 transition"
            >
              {submitting ? 'Booking bhej rahe hain...' : 'Request Table Booking'}
            </button>
          </form>
        )}
      </main>
    </div>
  );
}