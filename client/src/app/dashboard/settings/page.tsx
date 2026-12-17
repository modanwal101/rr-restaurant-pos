'use client';

import { useCallback, useEffect, useMemo, useState, FormEvent } from 'react';
import {
  MessageCircle,
  Plus,
  RefreshCw,
  Save,
  Search,
  Settings,
  ShieldAlert,
  Trash2,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import { api, StoredRestaurant, StoredUser } from '@/lib/api';

interface RestaurantSettings {
  _id?: string;
  id?: string;
  name: string;
  slug: string;
  phone?: string;
  upiId?: string;
  orderApprovalMode: 'MANUAL' | 'PIN';
  taxType: 'INCLUSIVE' | 'EXCLUSIVE';
  gstPercentage: number;
  googleReviewUrl?: string;
  planTier: string;
  subscriptionStatus: string;
}

interface StaffMember {
  _id: string;
  name: string;
  email: string;
  role: 'owner' | 'cashier' | 'kitchen' | 'super_admin';
  createdAt?: string;
}

interface CustomerRecord {
  _id: string;
  phone: string;
  name?: string;
  visitCount: number;
  totalSpent: number;
  lastVisit: string;
}

interface AuditLogRecord {
  _id: string;
  staffId: { name: string; email: string; role: string } | null;
  action: 'HIGH_DISCOUNT' | 'BILL_VOID' | 'KOT_REJECTED';
  targetId: string;
  details: string;
  createdAt: string;
}

function extractError(err: unknown, fallback: string): string {
  return (
    (err as { response?: { data?: { message?: string } } })?.response?.data?.message ||
    fallback
  );
}

function formatDate(iso?: string): string {
  if (!iso) return '—';
  return new Date(iso).toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function buildCustomerWhatsAppUrl(phone: string, restaurantName: string): string {
  const digits = phone.replace(/\D/g, '');
  const formatted = digits.length === 10 ? `91${digits}` : digits;
  const msg = `Namaste! ${restaurantName} ki taraf se aapko special greeting. Agli visit par zaroor aayein!`;
  return `https://wa.me/${formatted}?text=${encodeURIComponent(msg)}`;
}

const ACTION_BADGE: Record<AuditLogRecord['action'], string> = {
  HIGH_DISCOUNT: 'bg-amber-100 text-amber-800 border-amber-200',
  BILL_VOID: 'bg-red-100 text-red-700 border-red-200',
  KOT_REJECTED: 'bg-orange-100 text-orange-800 border-orange-200',
};

export default function SettingsPage() {
  const [role, setRole] = useState<StoredUser['role']>('owner');
  const [currentUserId, setCurrentUserId] = useState('');
  const [activeTab, setActiveTab] = useState<'BUSINESS' | 'STAFF' | 'CUSTOMERS' | 'AUDIT'>('BUSINESS');

  const [restaurantName, setRestaurantName] = useState('Restaurant');
  const [form, setForm] = useState({
    name: '',
    slug: '',
    phone: '',
    upiId: '',
    orderApprovalMode: 'MANUAL' as 'MANUAL' | 'PIN',
    taxType: 'EXCLUSIVE' as 'INCLUSIVE' | 'EXCLUSIVE',
    gstPercentage: '5',
    googleReviewUrl: '',
  });

  const [staff, setStaff] = useState<StaffMember[]>([]);
  const [staffForm, setStaffForm] = useState({
    name: '',
    email: '',
    password: '',
    role: 'cashier' as 'cashier' | 'kitchen',
  });

  const [customers, setCustomers] = useState<CustomerRecord[]>([]);
  const [customerSearch, setCustomerSearch] = useState('');
  const [auditLogs, setAuditLogs] = useState<AuditLogRecord[]>([]);

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [creatingStaff, setCreatingStaff] = useState(false);
  const [error, setError] = useState('');
  const [feedback, setFeedback] = useState('');

  const isOwner = role === 'owner';

  const loadTabData = useCallback(async (userRole: StoredUser['role']) => {
    setLoading(true);
    setError('');
    try {
      const settingsRes = await api.get<RestaurantSettings>('/settings');
      const s = settingsRes.data;
      setRestaurantName(s.name);
      setForm({
        name: s.name || '',
        slug: s.slug || '',
        phone: s.phone || '',
        upiId: s.upiId || '',
        orderApprovalMode: s.orderApprovalMode || 'MANUAL',
        taxType: s.taxType || 'EXCLUSIVE',
        gstPercentage: String(s.gstPercentage ?? 5),
        googleReviewUrl: s.googleReviewUrl || '',
      });

      const customersRes = await api.get<CustomerRecord[]>('/settings/customers');
      setCustomers(customersRes.data || []);

      if (userRole === 'owner') {
        const [staffRes, logsRes] = await Promise.all([
          api.get<StaffMember[]>('/settings/staff'),
          api.get<AuditLogRecord[]>('/settings/audit-logs'),
        ]);
        setStaff(staffRes.data || []);
        setAuditLogs(logsRes.data || []);
      }
    } catch (err) {
      setError(extractError(err, 'Data load nahi ho paya.'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let detectedRole: StoredUser['role'] = 'owner';
    try {
      const rawUser = localStorage.getItem('rr_user');
      if (rawUser) {
        const parsed = JSON.parse(rawUser) as StoredUser;
        detectedRole = parsed.role;
        setRole(parsed.role);
        setCurrentUserId(parsed.id);
        if (parsed.role !== 'owner') {
          setActiveTab('CUSTOMERS');
        }
      }
    } catch {
      // ignore
    }
    loadTabData(detectedRole);
  }, [loadTabData]);

  const filteredCustomers = useMemo(() => {
    const q = customerSearch.trim().toLowerCase();
    if (!q) return customers;
    return customers.filter(
      (c) =>
        c.phone.toLowerCase().includes(q) ||
        (c.name || '').toLowerCase().includes(q)
    );
  }, [customers, customerSearch]);

  const handleSaveSettings = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError('');
    setFeedback('');

    try {
      const { data } = await api.put<{
        message: string;
        restaurant: RestaurantSettings;
      }>('/settings', {
        name: form.name.trim(),
        phone: form.phone.trim(),
        upiId: form.upiId.trim(),
        orderApprovalMode: form.orderApprovalMode,
        taxType: form.taxType,
        gstPercentage: Number(form.gstPercentage),
        googleReviewUrl: form.googleReviewUrl.trim(),
      });

      setRestaurantName(data.restaurant.name);

      // Keep localStorage restaurant name in sync for POS & printed receipts
      try {
        const rawRest = localStorage.getItem('rr_restaurant');
        if (rawRest) {
          const parsed = JSON.parse(rawRest) as StoredRestaurant;
          localStorage.setItem(
            'rr_restaurant',
            JSON.stringify({ ...parsed, name: data.restaurant.name })
          );
        }
      } catch {
        // ignore
      }

      setFeedback('Restaurant settings save ho gayi! Sidebar naam refresh par update ho jayega.');
    } catch (err) {
      setError(extractError(err, 'Settings save nahi ho payi.'));
    } finally {
      setSaving(false);
    }
  };

  const handleCreateStaff = async (e: FormEvent) => {
    e.preventDefault();
    setCreatingStaff(true);
    setError('');
    setFeedback('');

    try {
      const { data } = await api.post<StaffMember>('/settings/staff', {
        name: staffForm.name.trim(),
        email: staffForm.email.trim(),
        password: staffForm.password,
        role: staffForm.role,
      });
      setStaff((prev) => [...prev, data]);
      setStaffForm({ name: '', email: '', password: '', role: 'cashier' });
      setFeedback(`${data.name} (${data.role}) account create ho gaya!`);
    } catch (err) {
      setError(extractError(err, 'Staff account create nahi ho paya.'));
    } finally {
      setCreatingStaff(false);
    }
  };

  const handleDeleteStaff = async (member: StaffMember) => {
    const ok = window.confirm(`${member.name} (${member.email}) ko remove karna hai?`);
    if (!ok) return;

    setError('');
    setFeedback('');
    try {
      await api.delete(`/settings/staff/${member._id}`);
      setStaff((prev) => prev.filter((s) => s._id !== member._id));
      setFeedback(`${member.name} ka access hata diya gaya.`);
    } catch (err) {
      setError(extractError(err, 'Staff remove nahi ho paya.'));
    }
  };

  return (
    <div className="max-w-5xl mx-auto space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-gray-900 flex items-center gap-2">
            <Settings className="w-6 h-6 text-orange-600" />
            Settings, Staff & CRM
          </h1>
          <p className="text-sm text-gray-600 mt-0.5">
            Billing config, staff logins, repeat customers aur security audit logs
          </p>
        </div>

        <button
          onClick={() => loadTabData(role)}
          disabled={loading}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-white border border-gray-200 text-sm font-semibold text-gray-700 hover:bg-gray-50"
        >
          <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          Refresh
        </button>
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap gap-2">
        {isOwner && (
          <button
            onClick={() => setActiveTab('BUSINESS')}
            className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold border transition ${
              activeTab === 'BUSINESS'
                ? 'bg-orange-600 text-white border-orange-600'
                : 'bg-white text-gray-700 border-gray-200 hover:bg-gray-50'
            }`}
          >
            <Settings className="w-3.5 h-3.5" />
            Business & Billing
          </button>
        )}
        {isOwner && (
          <button
            onClick={() => setActiveTab('STAFF')}
            className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold border transition ${
              activeTab === 'STAFF'
                ? 'bg-orange-600 text-white border-orange-600'
                : 'bg-white text-gray-700 border-gray-200 hover:bg-gray-50'
            }`}
          >
            <Users className="w-3.5 h-3.5" />
            Staff ({staff.length})
          </button>
        )}
        <button
          onClick={() => setActiveTab('CUSTOMERS')}
          className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold border transition ${
            activeTab === 'CUSTOMERS'
              ? 'bg-orange-600 text-white border-orange-600'
              : 'bg-white text-gray-700 border-gray-200 hover:bg-gray-50'
          }`}
        >
          <UserCheck className="w-3.5 h-3.5" />
          Customers ({customers.length})
        </button>
        {isOwner && (
          <button
            onClick={() => setActiveTab('AUDIT')}
            className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold border transition ${
              activeTab === 'AUDIT'
                ? 'bg-orange-600 text-white border-orange-600'
                : 'bg-white text-gray-700 border-gray-200 hover:bg-gray-50'
            }`}
          >
            <ShieldAlert className="w-3.5 h-3.5" />
            Audit Logs ({auditLogs.length})
          </button>
        )}
      </div>

      {error && (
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

      {loading ? (
        <div className="bg-white rounded-2xl border border-gray-200 p-10 text-center text-sm text-gray-500">
          Settings load ho rahi hain...
        </div>
      ) : (
        <>
          {/* TAB 1: BUSINESS & BILLING */}
          {activeTab === 'BUSINESS' && isOwner && (
            <form
              onSubmit={handleSaveSettings}
              className="bg-white rounded-2xl border border-gray-200 p-6 space-y-5 shadow-xs"
            >
              <div className="grid sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">
                    Restaurant Name *
                  </label>
                  <input
                    type="text"
                    required
                    value={form.name}
                    onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-gray-300 bg-white text-sm text-gray-900 focus:outline-none focus:ring-2 focus:ring-orange-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">
                    QR Slug (Fixed — QR links safe rakhne ke liye)
                  </label>
                  <input
                    type="text"
                    disabled
                    value={form.slug}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-gray-200 bg-gray-100 text-sm text-gray-500 cursor-not-allowed"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">
                    Contact Phone
                  </label>
                  <input
                    type="text"
                    value={form.phone}
                    onChange={(e) => setForm((p) => ({ ...p, phone: e.target.value }))}
                    placeholder="9876543210"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-gray-300 bg-white text-sm text-gray-900 placeholder:text-gray-400 focus:outline-none focus:ring-2 focus:ring-orange-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">
                    UPI ID (Dynamic Payment QR ke liye)
                  </label>
                  <input
                    type="text"
                    value={form.upiId}
                    onChange={(e) => setForm((p) => ({ ...p, upiId: e.target.value }))}
                    placeholder="yourshop@okicici"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-gray-300 bg-white text-sm text-gray-900 placeholder:text-gray-400 focus:outline-none focus:ring-2 focus:ring-orange-500"
                  />
                </div>
              </div>

              <div className="border-t border-gray-100 pt-4 grid sm:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">
                    QR Order Mode
                  </label>
                  <select
                    value={form.orderApprovalMode}
                    onChange={(e) =>
                      setForm((p) => ({
                        ...p,
                        orderApprovalMode: e.target.value as 'MANUAL' | 'PIN',
                      }))
                    }
                    className="w-full px-3.5 py-2.5 rounded-xl border border-gray-300 bg-white text-sm text-gray-900 focus:outline-none focus:ring-2 focus:ring-orange-500"
                  >
                    <option value="MANUAL">Manual Counter Approval</option>
                    <option value="PIN">4-Digit Table PIN (Auto Kitchen)</option>
                  </select>
                  <p className="text-[11px] text-gray-500 mt-1">
                    {form.orderApprovalMode === 'PIN'
                      ? 'Customer PIN daalega toh order seedha kitchen mein jayega.'
                      : 'Har QR order pehle Live POS par approve karna hoga.'}
                  </p>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">
                    GST Type
                  </label>
                  <select
                    value={form.taxType}
                    onChange={(e) =>
                      setForm((p) => ({
                        ...p,
                        taxType: e.target.value as 'INCLUSIVE' | 'EXCLUSIVE',
                      }))
                    }
                    className="w-full px-3.5 py-2.5 rounded-xl border border-gray-300 bg-white text-sm text-gray-900 focus:outline-none focus:ring-2 focus:ring-orange-500"
                  >
                    <option value="EXCLUSIVE">Exclusive (Bill par add hoga)</option>
                    <option value="INCLUSIVE">Inclusive (Price mein included)</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">
                    GST Percentage (%)
                  </label>
                  <input
                    type="number"
                    min="0"
                    max="28"
                    step="0.5"
                    value={form.gstPercentage}
                    onChange={(e) =>
                      setForm((p) => ({ ...p, gstPercentage: e.target.value }))
                    }
                    className="w-full px-3.5 py-2.5 rounded-xl border border-gray-300 bg-white text-sm text-gray-900 focus:outline-none focus:ring-2 focus:ring-orange-500"
                  />
                  <p className="text-[11px] text-gray-500 mt-1">
                    Tax free / composition ke liye 0 set karein.
                  </p>
                </div>
              </div>

              <div className="border-t border-gray-100 pt-4">
                <label className="block text-xs font-semibold text-gray-700 mb-1">
                  Google Review Link (4–5 Star customers ko yahan redirect karega)
                </label>
                <input
                  type="url"
                  value={form.googleReviewUrl}
                  onChange={(e) =>
                    setForm((p) => ({ ...p, googleReviewUrl: e.target.value }))
                  }
                  placeholder="https://g.page/r/..."
                  className="w-full px-3.5 py-2.5 rounded-xl border border-gray-300 bg-white text-sm text-gray-900 placeholder:text-gray-400 focus:outline-none focus:ring-2 focus:ring-orange-500"
                />
              </div>

              <div className="flex justify-end pt-2">
                <button
                  type="submit"
                  disabled={saving}
                  className="inline-flex items-center gap-2 px-6 py-2.5 rounded-xl bg-orange-600 text-white text-sm font-bold hover:bg-orange-700 disabled:opacity-60"
                >
                  <Save className="w-4 h-4" />
                  {saving ? 'Saving...' : 'Save Settings'}
                </button>
              </div>
            </form>
          )}

          {/* TAB 2: STAFF ACCOUNTS */}
          {activeTab === 'STAFF' && isOwner && (
            <div className="grid md:grid-cols-5 gap-5">
              <form
                onSubmit={handleCreateStaff}
                className="md:col-span-2 bg-white rounded-2xl border border-gray-200 p-5 space-y-3.5 h-fit shadow-xs"
              >
                <h2 className="text-base font-bold text-gray-900 flex items-center gap-2">
                  <Plus className="w-4 h-4 text-orange-600" />
                  Add Staff Login
                </h2>

                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">
                    Name *
                  </label>
                  <input
                    type="text"
                    required
                    value={staffForm.name}
                    onChange={(e) => setStaffForm((p) => ({ ...p, name: e.target.value }))}
                    placeholder="e.g. Suresh Chef"
                    className="w-full px-3 py-2 rounded-lg border border-gray-300 bg-white text-sm text-gray-900"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">
                    Email *
                  </label>
                  <input
                    type="email"
                    required
                    value={staffForm.email}
                    onChange={(e) => setStaffForm((p) => ({ ...p, email: e.target.value }))}
                    placeholder="chef@restaurant.com"
                    className="w-full px-3 py-2 rounded-lg border border-gray-300 bg-white text-sm text-gray-900"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">
                    Password (min 6 chars) *
                  </label>
                  <input
                    type="password"
                    required
                    minLength={6}
                    value={staffForm.password}
                    onChange={(e) =>
                      setStaffForm((p) => ({ ...p, password: e.target.value }))
                    }
                    placeholder="••••••"
                    className="w-full px-3 py-2 rounded-lg border border-gray-300 bg-white text-sm text-gray-900"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">
                    Role *
                  </label>
                  <select
                    value={staffForm.role}
                    onChange={(e) =>
                      setStaffForm((p) => ({
                        ...p,
                        role: e.target.value as 'cashier' | 'kitchen',
                      }))
                    }
                    className="w-full px-3 py-2 rounded-lg border border-gray-300 bg-white text-sm text-gray-900"
                  >
                    <option value="cashier">Cashier (POS, Tables, Bills, CRM)</option>
                    <option value="kitchen">Kitchen / Chef (Only KDS Screen)</option>
                  </select>
                </div>

                <button
                  type="submit"
                  disabled={creatingStaff}
                  className="w-full py-2.5 rounded-xl bg-orange-600 text-white text-sm font-bold hover:bg-orange-700 disabled:opacity-60"
                >
                  {creatingStaff ? 'Creating...' : 'Create Staff Account'}
                </button>
              </form>

              <div className="md:col-span-3 bg-white rounded-2xl border border-gray-200 overflow-hidden shadow-xs">
                <div className="px-5 py-4 border-b border-gray-100">
                  <h2 className="text-base font-bold text-gray-900">
                    Active Accounts ({staff.length})
                  </h2>
                </div>
                <div className="divide-y divide-gray-100">
                  {staff.map((member) => {
                    const isSelf = member._id === currentUserId;
                    const canDelete = member.role !== 'owner' && !isSelf;
                    return (
                      <div
                        key={member._id}
                        className="px-5 py-3.5 flex items-center justify-between gap-3"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <p className="text-sm font-bold text-gray-900 truncate">
                              {member.name}
                            </p>
                            <span
                              className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                                member.role === 'owner'
                                  ? 'bg-orange-100 text-orange-800'
                                  : member.role === 'cashier'
                                  ? 'bg-blue-100 text-blue-800'
                                  : 'bg-green-100 text-green-800'
                              }`}
                            >
                              {member.role}
                            </span>
                            {isSelf && (
                              <span className="text-[10px] text-gray-400 font-medium">
                                (You)
                              </span>
                            )}
                          </div>
                          <p className="text-xs text-gray-500 truncate">{member.email}</p>
                        </div>

                        {canDelete && (
                          <button
                            onClick={() => handleDeleteStaff(member)}
                            className="p-2 rounded-lg border border-gray-200 text-red-600 hover:bg-red-50 shrink-0"
                            aria-label={`Remove ${member.name}`}
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {/* TAB 3: REPEAT CUSTOMERS CRM */}
          {activeTab === 'CUSTOMERS' && (
            <div className="space-y-4">
              <div className="relative max-w-md">
                <Search className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={customerSearch}
                  onChange={(e) => setCustomerSearch(e.target.value)}
                  placeholder="Name ya mobile number search karein..."
                  className="w-full pl-9 pr-3 py-2.5 rounded-xl bg-white border border-gray-200 text-sm text-gray-900 placeholder:text-gray-400 focus:outline-none focus:ring-2 focus:ring-orange-500"
                />
              </div>

              {filteredCustomers.length === 0 ? (
                <div className="bg-white rounded-2xl border border-gray-200 p-10 text-center text-sm text-gray-500">
                  Abhi koi customer saved nahi hai. Bill settle karte waqt customer ka mobile number daalte hi wo yahan jud jayega.
                </div>
              ) : (
                <div className="bg-white rounded-2xl border border-gray-200 overflow-hidden shadow-xs">
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-sm">
                      <thead className="bg-gray-50 border-b border-gray-200 text-xs uppercase text-gray-500">
                        <tr>
                          <th className="px-4 py-3 font-semibold">Customer</th>
                          <th className="px-4 py-3 font-semibold">Phone</th>
                          <th className="px-4 py-3 font-semibold text-center">Visits</th>
                          <th className="px-4 py-3 font-semibold text-right">Total Spent</th>
                          <th className="px-4 py-3 font-semibold">Last Visit</th>
                          <th className="px-4 py-3 font-semibold text-right">Action</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-gray-100">
                        {filteredCustomers.map((c) => (
                          <tr key={c._id} className="hover:bg-gray-50/70">
                            <td className="px-4 py-3 font-semibold text-gray-900">
                              {c.name || 'Guest'}
                            </td>
                            <td className="px-4 py-3 text-gray-700 font-mono text-xs">
                              {c.phone}
                            </td>
                            <td className="px-4 py-3 text-center">
                              <span className="px-2 py-0.5 rounded-full bg-orange-50 text-orange-800 text-xs font-bold">
                                {c.visitCount}
                              </span>
                            </td>
                            <td className="px-4 py-3 text-right font-bold text-gray-900">
                              ₹{c.totalSpent}
                            </td>
                            <td className="px-4 py-3 text-xs text-gray-500 whitespace-nowrap">
                              {formatDate(c.lastVisit)}
                            </td>
                            <td className="px-4 py-3 text-right">
                              <a
                                href={buildCustomerWhatsAppUrl(c.phone, restaurantName)}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-green-50 border border-green-200 text-green-700 text-xs font-semibold hover:bg-green-100"
                              >
                                <MessageCircle className="w-3.5 h-3.5" />
                                WhatsApp
                              </a>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* TAB 4: FRAUD & AUDIT LOGS */}
          {activeTab === 'AUDIT' && isOwner && (
            <div className="bg-white rounded-2xl border border-gray-200 overflow-hidden shadow-xs">
              {auditLogs.length === 0 ? (
                <div className="p-10 text-center text-sm text-gray-500">
                  Abhi koi high discount (&gt;15%) ya void bill record nahi hua hai.
                </div>
              ) : (
                <div className="divide-y divide-gray-100">
                  {auditLogs.map((log) => (
                    <div
                      key={log._id}
                      className="px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                    >
                      <div className="space-y-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                              ACTION_BADGE[log.action]
                            }`}
                          >
                            {log.action.replace('_', ' ')}
                          </span>
                          <span className="text-xs font-bold text-gray-900">
                            {log.targetId}
                          </span>
                          <span className="text-xs text-gray-500">
                            by {log.staffId?.name || 'Deleted Staff'} (
                            {log.staffId?.role || '—'})
                          </span>
                        </div>
                        <p className="text-xs text-gray-700">{log.details}</p>
                      </div>
                      <span className="text-[11px] text-gray-400 shrink-0">
                        {formatDate(log.createdAt)}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
}