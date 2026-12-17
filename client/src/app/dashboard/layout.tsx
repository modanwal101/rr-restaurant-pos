'use client';

import { useCallback, useEffect, useState, ReactNode } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
  Bell,
  CalendarClock,
  ChefHat,
  LayoutGrid,
  LogOut,
  QrCode,
  Receipt,
  Settings,
  UtensilsCrossed,
  X,
} from 'lucide-react';
import { clearAuthSession, StoredRestaurant, StoredUser } from '@/lib/api';
import { getSocket } from '@/lib/socket';

interface WaiterAlert {
  id: string;
  tableNumber: string;
  reason: string;
  calledAt: string;
}

interface OrderAlert {
  id: string;
  tableNumber: string;
  kotNumber?: number;
  requiresApproval?: boolean;
}

interface BookingAlert {
  id: string;
  guestName: string;
  partySize: number;
  date: string;
  time: string;
}

const NAV_ITEMS = [
  { href: '/dashboard', label: 'Live POS', icon: LayoutGrid, roles: ['owner', 'cashier', 'super_admin'] },
  { href: '/dashboard/kitchen', label: 'Kitchen', icon: ChefHat, roles: ['owner', 'cashier', 'kitchen', 'super_admin'] },
  { href: '/dashboard/menu', label: 'Menu', icon: UtensilsCrossed, roles: ['owner', 'cashier', 'super_admin'] },
  { href: '/dashboard/tables', label: 'Tables & QR', icon: QrCode, roles: ['owner', 'cashier', 'super_admin'] },
  { href: '/dashboard/reservations', label: 'Bookings', icon: CalendarClock, roles: ['owner', 'cashier', 'super_admin'] },
  { href: '/dashboard/bills', label: 'Bills', icon: Receipt, roles: ['owner', 'cashier', 'super_admin'] },
  { href: '/dashboard/settings', label: 'Settings', icon: Settings, roles: ['owner', 'cashier', 'super_admin'] },
];

function playAlertBeep(frequency = 880) {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.value = frequency;
    gain.gain.value = 0.08;
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.18);
  } catch {
    // Browser autoplay policies may block sound before first click
  }
}

