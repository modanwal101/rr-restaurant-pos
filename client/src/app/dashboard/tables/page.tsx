'use client';

import { useCallback, useEffect, useMemo, useState, FormEvent } from 'react';
import {
  Check,
  Copy,
  ExternalLink,
  Plus,
  Printer,
  Trash2,
} from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import { api, StoredRestaurant, StoredUser } from '@/lib/api';

interface TableRecord {
  _id: string;
  tableNumber: string;
  status: 'AVAILABLE' | 'OCCUPIED' | 'BILLING';
  currentSessionId: string | null;
  activePin?: string;
}

const STATUS_STYLE: Record<TableRecord['status'], string> = {
  AVAILABLE: 'bg-green-100 text-green-800 border-green-200',
  OCCUPIED: 'bg-orange-100 text-orange-800 border-orange-200',
  BILLING: 'bg-blue-100 text-blue-800 border-blue-200',
};

function extractError(err: unknown, fallback: string): string {
  return (
    (err as { response?: { data?: { message?: string } } })?.response?.data?.message ||
    fallback
  );
}

export default function TablesAndQRPage() {
  const [tables, setTables] = useState<TableRecord[]>([]);
  const [restaurant, setRestaurant] = useState<StoredRestaurant | null>(null);
  const [role, setRole] = useState<StoredUser['role']>('owner');

  const [tableCount, setTableCount] = useState('5');
  const [baseUrl, setBaseUrl] = useState('http://10.162.55.176:3000');

  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState('');
  const [feedback, setFeedback] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const isOwner = role === 'owner';

  const loadTables = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const { data } = await api.get<TableRecord[]>('/tables');
      setTables(data);
    } catch (err) {
      setError(extractError(err, 'Tables load nahi ho paye.'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    try {
      const rawUser = localStorage.getItem('rr_user');
      const rawRest = localStorage.getItem('rr_restaurant');
      if (rawUser) setRole((JSON.parse(rawUser) as StoredUser).role);
      if (rawRest) setRestaurant(JSON.parse(rawRest) as StoredRestaurant);
    } catch {
      // ignore
    }

    if (typeof window !== 'undefined') {
      const isLocal =
        window.location.hostname === 'localhost' ||
        window.location.hostname === '127.0.0.1';
      setBaseUrl(isLocal ? 'http://10.162.55.176:3000' : window.location.origin);
    }

    loadTables();
  }, [loadTables]);

  const sortedTables = useMemo(() => {
    return [...tables].sort((a, b) => {
      const numA = Number(a.tableNumber);
      const numB = Number(b.tableNumber);
      if (!Number.isNaN(numA) && !Number.isNaN(numB)) return numA - numB;
      return a.tableNumber.localeCompare(b.tableNumber);
    });
  }, [tables]);

  const cleanedBaseUrl = baseUrl.trim().replace(/\/+$/, '');

  const handleBulkCreate = async (e: FormEvent) => {
    e.preventDefault();
    setCreating(true);
    setError('');
    setFeedback('');

    try {
      const { data } = await api.post('/tables/bulk', {
        count: Number(tableCount),
      });
      setTables(data.tables || []);
      setFeedback(data.message || 'Tables created!');
    } catch (err) {
      setError(extractError(err, 'Tables create nahi ho paye.'));
    } finally {
      setCreating(false);
    }
  };

  const handleDeleteTable = async (table: TableRecord) => {
    const confirmed = window.confirm(`Table ${table.tableNumber} delete karna hai?`);
    if (!confirmed) return;

    setError('');
    try {
      await api.delete(`/tables/${table._id}`);
      setTables((prev) => prev.filter((t) => t._id !== table._id));
      setFeedback(`Table ${table.tableNumber} delete ho gayi.`);
    } catch (err) {
      setError(extractError(err, 'Table delete nahi ho payi.'));
    }
  };

  const handleCopy = async (id: string, url: string) => {
    try {
      await navigator.clipboard.writeText(url);
      setCopiedId(id);
      setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 1800);
    } catch {
      // Clipboard may require HTTPS/localhost
    }
  };

  return (
    <div className="max-w-5xl mx-auto space-y-5">
      {/* Controls Header (hidden when printing) */}
      <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Tables & QR Codes</h1>
          <p className="text-sm text-gray-600 mt-0.5">
            {sortedTables.length} tables configured · Scan directly from phone
          </p>
        </div>

        <button
          onClick={() => window.print()}
          disabled={sortedTables.length === 0}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-gray-900 text-white text-sm font-semibold hover:bg-gray-800 disabled:opacity-50 transition"
        >
          <Printer className="w-4 h-4" />
          Print QR Cards
        </button>
      </div>

      {/* Config Row */}
      <div className="grid md:grid-cols-2 gap-4 print:hidden">
        {isOwner && (
          <form
            onSubmit={handleBulkCreate}
            className="bg-white rounded-2xl border border-gray-200 p-4 flex items-end gap-3"
          >
            <div className="flex-1">
              <label className="block text-xs font-semibold text-gray-700 mb-1">
                Total Tables Banayein (1–100)
              </label>
              <input
                type="number"
                min="1"
                max="100"
                required
                value={tableCount}
                onChange={(e) => setTableCount(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-gray-300 bg-white text-sm text-gray-900 focus:outline-none focus:ring-2 focus:ring-orange-500"
              />
            </div>
            <button
              type="submit"
              disabled={creating}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-orange-600 text-white text-sm font-semibold hover:bg-orange-700 disabled:opacity-60"
            >
              <Plus className="w-4 h-4" />
              {creating ? 'Creating...' : 'Generate'}
            </button>
          </form>
        )}

        <div className="bg-white rounded-2xl border border-gray-200 p-4 space-y-1.5">
          <label className="block text-xs font-semibold text-gray-700">
            QR Base URL (Phone testing ke liye LAN IP rakhein)
          </label>
          <input
            type="text"
            value={baseUrl}
            onChange={(e) => setBaseUrl(e.target.value)}
            placeholder="http://10.162.55.176:3000"
            className="w-full px-3 py-2 rounded-lg border border-gray-300 bg-white text-sm text-gray-900 focus:outline-none focus:ring-2 focus:ring-orange-500"
          />
          <p className="text-[11px] text-gray-500">
            Live deploy ke baad yahan apna domain (e.g. https://yourdomain.com) daalein.
          </p>
        </div>
      </div>

      {error && (
        <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-sm text-red-700 print:hidden">
          {error}
        </div>
      )}
      {feedback && (
        <div className="p-3 rounded-xl bg-green-50 border border-green-200 text-sm text-green-800 print:hidden">
          {feedback}
        </div>
      )}

      {/* QR Cards Grid */}
      {loading ? (
        <div className="bg-white rounded-2xl border border-gray-200 p-10 text-center text-sm text-gray-500">
          Tables load ho rahe hain...
        </div>
      ) : sortedTables.length === 0 ? (
        <div className="bg-white rounded-2xl border border-gray-200 p-10 text-center text-sm text-gray-600">
          Upar table count daalkar <strong>Generate</strong> dabayein (e.g. 5 tables).
        </div>
      ) : (
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4 print:grid-cols-2 print:gap-6">
          {sortedTables.map((table) => {
            const qrUrl = `${cleanedBaseUrl}/menu/${restaurant?.slug || 'ram'}?table=${encodeURIComponent(
              table.tableNumber
            )}`;
            return (
              <div
                key={table._id}
                className="bg-white rounded-2xl border border-gray-200 p-5 flex flex-col items-center text-center gap-3 break-inside-avoid print:border-gray-400"
              >
                <div className="w-full flex items-center justify-between gap-2">
                  <span className="text-sm font-bold text-gray-900">
                    Table {table.tableNumber}
                  </span>
                  <span
                    className={`px-2 py-0.5 rounded-full text-[11px] font-semibold border print:hidden ${STATUS_STYLE[table.status]}`}
                  >
                    {table.status}
                  </span>
                </div>

                <p className="text-xs font-medium text-gray-500 hidden print:block">
                  {restaurant?.name} — Scan to Order
                </p>

                <div className="p-3 rounded-xl border border-gray-200 bg-white">
                  <QRCodeSVG value={qrUrl} size={148} level="M" />
                </div>

                <p className="text-xs font-semibold text-gray-700">
                  Scan to view menu & order
                </p>

                {table.activePin && (
                  <p className="text-xs text-gray-500 print:hidden">
                    Table PIN:{' '}
                    <span className="font-mono font-bold text-gray-900">
                      {table.activePin}
                    </span>
                  </p>
                )}

                <p className="text-[11px] text-gray-400 break-all print:hidden">
                  {qrUrl}
                </p>

                <div className="w-full flex items-center justify-center gap-2 pt-2 border-t border-gray-100 print:hidden">
                  <a
                    href={qrUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-orange-50 text-orange-700 text-xs font-semibold hover:bg-orange-100"
                  >
                    Open
                    <ExternalLink className="w-3 h-3" />
                  </a>
                  <button
                    onClick={() => handleCopy(table._id, qrUrl)}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-gray-200 text-gray-700 text-xs font-medium hover:bg-gray-50"
                  >
                    {copiedId === table._id ? (
                      <>
                        <Check className="w-3 h-3 text-green-600" />
                        Copied
                      </>
                    ) : (
                      <>
                        <Copy className="w-3 h-3" />
                        Copy
                      </>
                    )}
                  </button>
                  {isOwner && (
                    <button
                      onClick={() => handleDeleteTable(table)}
                      disabled={table.status !== 'AVAILABLE'}
                      className="p-1.5 rounded-lg border border-gray-200 text-red-600 hover:bg-red-50 disabled:opacity-40 disabled:cursor-not-allowed"
                      aria-label={`Delete Table ${table.tableNumber}`}
                      title={
                        table.status === 'AVAILABLE'
                          ? 'Delete table'
                          : 'Occupied table delete nahi ho sakti'
                      }
                    >
                      <Trash2 className="w-3.5 h-3.5" />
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