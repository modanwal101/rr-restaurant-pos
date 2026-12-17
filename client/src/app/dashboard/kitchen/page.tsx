'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  ChefHat,
  Clock,
  Flame,
  RefreshCw,
  X,
} from 'lucide-react';
import { api, StoredRestaurant } from '@/lib/api';
import { getSocket } from '@/lib/socket';

interface KOTItem {
  menuItemId: string;
  name: string;
  price: number;
  quantity: number;
  note?: string;
}

interface KOTRecord {
  _id: string;
  sessionId: string;
  tableNumber: string;
  kotNumber: number;
  items: KOTItem[];
  source: 'QR' | 'STAFF';
  status: 'PENDING' | 'APPROVED' | 'PREPARING' | 'SERVED' | 'REJECTED';
  createdAt?: string;
}

function extractError(err: unknown, fallback: string): string {
  return (
    (err as { response?: { data?: { message?: string } } })?.response?.data?.message ||
    fallback
  );
}

function getElapsedMinutes(iso: string | undefined, nowMs: number): number {
  if (!iso) return 0;
  return Math.max(0, Math.floor((nowMs - new Date(iso).getTime()) / 60000));
}

export default function KitchenDisplayPage() {
  const [restaurant, setRestaurant] = useState<StoredRestaurant | null>(null);
  const [kots, setKots] = useState<KOTRecord[]>([]);
  const [filter, setFilter] = useState<'ALL' | 'PENDING' | 'APPROVED' | 'PREPARING'>('ALL');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [nowMs, setNowMs] = useState(() => Date.now());

  const loadKots = useCallback(async (silent = false) => {
    if (silent) setRefreshing(true);
    else setLoading(true);
    setError('');
    try {
      const { data } = await api.get<KOTRecord[]>('/orders/kots');
      setKots(data || []);
    } catch (err) {
      setError(extractError(err, 'Kitchen tickets load nahi ho paye.'));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    try {
      const raw = localStorage.getItem('rr_restaurant');
      if (raw) setRestaurant(JSON.parse(raw) as StoredRestaurant);
    } catch {
      // ignore
    }
    loadKots(false);

    const timer = setInterval(() => setNowMs(Date.now()), 30000);
    return () => clearInterval(timer);
  }, [loadKots]);

  // Real-time Socket sync for Kitchen
  useEffect(() => {
    const restaurantId = restaurant?.id;
    if (!restaurantId) return;

    const socket = getSocket();
    const joinRoom = () => socket.emit('join_restaurant', restaurantId);
    if (socket.connected) joinRoom();

    const handleNewOrder = (payload: { kot?: KOTRecord }) => {
      if (payload?.kot) {
        setKots((prev) => {
          if (prev.some((k) => k._id === payload.kot!._id)) return prev;
          return [...prev, payload.kot!];
        });
      } else {
        loadKots(true);
      }
    };

    const handleKotUpdated = (updated: KOTRecord) => {
      setKots((prev) => {
        if (updated.status === 'SERVED' || updated.status === 'REJECTED') {
          return prev.filter((k) => k._id !== updated._id);
        }
        const exists = prev.some((k) => k._id === updated._id);
        if (exists) return prev.map((k) => (k._id === updated._id ? updated : k));
        return [...prev, updated];
      });
    };

    socket.on('connect', joinRoom);
    socket.on('new_order', handleNewOrder);
    socket.on('kot_updated', handleKotUpdated);

    return () => {
      socket.off('connect', joinRoom);
      socket.off('new_order', handleNewOrder);
      socket.off('kot_updated', handleKotUpdated);
    };
  }, [restaurant?.id, loadKots]);

  const counts = useMemo(
    () => ({
      all: kots.length,
      pending: kots.filter((k) => k.status === 'PENDING').length,
      approved: kots.filter((k) => k.status === 'APPROVED').length,
      preparing: kots.filter((k) => k.status === 'PREPARING').length,
    }),
    [kots]
  );

  const visibleKots = useMemo(() => {
    if (filter === 'ALL') return kots;
    return kots.filter((k) => k.status === filter);
  }, [kots, filter]);

  const handleStatusChange = async (
    id: string,
    status: 'APPROVED' | 'PREPARING' | 'SERVED' | 'REJECTED'
  ) => {
    setBusyId(id);
    setError('');
    try {
      const { data } = await api.patch<KOTRecord>(`/orders/kots/${id}/status`, { status });
      setKots((prev) => {
        if (data.status === 'SERVED' || data.status === 'REJECTED') {
          return prev.filter((k) => k._id !== data._id);
        }
        return prev.map((k) => (k._id === data._id ? data : k));
      });
    } catch (err) {
      setError(extractError(err, 'Ticket status update nahi ho paya.'));
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="max-w-6xl mx-auto space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-gray-900 flex items-center gap-2">
            <ChefHat className="w-6 h-6 text-orange-600" />
            Kitchen Display (KDS)
          </h1>
          <p className="text-sm text-gray-600 mt-0.5">
            {counts.approved} to cook · {counts.preparing} preparing · {counts.pending} pending approval
          </p>
        </div>

        <button
          onClick={() => loadKots(true)}
          disabled={refreshing}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-white border border-gray-200 text-sm font-semibold text-gray-700 hover:bg-gray-50"
        >
          <RefreshCw className={`w-4 h-4 ${refreshing ? 'animate-spin' : ''}`} />
          Refresh
        </button>
      </div>

      {/* Filter Tabs */}
      <div className="flex flex-wrap gap-2">
        {(
          [
            { id: 'ALL', label: `All Active (${counts.all})` },
            { id: 'APPROVED', label: `To Cook (${counts.approved})` },
            { id: 'PREPARING', label: `Preparing (${counts.preparing})` },
            { id: 'PENDING', label: `Pending QR (${counts.pending})` },
          ] as const
        ).map((tab) => (
          <button
            key={tab.id}
            onClick={() => setFilter(tab.id)}
            className={`px-3.5 py-2 rounded-xl text-xs font-bold border transition ${
              filter === tab.id
                ? 'bg-gray-900 text-white border-gray-900'
                : 'bg-white text-gray-700 border-gray-200 hover:bg-gray-50'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {error && (
        <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-sm text-red-700">
          {error}
        </div>
      )}

      {/* Tickets Grid */}
      {loading ? (
        <div className="bg-white rounded-2xl border border-gray-200 p-10 text-center text-sm text-gray-500">
          Kitchen orders load ho rahe hain...
        </div>
      ) : visibleKots.length === 0 ? (
        <div className="bg-white rounded-2xl border border-gray-200 p-12 text-center space-y-2">
          <CheckCircle2 className="w-10 h-10 text-green-400 mx-auto" />
          <p className="text-base font-bold text-gray-800">Sab clear hai!</p>
          <p className="text-sm text-gray-500">
            Abhi is queue mein koi pending kitchen ticket nahi hai.
          </p>
        </div>
      ) : (
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {visibleKots.map((kot) => {
            const mins = getElapsedMinutes(kot.createdAt, nowMs);
            const timerClass =
              mins >= 20
                ? 'bg-red-100 text-red-700 border-red-200'
                : mins >= 10
                ? 'bg-amber-100 text-amber-800 border-amber-200'
                : 'bg-gray-100 text-gray-700 border-gray-200';

            const borderClass =
              kot.status === 'PREPARING'
                ? 'border-orange-400'
                : kot.status === 'APPROVED'
                ? 'border-blue-400'
                : 'border-amber-300';

            return (
              <div
                key={kot._id}
                className={`bg-white rounded-2xl border-2 ${borderClass} p-4 flex flex-col justify-between gap-4 shadow-xs`}
              >
                <div className="space-y-3">
                  {/* Ticket Header */}
                  <div className="flex items-start justify-between gap-2 pb-2.5 border-b border-gray-100">
                    <div>
                      <h2 className="text-lg font-bold text-gray-900">
                        Table {kot.tableNumber}
                      </h2>
                      <div className="flex items-center gap-1.5 mt-0.5">
                        <span className="text-xs font-semibold text-gray-600">
                          KOT #{kot.kotNumber}
                        </span>
                        <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-gray-100 text-gray-600">
                          {kot.source}
                        </span>
                        <span
                          className={`text-[10px] font-bold px-1.5 py-0.5 rounded ${
                            kot.status === 'PREPARING'
                              ? 'bg-orange-100 text-orange-800'
                              : kot.status === 'APPROVED'
                              ? 'bg-blue-100 text-blue-800'
                              : 'bg-amber-100 text-amber-800'
                          }`}
                        >
                          {kot.status}
                        </span>
                      </div>
                    </div>

                    <span
                      className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg border text-xs font-bold ${timerClass}`}
                    >
                      <Clock className="w-3.5 h-3.5" />
                      {mins}m
                    </span>
                  </div>

                  {/* Items List */}
                  <div className="space-y-2.5">
                    {kot.items.map((item, idx) => (
                      <div key={idx} className="space-y-1">
                        <div className="flex items-start gap-2.5 text-sm text-gray-900">
                          <span className="shrink-0 w-7 h-7 rounded-lg bg-gray-900 text-white font-bold text-xs flex items-center justify-center">
                            {item.quantity}×
                          </span>
                          <span className="font-semibold leading-snug pt-0.5">
                            {item.name}
                          </span>
                        </div>
                        {item.note && (
                          <div className="ml-9 px-2.5 py-1.5 rounded-lg bg-amber-50 border border-amber-200 text-xs font-semibold text-amber-900">
                            Note: {item.note}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                </div>

                {/* Actions */}
                <div className="pt-2 border-t border-gray-100">
                  {kot.status === 'PENDING' && (
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        onClick={() => handleStatusChange(kot._id, 'APPROVED')}
                        disabled={busyId === kot._id}
                        className="py-2.5 rounded-xl bg-blue-600 text-white text-xs font-bold hover:bg-blue-700 disabled:opacity-60"
                      >
                        Accept to Cook
                      </button>
                      <button
                        onClick={() => handleStatusChange(kot._id, 'REJECTED')}
                        disabled={busyId === kot._id}
                        className="py-2.5 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs font-bold hover:bg-red-100 disabled:opacity-60 inline-flex items-center justify-center gap-1"
                      >
                        <X className="w-3.5 h-3.5" />
                        Reject
                      </button>
                    </div>
                  )}

                  {kot.status === 'APPROVED' && (
                    <button
                      onClick={() => handleStatusChange(kot._id, 'PREPARING')}
                      disabled={busyId === kot._id}
                      className="w-full py-3 rounded-xl bg-orange-600 text-white text-sm font-bold hover:bg-orange-700 disabled:opacity-60 inline-flex items-center justify-center gap-2"
                    >
                      <Flame className="w-4 h-4" />
                      Start Preparing
                    </button>
                  )}

                  {kot.status === 'PREPARING' && (
                    <button
                      onClick={() => handleStatusChange(kot._id, 'SERVED')}
                      disabled={busyId === kot._id}
                      className="w-full py-3 rounded-xl bg-green-600 text-white text-sm font-bold hover:bg-green-700 disabled:opacity-60 inline-flex items-center justify-center gap-2"
                    >
                      <CheckCircle2 className="w-4 h-4" />
                      Mark Ready & Served
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}