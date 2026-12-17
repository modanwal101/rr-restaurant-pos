'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ChefHat,
  Clock,
  CreditCard,
  MessageCircle,
  Minus,
  Plus,
  Printer,
  Receipt,
  RefreshCw,
  Search,
  ShoppingBag,
  UtensilsCrossed,
  X,
} from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import { api, StoredRestaurant } from '@/lib/api';
import { getSocket } from '@/lib/socket';

interface TableRecord {
  _id: string;
  tableNumber: string;
  status: 'AVAILABLE' | 'OCCUPIED' | 'BILLING';
  currentSessionId: string | null;
  activePin?: string;
}

interface MenuVariant {
  label: string;
  price: number;
}

interface MenuAddon {
  name: string;
  price: number;
}

interface MenuItem {
  _id: string;
  name: string;
  price: number;
  variants?: MenuVariant[];
  addons?: MenuAddon[];
  category: string;
  dietaryTag: 'VEG' | 'NON_VEG' | 'JAIN';
  isAvailable: boolean;
}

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

interface TableSession {
  _id: string;
  tableNumber: string;
  status: 'OPEN' | 'BILLING' | 'CLOSED';
}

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
  customerPhone?: string;
  customerName?: string;
  createdAt?: string;
}

interface BillResponse {
  bill: BillRecord;
  upiLink: string | null;
  whatsappShareUrl: string | null;
  googleReviewUrl?: string | null;
}

interface StaffCartItem {
  cartKey: string;
  item: MenuItem;
  variantLabel?: string;
  addonNames: string[];
  unitPrice: number;
  displayName: string;
  quantity: number;
  note: string;
}

const TABLE_STATUS_STYLE: Record<
  TableRecord['status'],
  { card: string; badge: string; label: string }
> = {
  AVAILABLE: {
    card: 'border-green-200 bg-white hover:border-green-400',
    badge: 'bg-green-100 text-green-800 border-green-200',
    label: 'Available',
  },
  OCCUPIED: {
    card: 'border-orange-300 bg-orange-50/40 hover:border-orange-500',
    badge: 'bg-orange-100 text-orange-800 border-orange-200',
    label: 'Occupied',
  },
  BILLING: {
    card: 'border-blue-300 bg-blue-50/40 hover:border-blue-500',
    badge: 'bg-blue-100 text-blue-800 border-blue-200',
    label: 'Billing',
  },
};

const KOT_BADGE_STYLE: Record<KOTRecord['status'], string> = {
  PENDING: 'bg-amber-100 text-amber-800 border-amber-200',
  APPROVED: 'bg-blue-100 text-blue-800 border-blue-200',
  PREPARING: 'bg-orange-100 text-orange-800 border-orange-200',
  SERVED: 'bg-green-100 text-green-800 border-green-200',
  REJECTED: 'bg-red-100 text-red-700 border-red-200',
};

function extractError(err: unknown, fallback: string): string {
  return (
    (err as { response?: { data?: { message?: string } } })?.response?.data?.message ||
    fallback
  );
}

function formatTime(iso?: string): string {
  if (!iso) return '';
  return new Date(iso).toLocaleTimeString('en-IN', {
    hour: '2-digit',
    minute: '2-digit',
  });
}

function makeCartKey(
  menuItemId: string,
  variantLabel?: string,
  addonNames: string[] = []
): string {
  const sorted = [...addonNames].map((a) => a.toLowerCase()).sort((a, b) => a.localeCompare(b));
  return `${menuItemId}__${(variantLabel || 'BASE').toLowerCase()}__${sorted.join('|')}`;
}

