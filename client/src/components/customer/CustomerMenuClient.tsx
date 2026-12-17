'use client';

import { useCallback, useEffect, useMemo, useState, FormEvent } from 'react';
import { useParams, useRouter, useSearchParams } from 'next/navigation';
import {
  AlertCircle,
  Bell,
  CheckCircle2,
  ChefHat,
  Clock,
  ExternalLink,
  MessageCircle,
  Minus,
  Plus,
  Receipt,
  RefreshCw,
  Search,
  ShoppingBag,
  Star,
  X,
} from 'lucide-react';
import { api } from '@/lib/api';
import { getSocket } from '@/lib/socket';

interface RestaurantInfo {
  _id: string;
  name: string;
  slug: string;
  upiId?: string;
  orderApprovalMode: 'MANUAL' | 'PIN';
  taxType: 'INCLUSIVE' | 'EXCLUSIVE';
  gstPercentage: number;
  googleReviewUrl?: string;
  subscriptionStatus: string;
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
  description?: string;
  price: number;
  variants?: MenuVariant[];
  addons?: MenuAddon[];
  category: string;
  imageUrl?: string;
  dietaryTag: 'VEG' | 'NON_VEG' | 'JAIN';
  isAvailable: boolean;
  isBestseller: boolean;
}

interface TableSession {
  _id: string;
  tableNumber: string;
  status: 'OPEN' | 'BILLING' | 'CLOSED';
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
  status: 'PENDING' | 'APPROVED' | 'PREPARING' | 'SERVED' | 'REJECTED';
  createdAt?: string;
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
  paymentMode: string;
  paymentStatus: 'UNPAID' | 'PAID' | 'VOID';
}

interface BillResponse {
  bill: BillRecord;
  upiLink: string | null;
  whatsappShareUrl: string | null;
  googleReviewUrl: string | null;
}

interface CartItem {
  cartKey: string;
  item: MenuItem;
  variantLabel?: string;
  addonNames: string[];
  unitPrice: number;
  displayName: string;
  quantity: number;
  note: string;
}

const KOT_STATUS_META: Record<
  KOTRecord['status'],
  { label: string; badgeClass: string }
> = {
  PENDING: {
    label: 'Counter Confirmation Pending',
    badgeClass: 'bg-amber-100 text-amber-800 border-amber-200',
  },
  APPROVED: {
    label: 'Accepted — Sent to Kitchen',
    badgeClass: 'bg-blue-100 text-blue-800 border-blue-200',
  },
  PREPARING: {
    label: 'Preparing',
    badgeClass: 'bg-orange-100 text-orange-800 border-orange-200',
  },
  SERVED: {
    label: 'Served',
    badgeClass: 'bg-green-100 text-green-800 border-green-200',
  },
  REJECTED: {
    label: 'Rejected',
    badgeClass: 'bg-red-100 text-red-700 border-red-200',
  },
};

const WAITER_REASONS = [
  'Need Water',
  'Extra Cutlery / Tissues',
  'Need Help with Order',
  'Please Bring the Bill',
];

function extractErrorMessage(err: unknown, fallback: string): string {
  return (
    (err as { response?: { data?: { message?: string } } })?.response?.data?.message ||
    fallback
  );
}

function makeCartKey(
  menuItemId: string,
  variantLabel?: string,
  addonNames: string[] = []
): string {
  const sortedAddons = [...addonNames]
    .map((a) => a.toLowerCase())
    .sort((a, b) => a.localeCompare(b));
  return `${menuItemId}__${(variantLabel || 'BASE').toLowerCase()}__${sortedAddons.join('|')}`;
}

function DietaryBadge({ tag }: { tag: MenuItem['dietaryTag'] }) {
  const isNonVeg = tag === 'NON_VEG';
  return (
    <span className="inline-flex items-center gap-1">
      <span
        className={`w-3.5 h-3.5 border flex items-center justify-center rounded-[2px] ${
          isNonVeg ? 'border-red-600' : 'border-green-700'
        }`}
      >
        <span
          className={`w-1.5 h-1.5 rounded-full ${
            isNonVeg ? 'bg-red-600' : 'bg-green-700'
          }`}
        />
      </span>
      {tag === 'JAIN' && (
        <span className="text-[10px] font-semibold text-green-700 bg-green-50 border border-green-200 px-1.5 py-0.5 rounded">
          JAIN
        </span>
      )}
    </span>
  );
}

