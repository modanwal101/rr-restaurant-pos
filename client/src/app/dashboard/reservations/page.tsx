'use client';

import { useCallback, useEffect, useMemo, useState, FormEvent } from 'react';
import {
  CalendarClock,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  MessageCircle,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { api, StoredRestaurant } from '@/lib/api';
import { getSocket } from '@/lib/socket';

type ReservationStatus =
  | 'PENDING'
  | 'CONFIRMED'
  | 'SEATED'
  | 'COMPLETED'
  | 'CANCELLED';

interface ReservationRecord {
  _id: string;
  tableNumber?: string;
  guestName: string;
  phone: string;
  partySize: number;
  reservationDate: string;
  reservationTime: string;
  notes?: string;
  source: 'STAFF' | 'QR';
  status: ReservationStatus;
}

interface TableOption {
  _id: string;
  tableNumber: string;
}

const STATUS_BADGE: Record<ReservationStatus, string> = {
  PENDING: 'bg-amber-100 text-amber-800 border-amber-200',
  CONFIRMED: 'bg-blue-100 text-blue-800 border-blue-200',
  SEATED: 'bg-orange-100 text-orange-800 border-orange-200',
  COMPLETED: 'bg-green-100 text-green-800 border-green-200',
  CANCELLED: 'bg-red-100 text-red-700 border-red-200',
};

function todayIST(): string {
  return new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
}

function extractError(err: unknown, fallback: string): string {
  return (
    (err as { response?: { data?: { message?: string } } })?.response?.data?.message ||
    fallback
  );
}

function buildBookingWhatsAppUrl(
  restaurantName: string,
  r: ReservationRecord
): string {
  const digits = r.phone.replace(/\D/g, '');
  const formattedPhone = digits.length === 10 ? `91${digits}` : digits;
  const tableText = r.tableNumber ? `\nTable: Table ${r.tableNumber}` : '';
  const msg =
    `Namaste ${r.guestName}! 🙏\n` +
    `*${restaurantName}* mein aapki table booking *${r.status}* hai.\n` +
    `Date: ${r.reservationDate}\n` +
    `Time: ${r.reservationTime}\n` +
    `Guests: ${r.partySize}${tableText}\n` +
    `Hum aapka intezar kar rahe hain!`;
  return `https://wa.me/${formattedPhone}?text=${encodeURIComponent(msg)}`;
}

export default function ReservationsPage() {
  const [restaurant, setRestaurant] = useState<StoredRestaurant | null>(null);
  const [reservations, setReservations] = useState<ReservationRecord[]>([]);
  const [tables, setTables] = useState<TableOption[]>([]);
  const [baseUrl, setBaseUrl] = useState('http://10.162.55.176:3000');

  const [dateScope, setDateScope] = useState<'TODAY' | 'UPCOMING' | 'ALL'>('UPCOMING');
  const [statusFilter, setStatusFilter] = useState<'ALL' | ReservationStatus>('ALL');
  const [search, setSearch] = useState('');

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [feedback, setFeedback] = useState('');
  const [copiedLink, setCopiedLink] = useState(false);

  const [isAddOpen, setIsAddOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({
    guestName: '',
    phone: '',
    partySize: '4',
    reservationDate: '',
    reservationTime: '20:00',
    tableNumber: '',
    notes: '',
  });

  const [busyId, setBusyId] = useState<string | null>(null);

  const loadData = useCallback(async (silent = false) => {
    if (silent) setRefreshing(true);
    else setLoading(true);
    setError('');
    try {
      const [resList, tablesRes] = await Promise.all([
        api.get<ReservationRecord[]>('/reservations'),
        api.get<TableOption[]>('/tables'),
      ]);
      setReservations(resList.data || []);
      const sorted = [...(tablesRes.data || [])].sort((a, b) => {
        const na = Number(a.tableNumber);
        const nb = Number(b.tableNumber);
        if (!Number.isNaN(na) && !Number.isNaN(nb)) return na - nb;
        return a.tableNumber.localeCompare(b.tableNumber);
      });
      setTables(sorted);
    } catch (err) {
      setError(extractError(err, 'Bookings load nahi ho payi.'));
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

    if (typeof window !== 'undefined') {
      const isLocal =
        window.location.hostname === 'localhost' ||
        window.location.hostname === '127.0.0.1';
      setBaseUrl(isLocal ? 'http://10.162.55.176:3000' : window.location.origin);
    }

    setForm((prev) => ({ ...prev, reservationDate: todayIST() }));
    loadData(false);
  }, [loadData]);

  useEffect(() => {
    const restaurantId = restaurant?.id;
    if (!restaurantId) return;

    const socket = getSocket();
    const joinRoom = () => socket.emit('join_restaurant', restaurantId);
    if (socket.connected) joinRoom();

    const handleNew = (payload: { reservation?: ReservationRecord }) => {
      if (payload?.reservation) {
        setReservations((prev) => {
          if (prev.some((r) => r._id === payload.reservation!._id)) return prev;
          return [...prev, payload.reservation!];
        });
      } else {
        loadData(true);
      }
    };

    const handleUpdated = (updated: ReservationRecord) => {
      setReservations((prev) => {
        const exists = prev.some((r) => r._id === updated._id);
        if (exists) return prev.map((r) => (r._id === updated._id ? updated : r));
        return [...prev, updated];
      });
    };

    socket.on('connect', joinRoom);
    socket.on('new_reservation', handleNew);
    socket.on('reservation_updated', handleUpdated);

    return () => {
      socket.off('connect', joinRoom);
      socket.off('new_reservation', handleNew);
      socket.off('reservation_updated', handleUpdated);
    };
  }, [restaurant?.id, loadData]);

  const today = todayIST();

  const counts = useMemo(() => {
    const todayRows = reservations.filter(
      (r) => r.reservationDate === today && r.status !== 'CANCELLED'
    );
    return {
      todayTotal: todayRows.length,
      pending: reservations.filter((r) => r.status === 'PENDING').length,
      confirmed: todayRows.filter((r) => r.status === 'CONFIRMED').length,
      seated: reservations.filter((r) => r.status === 'SEATED').length,
    };
  }, [reservations, today]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return reservations.filter((r) => {
      if (dateScope === 'TODAY' && r.reservationDate !== today) return false;
      if (dateScope === 'UPCOMING' && r.reservationDate < today) return false;
      if (statusFilter !== 'ALL' && r.status !== statusFilter) return false;
      if (
        q &&
        !r.guestName.toLowerCase().includes(q) &&
        !r.phone.toLowerCase().includes(q) &&
        !(r.tableNumber || '').toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [reservations, dateScope, statusFilter, search, today]);

  const publicBookingUrl = `${baseUrl.replace(/\/+$/, '')}/book/${restaurant?.slug || 'ram'}`;

  const handleCopyBookingLink = async () => {
    try {
      await navigator.clipboard.writeText(publicBookingUrl);
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 1800);
    } catch {
      // Clipboard may be unavailable on non-HTTPS LAN URLs
    }
  };

  const handleCreate = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError('');
    setFeedback('');

    try {
      const { data } = await api.post<ReservationRecord>('/reservations', {
        guestName: form.guestName.trim(),
        phone: form.phone.trim(),
        partySize: Number(form.partySize),
        reservationDate: form.reservationDate,
        reservationTime: form.reservationTime,
        tableNumber: form.tableNumber || undefined,
        notes: form.notes.trim() || undefined,
      });

      setReservations((prev) =>
        [...prev, data].sort((a, b) =>
          `${a.reservationDate} ${a.reservationTime}`.localeCompare(
            `${b.reservationDate} ${b.reservationTime}`
          )
        )
      );
      setIsAddOpen(false);
      setForm({
        guestName: '',
        phone: '',
        partySize: '4',
        reservationDate: todayIST(),
        reservationTime: '20:00',
        tableNumber: '',
        notes: '',
      });
      setFeedback(`${data.guestName} ki booking confirm ho gayi!`);
    } catch (err) {
      setError(extractError(err, 'Booking create nahi ho payi.'));
    } finally {
      setSaving(false);
    }
  };

  const handleUpdate = async (
    id: string,
    patch: { status?: ReservationStatus; tableNumber?: string }
  ) => {
    setBusyId(id);
    setError('');
    setFeedback('');
    try {
      const { data } = await api.patch<ReservationRecord>(`/reservations/${id}`, patch);
      setReservations((prev) => prev.map((r) => (r._id === id ? data : r)));
      setFeedback(
        patch.status
          ? `${data.guestName}: ${data.status}`
          : `${data.guestName}: Table ${data.tableNumber || 'Unassigned'} updated.`
      );
    } catch (err) {
      setError(extractError(err, 'Booking update nahi ho payi.'));
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (r: ReservationRecord) => {
    const ok = window.confirm(`${r.guestName} ki booking delete karna hai?`);
    if (!ok) return;

    setBusyId(r._id);
    setError('');
    try {
      await api.delete(`/reservations/${r._id}`);
      setReservations((prev) => prev.filter((item) => item._id !== r._id));
      setFeedback('Booking delete ho gayi.');
    } catch (err) {
      setError(extractError(err, 'Booking delete nahi ho payi.'));
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="max-w-6xl mx-auto space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-gray-900 flex items-center gap-2">
            <CalendarClock className="w-6 h-6 text-orange-600" />
            Table Bookings
          </h1>
          <p className="text-sm text-gray-600 mt-0.5">
            Phone call bookings, online customer requests & double-booking protection
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={() => loadData(true)}
            disabled={refreshing}
            className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-white border border-gray-200 text-sm font-semibold text-gray-700 hover:bg-gray-50"
          >
            <RefreshCw className={`w-4 h-4 ${refreshing ? 'animate-spin' : ''}`} />
            Refresh
          </button>
          <button
            onClick={() => {
              setError('');
              setIsAddOpen(true);
            }}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-orange-600 text-white text-sm font-semibold hover:bg-orange-700"
          >
            <Plus className="w-4 h-4" />
            New Booking
          </button>
        </div>
      </div>

      <div className="bg-orange-50 border border-orange-200 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="text-xs font-bold uppercase text-orange-800">
            Customer Online Booking Link
          </p>
          <p className="text-xs text-gray-800 font-mono truncate mt-0.5">
            {publicBookingUrl}
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            onClick={handleCopyBookingLink}
            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-white border border-orange-200 text-xs font-semibold text-orange-800 hover:bg-orange-100"
          >
            {copiedLink ? <Check className="w-3.5 h-3.5 text-green-600" /> : <Copy className="w-3.5 h-3.5" />}
            {copiedLink ? 'Copied' : 'Copy'}
          </button>
          <a
            href={publicBookingUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-orange-600 text-white text-xs font-semibold hover:bg-orange-700"
          >
            Open
            <ExternalLink className="w-3.5 h-3.5" />
          </a>
        </div>
      </div>

      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <div className="bg-white rounded-2xl border border-gray-200 p-4">
          <p className="text-xs font-semibold text-gray-500 uppercase">Today&apos;s Bookings</p>
          <p className="text-2xl font-bold text-gray-900 mt-1">{counts.todayTotal}</p>
        </div>
        <div className="bg-white rounded-2xl border border-gray-200 p-4">
          <p className="text-xs font-semibold text-gray-500 uppercase">Pending Requests</p>
          <p className="text-2xl font-bold text-amber-600 mt-1">{counts.pending}</p>
        </div>
        <div className="bg-white rounded-2xl border border-gray-200 p-4">
          <p className="text-xs font-semibold text-gray-500 uppercase">Confirmed Today</p>
          <p className="text-2xl font-bold text-blue-600 mt-1">{counts.confirmed}</p>
        </div>
        <div className="bg-white rounded-2xl border border-gray-200 p-4">
          <p className="text-xs font-semibold text-gray-500 uppercase">Seated Now</p>
          <p className="text-2xl font-bold text-orange-600 mt-1">{counts.seated}</p>
        </div>
      </div>

      {error && !isAddOpen && (
        <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-sm text-red-700 flex items-center justify-between gap-2">
          <span>{error}</span>
          <button onClick={() => setError('')}>
            <X className="w-4 h-4" />
          </button>
        </div>
      )}
      {feedback && (
        <div className="p-3 rounded-xl bg-green-50 border border-green-200 text-sm text-green-800 flex items-center justify-between gap-2">
          <span>{feedback}</span>
          <button onClick={() => setFeedback('')}>
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      <div className="flex flex-col sm:flex-row gap-3">
        <div className="flex gap-1 bg-gray-200/70 p-1 rounded-xl shrink-0">
          {(['TODAY', 'UPCOMING', 'ALL'] as const).map((scope) => (
            <button
              key={scope}
              onClick={() => setDateScope(scope)}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition ${
                dateScope === scope
                  ? 'bg-white text-gray-900 shadow-xs'
                  : 'text-gray-600'
              }`}
            >
              {scope === 'TODAY' ? 'Today' : scope === 'UPCOMING' ? 'Upcoming' : 'All'}
            </button>
          ))}
        </div>

        <div className="relative flex-1">
          <Search className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Guest name, phone ya table search karein..."
            className="w-full pl-9 pr-3 py-2.5 rounded-xl bg-white border border-gray-200 text-sm text-gray-900 placeholder:text-gray-400 focus:outline-none focus:ring-2 focus:ring-orange-500"
          />
        </div>

        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value as 'ALL' | ReservationStatus)}
          className="px-3.5 py-2.5 rounded-xl bg-white border border-gray-200 text-sm text-gray-900"
        >
          <option value="ALL">All Status</option>
          <option value="PENDING">Pending</option>
          <option value="CONFIRMED">Confirmed</option>
          <option value="SEATED">Seated</option>
          <option value="COMPLETED">Completed</option>
          <option value="CANCELLED">Cancelled</option>
        </select>
      </div>

      {loading ? (
        <div className="bg-white rounded-2xl border border-gray-200 p-10 text-center text-sm text-gray-500">
          Bookings load ho rahi hain...
        </div>
      ) : filtered.length === 0 ? (
        <div className="bg-white rounded-2xl border border-gray-200 p-10 text-center space-y-2">
          <CalendarClock className="w-9 h-9 text-gray-300 mx-auto" />
          <p className="text-sm font-medium text-gray-700">
            Is filter mein koi booking nahi hai.
          </p>
        </div>
      ) : (
        <div className="grid md:grid-cols-2 gap-4">
          {filtered.map((r) => (
            <div
              key={r._id}
              className="bg-white rounded-2xl border border-gray-200 p-4 space-y-3 shadow-xs"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <h3 className="text-base font-bold text-gray-900 truncate">
                      {r.guestName}
                    </h3>
                    <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-gray-100 text-gray-600">
                      {r.source === 'QR' ? 'ONLINE' : 'CALL/STAFF'}
                    </span>
                  </div>
                  <p className="text-xs font-mono text-gray-600 mt-0.5">{r.phone}</p>
                </div>

                <span
                  className={`shrink-0 px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${
                    STATUS_BADGE[r.status]
                  }`}
                >
                  {r.status}
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-3 text-xs text-gray-700 bg-gray-50 rounded-xl px-3 py-2 border border-gray-100">
                <span className="font-semibold">
                  {r.reservationDate} · {r.reservationTime}
                </span>
                <span className="inline-flex items-center gap-1 font-semibold">
                  <Users className="w-3.5 h-3.5 text-orange-600" />
                  {r.partySize} Guests
                </span>
                <select
                  value={r.tableNumber || ''}
                  disabled={busyId === r._id || ['COMPLETED', 'CANCELLED'].includes(r.status)}
                  onChange={(e) => handleUpdate(r._id, { tableNumber: e.target.value })}
                  className="ml-auto px-2 py-1 rounded-lg border border-gray-300 bg-white text-xs font-semibold text-gray-900 disabled:opacity-60"
                >
                  <option value="">Unassigned</option>
                  {tables.map((t) => (
                    <option key={t._id} value={t.tableNumber}>
                      Table {t.tableNumber}
                    </option>
                  ))}
                </select>
              </div>

              {r.notes && (
                <p className="text-xs text-amber-900 bg-amber-50 border border-amber-200 rounded-lg px-2.5 py-1.5">
                  Note: {r.notes}
                </p>
              )}

              <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-gray-100">
                {r.status === 'PENDING' && (
                  <button
                    onClick={() => handleUpdate(r._id, { status: 'CONFIRMED' })}
                    disabled={busyId === r._id}
                    className="px-3 py-1.5 rounded-lg bg-blue-600 text-white text-xs font-bold hover:bg-blue-700 disabled:opacity-60"
                  >
                    Confirm
                  </button>
                )}
                {r.status === 'CONFIRMED' && (
                  <button
                    onClick={() => handleUpdate(r._id, { status: 'SEATED' })}
                    disabled={busyId === r._id}
                    className="px-3 py-1.5 rounded-lg bg-orange-600 text-white text-xs font-bold hover:bg-orange-700 disabled:opacity-60"
                  >
                    Seat Guest
                  </button>
                )}
                {r.status === 'SEATED' && (
                  <button
                    onClick={() => handleUpdate(r._id, { status: 'COMPLETED' })}
                    disabled={busyId === r._id}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-green-600 text-white text-xs font-bold hover:bg-green-700 disabled:opacity-60"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    Complete
                  </button>
                )}
                {['PENDING', 'CONFIRMED'].includes(r.status) && (
                  <button
                    onClick={() => handleUpdate(r._id, { status: 'CANCELLED' })}
                    disabled={busyId === r._id}
                    className="px-3 py-1.5 rounded-lg bg-red-50 border border-red-200 text-red-700 text-xs font-bold hover:bg-red-100 disabled:opacity-60"
                  >
                    Cancel
                  </button>
                )}

                <a
                  href={buildBookingWhatsAppUrl(restaurant?.name || 'Restaurant', r)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-green-50 border border-green-200 text-green-700 text-xs font-semibold hover:bg-green-100 ml-auto"
                >
                  <MessageCircle className="w-3.5 h-3.5" />
                  WhatsApp
                </a>

                <button
                  onClick={() => handleDelete(r)}
                  disabled={busyId === r._id}
                  className="p-1.5 rounded-lg border border-gray-200 text-red-600 hover:bg-red-50 disabled:opacity-50"
                  aria-label="Delete booking"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {isAddOpen && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-white rounded-2xl shadow-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-gray-200 flex items-center justify-between">
              <h2 className="text-base font-bold text-gray-900">New Table Booking</h2>
              <button
                onClick={() => setIsAddOpen(false)}
                className="p-1 text-gray-500 hover:text-gray-800"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleCreate} className="p-5 space-y-3.5">
              {error && (
                <div className="p-2.5 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
                  {error}
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">
                  Guest Name *
                </label>
                <input
                  type="text"
                  required
                  value={form.guestName}
                  onChange={(e) => setForm((p) => ({ ...p, guestName: e.target.value }))}
                  placeholder="e.g. Amit Verma"
                  className="w-full px-3 py-2 rounded-lg border border-gray-300 bg-white text-sm text-gray-900 placeholder:text-gray-400"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">
                    Mobile Number *
                  </label>
                  <input
                    type="tel"
                    required
                    value={form.phone}
                    onChange={(e) => setForm((p) => ({ ...p, phone: e.target.value }))}
                    placeholder="9876543210"
                    className="w-full px-3 py-2 rounded-lg border border-gray-300 bg-white text-sm text-gray-900 placeholder:text-gray-400"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">
                    Guests *
                  </label>
                  <input
                    type="number"
                    required
                    min="1"
                    max="50"
                    value={form.partySize}
                    onChange={(e) => setForm((p) => ({ ...p, partySize: e.target.value }))}
                    className="w-full px-3 py-2 rounded-lg border border-gray-300 bg-white text-sm text-gray-900"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">
                    Date *
                  </label>
                  <input
                    type="date"
                    required
                    value={form.reservationDate}
                    onChange={(e) =>
                      setForm((p) => ({ ...p, reservationDate: e.target.value }))
                    }
                    className="w-full px-3 py-2 rounded-lg border border-gray-300 bg-white text-sm text-gray-900"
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
                    className="w-full px-3 py-2 rounded-lg border border-gray-300 bg-white text-sm text-gray-900"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">
                  Assign Table (Optional)
                </label>
                <select
                  value={form.tableNumber}
                  onChange={(e) => setForm((p) => ({ ...p, tableNumber: e.target.value }))}
                  className="w-full px-3 py-2 rounded-lg border border-gray-300 bg-white text-sm text-gray-900"
                >
                  <option value="">Assign later</option>
                  {tables.map((t) => (
                    <option key={t._id} value={t.tableNumber}>
                      Table {t.tableNumber}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">
                  Special Request / Note (Optional)
                </label>
                <input
                  type="text"
                  value={form.notes}
                  onChange={(e) => setForm((p) => ({ ...p, notes: e.target.value }))}
                  placeholder="e.g. Window seat, birthday celebration"
                  className="w-full px-3 py-2 rounded-lg border border-gray-300 bg-white text-sm text-gray-900 placeholder:text-gray-400"
                />
              </div>

              <button
                type="submit"
                disabled={saving}
                className="w-full py-2.5 rounded-xl bg-orange-600 text-white text-sm font-bold hover:bg-orange-700 disabled:opacity-60"
              >
                {saving ? 'Saving...' : 'Confirm Booking'}
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}