export default function LivePOSPage() {
  const [restaurant, setRestaurant] = useState<StoredRestaurant | null>(null);
  const [tables, setTables] = useState<TableRecord[]>([]);
  const [activeKots, setActiveKots] = useState<KOTRecord[]>([]);
  const [menu, setMenu] = useState<MenuItem[]>([]);

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [pageError, setPageError] = useState('');
  const [feedback, setFeedback] = useState('');

  // Selected Table Modal State
  const [selectedTable, setSelectedTable] = useState<TableRecord | null>(null);
  const [modalTab, setModalTab] = useState<'ORDERS' | 'ADD' | 'BILL'>('ORDERS');
  const [tableSession, setTableSession] = useState<TableSession | null>(null);
  const [tableKots, setTableKots] = useState<KOTRecord[]>([]);
  const [loadingTable, setLoadingTable] = useState(false);
  const [modalError, setModalError] = useState('');

  // Billing Form & State
  const [billData, setBillData] = useState<BillResponse | null>(null);
  const [settledReceipt, setSettledReceipt] = useState<BillResponse | null>(null);
  const [discount, setDiscount] = useState('0');
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [paymentMode, setPaymentMode] = useState<'CASH' | 'UPI' | 'CARD' | 'SPLIT'>('UPI');
  const [splitCash, setSplitCash] = useState('');
  const [splitUpi, setSplitUpi] = useState('');
  const [billingBusy, setBillingBusy] = useState(false);
  const [updatingKotId, setUpdatingKotId] = useState<string | null>(null);

  // Staff Manual Order State
  const [menuSearch, setMenuSearch] = useState('');
  const [staffCart, setStaffCart] = useState<StaffCartItem[]>([]);
  const [sendingStaffOrder, setSendingStaffOrder] = useState(false);
  const [addonPicker, setAddonPicker] = useState<{
    item: MenuItem;
    variant?: MenuVariant;
  } | null>(null);
  const [pickerAddons, setPickerAddons] = useState<string[]>([]);
  const [pickerQty, setPickerQty] = useState(1);
  const [pickerNote, setPickerNote] = useState('');

  const loadOverview = useCallback(async (silent = false) => {
    if (silent) setRefreshing(true);
    else setLoading(true);
    setPageError('');

    try {
      const [tablesRes, kotsRes, menuRes] = await Promise.all([
        api.get<TableRecord[]>('/tables'),
        api.get<KOTRecord[]>('/orders/kots'),
        api.get<MenuItem[]>('/menu'),
      ]);
      setTables(tablesRes.data || []);
      setActiveKots(kotsRes.data || []);
      setMenu((menuRes.data || []).filter((m) => m.isAvailable));
    } catch (err) {
      setPageError(extractError(err, 'POS data load nahi ho paya.'));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  const loadTableDetails = useCallback(
    async (table: TableRecord, slugOverride?: string) => {
      const slug = slugOverride || restaurant?.slug;
      if (!slug) return;

      setLoadingTable(true);
      setModalError('');
      try {
        const { data } = await api.get(`/public/${encodeURIComponent(slug)}`, {
          params: { table: table.tableNumber },
        });
        const session: TableSession | null = data.activeSession || null;
        setTableSession(session);
        setTableKots(data.sessionKots || []);

        if (session?._id && session.status === 'BILLING') {
          try {
            const billRes = await api.get<BillResponse>(
              `/public/${encodeURIComponent(slug)}/session/${session._id}/bill`
            );
            setBillData(billRes.data);
            setDiscount(String(billRes.data.bill.discount || 0));
            setCustomerName(billRes.data.bill.customerName || '');
            setCustomerPhone(billRes.data.bill.customerPhone || '');
            const total = billRes.data.bill.grandTotal;
            const half = Math.floor(total / 2);
            setSplitCash(String(half));
            setSplitUpi(String(total - half));
          } catch {
            setBillData(null);
          }
        } else {
          setBillData(null);
        }
      } catch (err) {
        setModalError(extractError(err, 'Table details load nahi ho paye.'));
      } finally {
        setLoadingTable(false);
      }
    },
    [restaurant?.slug]
  );

  useEffect(() => {
    try {
      const rawRest = localStorage.getItem('rr_restaurant');
      if (rawRest) {
        setRestaurant(JSON.parse(rawRest) as StoredRestaurant);
      }
    } catch {
      // ignore
    }
    loadOverview(false);
  }, [loadOverview]);

  // Real-time Socket sync for Live POS
  useEffect(() => {
    const restaurantId = restaurant?.id;
    if (!restaurantId) return;

    const socket = getSocket();

    const joinRoom = () => {
      socket.emit('join_restaurant', restaurantId);
    };

    if (socket.connected) {
      joinRoom();
    }

    const handleNewOrder = (payload: { tableNumber: string }) => {
      loadOverview(true);
      if (selectedTable && selectedTable.tableNumber === payload.tableNumber) {
        loadTableDetails(selectedTable);
      }
    };

    const handleKotUpdated = (updatedKot: KOTRecord) => {
      loadOverview(true);
      if (selectedTable && selectedTable.tableNumber === updatedKot.tableNumber) {
        loadTableDetails(selectedTable);
      }
    };

    const handleTableUpdated = (payload: {
      tableNumber: string;
      status: TableRecord['status'];
    }) => {
      setTables((prev) =>
        prev.map((t) =>
          t.tableNumber === payload.tableNumber ? { ...t, status: payload.status } : t
        )
      );
      if (selectedTable && selectedTable.tableNumber === payload.tableNumber) {
        setSelectedTable((prev) => (prev ? { ...prev, status: payload.status } : prev));
      }
    };

    socket.on('connect', joinRoom);
    socket.on('new_order', handleNewOrder);
    socket.on('kot_updated', handleKotUpdated);
    socket.on('table_updated', handleTableUpdated);

    return () => {
      socket.off('connect', joinRoom);
      socket.off('new_order', handleNewOrder);
      socket.off('kot_updated', handleKotUpdated);
      socket.off('table_updated', handleTableUpdated);
    };
  }, [restaurant?.id, selectedTable, loadOverview, loadTableDetails]);

  const sortedTables = useMemo(() => {
    return [...tables].sort((a, b) => {
      const numA = Number(a.tableNumber);
      const numB = Number(b.tableNumber);
      if (!Number.isNaN(numA) && !Number.isNaN(numB)) return numA - numB;
      return a.tableNumber.localeCompare(b.tableNumber);
    });
  }, [tables]);

  const pendingKots = useMemo(
    () => activeKots.filter((k) => k.status === 'PENDING'),
    [activeKots]
  );

  const counts = useMemo(() => {
    return {
      available: tables.filter((t) => t.status === 'AVAILABLE').length,
      occupied: tables.filter((t) => t.status === 'OCCUPIED').length,
      billing: tables.filter((t) => t.status === 'BILLING').length,
      pending: pendingKots.length,
    };
  }, [tables, pendingKots.length]);

  const activeKotCountByTable = useMemo(() => {
    const map: Record<string, number> = {};
    for (const kot of activeKots) {
      map[kot.tableNumber] = (map[kot.tableNumber] || 0) + 1;
    }
    return map;
  }, [activeKots]);

  const pendingByTable = useMemo(() => {
    const set = new Set<string>();
    for (const kot of pendingKots) set.add(kot.tableNumber);
    return set;
  }, [pendingKots]);

  const filteredMenu = useMemo(() => {
    const q = menuSearch.trim().toLowerCase();
    if (!q) return menu;
    return menu.filter(
      (m) => m.name.toLowerCase().includes(q) || m.category.toLowerCase().includes(q)
    );
  }, [menu, menuSearch]);

  const runningTotal = useMemo(() => {
    return tableKots
      .filter((k) => k.status !== 'REJECTED')
      .reduce(
        (sum, kot) =>
          sum + kot.items.reduce((s, item) => s + item.price * item.quantity, 0),
        0
      );
  }, [tableKots]);

  const staffCartTotal = useMemo(
    () => staffCart.reduce((sum, c) => sum + c.unitPrice * c.quantity, 0),
    [staffCart]
  );

  const openTableModal = (
    table: TableRecord,
    initialTab?: 'ORDERS' | 'ADD' | 'BILL'
  ) => {
    setSelectedTable(table);
    setModalTab(
      initialTab ||
        (table.status === 'AVAILABLE'
          ? 'ADD'
          : table.status === 'BILLING'
          ? 'BILL'
          : 'ORDERS')
    );
    setSettledReceipt(null);
    setBillData(null);
    setTableSession(null);
    setTableKots([]);
    setDiscount('0');
    setCustomerName('');
    setCustomerPhone('');
    setPaymentMode('UPI');
    setSplitCash('');
    setSplitUpi('');
    setStaffCart([]);
    setMenuSearch('');
    setModalError('');
    loadTableDetails(table);
  };

  const closeTableModal = () => {
    setSelectedTable(null);
    setAddonPicker(null);
    setSettledReceipt(null);
    setModalError('');
  };

  const handleUpdateKotStatus = async (
    kotId: string,
    status: 'APPROVED' | 'PREPARING' | 'SERVED' | 'REJECTED'
  ) => {
    setUpdatingKotId(kotId);
    setPageError('');
    setModalError('');
    try {
      await api.patch(`/orders/kots/${kotId}/status`, { status });
      setFeedback(`KOT marked as ${status}.`);
      await loadOverview(true);
      if (selectedTable) {
        await loadTableDetails(selectedTable);
      }
    } catch (err) {
      const msg = extractError(err, 'KOT status update nahi ho paya.');
      if (selectedTable) setModalError(msg);
      else setPageError(msg);
    } finally {
      setUpdatingKotId(null);
    }
  };

  const addToStaffCart = (
    item: MenuItem,
    delta: number,
    variant?: MenuVariant,
    addonNames: string[] = [],
    initialNote = ''
  ) => {
    const sortedAddons = [...addonNames].sort((a, b) => a.localeCompare(b));
    const cartKey = makeCartKey(item._id, variant?.label, sortedAddons);
    const basePrice = variant ? variant.price : item.price;
    const addonTotal = sortedAddons.reduce((sum, name) => {
      const found = (item.addons || []).find((a) => a.name === name);
      return sum + (found ? found.price : 0);
    }, 0);
    const unitPrice = basePrice + addonTotal;

    let displayName = variant ? `${item.name} (${variant.label})` : item.name;
    if (sortedAddons.length > 0) {
      displayName = `${displayName} + ${sortedAddons.join(', ')}`;
    }

    setStaffCart((prev) => {
      const idx = prev.findIndex((c) => c.cartKey === cartKey);
      if (idx === -1) {
        if (delta > 0) {
          return [
            ...prev,
            {
              cartKey,
              item,
              variantLabel: variant?.label,
              addonNames: sortedAddons,
              unitPrice,
              displayName,
              quantity: delta,
              note: initialNote,
            },
          ];
        }
        return prev;
      }
      const nextQty = prev[idx].quantity + delta;
      if (nextQty <= 0) return prev.filter((c) => c.cartKey !== cartKey);
      return prev.map((c, i) =>
        i === idx
          ? {
              ...c,
              quantity: nextQty,
              note: initialNote
                ? c.note
                  ? `${c.note}; ${initialNote}`
                  : initialNote
                : c.note,
            }
          : c
      );
    });
  };

  const updateStaffCartQtyByKey = (cartKey: string, delta: number) => {
    setStaffCart((prev) => {
      const idx = prev.findIndex((c) => c.cartKey === cartKey);
      if (idx === -1) return prev;
      const nextQty = prev[idx].quantity + delta;
      if (nextQty <= 0) return prev.filter((c) => c.cartKey !== cartKey);
      return prev.map((c, i) => (i === idx ? { ...c, quantity: nextQty } : c));
    });
  };

  const updateStaffCartNote = (cartKey: string, note: string) => {
    setStaffCart((prev) =>
      prev.map((c) => (c.cartKey === cartKey ? { ...c, note } : c))
    );
  };

  const openAddonPicker = (item: MenuItem, variant?: MenuVariant) => {
    setAddonPicker({ item, variant });
    setPickerAddons([]);
    setPickerQty(1);
    setPickerNote('');
  };

  const confirmAddonPicker = () => {
    if (!addonPicker) return;
    addToStaffCart(
      addonPicker.item,
      pickerQty,
      addonPicker.variant,
      pickerAddons,
      pickerNote.trim()
    );
    setAddonPicker(null);
  };

  const handleSendStaffOrder = async () => {
    if (!selectedTable || staffCart.length === 0) return;

    setSendingStaffOrder(true);
    setModalError('');
    try {
      await api.post('/orders/staff-order', {
        tableNumber: selectedTable.tableNumber,
        items: staffCart.map((c) => ({
          menuItemId: c.item._id,
          ...(c.variantLabel ? { variantLabel: c.variantLabel } : {}),
          ...(c.addonNames.length > 0 ? { addonNames: c.addonNames } : {}),
          quantity: c.quantity,
          note: c.note.trim(),
        })),
      });

      setStaffCart([]);
      setSelectedTable((prev) => (prev ? { ...prev, status: 'OCCUPIED' } : prev));
      setModalTab('ORDERS');
      setFeedback(`Table ${selectedTable.tableNumber} ka order kitchen ko bhej diya gaya.`);
      await Promise.all([loadOverview(true), loadTableDetails(selectedTable)]);
    } catch (err) {
      setModalError(extractError(err, 'Staff order send nahi ho paya.'));
    } finally {
      setSendingStaffOrder(false);
    }
  };

  const handleGenerateBill = async () => {
    if (!tableSession) {
      setModalError('Is table par koi active session nahi hai.');
      return;
    }

    setBillingBusy(true);
    setModalError('');
    try {
      const { data } = await api.post<BillResponse>('/bills/generate', {
        sessionId: tableSession._id,
        discount: Number(discount) || 0,
        customerName: customerName.trim() || undefined,
        customerPhone: customerPhone.trim() || undefined,
      });

      setBillData(data);
      const total = data.bill.grandTotal;
      const half = Math.floor(total / 2);
      setSplitCash(String(half));
      setSplitUpi(String(total - half));
      setSelectedTable((prev) => (prev ? { ...prev, status: 'BILLING' } : prev));
      setTableSession((prev) => (prev ? { ...prev, status: 'BILLING' } : prev));
      setFeedback(`Bill ${data.bill.billNumber} generate ho gaya.`);
      await loadOverview(true);
    } catch (err) {
      setModalError(extractError(err, 'Bill generate nahi ho paya.'));
    } finally {
      setBillingBusy(false);
    }
  };

  const handleSelectPaymentMode = (mode: 'CASH' | 'UPI' | 'CARD' | 'SPLIT') => {
    setPaymentMode(mode);
    if (mode === 'SPLIT' && billData) {
      const total = billData.bill.grandTotal;
      const half = Math.floor(total / 2);
      setSplitCash(String(half));
      setSplitUpi(String(total - half));
    }
  };

  const handleSplitCashChange = (val: string) => {
    setSplitCash(val);
    if (!billData) return;
    const numericCash = Number(val) || 0;
    const remaining = Math.max(0, billData.bill.grandTotal - numericCash);
    setSplitUpi(String(remaining));
  };

  const handleSettleBill = async () => {
    if (!billData) return;

    if (paymentMode === 'SPLIT') {
      const cashAmt = Number(splitCash) || 0;
      const upiAmt = Number(splitUpi) || 0;
      if (Math.abs(cashAmt + upiAmt - billData.bill.grandTotal) > 0.01) {
        setModalError(
          `Split Cash (₹${cashAmt}) + UPI (₹${upiAmt}) ka total ₹${billData.bill.grandTotal} hona chahiye.`
        );
        return;
      }
    }

    setBillingBusy(true);
    setModalError('');
    try {
      const { data } = await api.post<BillResponse>(
        `/bills/${billData.bill._id}/settle`,
        {
          paymentMode,
          ...(paymentMode === 'SPLIT'
            ? {
                splitDetails: {
                  cash: Number(splitCash) || 0,
                  upi: Number(splitUpi) || 0,
                },
              }
            : {}),
          customerName: customerName.trim() || undefined,
          customerPhone: customerPhone.trim() || undefined,
        }
      );

      setSettledReceipt(data);
      setBillData(null);
      setSelectedTable((prev) => (prev ? { ...prev, status: 'AVAILABLE' } : prev));
      setFeedback(`Payment settled! Table ${data.bill.tableNumber} ab AVAILABLE hai.`);
      await loadOverview(true);
    } catch (err) {
      setModalError(extractError(err, 'Payment settle nahi ho paya.'));
    } finally {
      setBillingBusy(false);
    }
  };

  const activeReceipt = settledReceipt || billData;

  return (
    <div className="max-w-6xl mx-auto space-y-6">
      {/* Main POS Workspace (hidden when printing modal receipt) */}
      <div className={`space-y-6 ${selectedTable && activeReceipt ? 'print:hidden' : ''}`}>
        {/* Top Header */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold text-gray-900">Live Tables POS</h1>
            <p className="text-sm text-gray-600 mt-0.5">
              QR approvals, manual waiter orders, GST billing & instant UPI settlement
            </p>
          </div>
          <button
            onClick={() => loadOverview(true)}
            disabled={refreshing}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-white border border-gray-200 text-sm font-semibold text-gray-700 hover:bg-gray-50"
          >
            <RefreshCw className={`w-4 h-4 ${refreshing ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </div>

        {/* Summary Strip */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          <div className="bg-white rounded-2xl border border-gray-200 p-4">
            <p className="text-xs font-semibold text-gray-500 uppercase">Available</p>
            <p className="text-2xl font-bold text-green-700 mt-1">{counts.available}</p>
          </div>
          <div className="bg-white rounded-2xl border border-gray-200 p-4">
            <p className="text-xs font-semibold text-gray-500 uppercase">Occupied</p>
            <p className="text-2xl font-bold text-orange-600 mt-1">{counts.occupied}</p>
          </div>
          <div className="bg-white rounded-2xl border border-gray-200 p-4">
            <p className="text-xs font-semibold text-gray-500 uppercase">Billing</p>
            <p className="text-2xl font-bold text-blue-600 mt-1">{counts.billing}</p>
          </div>
          <div className="bg-white rounded-2xl border border-gray-200 p-4">
            <p className="text-xs font-semibold text-gray-500 uppercase">Pending QR</p>
            <p className="text-2xl font-bold text-amber-600 mt-1">{counts.pending}</p>
          </div>
        </div>

        {pageError && (
          <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-sm text-red-700">
            {pageError}
          </div>
        )}
        {feedback && (
          <div className="p-3 rounded-xl bg-green-50 border border-green-200 text-sm text-green-800 flex items-center justify-between">
            <span>{feedback}</span>
            <button onClick={() => setFeedback('')} className="text-green-700 hover:text-green-900">
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* Pending QR Approval Queue */}
        {pendingKots.length > 0 && (
          <section className="bg-amber-50 border border-amber-300 rounded-2xl p-4 space-y-3">
            <div className="flex items-center gap-2 text-amber-950 font-bold text-sm">
              <AlertTriangle className="w-4 h-4 text-amber-600" />
              Pending QR Order Approvals ({pendingKots.length})
            </div>

            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {pendingKots.map((kot) => {
                const kotTotal = kot.items.reduce((s, i) => s + i.price * i.quantity, 0);
                return (
                  <div
                    key={kot._id}
                    className="bg-white rounded-xl border border-amber-200 p-3.5 space-y-2.5 shadow-xs"
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-sm font-bold text-gray-900">
                        Table {kot.tableNumber} · KOT #{kot.kotNumber}
                      </span>
                      <span className="text-[11px] font-medium text-gray-500">
                        {formatTime(kot.createdAt)}
                      </span>
                    </div>

                    <div className="space-y-1.5 border-t border-gray-100 pt-2">
                      {kot.items.map((item, i) => (
                        <div key={i} className="text-xs text-gray-800">
                          <div className="flex justify-between gap-2">
                            <span className="font-medium">
                              {item.quantity} × {item.name}
                            </span>
                            <span className="shrink-0 font-semibold">
                              ₹{item.price * item.quantity}
                            </span>
                          </div>
                          {item.note && (
                            <p className="text-[11px] text-amber-800 bg-amber-50 px-2 py-0.5 rounded mt-0.5">
                              Note: {item.note}
                            </p>
                          )}
                        </div>
                      ))}
                    </div>

                    <div className="flex items-center justify-between text-xs font-bold text-gray-900 pt-1 border-t border-dashed border-gray-200">
                      <span>Order Total</span>
                      <span>₹{kotTotal}</span>
                    </div>

                    <div className="grid grid-cols-2 gap-2 pt-1">
                      <button
                        onClick={() => handleUpdateKotStatus(kot._id, 'APPROVED')}
                        disabled={updatingKotId === kot._id}
                        className="py-2 rounded-lg bg-green-600 text-white text-xs font-bold hover:bg-green-700 disabled:opacity-60 inline-flex items-center justify-center gap-1"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        Approve
                      </button>
                      <button
                        onClick={() => handleUpdateKotStatus(kot._id, 'REJECTED')}
                        disabled={updatingKotId === kot._id}
                        className="py-2 rounded-lg bg-red-50 border border-red-200 text-red-700 text-xs font-bold hover:bg-red-100 disabled:opacity-60 inline-flex items-center justify-center gap-1"
                      >
                        <X className="w-3.5 h-3.5" />
                        Reject
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        )}

        {/* Live Tables Grid */}
        <section className="space-y-3">
          <h2 className="text-base font-bold text-gray-900">
            All Tables ({sortedTables.length})
          </h2>

          {loading ? (
            <div className="bg-white rounded-2xl border border-gray-200 p-10 text-center text-sm text-gray-500">
              Tables load ho rahe hain...
            </div>
          ) : sortedTables.length === 0 ? (
            <div className="bg-white rounded-2xl border border-gray-200 p-10 text-center space-y-2">
              <UtensilsCrossed className="w-8 h-8 text-gray-300 mx-auto" />
              <p className="text-sm font-medium text-gray-700">
                Abhi koi table configure nahi hui hai.
              </p>
              <p className="text-xs text-gray-500">
                Sidebar se <strong>Tables & QR</strong> khol kar tables generate karein.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-3.5">
              {sortedTables.map((table) => {
                const style = TABLE_STATUS_STYLE[table.status];
                const activeCount = activeKotCountByTable[table.tableNumber] || 0;
                const hasPending = pendingByTable.has(table.tableNumber);

                return (
                  <button
                    key={table._id}
                    onClick={() => openTableModal(table)}
                    className={`relative text-left rounded-2xl border-2 p-4 flex flex-col justify-between gap-3 transition shadow-xs ${style.card}`}
                  >
                    {hasPending && (
                      <span className="absolute -top-2 -right-2 px-2 py-0.5 rounded-full bg-amber-500 text-white text-[10px] font-bold shadow-xs">
                        NEW QR
                      </span>
                    )}

                    <div className="flex items-start justify-between gap-2 w-full">
                      <span className="text-lg font-bold text-gray-900">
                        T{table.tableNumber}
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${style.badge}`}
                      >
                        {style.label}
                      </span>
                    </div>

                    <div className="space-y-1">
                      {activeCount > 0 ? (
                        <p className="text-xs font-semibold text-gray-700">
                          {activeCount} active KOT{activeCount > 1 ? 's' : ''}
                        </p>
                      ) : table.status === 'OCCUPIED' ? (
                        <p className="text-xs font-medium text-orange-800">
                          Active session open
                        </p>
                      ) : table.status === 'BILLING' ? (
                        <p className="text-xs font-medium text-blue-800">
                          Payment pending
                        </p>
                      ) : (
                        <p className="text-xs text-gray-500">Tap to take order</p>
                      )}

                      {table.activePin && (
                        <p className="text-[11px] text-gray-500">
                          PIN:{' '}
                          <span className="font-mono font-bold text-gray-800">
                            {table.activePin}
                          </span>
                        </p>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </section>
      </div>

      {/* Table Action Modal */}
      {selectedTable && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-3 sm:p-4 print:static print:bg-white print:p-0">
          <div className="w-full max-w-2xl max-h-[92vh] bg-white rounded-2xl shadow-xl flex flex-col overflow-hidden print:shadow-none print:max-h-none print:rounded-none">
            {/* Modal Header */}
            <div className="px-5 py-4 border-b border-gray-200 flex items-center justify-between gap-3 shrink-0 print:hidden">
              <div className="flex items-center gap-2.5 flex-wrap">
                <h2 className="text-lg font-bold text-gray-900">
                  Table {selectedTable.tableNumber}
                </h2>
                <span
                  className={`px-2 py-0.5 rounded-full text-xs font-bold border ${
                    TABLE_STATUS_STYLE[selectedTable.status].badge
                  }`}
                >
                  {TABLE_STATUS_STYLE[selectedTable.status].label}
                </span>
                {selectedTable.activePin && (
                  <span className="text-xs text-gray-500">
                    PIN:{' '}
                    <span className="font-mono font-bold text-gray-900">
                      {selectedTable.activePin}
                    </span>
                  </span>
                )}
              </div>
              <button
                onClick={closeTableModal}
                className="p-1.5 rounded-lg text-gray-500 hover:bg-gray-100"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Modal Tabs */}
            {!settledReceipt && (
              <div className="px-5 pt-3 border-b border-gray-100 grid grid-cols-3 gap-1 shrink-0 print:hidden">
                <button
                  onClick={() => setModalTab('ORDERS')}
                  className={`py-2.5 text-xs font-bold border-b-2 inline-flex items-center justify-center gap-1.5 transition ${
                    modalTab === 'ORDERS'
                      ? 'border-orange-600 text-orange-600'
                      : 'border-transparent text-gray-500 hover:text-gray-800'
                  }`}
                >
                  <Clock className="w-3.5 h-3.5" />
                  Orders ({tableKots.length})
                </button>
                <button
                  onClick={() => setModalTab('ADD')}
                  className={`py-2.5 text-xs font-bold border-b-2 inline-flex items-center justify-center gap-1.5 transition ${
                    modalTab === 'ADD'
                      ? 'border-orange-600 text-orange-600'
                      : 'border-transparent text-gray-500 hover:text-gray-800'
                  }`}
                >
                  <ShoppingBag className="w-3.5 h-3.5" />
                  Add Order
                </button>
                <button
                  onClick={() => setModalTab('BILL')}
                  className={`py-2.5 text-xs font-bold border-b-2 inline-flex items-center justify-center gap-1.5 transition ${
                    modalTab === 'BILL'
                      ? 'border-orange-600 text-orange-600'
                      : 'border-transparent text-gray-500 hover:text-gray-800'
                  }`}
                >
                  <Receipt className="w-3.5 h-3.5" />
                  Bill & Pay
                </button>
              </div>
            )}

            {/* Modal Body */}
            <div className="p-5 overflow-y-auto flex-1 space-y-4">
              {modalError && (
                <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700 print:hidden">
                  {modalError}
                </div>
              )}

              {/* SETTLED RECEIPT CONFIRMATION */}
              {settledReceipt ? (
                <div className="space-y-4">
                  <div className="p-4 rounded-xl bg-green-50 border border-green-200 text-center space-y-1 print:hidden">
                    <CheckCircle2 className="w-8 h-8 text-green-600 mx-auto" />
                    <h3 className="text-base font-bold text-green-900">
                      Payment Received!
                    </h3>
                    <p className="text-xs text-green-800">
                      Table {settledReceipt.bill.tableNumber} ab AVAILABLE hai aur PIN rotate ho chuka hai.
                    </p>
                  </div>

                  {/* Printable Invoice Box */}
                  <div className="max-w-sm mx-auto bg-white border border-gray-300 rounded-xl p-4 space-y-2.5 font-mono text-xs text-gray-900">
                    <div className="text-center border-b border-dashed border-gray-300 pb-2">
                      <p className="font-bold text-sm">{restaurant?.name}</p>
                      <p>Invoice: {settledReceipt.bill.billNumber}</p>
                      <p>Table: {settledReceipt.bill.tableNumber}</p>
                      {settledReceipt.bill.customerName && (
                        <p>Customer: {settledReceipt.bill.customerName}</p>
                      )}
                    </div>
                    <div className="space-y-1 border-b border-dashed border-gray-300 pb-2">
                      {settledReceipt.bill.items.map((item, idx) => (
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
                        <span>₹{settledReceipt.bill.subTotal}</span>
                      </div>
                      {settledReceipt.bill.discount > 0 && (
                        <div className="flex justify-between">
                          <span>Discount</span>
                          <span>-₹{settledReceipt.bill.discount}</span>
                        </div>
                      )}
                      {settledReceipt.bill.gstAmount > 0 && (
                        <div className="flex justify-between">
                          <span>
                            GST ({settledReceipt.bill.gstPercentage}%{' '}
                            {settledReceipt.bill.taxType})
                          </span>
                          <span>₹{settledReceipt.bill.gstAmount.toFixed(2)}</span>
                        </div>
                      )}
                      {settledReceipt.bill.roundOff !== 0 && (
                        <div className="flex justify-between">
                          <span>Round Off</span>
                          <span>
                            {settledReceipt.bill.roundOff > 0 ? '+' : ''}
                            {settledReceipt.bill.roundOff.toFixed(2)}
                          </span>
                        </div>
                      )}
                      <div className="flex justify-between font-bold text-sm pt-1 border-t border-gray-300">
                        <span>TOTAL PAID</span>
                        <span>₹{settledReceipt.bill.grandTotal}</span>
                      </div>
                      <p className="text-center pt-1">
                        Mode: {settledReceipt.bill.paymentMode}
                        {settledReceipt.bill.paymentMode === 'SPLIT' &&
                        settledReceipt.bill.splitDetails
                          ? ` (Cash ₹${settledReceipt.bill.splitDetails.cash} / UPI ₹${settledReceipt.bill.splitDetails.upi})`
                          : ''}
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap gap-2 justify-center print:hidden">
                    <button
                      onClick={() => window.print()}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-gray-900 text-white text-xs font-bold hover:bg-gray-800"
                    >
                      <Printer className="w-4 h-4" />
                      Print Receipt
                    </button>
                    {settledReceipt.whatsappShareUrl && (
                      <a
                        href={settledReceipt.whatsappShareUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-green-600 text-white text-xs font-bold hover:bg-green-700"
                      >
                        <MessageCircle className="w-4 h-4" />
                        Send WhatsApp Bill
                      </a>
                    )}
                    <button
                      onClick={closeTableModal}
                      className="px-4 py-2 rounded-xl border border-gray-300 text-xs font-semibold text-gray-700 hover:bg-gray-50"
                    >
                      Done
                    </button>
                  </div>
                </div>
              ) : loadingTable ? (
                <div className="py-10 text-center text-sm text-gray-500">
                  Table data load ho raha hai...
                </div>
              ) : (
                <>
                  {/* TAB 1: RUNNING ORDERS */}
                  {modalTab === 'ORDERS' && (
                    <div className="space-y-3">
                      {tableKots.length === 0 ? (
                        <div className="py-8 text-center space-y-3">
                          <p className="text-sm text-gray-600">
                            Is table par abhi koi active order nahi hai.
                          </p>
                          <button
                            onClick={() => setModalTab('ADD')}
                            className="px-4 py-2 rounded-xl bg-orange-600 text-white text-xs font-bold"
                          >
                            + Add Staff Order
                          </button>
                        </div>
                      ) : (
                        <>
                          <div className="bg-orange-50 border border-orange-200 rounded-xl p-3.5 flex items-center justify-between">
                            <div>
                              <p className="text-xs font-medium text-orange-800">
                                Running Total (Excl. tax/discount)
                              </p>
                              <p className="text-xl font-bold text-gray-900">
                                ₹{runningTotal}
                              </p>
                            </div>
                            <button
                              onClick={() => setModalTab('BILL')}
                              className="px-3.5 py-2 rounded-lg bg-orange-600 text-white text-xs font-bold hover:bg-orange-700"
                            >
                              Proceed to Bill
                            </button>
                          </div>

                          {tableKots.map((kot) => (
                            <div
                              key={kot._id}
                              className="border border-gray-200 rounded-xl p-3.5 space-y-2.5"
                            >
                              <div className="flex items-center justify-between gap-2 flex-wrap">
                                <div className="flex items-center gap-2">
                                  <span className="text-xs font-bold text-gray-900">
                                    KOT #{kot.kotNumber}
                                  </span>
                                  <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-gray-100 text-gray-600">
                                    {kot.source}
                                  </span>
                                  <span className="text-[11px] text-gray-400">
                                    {formatTime(kot.createdAt)}
                                  </span>
                                </div>
                                <span
                                  className={`px-2 py-0.5 rounded-full text-[11px] font-bold border ${
                                    KOT_BADGE_STYLE[kot.status]
                                  }`}
                                >
                                  {kot.status}
                                </span>
                              </div>

                              <div className="space-y-1.5">
                                {kot.items.map((item, idx) => (
                                  <div key={idx} className="text-xs text-gray-800">
                                    <div className="flex justify-between gap-2">
                                      <span>
                                        <strong>{item.quantity}×</strong> {item.name}
                                      </span>
                                      <span className="font-semibold shrink-0">
                                        ₹{item.price * item.quantity}
                                      </span>
                                    </div>
                                    {item.note && (
                                      <p className="text-[11px] text-amber-800 bg-amber-50 px-2 py-0.5 rounded mt-0.5">
                                        Note: {item.note}
                                      </p>
                                    )}
                                  </div>
                                ))}
                              </div>

                              {/* Quick status controls */}
                              {kot.status === 'PENDING' && (
                                <div className="flex gap-2 pt-2 border-t border-gray-100">
                                  <button
                                    onClick={() => handleUpdateKotStatus(kot._id, 'APPROVED')}
                                    disabled={updatingKotId === kot._id}
                                    className="flex-1 py-1.5 rounded-lg bg-green-600 text-white text-xs font-bold"
                                  >
                                    Approve
                                  </button>
                                  <button
                                    onClick={() => handleUpdateKotStatus(kot._id, 'REJECTED')}
                                    disabled={updatingKotId === kot._id}
                                    className="flex-1 py-1.5 rounded-lg bg-red-50 border border-red-200 text-red-700 text-xs font-bold"
                                  >
                                    Reject
                                  </button>
                                </div>
                              )}
                              {kot.status === 'APPROVED' && (
                                <button
                                  onClick={() => handleUpdateKotStatus(kot._id, 'PREPARING')}
                                  disabled={updatingKotId === kot._id}
                                  className="w-full py-1.5 rounded-lg bg-orange-100 text-orange-800 text-xs font-bold hover:bg-orange-200 inline-flex items-center justify-center gap-1"
                                >
                                  <ChefHat className="w-3.5 h-3.5" />
                                  Mark Preparing
                                </button>
                              )}
                              {kot.status === 'PREPARING' && (
                                <button
                                  onClick={() => handleUpdateKotStatus(kot._id, 'SERVED')}
                                  disabled={updatingKotId === kot._id}
                                  className="w-full py-1.5 rounded-lg bg-green-100 text-green-800 text-xs font-bold hover:bg-green-200 inline-flex items-center justify-center gap-1"
                                >
                                  <CheckCircle2 className="w-3.5 h-3.5" />
                                  Mark Served
                                </button>
                              )}
                            </div>
                          ))}
                        </>
                      )}
                    </div>
                  )}

                  {/* TAB 2: ADD STAFF ORDER */}
                  {modalTab === 'ADD' && (
                    <div className="space-y-4">
                      {selectedTable.status === 'BILLING' ? (
                        <div className="p-4 rounded-xl bg-blue-50 border border-blue-200 text-xs text-blue-900">
                          Is table ka bill generate ho chuka hai (<strong>BILLING</strong> mode). Pehle payment settle karein, uske baad naye orders liye ja sakenge.
                        </div>
                      ) : (
                        <>
                          <div className="relative">
                            <Search className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
                            <input
                              type="text"
                              value={menuSearch}
                              onChange={(e) => setMenuSearch(e.target.value)}
                              placeholder="Dish search karein..."
                              className="w-full pl-9 pr-3 py-2 rounded-xl bg-white border border-gray-300 text-sm text-gray-900 placeholder:text-gray-400 focus:outline-none focus:ring-2 focus:ring-orange-500"
                            />
                          </div>

                          <div className="max-h-60 overflow-y-auto space-y-2 pr-1">
                            {filteredMenu.length === 0 ? (
                              <p className="text-xs text-gray-500 text-center py-6">
                                Koi available dish nahi mili.
                              </p>
                            ) : (
                              filteredMenu.map((item) => {
                                const hasVariants =
                                  Array.isArray(item.variants) && item.variants.length > 0;
                                const hasAddons =
                                  Array.isArray(item.addons) && item.addons.length > 0;
                                return (
                                  <div
                                    key={item._id}
                                    className="border border-gray-200 rounded-xl p-3 space-y-2"
                                  >
                                    <div className="flex items-center justify-between gap-2">
                                      <div className="min-w-0">
                                        <p className="text-sm font-semibold text-gray-900 truncate">
                                          {item.name}
                                        </p>
                                        <p className="text-xs text-gray-500">
                                          {item.category}
                                          {hasAddons ? ' · Add-ons available' : ''}
                                        </p>
                                      </div>

                                      {!hasVariants && (
                                        <button
                                          onClick={() =>
                                            hasAddons
                                              ? openAddonPicker(item)
                                              : addToStaffCart(item, 1)
                                          }
                                          className="shrink-0 px-3 py-1.5 rounded-lg bg-orange-50 border border-orange-300 text-orange-700 text-xs font-bold hover:bg-orange-100"
                                        >
                                          + ₹{item.price}
                                        </button>
                                      )}
                                    </div>

                                    {hasVariants && (
                                      <div className="flex flex-wrap gap-1.5">
                                        {item.variants!.map((v) => (
                                          <button
                                            key={v.label}
                                            onClick={() =>
                                              hasAddons
                                                ? openAddonPicker(item, v)
                                                : addToStaffCart(item, 1, v)
                                            }
                                            className="px-2.5 py-1 rounded-lg bg-orange-50 border border-orange-200 text-xs font-semibold text-orange-800 hover:bg-orange-100"
                                          >
                                            + {v.label} (₹{v.price})
                                          </button>
                                        ))}
                                      </div>
                                    )}
                                  </div>
                                );
                              })
                            )}
                          </div>

                          {/* Draft Staff Cart */}
                          {staffCart.length > 0 && (
                            <div className="border-t border-gray-200 pt-3 space-y-2.5">
                              <p className="text-xs font-bold uppercase text-gray-500">
                                New KOT Items ({staffCart.reduce((s, c) => s + c.quantity, 0)})
                              </p>

                              {staffCart.map((entry) => (
                                <div
                                  key={entry.cartKey}
                                  className="bg-gray-50 border border-gray-200 rounded-xl p-2.5 space-y-1.5"
                                >
                                  <div className="flex items-center justify-between gap-2">
                                    <div className="min-w-0">
                                      <p className="text-xs font-semibold text-gray-900">
                                        {entry.displayName}
                                      </p>
                                      <p className="text-[11px] text-gray-600">
                                        ₹{entry.unitPrice * entry.quantity}
                                      </p>
                                    </div>
                                    <div className="flex items-center gap-2 rounded-lg bg-orange-600 text-white px-2 py-1 shrink-0">
                                      <button
                                        onClick={() => updateStaffCartQtyByKey(entry.cartKey, -1)}
                                      >
                                        <Minus className="w-3 h-3" />
                                      </button>
                                      <span className="text-xs font-bold">{entry.quantity}</span>
                                      <button
                                        onClick={() => updateStaffCartQtyByKey(entry.cartKey, 1)}
                                      >
                                        <Plus className="w-3 h-3" />
                                      </button>
                                    </div>
                                  </div>
                                  <input
                                    type="text"
                                    value={entry.note}
                                    onChange={(e) => updateStaffCartNote(entry.cartKey, e.target.value)}
                                    placeholder="Kitchen note (optional)"
                                    className="w-full px-2.5 py-1 rounded-lg border border-gray-200 bg-white text-xs text-gray-900 placeholder:text-gray-400"
                                  />
                                </div>
                              ))}

                              <button
                                onClick={handleSendStaffOrder}
                                disabled={sendingStaffOrder}
                                className="w-full py-2.5 rounded-xl bg-orange-600 text-white text-sm font-bold hover:bg-orange-700 disabled:opacity-60"
                              >
                                {sendingStaffOrder
                                  ? 'Sending KOT...'
                                  : `Send to Kitchen · ₹${staffCartTotal}`}
                              </button>
                            </div>
                          )}
                        </>
                      )}
                    </div>
                  )}

                  {/* TAB 3: BILL & SETTLE */}
                  {modalTab === 'BILL' && (
                    <div className="space-y-4">
                      {!tableSession || runningTotal === 0 ? (
                        <div className="py-8 text-center text-sm text-gray-500">
                          Bill banane ke liye pehle kam se kam ek valid order hona chahiye.
                        </div>
                      ) : (
                        <>
                          {/* Generate / Recalculate Form */}
                          <div className="bg-gray-50 border border-gray-200 rounded-xl p-4 space-y-3 print:hidden">
                            <p className="text-xs font-bold text-gray-800">
                              Bill Details (Running Subtotal: ₹{runningTotal})
                            </p>
                            <div className="grid sm:grid-cols-3 gap-2.5">
                              <div>
                                <label className="block text-[11px] font-semibold text-gray-600 mb-1">
                                  Discount (₹)
                                </label>
                                <input
                                  type="number"
                                  min="0"
                                  max={runningTotal}
                                  value={discount}
                                  onChange={(e) => setDiscount(e.target.value)}
                                  className="w-full px-3 py-1.5 rounded-lg border border-gray-300 bg-white text-sm text-gray-900"
                                />
                              </div>
                              <div>
                                <label className="block text-[11px] font-semibold text-gray-600 mb-1">
                                  Customer Name
                                </label>
                                <input
                                  type="text"
                                  value={customerName}
                                  onChange={(e) => setCustomerName(e.target.value)}
                                  placeholder="Optional"
                                  className="w-full px-3 py-1.5 rounded-lg border border-gray-300 bg-white text-sm text-gray-900 placeholder:text-gray-400"
                                />
                              </div>
                              <div>
                                <label className="block text-[11px] font-semibold text-gray-600 mb-1">
                                  Mobile (WhatsApp)
                                </label>
                                <input
                                  type="tel"
                                  value={customerPhone}
                                  onChange={(e) => setCustomerPhone(e.target.value)}
                                  placeholder="9876543210"
                                  className="w-full px-3 py-1.5 rounded-lg border border-gray-300 bg-white text-sm text-gray-900 placeholder:text-gray-400"
                                />
                              </div>
                            </div>
                            <button
                              onClick={handleGenerateBill}
                              disabled={billingBusy}
                              className="w-full py-2 rounded-lg bg-orange-600 text-white text-xs font-bold hover:bg-orange-700 disabled:opacity-60"
                            >
                              {billingBusy
                                ? 'Calculating...'
                                : billData
                                ? 'Recalculate / Update GST Bill'
                                : 'Generate GST Bill'}
                            </button>
                          </div>

                          {/* Generated Bill Summary & Settlement */}
                          {billData && (
                            <div className="space-y-4">
                              <div className="bg-white border border-gray-300 rounded-xl p-4 space-y-2 text-xs text-gray-900">
                                <div className="flex items-center justify-between border-b border-dashed border-gray-300 pb-2">
                                  <div>
                                    <p className="font-bold text-sm">{billData.bill.billNumber}</p>
                                    <p className="text-[11px] text-gray-500">
                                      {restaurant?.name} · Table {billData.bill.tableNumber}
                                    </p>
                                  </div>
                                  <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 text-[11px] font-bold">
                                    UNPAID
                                  </span>
                                </div>

                                <div className="space-y-1 border-b border-dashed border-gray-300 pb-2">
                                  {billData.bill.items.map((item, i) => (
                                    <div key={i} className="flex justify-between gap-2">
                                      <span>
                                        {item.name} × {item.quantity}
                                      </span>
                                      <span className="font-semibold shrink-0">₹{item.total}</span>
                                    </div>
                                  ))}
                                </div>

                                <div className="space-y-1">
                                  <div className="flex justify-between">
                                    <span>Subtotal</span>
                                    <span>₹{billData.bill.subTotal}</span>
                                  </div>
                                  {billData.bill.discount > 0 && (
                                    <div className="flex justify-between text-green-700">
                                      <span>Discount</span>
                                      <span>-₹{billData.bill.discount}</span>
                                    </div>
                                  )}
                                  {billData.bill.gstAmount > 0 && (
                                    <div className="flex justify-between">
                                      <span>
                                        GST ({billData.bill.gstPercentage}%{' '}
                                        {billData.bill.taxType})
                                      </span>
                                      <span>₹{billData.bill.gstAmount.toFixed(2)}</span>
                                    </div>
                                  )}
                                  {billData.bill.roundOff !== 0 && (
                                    <div className="flex justify-between">
                                      <span>Round Off</span>
                                      <span>
                                        {billData.bill.roundOff > 0 ? '+' : ''}
                                        {billData.bill.roundOff.toFixed(2)}
                                      </span>
                                    </div>
                                  )}
                                  <div className="flex justify-between text-base font-bold pt-1.5 border-t border-gray-300">
                                    <span>Grand Total</span>
                                    <span>₹{billData.bill.grandTotal}</span>
                                  </div>
                                </div>
                              </div>

                              {/* UPI QR + WhatsApp Share */}
                              <div className="flex flex-col sm:flex-row items-center gap-4 bg-orange-50/60 border border-orange-200 rounded-xl p-4 print:hidden">
                                {billData.upiLink && (
                                  <div className="p-2 bg-white rounded-xl border border-gray-200 shrink-0">
                                    <QRCodeSVG value={billData.upiLink} size={110} level="M" />
                                  </div>
                                )}
                                <div className="space-y-2 text-center sm:text-left flex-1">
                                  <p className="text-xs font-bold text-gray-900">
                                    {billData.upiLink
                                      ? `Customer UPI se ₹${billData.bill.grandTotal} scan karke pay kar sakta hai`
                                      : 'UPI ID set nahi hai (Register/Settings mein add karein)'}
                                  </p>
                                  <div className="flex flex-wrap gap-2 justify-center sm:justify-start">
                                    <button
                                      onClick={() => window.print()}
                                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-white border border-gray-300 text-xs font-semibold text-gray-800 hover:bg-gray-50"
                                    >
                                      <Printer className="w-3.5 h-3.5" />
                                      Print Bill
                                    </button>
                                    {billData.whatsappShareUrl && (
                                      <a
                                        href={billData.whatsappShareUrl}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-green-600 text-white text-xs font-semibold hover:bg-green-700"
                                      >
                                        <MessageCircle className="w-3.5 h-3.5" />
                                        WhatsApp
                                      </a>
                                    )}
                                  </div>
                                </div>
                              </div>

                              {/* Payment Mode Settlement */}
                              <div className="space-y-3 border-t border-gray-200 pt-3 print:hidden">
                                <p className="text-xs font-bold text-gray-700">
                                  Select Payment Mode to Settle
                                </p>
                                <div className="grid grid-cols-4 gap-2">
                                  {(['UPI', 'CASH', 'CARD', 'SPLIT'] as const).map((mode) => (
                                    <button
                                      key={mode}
                                      onClick={() => handleSelectPaymentMode(mode)}
                                      className={`py-2 rounded-xl border text-xs font-bold transition ${
                                        paymentMode === mode
                                          ? 'bg-gray-900 text-white border-gray-900'
                                          : 'bg-white text-gray-700 border-gray-200 hover:bg-gray-50'
                                      }`}
                                    >
                                      {mode}
                                    </button>
                                  ))}
                                </div>

                                {paymentMode === 'SPLIT' && (
                                  <div className="grid grid-cols-2 gap-3 bg-gray-50 p-3 rounded-xl border border-gray-200">
                                    <div>
                                      <label className="block text-[11px] font-semibold text-gray-600 mb-1">
                                        Cash (₹)
                                      </label>
                                      <input
                                        type="number"
                                        min="0"
                                        max={billData.bill.grandTotal}
                                        value={splitCash}
                                        onChange={(e) => handleSplitCashChange(e.target.value)}
                                        className="w-full px-3 py-1.5 rounded-lg border border-gray-300 bg-white text-sm text-gray-900"
                                      />
                                    </div>
                                    <div>
                                      <label className="block text-[11px] font-semibold text-gray-600 mb-1">
                                        UPI (₹)
                                      </label>
                                      <input
                                        type="number"
                                        min="0"
                                        max={billData.bill.grandTotal}
                                        value={splitUpi}
                                        onChange={(e) => setSplitUpi(e.target.value)}
                                        className="w-full px-3 py-1.5 rounded-lg border border-gray-300 bg-white text-sm text-gray-900"
                                      />
                                    </div>
                                  </div>
                                )}

                                <button
                                  onClick={handleSettleBill}
                                  disabled={billingBusy}
                                  className="w-full py-3 rounded-xl bg-green-600 text-white text-sm font-bold hover:bg-green-700 disabled:opacity-60 inline-flex items-center justify-center gap-2"
                                >
                                  <CreditCard className="w-4 h-4" />
                                  {billingBusy
                                    ? 'Settling...'
                                    : `Mark Paid (₹${billData.bill.grandTotal}) & Free Table`}
                                </button>
                              </div>
                            </div>
                          )}
                        </>
                      )}
                    </div>
                  )}
                </>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Nested Add-on Picker Modal for Staff Manual Order */}
      {addonPicker && (
        <div className="fixed inset-0 z-[60] bg-black/60 flex items-center justify-center p-4 print:hidden">
          <div className="w-full max-w-sm bg-white rounded-2xl p-5 space-y-4 shadow-xl">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 className="text-base font-bold text-gray-900">
                  {addonPicker.item.name}
                  {addonPicker.variant ? ` (${addonPicker.variant.label})` : ''}
                </h3>
                <p className="text-xs text-gray-500">Select paid add-ons (optional)</p>
              </div>
              <button onClick={() => setAddonPicker(null)} className="text-gray-500">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-2 max-h-56 overflow-y-auto">
              {(addonPicker.item.addons || []).map((addon) => {
                const checked = pickerAddons.includes(addon.name);
                return (
                  <label
                    key={addon.name}
                    className={`flex items-center justify-between px-3 py-2 rounded-xl border cursor-pointer text-sm ${
                      checked ? 'bg-orange-50 border-orange-400' : 'bg-white border-gray-200'
                    }`}
                  >
                    <span className="flex items-center gap-2 text-gray-900">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() =>
                          setPickerAddons((prev) =>
                            prev.includes(addon.name)
                              ? prev.filter((n) => n !== addon.name)
                              : [...prev, addon.name]
                          )
                        }
                        className="w-4 h-4 accent-orange-600"
                      />
                      {addon.name}
                    </span>
                    <span className="text-xs font-bold text-gray-700">
                      {addon.price === 0 ? 'Free' : `+₹${addon.price}`}
                    </span>
                  </label>
                );
              })}
            </div>

            <input
              type="text"
              value={pickerNote}
              onChange={(e) => setPickerNote(e.target.value)}
              placeholder="Kitchen note (optional)"
              className="w-full px-3 py-2 rounded-lg border border-gray-300 bg-white text-xs text-gray-900"
            />

            <div className="flex items-center gap-2">
              <div className="flex items-center gap-2 px-3 py-2 rounded-xl border border-gray-300">
                <button onClick={() => setPickerQty((q) => Math.max(1, q - 1))}>
                  <Minus className="w-3.5 h-3.5" />
                </button>
                <span className="text-sm font-bold w-4 text-center">{pickerQty}</span>
                <button onClick={() => setPickerQty((q) => q + 1)}>
                  <Plus className="w-3.5 h-3.5" />
                </button>
              </div>
              <button
                onClick={confirmAddonPicker}
                className="flex-1 py-2.5 rounded-xl bg-orange-600 text-white text-xs font-bold hover:bg-orange-700"
              >
                Add to KOT
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}