export default function DashboardLayout({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();

  const [user, setUser] = useState<StoredUser | null>(null);
  const [restaurant, setRestaurant] = useState<StoredRestaurant | null>(null);
  const [waiterAlerts, setWaiterAlerts] = useState<WaiterAlert[]>([]);
  const [orderAlert, setOrderAlert] = useState<OrderAlert | null>(null);
  const [bookingAlert, setBookingAlert] = useState<BookingAlert | null>(null);

  useEffect(() => {
    const token = localStorage.getItem('rr_token');
    const savedUser = localStorage.getItem('rr_user');
    const savedRestaurant = localStorage.getItem('rr_restaurant');

    if (!token || !savedUser) {
      router.replace('/login');
      return;
    }

    try {
      setUser(JSON.parse(savedUser));
      if (savedRestaurant) {
        setRestaurant(JSON.parse(savedRestaurant));
      }
    } catch {
      clearAuthSession();
      router.replace('/login');
    }
  }, [router]);

  const dismissWaiterAlert = useCallback((id: string) => {
    setWaiterAlerts((prev) => prev.filter((a) => a.id !== id));
  }, []);

  // Join restaurant Socket.io room for live Waiter Bell, Order & Booking notifications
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

    const handleWaiterCalled = (payload: {
      tableNumber: string;
      reason: string;
      calledAt: string;
    }) => {
      const id = `${payload.tableNumber}-${Date.now()}`;
      setWaiterAlerts((prev) => [
        { id, tableNumber: payload.tableNumber, reason: payload.reason, calledAt: payload.calledAt },
        ...prev.slice(0, 4),
      ]);
      playAlertBeep(980);
    };

    const handleNewOrder = (payload: {
      tableNumber: string;
      requiresApproval?: boolean;
      kot?: { kotNumber?: number };
    }) => {
      setOrderAlert({
        id: String(Date.now()),
        tableNumber: payload.tableNumber,
        kotNumber: payload.kot?.kotNumber,
        requiresApproval: payload.requiresApproval,
      });
      playAlertBeep(740);
    };

    const handleNewReservation = (payload: {
      reservation?: {
        guestName: string;
        partySize: number;
        reservationDate: string;
        reservationTime: string;
      };
    }) => {
      if (!payload?.reservation) return;
      setBookingAlert({
        id: String(Date.now()),
        guestName: payload.reservation.guestName,
        partySize: payload.reservation.partySize,
        date: payload.reservation.reservationDate,
        time: payload.reservation.reservationTime,
      });
      playAlertBeep(820);
    };

    socket.on('connect', joinRoom);
    socket.on('waiter_called', handleWaiterCalled);
    socket.on('new_order', handleNewOrder);
    socket.on('new_reservation', handleNewReservation);

    return () => {
      socket.off('connect', joinRoom);
      socket.off('waiter_called', handleWaiterCalled);
      socket.off('new_order', handleNewOrder);
      socket.off('new_reservation', handleNewReservation);
    };
  }, [restaurant?.id]);

  const handleLogout = () => {
    clearAuthSession();
    router.push('/login');
  };

  if (!user) {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center text-sm text-gray-600">
        Loading dashboard...
      </div>
    );
  }

  const visibleNav = NAV_ITEMS.filter((item) => item.roles.includes(user.role));

  return (
    <div className="min-h-screen bg-gray-50 text-gray-900 flex flex-col md:flex-row">
      {/* Desktop Sidebar */}
      <aside className="hidden md:flex md:w-60 md:flex-col bg-white border-r border-gray-200 print:hidden shrink-0">
        <div className="p-5 border-b border-gray-100">
          <h2 className="text-lg font-bold text-gray-900 truncate">
            {restaurant?.name || 'Restaurant POS'}
          </h2>
          <p className="text-xs text-gray-500 mt-0.5 truncate">
            {user.name} · <span className="uppercase font-semibold">{user.role}</span>
          </p>
        </div>

        <nav className="flex-1 p-3 space-y-1">
          {visibleNav.map((item) => {
            const Icon = item.icon;
            const active =
              item.href === '/dashboard'
                ? pathname === '/dashboard'
                : pathname.startsWith(item.href);

            return (
              <Link
                key={item.href}
                href={item.href}
                className={`flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-medium transition ${
                  active
                    ? 'bg-orange-600 text-white shadow-xs'
                    : 'text-gray-700 hover:bg-gray-100'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                {item.label}
              </Link>
            );
          })}
        </nav>

        <div className="p-3 border-t border-gray-100 space-y-2">
          {restaurant && (
            <div className="px-3 py-2 rounded-lg bg-green-50 border border-green-100 text-[11px] font-semibold text-green-800">
              {restaurant.planTier} ({restaurant.subscriptionStatus})
            </div>
          )}
          <button
            onClick={handleLogout}
            className="w-full flex items-center gap-2 px-3.5 py-2 rounded-xl text-sm font-medium text-gray-700 hover:bg-red-50 hover:text-red-700 transition"
          >
            <LogOut className="w-4 h-4" />
            Logout
          </button>
        </div>
      </aside>

      {/* Main Column */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Mobile Top Bar */}
        <header className="md:hidden bg-white border-b border-gray-200 print:hidden">
          <div className="px-4 py-3 flex items-center justify-between gap-2">
            <div className="min-w-0">
              <h2 className="text-base font-bold text-gray-900 truncate">
                {restaurant?.name || 'Restaurant POS'}
              </h2>
              <p className="text-[11px] text-gray-500">
                {user.name} ({user.role})
              </p>
            </div>
            <button
              onClick={handleLogout}
              className="p-2 rounded-lg border border-gray-200 text-gray-700 hover:bg-gray-100"
              aria-label="Logout"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>

          <nav className="px-3 pb-2.5 flex gap-1.5 overflow-x-auto">
            {visibleNav.map((item) => {
              const Icon = item.icon;
              const active =
                item.href === '/dashboard'
                  ? pathname === '/dashboard'
                  : pathname.startsWith(item.href);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={`shrink-0 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition ${
                    active
                      ? 'bg-orange-600 text-white'
                      : 'bg-gray-100 text-gray-700'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  {item.label}
                </Link>
              );
            })}
          </nav>
        </header>

        {/* Live Real-Time Alerts */}
        <div className="px-4 md:px-6 pt-3 space-y-2 print:hidden">
          {waiterAlerts.map((alert) => (
            <div
              key={alert.id}
              className="flex items-center justify-between gap-3 px-4 py-3 rounded-xl bg-amber-50 border border-amber-300 text-amber-950 shadow-xs"
            >
              <div className="flex items-center gap-2.5 text-sm">
                <Bell className="w-4 h-4 text-amber-600 shrink-0" />
                <span>
                  <strong>Table {alert.tableNumber}</strong> ne waiter bulaya hai —{' '}
                  {alert.reason}
                </span>
              </div>
              <button
                onClick={() => dismissWaiterAlert(alert.id)}
                className="p-1 text-amber-700 hover:text-amber-950"
                aria-label="Dismiss waiter alert"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          ))}

          {orderAlert && (
            <div className="flex items-center justify-between gap-3 px-4 py-3 rounded-xl bg-orange-50 border border-orange-300 text-orange-950 shadow-xs">
              <div className="text-sm">
                <strong>New Order!</strong> Table {orderAlert.tableNumber}
                {orderAlert.kotNumber ? ` (KOT #${orderAlert.kotNumber})` : ''}
                {orderAlert.requiresApproval ? ' — approval pending' : ' — sent to kitchen'}
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <Link
                  href="/dashboard"
                  onClick={() => setOrderAlert(null)}
                  className="px-2.5 py-1 rounded-lg bg-orange-600 text-white text-xs font-semibold hover:bg-orange-700"
                >
                  Open
                </Link>
                <button
                  onClick={() => setOrderAlert(null)}
                  className="p-1 text-orange-700 hover:text-orange-950"
                  aria-label="Dismiss order alert"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}

          {bookingAlert && (
            <div className="flex items-center justify-between gap-3 px-4 py-3 rounded-xl bg-blue-50 border border-blue-300 text-blue-950 shadow-xs">
              <div className="text-sm">
                <strong>New Booking Request!</strong> {bookingAlert.guestName} (
                {bookingAlert.partySize} guests) — {bookingAlert.date} at {bookingAlert.time}
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <Link
                  href="/dashboard/reservations"
                  onClick={() => setBookingAlert(null)}
                  className="px-2.5 py-1 rounded-lg bg-blue-600 text-white text-xs font-semibold hover:bg-blue-700"
                >
                  View
                </Link>
                <button
                  onClick={() => setBookingAlert(null)}
                  className="p-1 text-blue-700 hover:text-blue-950"
                  aria-label="Dismiss booking alert"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Page Content */}
        <main className="flex-1 p-4 md:p-6 print:p-0">{children}</main>
      </div>
    </div>
  );
}