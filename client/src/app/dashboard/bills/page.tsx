'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Ban,
  Banknote,
  CreditCard,
  Eye,
  MessageCircle,
  Printer,
  Receipt,
  RefreshCw,
  Search,
  Smartphone,
  X,
} from 'lucide-react';
import { api, StoredRestaurant, StoredUser } from '@/lib/api';

interface BillItem {
  name: string;
  price: number;
  quantity: number;
  total: number;
}

interface BillRecord {
  _id: string;
  billNumber: string;
  tableNumber: string;
  sessionType: 'DINE_IN' | 'TAKEAWAY';
  items: BillItem[];
  subTotal: number;
  discount: number;
  taxType: 'INCLUSIVE' | 'EXCLUSIVE';
  gstPercentage: number;
  gstAmount: number;
  roundOff: number;
  grandTotal: number;
  paymentMode: 'PENDING' | 'CASH' | 'UPI' | 'CARD' | 'SPLIT';
  splitDetails?: { cash: number; upi: number };
  paymentStatus: 'UNPAID' | 'PAID' | 'VOID';
  voidReason?: string;
  customerPhone?: string;
  customerName?: string;
  createdAt?: string;
}

interface DailySummary {
  totalSales: number;
  totalOrders: number;
  cash: number;
  upi: number;
  card: number;
}

const STATUS_BADGE: Record<BillRecord['paymentStatus'], string> = {
  PAID: 'bg-green-100 text-green-800 border-green-200',
  UNPAID: 'bg-amber-100 text-amber-800 border-amber-200',
  VOID: 'bg-red-100 text-red-700 border-red-200',
};

function extractError(err: unknown, fallback: string): string {
  return (
    (err as { response?: { data?: { message?: string } } })?.response?.data?.message ||
    fallback
  );
}