function DishImage({
  src,
  alt,
  className,
}: {
  src: string;
  alt: string;
  className: string;
}) {
  const [failed, setFailed] = useState(false);

  if (failed) {
    return (
      <div
        className={`${className} bg-orange-50 border border-orange-100 flex items-center justify-center`}
      >
        <ChefHat className="w-6 h-6 text-orange-400" />
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={`${className} object-cover border border-gray-100`}
    />
  );
}

export default function CustomerMenuClient() {
  const params = useParams<{ slug: string }>();
  const searchParams = useSearchParams();
  const router = useRouter();

  const slug =
    typeof params.slug === 'string'
      ? params.slug
      : Array.isArray(params.slug)
      ? params.slug[0] || ''
      : '';
  const tableNumber = searchParams.get('table')?.trim() || '';

  const [restaurant, setRestaurant] = useState<RestaurantInfo | null>(null);
  const [menu, setMenu] = useState<MenuItem[]>([]);
  const [activeSession, setActiveSession] = useState<TableSession | null>(null);
  const [sessionKots, setSessionKots] = useState<KOTRecord[]>([]);
  const [billData, setBillData] = useState<BillResponse | null>(null);

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [pageError, setPageError] = useState('');

  const [activeTab, setActiveTab] = useState<'MENU' | 'ORDERS'>('MENU');
  const [searchQuery, setSearchQuery] = useState('');
  const [dietFilter, setDietFilter] = useState<'ALL' | 'VEG' | 'NON_VEG' | 'JAIN'>('ALL');
  const [categoryFilter, setCategoryFilter] = useState('ALL');

  const [cart, setCart] = useState<CartItem[]>([]);
  const [isCartOpen, setIsCartOpen] = useState(false);
  const [pin, setPin] = useState('');
  const [placingOrder, setPlacingOrder] = useState(false);

  const [addonModal, setAddonModal] = useState<{
    item: MenuItem;
    variant?: MenuVariant;
  } | null>(null);
  const [selectedAddons, setSelectedAddons] = useState<string[]>([]);
  const [modalQty, setModalQty] = useState(1);
  const [modalNote, setModalNote] = useState('');

  const [isWaiterOpen, setIsWaiterOpen] = useState(false);
  const [waiterReason, setWaiterReason] = useState(WAITER_REASONS[0]);
  const [callingWaiter, setCallingWaiter] = useState(false);

  const [manualTable, setManualTable] = useState('');
  const [toast, setToast] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [selectedStars, setSelectedStars] = useState(0);

  const showToast = useCallback((text: string, type: 'success' | 'error' = 'success') => {
    setToast({ text, type });
    setTimeout(() => {
      setToast((prev) => (prev?.text === text ? null : prev));
    }, 3500);
  }, []);

  const fetchBill = useCallback(
    async (sessionId: string) => {
      try {
        const { data } = await api.get<BillResponse>(
          `/public/${encodeURIComponent(slug)}/session/${sessionId}/bill`
        );
        setBillData(data);
      } catch {
        // Bill not generated yet
      }
    },
    [slug]
  );

  const loadMenuAndSession = useCallback(
    async (silent = false) => {
      if (!slug) return;
      if (silent) setRefreshing(true);
      else setLoading(true);
      setPageError('');

      try {
        const { data } = await api.get(`/public/${encodeURIComponent(slug)}`, {
          params: tableNumber ? { table: tableNumber } : {},
        });

        setRestaurant(data.restaurant);
        setMenu(data.menu || []);
        setActiveSession(data.activeSession || null);
        setSessionKots(data.sessionKots || []);

        if (data.activeSession?._id && data.activeSession.status !== 'OPEN') {
          await fetchBill(data.activeSession._id);
        } else if (!data.activeSession) {
          setBillData(null);
        }
      } catch (err) {
        setPageError(extractErrorMessage(err, 'Restaurant menu load nahi ho paya.'));
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [slug, tableNumber, fetchBill]
  );

  useEffect(() => {
    loadMenuAndSession(false);
  }, [loadMenuAndSession]);

  useEffect(() => {
    const sessionId = activeSession?._id;
    if (!sessionId) return;

    const socket = getSocket();

    const joinRoom = () => {
      socket.emit('join_session', sessionId);
    };

    if (socket.connected) {
      joinRoom();
    }

    const handleKotUpdated = (updatedKot: KOTRecord) => {
      setSessionKots((prev) => {
        const exists = prev.some((k) => k._id === updatedKot._id);
        if (exists) {
          return prev.map((k) => (k._id === updatedKot._id ? updatedKot : k));
        }
        return [...prev, updatedKot];
      });
      const label = KOT_STATUS_META[updatedKot.status]?.label || updatedKot.status;
      showToast(`Order #${updatedKot.kotNumber}: ${label}`);
    };

    const handleBillGenerated = (payload: BillResponse) => {
      setBillData({
        bill: payload.bill,
        upiLink: payload.upiLink ?? null,
        whatsappShareUrl: payload.whatsappShareUrl ?? null,
        googleReviewUrl: payload.googleReviewUrl ?? null,
      });
      setActiveSession((prev) => (prev ? { ...prev, status: 'BILLING' } : prev));
      setActiveTab('ORDERS');
      showToast(`Bill ${payload.bill.billNumber} ready hai!`);
    };

    const handleBillSettled = (payload: {
      bill: BillRecord;
      googleReviewUrl?: string | null;
    }) => {
      setBillData((prev) => ({
        bill: payload.bill,
        upiLink: prev?.upiLink || null,
        whatsappShareUrl: prev?.whatsappShareUrl || null,
        googleReviewUrl: payload.googleReviewUrl ?? prev?.googleReviewUrl ?? null,
      }));
      setActiveSession((prev) => (prev ? { ...prev, status: 'CLOSED' } : prev));
      setActiveTab('ORDERS');
      showToast('Payment received! Visit karne ke liye shukriya.');
    };

    socket.on('connect', joinRoom);
    socket.on('kot_updated', handleKotUpdated);
    socket.on('bill_generated', handleBillGenerated);
    socket.on('bill_settled', handleBillSettled);

    return () => {
      socket.off('connect', joinRoom);
      socket.off('kot_updated', handleKotUpdated);
      socket.off('bill_generated', handleBillGenerated);
      socket.off('bill_settled', handleBillSettled);
    };
  }, [activeSession?._id, showToast]);

  const categories = useMemo(() => {
    const unique = Array.from(new Set(menu.map((m) => m.category)));
    return ['ALL', ...unique];
  }, [menu]);

  const filteredMenu = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return menu.filter((item) => {
      const matchesDiet = dietFilter === 'ALL' || item.dietaryTag === dietFilter;
      const matchesCategory = categoryFilter === 'ALL' || item.category === categoryFilter;
      const matchesQuery =
        !q ||
        item.name.toLowerCase().includes(q) ||
        (item.description || '').toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q);
      return matchesDiet && matchesCategory && matchesQuery;
    });
  }, [menu, dietFilter, categoryFilter, searchQuery]);

  const getCartQuantity = (menuItemId: string, variantLabel?: string) => {
    const targetVariant = (variantLabel || 'BASE').toLowerCase();
    return cart
      .filter(
        (c) =>
          c.item._id === menuItemId &&
          (c.variantLabel || 'BASE').toLowerCase() === targetVariant
      )
      .reduce((sum, c) => sum + c.quantity, 0);
  };

  const addToCart = (
    menuItem: MenuItem,
    delta: number,
    variant?: MenuVariant,
    addonNames: string[] = [],
    initialNote = ''
  ) => {
    const sortedAddons = [...addonNames].sort((a, b) => a.localeCompare(b));
    const cartKey = makeCartKey(menuItem._id, variant?.label, sortedAddons);
    const basePrice = variant ? variant.price : menuItem.price;
    const addonTotal = sortedAddons.reduce((sum, name) => {
      const found = (menuItem.addons || []).find((a) => a.name === name);
      return sum + (found ? found.price : 0);
    }, 0);
    const unitPrice = basePrice + addonTotal;

    let displayName = variant ? `${menuItem.name} (${variant.label})` : menuItem.name;
    if (sortedAddons.length > 0) {
      displayName = `${displayName} + ${sortedAddons.join(', ')}`;
    }

    setCart((prev) => {
      const idx = prev.findIndex((c) => c.cartKey === cartKey);
      if (idx === -1) {
        if (delta > 0) {
          return [
            ...prev,
            {
              cartKey,
              item: menuItem,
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
      if (nextQty <= 0) {
        return prev.filter((c) => c.cartKey !== cartKey);
      }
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

  const updateCartQuantityByKey = (cartKey: string, delta: number) => {
    setCart((prev) => {
      const idx = prev.findIndex((c) => c.cartKey === cartKey);
      if (idx === -1) return prev;
      const nextQty = prev[idx].quantity + delta;
      if (nextQty <= 0) return prev.filter((c) => c.cartKey !== cartKey);
      return prev.map((c, i) => (i === idx ? { ...c, quantity: nextQty } : c));
    });
  };

  const updateCartNote = (cartKey: string, note: string) => {
    setCart((prev) =>
      prev.map((c) => (c.cartKey === cartKey ? { ...c, note } : c))
    );
  };

  const openAddonSelector = (menuItem: MenuItem, variant?: MenuVariant) => {
    setAddonModal({ item: menuItem, variant });
    setSelectedAddons([]);
    setModalQty(1);
    setModalNote('');
  };

  const toggleAddonSelection = (addonName: string) => {
    setSelectedAddons((prev) =>
      prev.includes(addonName)
        ? prev.filter((n) => n !== addonName)
        : [...prev, addonName]
    );
  };

  const handleConfirmAddons = () => {
    if (!addonModal) return;
    addToCart(
      addonModal.item,
      modalQty,
      addonModal.variant,
      selectedAddons,
      modalNote.trim()
    );
    showToast(`${addonModal.item.name} cart mein add ho gaya`);
    setAddonModal(null);
  };

  const modalBasePrice = addonModal
    ? addonModal.variant
      ? addonModal.variant.price
      : addonModal.item.price
    : 0;
  const modalAddonsTotal = addonModal
    ? selectedAddons.reduce((sum, name) => {
        const found = (addonModal.item.addons || []).find((a) => a.name === name);
        return sum + (found ? found.price : 0);
      }, 0)
    : 0;
  const modalGrandTotal = (modalBasePrice + modalAddonsTotal) * modalQty;

  const cartCount = useMemo(
    () => cart.reduce((sum, c) => sum + c.quantity, 0),
    [cart]
  );

  const cartSubtotal = useMemo(
    () => cart.reduce((sum, c) => sum + c.unitPrice * c.quantity, 0),
    [cart]
  );

  const runningTotal = useMemo(() => {
    return sessionKots
      .filter((k) => k.status !== 'REJECTED')
      .reduce(
        (sum, kot) =>
          sum + kot.items.reduce((s, item) => s + item.price * item.quantity, 0),
        0
      );
  }, [sessionKots]);

  const handleManualTableSubmit = (e: FormEvent) => {
    e.preventDefault();
    const cleaned = manualTable.trim();
    if (!cleaned) return;
    router.replace(`/menu/${encodeURIComponent(slug)}?table=${encodeURIComponent(cleaned)}`);
  };

  const handlePlaceOrder = async () => {
    if (!tableNumber) {
      showToast('Pehle table number set karein ya QR scan karein.', 'error');
      return;
    }
    if (cart.length === 0) return;

    if (restaurant?.orderApprovalMode === 'PIN' && !pin.trim()) {
      showToast('Staff se mila hua 4-digit Table PIN daalein.', 'error');
      return;
    }

    setPlacingOrder(true);
    try {
      const payload = {
        tableNumber,
        items: cart.map((c) => ({
          menuItemId: c.item._id,
          ...(c.variantLabel ? { variantLabel: c.variantLabel } : {}),
          ...(c.addonNames.length > 0 ? { addonNames: c.addonNames } : {}),
          quantity: c.quantity,
          note: c.note.trim(),
        })),
        ...(restaurant?.orderApprovalMode === 'PIN' ? { pin: pin.trim() } : {}),
      };

      const { data } = await api.post(
        `/public/${encodeURIComponent(slug)}/order`,
        payload
      );

      setActiveSession(data.session);
      setSessionKots((prev) => {
        if (prev.some((k) => k._id === data.kot._id)) return prev;
        return [...prev, data.kot];
      });
      setCart([]);
      setPin('');
      setIsCartOpen(false);
      setActiveTab('ORDERS');
      showToast(data.message || 'Order bhej diya gaya!');
    } catch (err) {
      showToast(extractErrorMessage(err, 'Order place nahi ho paya.'), 'error');
    } finally {
      setPlacingOrder(false);
    }
  };

  const handleCallWaiter = async () => {
    if (!tableNumber) {
      showToast('Pehle table number set karein.', 'error');
      return;
    }
    setCallingWaiter(true);
    try {
      await api.post(`/public/${encodeURIComponent(slug)}/call-waiter`, {
        tableNumber,
        reason: waiterReason,
      });
      setIsWaiterOpen(false);
      showToast('Waiter ko alert bhej diya gaya hai!');
    } catch (err) {
      showToast(extractErrorMessage(err, 'Waiter bell send nahi ho payi.'), 'error');
    } finally {
      setCallingWaiter(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center p-6">
        <div className="text-center text-gray-600">
          <div className="w-8 h-8 border-2 border-orange-600 border-t-transparent rounded-full animate-spin mx-auto mb-3" />
          <p className="text-sm font-medium">Menu load ho raha hai...</p>
        </div>
      </div>
    );
  }

  if (pageError || !restaurant) {
    return (
      <main className="min-h-screen bg-gray-50 flex items-center justify-center p-6">
        <div className="max-w-sm w-full bg-white rounded-2xl border border-gray-200 p-6 text-center shadow-sm">
          <AlertCircle className="w-10 h-10 text-red-500 mx-auto mb-3" />
          <h1 className="text-lg font-bold text-gray-900">Menu Nahi Mila</h1>
          <p className="text-sm text-gray-600 mt-1">
            {pageError || 'QR link verify karein aur dobara try karein.'}
          </p>
        </div>
      </main>
    );
  }

  return (
    <div className="min-h-screen bg-gray-100">
      <div className="max-w-md mx-auto min-h-screen bg-gray-50 relative pb-28 shadow-sm">
        {toast && (
          <div className="fixed top-4 left-1/2 -translate-x-1/2 z-50 w-[calc(100%-2rem)] max-w-sm">
            <div
              className={`px-4 py-3 rounded-xl shadow-lg text-sm font-medium flex items-center justify-between gap-2 ${
                toast.type === 'error'
                  ? 'bg-red-600 text-white'
                  : 'bg-gray-900 text-white'
              }`}
            >
              <span>{toast.text}</span>
              <button onClick={() => setToast(null)} className="opacity-80 hover:opacity-100">
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}

        <header className="sticky top-0 z-20 bg-white border-b border-gray-200 px-4 pt-4 pb-3">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <h1 className="text-lg font-bold text-gray-900 truncate">
                {restaurant.name}
              </h1>
              <div className="flex items-center gap-2 mt-1">
                {tableNumber ? (
                  <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-semibold bg-orange-100 text-orange-800">
                    Table {tableNumber}
                  </span>
                ) : (
                  <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-semibold bg-amber-100 text-amber-800">
                    Table Select Karein
                  </span>
                )}
                {restaurant.orderApprovalMode === 'PIN' && (
                  <span className="text-[11px] font-medium text-gray-500">
                    PIN Protected
                  </span>
                )}
              </div>
            </div>

            <button
              onClick={() => setIsWaiterOpen(true)}
              className="shrink-0 inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 text-xs font-semibold active:scale-95 transition"
            >
              <Bell className="w-4 h-4" />
              Waiter
            </button>
          </div>

          <div className="mt-3 grid grid-cols-2 gap-1 bg-gray-100 p-1 rounded-xl">
            <button
              onClick={() => setActiveTab('MENU')}
              className={`py-2 rounded-lg text-xs font-semibold transition ${
                activeTab === 'MENU'
                  ? 'bg-white text-gray-900 shadow-sm'
                  : 'text-gray-600'
              }`}
            >
              Menu ({menu.length})
            </button>
            <button
              onClick={() => setActiveTab('ORDERS')}
              className={`py-2 rounded-lg text-xs font-semibold transition inline-flex items-center justify-center gap-1.5 ${
                activeTab === 'ORDERS'
                  ? 'bg-white text-gray-900 shadow-sm'
                  : 'text-gray-600'
              }`}
            >
              <Receipt className="w-3.5 h-3.5" />
              Orders & Bill
              {(sessionKots.length > 0 || billData) && (
                <span className="w-2 h-2 rounded-full bg-orange-600" />
              )}
            </button>
          </div>
        </header>

        {!tableNumber && (
          <form
            onSubmit={handleManualTableSubmit}
            className="mx-4 mt-4 p-3.5 bg-amber-50 border border-amber-200 rounded-xl flex items-center gap-2"
          >
            <input
              type="text"
              value={manualTable}
              onChange={(e) => setManualTable(e.target.value)}
              placeholder="Table no. (e.g. 1)"
              className="flex-1 min-w-0 px-3 py-2 rounded-lg border border-amber-300 bg-white text-sm text-gray-900 placeholder:text-gray-400 focus:outline-none focus:ring-2 focus:ring-orange-500"
            />
            <button
              type="submit"
              className="px-3.5 py-2 rounded-lg bg-orange-600 text-white text-xs font-semibold hover:bg-orange-700"
            >
              Set
            </button>
          </form>
        )}

        {activeTab === 'MENU' && (
          <main className="px-4 pt-3 space-y-3">
            <div className="relative">
              <Search className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Dish search karein (e.g. Paneer, Chai...)"
                className="w-full pl-9 pr-3 py-2.5 rounded-xl bg-white border border-gray-200 text-sm text-gray-900 placeholder:text-gray-400 focus:outline-none focus:ring-2 focus:ring-orange-500"
              />
            </div>

            <div className="flex gap-2 overflow-x-auto pb-1">
              {(
                [
                  { id: 'ALL', label: 'All' },
                  { id: 'VEG', label: 'Veg' },
                  { id: 'NON_VEG', label: 'Non-Veg' },
                  { id: 'JAIN', label: 'Jain' },
                ] as const
              ).map((f) => (
                <button
                  key={f.id}
                  onClick={() => setDietFilter(f.id)}
                  className={`shrink-0 px-3 py-1.5 rounded-full text-xs font-semibold border transition ${
                    dietFilter === f.id
                      ? 'bg-gray-900 text-white border-gray-900'
                      : 'bg-white text-gray-700 border-gray-200'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>

            <div className="flex gap-2 overflow-x-auto pb-1">
              {categories.map((cat) => (
                <button
                  key={cat}
                  onClick={() => setCategoryFilter(cat)}
                  className={`shrink-0 px-3 py-1.5 rounded-lg text-xs font-medium border transition ${
                    categoryFilter === cat
                      ? 'bg-orange-600 text-white border-orange-600'
                      : 'bg-white text-gray-700 border-gray-200'
                  }`}
                >
                  {cat === 'ALL' ? 'All Categories' : cat}
                </button>
              ))}
            </div>

            {filteredMenu.length === 0 ? (
              <div className="bg-white border border-gray-200 rounded-2xl p-8 text-center text-sm text-gray-500">
                Is filter mein koi dish available nahi hai.
              </div>
            ) : (
              <div className="space-y-3 pb-4">
                {filteredMenu.map((item) => {
                  const hasVariants = Array.isArray(item.variants) && item.variants.length > 0;
                  const hasAddons = Array.isArray(item.addons) && item.addons.length > 0;
                  const singleQty = getCartQuantity(item._id);
                  const minPrice = hasVariants
                    ? Math.min(...item.variants!.map((v) => v.price))
                    : item.price;
                  const maxPrice = hasVariants
                    ? Math.max(...item.variants!.map((v) => v.price))
                    : item.price;

                  return (
                    <div
                      key={item._id}
                      className="bg-white rounded-2xl border border-gray-200 p-3.5 space-y-3 shadow-xs"
                    >
                      <div className="flex gap-3">
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-2">
                            <DietaryBadge tag={item.dietaryTag} />
                            {item.isBestseller && (
                              <span className="text-[10px] font-bold uppercase text-orange-700 bg-orange-50 px-1.5 py-0.5 rounded">
                                Bestseller
                              </span>
                            )}
                          </div>
                          <h3 className="font-semibold text-gray-900 mt-1 text-sm">
                            {item.name}
                          </h3>
                          <p className="text-xs text-gray-500 mt-0.5">{item.category}</p>
                          {item.description && (
                            <p className="text-xs text-gray-600 mt-1 line-clamp-2">
                              {item.description}
                            </p>
                          )}
                          <p className="text-sm font-bold text-gray-900 mt-2">
                            {hasVariants && minPrice !== maxPrice
                              ? `₹${minPrice} – ₹${maxPrice}`
                              : `₹${item.price}`}
                          </p>
                          {hasAddons && (
                            <p className="text-[11px] font-medium text-purple-700 mt-1">
                              Add-ons available ({item.addons!.length})
                            </p>
                          )}
                        </div>

                        <div className="shrink-0 flex flex-col items-center justify-between gap-2">
                          {item.imageUrl ? (
                            <DishImage
                              key={item.imageUrl}
                              src={item.imageUrl}
                              alt={item.name}
                              className="w-20 h-20 rounded-xl"
                            />
                          ) : (
                            <div className="w-20 h-16 rounded-xl bg-orange-50 border border-orange-100 flex items-center justify-center">
                              <ChefHat className="w-6 h-6 text-orange-400" />
                            </div>
                          )}

                          {!hasVariants &&
                            (hasAddons ? (
                              <button
                                onClick={() => openAddonSelector(item)}
                                className="w-20 py-1.5 rounded-lg bg-orange-50 border border-orange-300 text-orange-700 text-xs font-bold hover:bg-orange-100 active:scale-95 transition"
                              >
                                {singleQty > 0 ? `ADD (${singleQty})` : 'ADD +'}
                              </button>
                            ) : singleQty === 0 ? (
                              <button
                                onClick={() => addToCart(item, 1)}
                                className="w-20 py-1.5 rounded-lg bg-orange-50 border border-orange-300 text-orange-700 text-xs font-bold hover:bg-orange-100 active:scale-95 transition"
                              >
                                ADD
                              </button>
                            ) : (
                              <div className="w-20 flex items-center justify-between rounded-lg bg-orange-600 text-white px-1.5 py-1">
                                <button
                                  onClick={() => addToCart(item, -1)}
                                  className="p-0.5"
                                  aria-label="Decrease quantity"
                                >
                                  <Minus className="w-3.5 h-3.5" />
                                </button>
                                <span className="text-xs font-bold">{singleQty}</span>
                                <button
                                  onClick={() => addToCart(item, 1)}
                                  className="p-0.5"
                                  aria-label="Increase quantity"
                                >
                                  <Plus className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            ))}
                        </div>
                      </div>

                      {hasVariants && (
                        <div className="pt-2.5 border-t border-dashed border-gray-200 space-y-2">
                          {item.variants!.map((variant) => {
                            const vQty = getCartQuantity(item._id, variant.label);
                            return (
                              <div
                                key={variant.label}
                                className="flex items-center justify-between gap-2 px-3 py-1.5 rounded-xl bg-gray-50 border border-gray-100"
                              >
                                <div className="flex items-center gap-2 min-w-0">
                                  <span className="text-xs font-semibold text-gray-800">
                                    {variant.label}
                                  </span>
                                  <span className="text-xs font-bold text-gray-900">
                                    ₹{variant.price}
                                  </span>
                                </div>

                                {hasAddons ? (
                                  <button
                                    onClick={() => openAddonSelector(item, variant)}
                                    className="px-2.5 py-1 rounded-lg bg-orange-50 border border-orange-300 text-orange-700 text-[11px] font-bold hover:bg-orange-100 active:scale-95 transition"
                                  >
                                    {vQty > 0 ? `ADD (${vQty})` : 'ADD +'}
                                  </button>
                                ) : vQty === 0 ? (
                                  <button
                                    onClick={() => addToCart(item, 1, variant)}
                                    className="w-16 py-1 rounded-lg bg-orange-50 border border-orange-300 text-orange-700 text-[11px] font-bold hover:bg-orange-100 active:scale-95 transition"
                                  >
                                    ADD
                                  </button>
                                ) : (
                                  <div className="w-16 flex items-center justify-between rounded-lg bg-orange-600 text-white px-1.5 py-1">
                                    <button
                                      onClick={() => addToCart(item, -1, variant)}
                                      className="p-0.5"
                                      aria-label={`Remove ${variant.label}`}
                                    >
                                      <Minus className="w-3 h-3" />
                                    </button>
                                    <span className="text-[11px] font-bold">{vQty}</span>
                                    <button
                                      onClick={() => addToCart(item, 1, variant)}
                                      className="p-0.5"
                                      aria-label={`Add ${variant.label}`}
                                    >
                                      <Plus className="w-3 h-3" />
                                    </button>
                                  </div>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </main>
        )}

        {activeTab === 'ORDERS' && (
          <main className="px-4 pt-3 space-y-4 pb-6">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-bold text-gray-900">Live Orders & Bill</h2>
              <button
                onClick={() => loadMenuAndSession(true)}
                disabled={refreshing}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white border border-gray-200 text-xs font-medium text-gray-700 hover:bg-gray-50"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
                Refresh
              </button>
            </div>

            {sessionKots.length === 0 && !billData ? (
              <div className="bg-white rounded-2xl border border-gray-200 p-8 text-center">
                <Clock className="w-8 h-8 text-gray-400 mx-auto mb-2" />
                <p className="text-sm font-medium text-gray-800">
                  Abhi koi active order nahi hai
                </p>
                <p className="text-xs text-gray-500 mt-1">
                  Menu se dishes add karke apna pehla order place karein.
                </p>
                <button
                  onClick={() => setActiveTab('MENU')}
                  className="mt-4 px-4 py-2 rounded-xl bg-orange-600 text-white text-xs font-semibold"
                >
                  Browse Menu
                </button>
              </div>
            ) : (
              <>
                {billData && (
                  <section className="bg-white rounded-2xl border border-gray-200 p-4 shadow-xs space-y-3">
                    <div className="flex items-center justify-between">
                      <div>
                        <p className="text-xs text-gray-500">Invoice Number</p>
                        <h3 className="text-base font-bold text-gray-900">
                          {billData.bill.billNumber}
                        </h3>
                      </div>
                      <span
                        className={`px-2.5 py-1 rounded-full text-xs font-bold ${
                          billData.bill.paymentStatus === 'PAID'
                            ? 'bg-green-100 text-green-800'
                            : 'bg-amber-100 text-amber-800'
                        }`}
                      >
                        {billData.bill.paymentStatus}
                      </span>
                    </div>

                    <div className="border-t border-dashed border-gray-200 pt-2.5 space-y-1.5">
                      {billData.bill.items.map((item, idx) => (
                        <div key={idx} className="flex justify-between text-xs text-gray-700 gap-2">
                          <span>
                            {item.name} × {item.quantity}
                          </span>
                          <span className="font-medium shrink-0">₹{item.total}</span>
                        </div>
                      ))}
                    </div>

                    <div className="border-t border-gray-100 pt-2.5 space-y-1 text-xs text-gray-600">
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
                            GST ({billData.bill.gstPercentage}% {billData.bill.taxType})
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
                      <div className="flex justify-between text-sm font-bold text-gray-900 pt-1.5 border-t border-gray-200">
                        <span>Grand Total</span>
                        <span>₹{billData.bill.grandTotal}</span>
                      </div>
                    </div>

                    <div className="space-y-2 pt-1">
                      {billData.bill.paymentStatus === 'UNPAID' && billData.upiLink && (
                        <a
                          href={billData.upiLink}
                          className="w-full py-2.5 rounded-xl bg-orange-600 text-white text-sm font-semibold flex items-center justify-center gap-2 hover:bg-orange-700 transition"
                        >
                          Pay ₹{billData.bill.grandTotal} via UPI
                          <ExternalLink className="w-4 h-4" />
                        </a>
                      )}

                      {billData.whatsappShareUrl && (
                        <a
                          href={billData.whatsappShareUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="w-full py-2.5 rounded-xl bg-green-600 text-white text-sm font-semibold flex items-center justify-center gap-2 hover:bg-green-700 transition"
                        >
                          <MessageCircle className="w-4 h-4" />
                          WhatsApp Receipt
                        </a>
                      )}
                    </div>

                    {billData.bill.paymentStatus === 'PAID' && (
                      <div className="mt-2 p-3.5 rounded-xl bg-green-50 border border-green-200 text-center space-y-2">
                        <CheckCircle2 className="w-7 h-7 text-green-600 mx-auto" />
                        <p className="text-sm font-bold text-green-900">
                          Payment Confirmed! Thank you!
                        </p>
                        <p className="text-xs text-green-800">
                          Hamara khana aur service kaisa laga?
                        </p>

                        <div className="flex justify-center gap-1.5 pt-1">
                          {[1, 2, 3, 4, 5].map((star) => (
                            <button
                              key={star}
                              onClick={() => setSelectedStars(star)}
                              className="p-1"
                              aria-label={`${star} star rating`}
                            >
                              <Star
                                className={`w-6 h-6 ${
                                  star <= selectedStars
                                    ? 'fill-amber-400 text-amber-400'
                                    : 'text-gray-300'
                                }`}
                              />
                            </button>
                          ))}
                        </div>

                        {selectedStars >= 4 && billData.googleReviewUrl && (
                          <a
                            href={billData.googleReviewUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1.5 mt-2 px-4 py-2 rounded-lg bg-white border border-green-300 text-xs font-semibold text-green-800"
                          >
                            Rate us on Google
                            <ExternalLink className="w-3.5 h-3.5" />
                          </a>
                        )}

                        {selectedStars > 0 && selectedStars <= 3 && (
                          <p className="text-xs text-amber-800 pt-1">
                            Feedback ke liye dhanyawad! Koi bhi dikkat ke liye upar{' '}
                            <strong>Waiter</strong> button dabayein, manager turant milenge.
                          </p>
                        )}
                      </div>
                    )}
                  </section>
                )}

                {!billData && runningTotal > 0 && (
                  <div className="bg-orange-50 border border-orange-200 rounded-2xl p-4 flex items-center justify-between">
                    <div>
                      <p className="text-xs font-medium text-orange-800">
                        Running Estimate (Excl. taxes)
                      </p>
                      <p className="text-lg font-bold text-gray-900">₹{runningTotal}</p>
                    </div>
                    <button
                      onClick={() => {
                        setWaiterReason('Please Bring the Bill');
                        setIsWaiterOpen(true);
                      }}
                      className="px-3 py-2 rounded-xl bg-orange-600 text-white text-xs font-semibold"
                    >
                      Request Bill
                    </button>
                  </div>
                )}

                <div className="space-y-3">
                  {sessionKots.map((kot) => {
                    const meta = KOT_STATUS_META[kot.status];
                    return (
                      <div
                        key={kot._id}
                        className="bg-white rounded-2xl border border-gray-200 p-4 space-y-2"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-bold text-gray-900">
                            Order #{kot.kotNumber}
                          </span>
                          <span
                            className={`px-2 py-0.5 rounded-full text-[11px] font-semibold border ${meta.badgeClass}`}
                          >
                            {meta.label}
                          </span>
                        </div>
                        <div className="space-y-1">
                          {kot.items.map((item, i) => (
                            <div
                              key={i}
                              className="flex justify-between text-xs text-gray-700 gap-2"
                            >
                              <span>
                                {item.name} × {item.quantity}
                                {item.note && (
                                  <span className="block text-[11px] text-gray-500">
                                    Note: {item.note}
                                  </span>
                                )}
                              </span>
                              <span className="font-medium shrink-0">
                                ₹{item.price * item.quantity}
                              </span>
                            </div>
                          ))}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </>
            )}
          </main>
        )}

        {cartCount > 0 && !isCartOpen && !addonModal && (
          <div className="fixed bottom-4 left-1/2 -translate-x-1/2 z-30 w-[calc(100%-2rem)] max-w-md px-2">
            <button
              onClick={() => setIsCartOpen(true)}
              className="w-full px-4 py-3.5 rounded-2xl bg-orange-600 text-white shadow-lg flex items-center justify-between active:scale-[0.99] transition"
            >
              <div className="text-left">
                <p className="text-xs opacity-90">{cartCount} item(s) added</p>
                <p className="text-sm font-bold">₹{cartSubtotal}</p>
              </div>
              <span className="inline-flex items-center gap-1.5 text-sm font-bold">
                View Cart
                <ShoppingBag className="w-4 h-4" />
              </span>
            </button>
          </div>
        )}

        {addonModal && (
          <div className="fixed inset-0 z-40 bg-black/50 flex items-end justify-center">
            <div className="w-full max-w-md bg-white rounded-t-3xl max-h-[85vh] flex flex-col">
              <div className="px-5 py-4 border-b border-gray-200 flex items-start justify-between gap-3">
                <div>
                  <h2 className="text-base font-bold text-gray-900">
                    {addonModal.item.name}
                    {addonModal.variant ? ` (${addonModal.variant.label})` : ''}
                  </h2>
                  <p className="text-xs text-gray-500 mt-0.5">
                    Base price: ₹{modalBasePrice}
                  </p>
                </div>
                <button
                  onClick={() => setAddonModal(null)}
                  className="p-1.5 rounded-full hover:bg-gray-100 text-gray-600"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="p-5 overflow-y-auto space-y-4 flex-1">
                <div className="space-y-2">
                  <p className="text-xs font-bold uppercase tracking-wide text-gray-500">
                    Add-ons (Optional)
                  </p>
                  {(addonModal.item.addons || []).map((addon) => {
                    const checked = selectedAddons.includes(addon.name);
                    return (
                      <label
                        key={addon.name}
                        className={`flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-xl border cursor-pointer transition ${
                          checked
                            ? 'bg-orange-50 border-orange-400'
                            : 'bg-white border-gray-200'
                        }`}
                      >
                        <span className="flex items-center gap-2.5 text-sm font-medium text-gray-900">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleAddonSelection(addon.name)}
                            className="w-4 h-4 accent-orange-600"
                          />
                          {addon.name}
                        </span>
                        <span className="text-xs font-bold text-gray-800">
                          {addon.price === 0 ? 'Free' : `+₹${addon.price}`}
                        </span>
                      </label>
                    );
                  })}
                </div>

                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">
                    Kitchen Note (Optional)
                  </label>
                  <input
                    type="text"
                    value={modalNote}
                    onChange={(e) => setModalNote(e.target.value)}
                    placeholder="e.g. Less spicy, no onion"
                    className="w-full px-3 py-2 rounded-xl border border-gray-200 bg-gray-50 text-xs text-gray-900 placeholder:text-gray-400 focus:outline-none focus:ring-2 focus:ring-orange-500"
                  />
                </div>
              </div>

              <div className="p-5 border-t border-gray-200 flex items-center gap-3">
                <div className="flex items-center gap-3 px-3 py-2.5 rounded-xl border border-gray-300 bg-white">
                  <button
                    onClick={() => setModalQty((q) => Math.max(1, q - 1))}
                    className="text-gray-700"
                    aria-label="Decrease quantity"
                  >
                    <Minus className="w-4 h-4" />
                  </button>
                  <span className="text-sm font-bold text-gray-900 w-4 text-center">
                    {modalQty}
                  </span>
                  <button
                    onClick={() => setModalQty((q) => q + 1)}
                    className="text-gray-700"
                    aria-label="Increase quantity"
                  >
                    <Plus className="w-4 h-4" />
                  </button>
                </div>

                <button
                  onClick={handleConfirmAddons}
                  className="flex-1 py-3 rounded-xl bg-orange-600 text-white text-sm font-bold hover:bg-orange-700 active:scale-[0.99] transition"
                >
                  Add Item · ₹{modalGrandTotal}
                </button>
              </div>
            </div>
          </div>
        )}

        {isCartOpen && (
          <div className="fixed inset-0 z-40 bg-black/50 flex items-end justify-center">
            <div className="w-full max-w-md bg-white rounded-t-3xl max-h-[85vh] flex flex-col">
              <div className="px-5 py-4 border-b border-gray-200 flex items-center justify-between">
                <h2 className="text-base font-bold text-gray-900">
                  Your Cart (Table {tableNumber || '—'})
                </h2>
                <button
                  onClick={() => setIsCartOpen(false)}
                  className="p-1.5 rounded-full hover:bg-gray-100 text-gray-600"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="p-5 overflow-y-auto space-y-4 flex-1">
                {cart.map((entry) => (
                  <div
                    key={entry.cartKey}
                    className="border border-gray-200 rounded-xl p-3 space-y-2"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-gray-900">
                          {entry.displayName}
                        </p>
                        <p className="text-xs text-gray-600">
                          ₹{entry.unitPrice} × {entry.quantity} = ₹
                          {entry.unitPrice * entry.quantity}
                        </p>
                      </div>
                      <div className="flex items-center gap-2 rounded-lg bg-orange-600 text-white px-2 py-1 shrink-0">
                        <button onClick={() => updateCartQuantityByKey(entry.cartKey, -1)}>
                          <Minus className="w-3.5 h-3.5" />
                        </button>
                        <span className="text-xs font-bold">{entry.quantity}</span>
                        <button onClick={() => updateCartQuantityByKey(entry.cartKey, 1)}>
                          <Plus className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>

                    <input
                      type="text"
                      value={entry.note}
                      onChange={(e) => updateCartNote(entry.cartKey, e.target.value)}
                      placeholder="Kitchen note (e.g. Less spicy, no onion)"
                      className="w-full px-3 py-1.5 rounded-lg border border-gray-200 bg-gray-50 text-xs text-gray-900 placeholder:text-gray-400 focus:outline-none focus:ring-2 focus:ring-orange-500"
                    />
                  </div>
                ))}

                {restaurant.orderApprovalMode === 'PIN' && (
                  <div className="bg-amber-50 border border-amber-200 rounded-xl p-3">
                    <label className="block text-xs font-semibold text-amber-900 mb-1">
                      4-Digit Table PIN (Staff se lein)
                    </label>
                    <input
                      type="text"
                      inputMode="numeric"
                      maxLength={4}
                      value={pin}
                      onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))}
                      placeholder="e.g. 4821"
                      className="w-full px-3 py-2 rounded-lg border border-amber-300 bg-white text-sm tracking-widest text-gray-900 placeholder:text-gray-400 focus:outline-none focus:ring-2 focus:ring-orange-500"
                    />
                  </div>
                )}
              </div>

              <div className="p-5 border-t border-gray-200 space-y-3">
                <div className="flex items-center justify-between text-sm font-bold text-gray-900">
                  <span>Items Total</span>
                  <span>₹{cartSubtotal}</span>
                </div>
                <button
                  onClick={handlePlaceOrder}
                  disabled={placingOrder || activeSession?.status === 'BILLING'}
                  className="w-full py-3 rounded-xl bg-orange-600 text-white text-sm font-bold hover:bg-orange-700 disabled:opacity-60 transition"
                >
                  {activeSession?.status === 'BILLING'
                    ? 'Billing chal rahi hai'
                    : placingOrder
                    ? 'Order bhej rahe hain...'
                    : 'Place Order'}
                </button>
              </div>
            </div>
          </div>
        )}

        {isWaiterOpen && (
          <div className="fixed inset-0 z-40 bg-black/50 flex items-center justify-center p-4">
            <div className="w-full max-w-sm bg-white rounded-2xl p-5 space-y-4 shadow-xl">
              <div className="flex items-center justify-between">
                <h2 className="text-base font-bold text-gray-900 flex items-center gap-2">
                  <Bell className="w-4 h-4 text-amber-600" />
                  Call Waiter
                </h2>
                <button
                  onClick={() => setIsWaiterOpen(false)}
                  className="p-1 text-gray-500 hover:text-gray-800"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="space-y-2">
                {WAITER_REASONS.map((reason) => (
                  <button
                    key={reason}
                    onClick={() => setWaiterReason(reason)}
                    className={`w-full text-left px-3.5 py-2.5 rounded-xl border text-sm font-medium transition ${
                      waiterReason === reason
                        ? 'bg-orange-50 border-orange-500 text-orange-800'
                        : 'bg-white border-gray-200 text-gray-700'
                    }`}
                  >
                    {reason}
                  </button>
                ))}
              </div>

              <button
                onClick={handleCallWaiter}
                disabled={callingWaiter}
                className="w-full py-2.5 rounded-xl bg-amber-500 text-white text-sm font-bold hover:bg-amber-600 disabled:opacity-60"
              >
                {callingWaiter ? 'Calling...' : 'Send Alert to Counter'}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}