function formatDateTime(iso?: string): string {
  if (!iso) return '—';
  return new Date(iso).toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function buildWhatsAppUrl(restaurantName: string, bill: BillRecord): string {
  const message =
    `*${restaurantName}*\n` +
    `Bill No: ${bill.billNumber}\n` +
    `Table: ${bill.tableNumber}\n` +
    `Items: ${bill.items.length}\n` +
    `Total Amount: ₹${bill.grandTotal}\n` +
    `Status: ${bill.paymentStatus}\n` +
    `Thank you for dining with us!`;

  if (bill.customerPhone) {
    const digits = bill.customerPhone.replace(/\D/g, '');
    const formattedPhone = digits.length === 10 ? `91${digits}` : digits;
    return `https://wa.me/${formattedPhone}?text=${encodeURIComponent(message)}`;
  }
  return `https://wa.me/?text=${encodeURIComponent(message)}`;
}

export default function BillsReportPage() {
  const [restaurant, setRestaurant] = useState<StoredRestaurant | null>(null);
  const [role, setRole] = useState<StoredUser['role']>('owner');

  const [summary, setSummary] = useState<DailySummary>({
    totalSales: 0,
    totalOrders: 0,
    cash: 0,
    upi: 0,
    card: 0,
  });
  const [bills, setBills] = useState<BillRecord[]>([]);

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | BillRecord['paymentStatus']>('ALL');
  const [modeFilter, setModeFilter] = useState<'ALL' | BillRecord['paymentMode']>('ALL');

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [feedback, setFeedback] = useState('');

  const [activeBill, setActiveBill] = useState<BillRecord | null>(null);
  const [voidTarget, setVoidTarget] = useState<BillRecord | null>(null);
  const [voidReason, setVoidReason] = useState('');
  const [voiding, setVoiding] = useState(false);

  const canVoid = role === 'owner' || role === 'cashier';

  const loadBills = useCallback(async (silent = false) => {
    if (silent) setRefreshing(true);
    else setLoading(true);
    setError('');
    try {
      const { data } = await api.get<{ summary: DailySummary; bills: BillRecord[] }>('/bills');
      setSummary(
        data.summary || { totalSales: 0, totalOrders: 0, cash: 0, upi: 0, card: 0 }
      );
      setBills(data.bills || []);
    } catch (err) {
      setError(extractError(err, 'Bills load nahi ho paye.'));
    } finally {
      setLoading(false);
      setRefreshing(false);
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
    loadBills(false);
  }, [loadBills]);

  const filteredBills = useMemo(() => {
    const q = search.trim().toLowerCase();
    return bills.filter((bill) => {
      const matchStatus = statusFilter === 'ALL' || bill.paymentStatus === statusFilter;
      const matchMode = modeFilter === 'ALL' || bill.paymentMode === modeFilter;
      const matchQuery =
        !q ||
        bill.billNumber.toLowerCase().includes(q) ||
        bill.tableNumber.toLowerCase().includes(q) ||
        (bill.customerName || '').toLowerCase().includes(q) ||
        (bill.customerPhone || '').toLowerCase().includes(q);
      return matchStatus && matchMode && matchQuery;
    });
  }, [bills, statusFilter, modeFilter, search]);

  const handleConfirmVoid = async () => {
    if (!voidTarget) return;
    if (!voidReason.trim()) {
      setError('Bill void karne ka reason likhna zaroori hai.');
      return;
    }

    setVoiding(true);
    setError('');
    try {
      await api.patch(`/bills/${voidTarget._id}/void`, {
        reason: voidReason.trim(),
      });
      setFeedback(`${voidTarget.billNumber} VOID mark ho gaya (audit log saved).`);
      setVoidTarget(null);
      setVoidReason('');
      await loadBills(true);
    } catch (err) {
      setError(extractError(err, 'Bill void nahi ho paya.'));
    } finally {
      setVoiding(false);
    }
  };

  return (
    <div className="max-w-6xl mx-auto space-y-6">
      {/* Main Report Area (hidden when printing single receipt) */}
      <div className={`space-y-6 ${activeBill ? 'print:hidden' : ''}`}>
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold text-gray-900">Bills & Sales Report</h1>
            <p className="text-sm text-gray-600 mt-0.5">
              Aaj ka collection summary aur pichhle 100 invoices
            </p>
          </div>
          <button
            onClick={() => loadBills(true)}
            disabled={refreshing}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-white border border-gray-200 text-sm font-semibold text-gray-700 hover:bg-gray-50"
          >
            <RefreshCw className={`w-4 h-4 ${refreshing ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </div>

        {/* Today's Collection Cards */}
        <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
          <div className="bg-orange-600 text-white rounded-2xl p-4 col-span-2 lg:col-span-1">
            <p className="text-xs font-semibold uppercase opacity-90">Today&apos;s Sales</p>
            <p className="text-2xl font-bold mt-1">₹{summary.totalSales}</p>
          </div>
          <div className="bg-white rounded-2xl border border-gray-200 p-4">
            <p className="text-xs font-semibold text-gray-500 uppercase flex items-center gap-1">
              <Receipt className="w-3.5 h-3.5" />
              Paid Bills
            </p>
            <p className="text-2xl font-bold text-gray-900 mt-1">{summary.totalOrders}</p>
          </div>
          <div className="bg-white rounded-2xl border border-gray-200 p-4">
            <p className="text-xs font-semibold text-gray-500 uppercase flex items-center gap-1">
              <Banknote className="w-3.5 h-3.5 text-green-600" />
              Cash
            </p>
            <p className="text-2xl font-bold text-green-700 mt-1">₹{summary.cash}</p>
          </div>
          <div className="bg-white rounded-2xl border border-gray-200 p-4">
            <p className="text-xs font-semibold text-gray-500 uppercase flex items-center gap-1">
              <Smartphone className="w-3.5 h-3.5 text-orange-600" />
              UPI
            </p>
            <p className="text-2xl font-bold text-orange-600 mt-1">₹{summary.upi}</p>
          </div>
          <div className="bg-white rounded-2xl border border-gray-200 p-4">
            <p className="text-xs font-semibold text-gray-500 uppercase flex items-center gap-1">
              <CreditCard className="w-3.5 h-3.5 text-blue-600" />
              Card
            </p>
            <p className="text-2xl font-bold text-blue-600 mt-1">₹{summary.card}</p>
          </div>
        </div>

        {error && (
          <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-sm text-red-700">
            {error}
          </div>
        )}
        {feedback && (
          <div className="p-3 rounded-xl bg-green-50 border border-green-200 text-sm text-green-800 flex items-center justify-between">
            <span>{feedback}</span>
            <button onClick={() => setFeedback('')} className="text-green-700">
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* Filters */}
        <div className="flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Bill no., table, customer name/phone search karein..."
              className="w-full pl-9 pr-3 py-2.5 rounded-xl bg-white border border-gray-200 text-sm text-gray-900 placeholder:text-gray-400 focus:outline-none focus:ring-2 focus:ring-orange-500"
            />
          </div>

          <select
            value={statusFilter}
            onChange={(e) =>
              setStatusFilter(e.target.value as 'ALL' | BillRecord['paymentStatus'])
            }
            className="px-3.5 py-2.5 rounded-xl bg-white border border-gray-200 text-sm text-gray-900"
          >
            <option value="ALL">All Status</option>
            <option value="PAID">Paid</option>
            <option value="UNPAID">Unpaid</option>
            <option value="VOID">Void</option>
          </select>

          <select
            value={modeFilter}
            onChange={(e) =>
              setModeFilter(e.target.value as 'ALL' | BillRecord['paymentMode'])
            }
            className="px-3.5 py-2.5 rounded-xl bg-white border border-gray-200 text-sm text-gray-900"
          >
            <option value="ALL">All Modes</option>
            <option value="UPI">UPI</option>
            <option value="CASH">Cash</option>
            <option value="CARD">Card</option>
            <option value="SPLIT">Split</option>
            <option value="PENDING">Pending</option>
          </select>
        </div>

        {/* Bills Table */}
        {loading ? (
          <div className="bg-white rounded-2xl border border-gray-200 p-10 text-center text-sm text-gray-500">
            Bills load ho rahe hain...
          </div>
        ) : filteredBills.length === 0 ? (
          <div className="bg-white rounded-2xl border border-gray-200 p-10 text-center text-sm text-gray-500">
            Koi bill record nahi mila.
          </div>
        ) : (
          <div className="bg-white rounded-2xl border border-gray-200 overflow-hidden shadow-xs">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-gray-50 border-b border-gray-200 text-xs uppercase text-gray-500">
                  <tr>
                    <th className="px-4 py-3 font-semibold">Bill No.</th>
                    <th className="px-4 py-3 font-semibold">Table</th>
                    <th className="px-4 py-3 font-semibold">Date & Time</th>
                    <th className="px-4 py-3 font-semibold">Customer</th>
                    <th className="px-4 py-3 font-semibold">Mode</th>
                    <th className="px-4 py-3 font-semibold">Status</th>
                    <th className="px-4 py-3 font-semibold text-right">Amount</th>
                    <th className="px-4 py-3 font-semibold text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {filteredBills.map((bill) => (
                    <tr key={bill._id} className="hover:bg-gray-50/70">
                      <td className="px-4 py-3 font-bold text-gray-900 whitespace-nowrap">
                        {bill.billNumber}
                      </td>
                      <td className="px-4 py-3 text-gray-700 whitespace-nowrap">
                        Table {bill.tableNumber}
                      </td>
                      <td className="px-4 py-3 text-xs text-gray-500 whitespace-nowrap">
                        {formatDateTime(bill.createdAt)}
                      </td>
                      <td className="px-4 py-3 text-xs text-gray-700">
                        {bill.customerName || bill.customerPhone ? (
                          <div>
                            <p className="font-medium text-gray-900">
                              {bill.customerName || 'Guest'}
                            </p>
                            {bill.customerPhone && (
                              <p className="text-gray-500">{bill.customerPhone}</p>
                            )}
                          </div>
                        ) : (
                          <span className="text-gray-400">—</span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-xs font-semibold text-gray-700 whitespace-nowrap">
                        {bill.paymentMode}
                        {bill.paymentMode === 'SPLIT' && bill.splitDetails && (
                          <span className="block text-[10px] font-normal text-gray-500">
                            C:₹{bill.splitDetails.cash} / U:₹{bill.splitDetails.upi}
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <span
                          className={`px-2 py-0.5 rounded-full text-[11px] font-bold border ${
                            STATUS_BADGE[bill.paymentStatus]
                          }`}
                        >
                          {bill.paymentStatus}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right font-bold text-gray-900 whitespace-nowrap">
                        ₹{bill.grandTotal}
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            onClick={() => setActiveBill(bill)}
                            className="p-1.5 rounded-lg border border-gray-200 text-gray-700 hover:bg-gray-100"
                            title="View / Print Receipt"
                            aria-label="View Receipt"
                          >
                            <Eye className="w-4 h-4" />
                          </button>
                          <a
                            href={buildWhatsAppUrl(restaurant?.name || 'Restaurant', bill)}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="p-1.5 rounded-lg border border-green-200 text-green-700 hover:bg-green-50"
                            title="Send on WhatsApp"
                            aria-label="WhatsApp Receipt"
                          >
                            <MessageCircle className="w-4 h-4" />
                          </a>
                          {canVoid && bill.paymentStatus !== 'VOID' && (
                            <button
                              onClick={() => {
                                setVoidTarget(bill);
                                setVoidReason('');
                              }}
                              className="p-1.5 rounded-lg border border-red-200 text-red-600 hover:bg-red-50"
                              title="Void Bill"
                              aria-label="Void Bill"
                            >
                              <Ban className="w-4 h-4" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>

      {/* Receipt Preview & Print Modal */}
      {activeBill && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4 print:static print:bg-white print:p-0">
          <div className="w-full max-w-sm bg-white rounded-2xl shadow-xl overflow-hidden print:shadow-none print:rounded-none">
            <div className="px-5 py-3.5 border-b border-gray-200 flex items-center justify-between print:hidden">
              <h2 className="text-sm font-bold text-gray-900">
                Invoice {activeBill.billNumber}
              </h2>
              <button
                onClick={() => setActiveBill(null)}
                className="p-1 text-gray-500 hover:text-gray-800"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 font-mono text-xs text-gray-900 space-y-3">
              <div className="text-center border-b border-dashed border-gray-300 pb-2.5">
                <p className="font-bold text-sm">{restaurant?.name || 'Restaurant'}</p>
                <p>Bill No: {activeBill.billNumber}</p>
                <p>Table: {activeBill.tableNumber}</p>
                <p>{formatDateTime(activeBill.createdAt)}</p>
                {activeBill.customerName && <p>Customer: {activeBill.customerName}</p>}
                {activeBill.customerPhone && <p>Phone: {activeBill.customerPhone}</p>}
              </div>

              <div className="space-y-1.5 border-b border-dashed border-gray-300 pb-2.5">
                {activeBill.items.map((item, idx) => (
                  <div key={idx} className="flex justify-between gap-2">
                    <span>
                      {item.name} x{item.quantity}
                    </span>
                    <span className="shrink-0">₹{item.total}</span>
                  </div>
                ))}
              </div>

              <div className="space-y-1">
                <div className="flex justify-between">
                  <span>Subtotal</span>
                  <span>₹{activeBill.subTotal}</span>
                </div>
                {activeBill.discount > 0 && (
                  <div className="flex justify-between">
                    <span>Discount</span>
                    <span>-₹{activeBill.discount}</span>
                  </div>
                )}
                {activeBill.gstAmount > 0 && (
                  <div className="flex justify-between">
                    <span>
                      GST ({activeBill.gstPercentage}% {activeBill.taxType})
                    </span>
                    <span>₹{activeBill.gstAmount.toFixed(2)}</span>
                  </div>
                )}
                {activeBill.roundOff !== 0 && (
                  <div className="flex justify-between">
                    <span>Round Off</span>
                    <span>
                      {activeBill.roundOff > 0 ? '+' : ''}
                      {activeBill.roundOff.toFixed(2)}
                    </span>
                  </div>
                )}
                <div className="flex justify-between font-bold text-sm pt-1.5 border-t border-gray-300">
                  <span>GRAND TOTAL</span>
                  <span>₹{activeBill.grandTotal}</span>
                </div>
              </div>

              <div className="text-center border-t border-dashed border-gray-300 pt-2.5 space-y-0.5">
                <p className="font-bold">
                  Status: {activeBill.paymentStatus} ({activeBill.paymentMode})
                </p>
                {activeBill.paymentMode === 'SPLIT' && activeBill.splitDetails && (
                  <p>
                    Cash: ₹{activeBill.splitDetails.cash} | UPI: ₹{activeBill.splitDetails.upi}
                  </p>
                )}
                {activeBill.voidReason && (
                  <p className="text-red-700">Void Reason: {activeBill.voidReason}</p>
                )}
                <p className="pt-1">Thank you for visiting!</p>
              </div>
            </div>

            <div className="px-5 pb-5 flex gap-2 print:hidden">
              <button
                onClick={() => window.print()}
                className="flex-1 py-2.5 rounded-xl bg-gray-900 text-white text-xs font-bold hover:bg-gray-800 inline-flex items-center justify-center gap-1.5"
              >
                <Printer className="w-4 h-4" />
                Print
              </button>
              <a
                href={buildWhatsAppUrl(restaurant?.name || 'Restaurant', activeBill)}
                target="_blank"
                rel="noopener noreferrer"
                className="flex-1 py-2.5 rounded-xl bg-green-600 text-white text-xs font-bold hover:bg-green-700 inline-flex items-center justify-center gap-1.5"
              >
                <MessageCircle className="w-4 h-4" />
                WhatsApp
              </a>
            </div>
          </div>
        </div>
      )}

      {/* Void Bill Confirmation Modal */}
      {voidTarget && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4 print:hidden">
          <div className="w-full max-w-sm bg-white rounded-2xl p-5 space-y-4 shadow-xl">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold text-gray-900">
                Void Bill {voidTarget.billNumber}
              </h2>
              <button
                onClick={() => setVoidTarget(null)}
                className="p-1 text-gray-500 hover:text-gray-800"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <p className="text-xs text-gray-600">
              ₹{voidTarget.grandTotal} ka bill cancel mark hoga aur staff Audit Log mein save ho jayega.
            </p>
            <div>
              <label className="block text-xs font-semibold text-gray-700 mb-1">
                Void Reason *
              </label>
              <input
                type="text"
                value={voidReason}
                onChange={(e) => setVoidReason(e.target.value)}
                placeholder="e.g. Duplicate bill / wrong entry"
                className="w-full px-3 py-2 rounded-lg border border-gray-300 bg-white text-sm text-gray-900 placeholder:text-gray-400 focus:outline-none focus:ring-2 focus:ring-red-500"
              />
            </div>
            <div className="flex gap-2">
              <button
                onClick={() => setVoidTarget(null)}
                className="flex-1 py-2 rounded-xl border border-gray-300 text-xs font-semibold text-gray-700"
              >
                Cancel
              </button>
              <button
                onClick={handleConfirmVoid}
                disabled={voiding}
                className="flex-1 py-2 rounded-xl bg-red-600 text-white text-xs font-bold hover:bg-red-700 disabled:opacity-60"
              >
                {voiding ? 'Voiding...' : 'Confirm Void'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}