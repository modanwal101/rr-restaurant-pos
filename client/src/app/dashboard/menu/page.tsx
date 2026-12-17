'use client';

import { useCallback, useEffect, useMemo, useState, FormEvent } from 'react';
import {
  ChefHat,
  Pencil,
  Plus,
  Search,
  Star,
  Trash2,
  X,
} from 'lucide-react';
import { api, StoredUser } from '@/lib/api';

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
  timeSlot: 'ALL' | 'BREAKFAST' | 'LUNCH' | 'DINNER';
}

interface VariantRow {
  label: string;
  price: string;
}

interface AddonRow {
  name: string;
  price: string;
}

const DEFAULT_PORTION_ROWS: VariantRow[] = [
  { label: 'Quarter', price: '' },
  { label: 'Half', price: '' },
  { label: 'Full', price: '' },
];

const ADDON_PRESETS = [
  'Extra Butter',
  'Extra Cheese',
  'Extra Gravy',
  'Extra Matar',
];

const INITIAL_FORM = {
  name: '',
  pricingMode: 'SINGLE' as 'SINGLE' | 'VARIANTS',
  price: '',
  variants: DEFAULT_PORTION_ROWS.map((r) => ({ ...r })),
  addons: [] as AddonRow[],
  category: 'Main Course',
  description: '',
  imageUrl: '',
  dietaryTag: 'VEG' as MenuItem['dietaryTag'],
  timeSlot: 'ALL' as MenuItem['timeSlot'],
  isBestseller: false,
};

const CATEGORY_SUGGESTIONS = [
  'Starters',
  'Main Course',
  'Breads',
  'Rice & Biryani',
  'Chinese',
  'Beverages',
  'Desserts',
];

function extractError(err: unknown, fallback: string): string {
  return (
    (err as { response?: { data?: { message?: string } } })?.response?.data?.message ||
    fallback
  );
}

export default function MenuManagerPage() {
  const [items, setItems] = useState<MenuItem[]>([]);
  const [role, setRole] = useState<StoredUser['role']>('owner');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [feedback, setFeedback] = useState('');

  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('ALL');

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState(INITIAL_FORM);

  const isOwner = role === 'owner';

  const loadMenu = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const { data } = await api.get<MenuItem[]>('/menu');
      setItems(data);
    } catch (err) {
      setError(extractError(err, 'Menu load nahi ho paya.'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    try {
      const raw = localStorage.getItem('rr_user');
      if (raw) {
        const parsed = JSON.parse(raw) as StoredUser;
        setRole(parsed.role);
      }
    } catch {
      // ignore
    }
    loadMenu();
  }, [loadMenu]);

  const categories = useMemo(() => {
    return ['ALL', ...Array.from(new Set(items.map((i) => i.category)))];
  }, [items]);

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items.filter((item) => {
      const matchCat = categoryFilter === 'ALL' || item.category === categoryFilter;
      const matchSearch =
        !q ||
        item.name.toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q);
      return matchCat && matchSearch;
    });
  }, [items, categoryFilter, search]);

  const openAddModal = () => {
    setEditingId(null);
    setForm({
      ...INITIAL_FORM,
      variants: DEFAULT_PORTION_ROWS.map((r) => ({ ...r })),
      addons: [],
    });
    setError('');
    setIsModalOpen(true);
  };

  const openEditModal = (item: MenuItem) => {
    const hasVariants = Array.isArray(item.variants) && item.variants.length > 0;
    const existingAddons = Array.isArray(item.addons)
      ? item.addons.map((a) => ({ name: a.name, price: String(a.price) }))
      : [];

    setEditingId(item._id);
    setForm({
      name: item.name,
      pricingMode: hasVariants ? 'VARIANTS' : 'SINGLE',
      price: String(item.price),
      variants: hasVariants
        ? item.variants!.map((v) => ({ label: v.label, price: String(v.price) }))
        : DEFAULT_PORTION_ROWS.map((r) => ({ ...r })),
      addons: existingAddons,
      category: item.category,
      description: item.description || '',
      imageUrl: item.imageUrl || '',
      dietaryTag: item.dietaryTag,
      timeSlot: item.timeSlot,
      isBestseller: item.isBestseller,
    });
    setError('');
    setIsModalOpen(true);
  };

  const updateVariantRow = (index: number, key: keyof VariantRow, value: string) => {
    setForm((prev) => ({
      ...prev,
      variants: prev.variants.map((row, idx) =>
        idx === index ? { ...row, [key]: value } : row
      ),
    }));
  };

  const addVariantRow = (label = '') => {
    setForm((prev) => {
      if (label && prev.variants.some((v) => v.label.toLowerCase() === label.toLowerCase())) {
        return prev;
      }
      return { ...prev, variants: [...prev.variants, { label, price: '' }] };
    });
  };

  const removeVariantRow = (index: number) => {
    setForm((prev) => ({
      ...prev,
      variants: prev.variants.filter((_, idx) => idx !== index),
    }));
  };

  const applyPresetQHF = () => {
    setForm((prev) => ({
      ...prev,
      pricingMode: 'VARIANTS',
      variants: [
        {
          label: 'Quarter',
          price: prev.variants.find((v) => v.label.toLowerCase() === 'quarter')?.price || '',
        },
        {
          label: 'Half',
          price: prev.variants.find((v) => v.label.toLowerCase() === 'half')?.price || '',
        },
        {
          label: 'Full',
          price: prev.variants.find((v) => v.label.toLowerCase() === 'full')?.price || '',
        },
      ],
    }));
  };

  const addAddonRow = (name = '') => {
    setForm((prev) => {
      if (name && prev.addons.some((a) => a.name.toLowerCase() === name.toLowerCase())) {
        return prev;
      }
      return { ...prev, addons: [...prev.addons, { name, price: '' }] };
    });
  };

  const updateAddonRow = (index: number, key: keyof AddonRow, value: string) => {
    setForm((prev) => ({
      ...prev,
      addons: prev.addons.map((row, idx) =>
        idx === index ? { ...row, [key]: value } : row
      ),
    }));
  };

  const removeAddonRow = (index: number) => {
    setForm((prev) => ({
      ...prev,
      addons: prev.addons.filter((_, idx) => idx !== index),
    }));
  };

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError('');
    setFeedback('');

    let cleanedVariants: MenuVariant[] = [];
    let payloadPrice = Number(form.price);

    if (form.pricingMode === 'VARIANTS') {
      cleanedVariants = form.variants
        .filter((v) => v.label.trim() !== '' && v.price.trim() !== '')
        .map((v) => ({ label: v.label.trim(), price: Number(v.price) }))
        .filter((v) => Number.isFinite(v.price) && v.price >= 0);

      if (cleanedVariants.length === 0) {
        setError('Kam se kam ek portion (e.g. Half ya Full) aur uska price daalein.');
        setSaving(false);
        return;
      }
      payloadPrice = Math.min(...cleanedVariants.map((v) => v.price));
    } else {
      if (form.price.trim() === '' || !Number.isFinite(payloadPrice) || payloadPrice < 0) {
        setError('Valid price daalein.');
        setSaving(false);
        return;
      }
    }

    const cleanedAddons: MenuAddon[] = [];
    const seenAddons = new Set<string>();
    for (const row of form.addons) {
      const trimmedName = row.name.trim();
      const trimmedPrice = row.price.trim();
      if (!trimmedName && !trimmedPrice) continue;
      if (!trimmedName || trimmedPrice === '') {
        setError('Har add-on ke liye naam aur price dono daalein (ya khali row hata dein).');
        setSaving(false);
        return;
      }
      const parsedAddonPrice = Number(trimmedPrice);
      if (!Number.isFinite(parsedAddonPrice) || parsedAddonPrice < 0) {
        setError(`"${trimmedName}" ke liye valid price daalein.`);
        setSaving(false);
        return;
      }
      const key = trimmedName.toLowerCase();
      if (seenAddons.has(key)) continue;
      seenAddons.add(key);
      cleanedAddons.push({ name: trimmedName, price: parsedAddonPrice });
    }

    const payload = {
      name: form.name.trim(),
      price: payloadPrice,
      variants: cleanedVariants,
      addons: cleanedAddons,
      category: form.category.trim(),
      description: form.description.trim() || undefined,
      imageUrl: form.imageUrl.trim() || undefined,
      dietaryTag: form.dietaryTag,
      timeSlot: form.timeSlot,
      isBestseller: form.isBestseller,
    };

    try {
      if (editingId) {
        const { data } = await api.put<MenuItem>(`/menu/${editingId}`, payload);
        setItems((prev) => prev.map((i) => (i._id === editingId ? data : i)));
        setFeedback(`"${data.name}" update ho gaya.`);
      } else {
        const { data } = await api.post<MenuItem>('/menu', payload);
        setItems((prev) => [data, ...prev]);
        setFeedback(`"${data.name}" menu mein add ho gaya.`);
      }
      setIsModalOpen(false);
    } catch (err) {
      setError(extractError(err, 'Dish save nahi ho paya.'));
    } finally {
      setSaving(false);
    }
  };

  const handleToggleStock = async (id: string) => {
    setError('');
    try {
      const { data } = await api.patch<MenuItem>(`/menu/${id}/toggle`);
      setItems((prev) => prev.map((i) => (i._id === id ? data : i)));
    } catch (err) {
      setError(extractError(err, 'Stock status update nahi ho paya.'));
    }
  };

  const handleDelete = async (item: MenuItem) => {
    const confirmed = window.confirm(`"${item.name}" ko delete karna hai?`);
    if (!confirmed) return;

    setError('');
    try {
      await api.delete(`/menu/${item._id}`);
      setItems((prev) => prev.filter((i) => i._id !== item._id));
      setFeedback(`"${item.name}" delete ho gaya.`);
    } catch (err) {
      setError(extractError(err, 'Dish delete nahi ho paya.'));
    }
  };

  return (
    <div className="max-w-5xl mx-auto space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Menu Manager</h1>
          <p className="text-sm text-gray-600 mt-0.5">
            {items.length} total dishes · {items.filter((i) => i.isAvailable).length} in stock
          </p>
        </div>

        {isOwner && (
          <button
            onClick={openAddModal}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-orange-600 text-white text-sm font-semibold hover:bg-orange-700 transition"
          >
            <Plus className="w-4 h-4" />
            Add Dish
          </button>
        )}
      </div>

      {error && !isModalOpen && (
        <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-sm text-red-700">
          {error}
        </div>
      )}
      {feedback && (
        <div className="p-3 rounded-xl bg-green-50 border border-green-200 text-sm text-green-800">
          {feedback}
        </div>
      )}

      <div className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Dish search karein..."
            className="w-full pl-9 pr-3 py-2.5 rounded-xl bg-white border border-gray-200 text-sm text-gray-900 placeholder:text-gray-400 focus:outline-none focus:ring-2 focus:ring-orange-500"
          />
        </div>

        <select
          value={categoryFilter}
          onChange={(e) => setCategoryFilter(e.target.value)}
          className="px-3.5 py-2.5 rounded-xl bg-white border border-gray-200 text-sm text-gray-900 focus:outline-none focus:ring-2 focus:ring-orange-500"
        >
          {categories.map((cat) => (
            <option key={cat} value={cat}>
              {cat === 'ALL' ? 'All Categories' : cat}
            </option>
          ))}
        </select>
      </div>

      {loading ? (
        <div className="bg-white rounded-2xl border border-gray-200 p-10 text-center text-sm text-gray-500">
          Menu load ho raha hai...
        </div>
      ) : filteredItems.length === 0 ? (
        <div className="bg-white rounded-2xl border border-gray-200 p-10 text-center space-y-3">
          <ChefHat className="w-10 h-10 text-gray-300 mx-auto" />
          <p className="text-sm font-medium text-gray-700">
            Abhi koi dish add nahi hui hai.
          </p>
          {isOwner && (
            <button
              onClick={openAddModal}
              className="px-4 py-2 rounded-xl bg-orange-600 text-white text-sm font-semibold hover:bg-orange-700"
            >
              Pehli Dish Add Karein
            </button>
          )}
        </div>
      ) : (
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {filteredItems.map((item) => {
            const hasVariants = Array.isArray(item.variants) && item.variants.length > 0;
            const hasAddons = Array.isArray(item.addons) && item.addons.length > 0;
            return (
              <div
                key={item._id}
                className={`bg-white rounded-2xl border p-4 flex flex-col justify-between gap-3 transition ${
                  item.isAvailable ? 'border-gray-200' : 'border-gray-200 opacity-70 bg-gray-50'
                }`}
              >
                <div className="flex gap-3">
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span
                        className={`w-3 h-3 border inline-flex items-center justify-center rounded-[2px] ${
                          item.dietaryTag === 'NON_VEG' ? 'border-red-600' : 'border-green-700'
                        }`}
                      >
                        <span
                          className={`w-1.5 h-1.5 rounded-full ${
                            item.dietaryTag === 'NON_VEG' ? 'bg-red-600' : 'bg-green-700'
                          }`}
                        />
                      </span>
                      <span className="text-[11px] font-medium text-gray-500">
                        {item.category}
                      </span>
                      {item.isBestseller && (
                        <span className="inline-flex items-center gap-0.5 text-[10px] font-bold text-orange-700 bg-orange-50 px-1.5 py-0.5 rounded">
                          <Star className="w-2.5 h-2.5 fill-orange-500 text-orange-500" />
                          Top
                        </span>
                      )}
                    </div>

                    <h3 className="text-sm font-bold text-gray-900 mt-1 truncate">
                      {item.name}
                    </h3>
                    {item.description && (
                      <p className="text-xs text-gray-500 mt-0.5 line-clamp-2">
                        {item.description}
                      </p>
                    )}

                    {hasVariants ? (
                      <div className="mt-2 flex flex-wrap gap-1.5">
                        {item.variants!.map((v) => (
                          <span
                            key={v.label}
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-orange-50 border border-orange-200 text-xs font-semibold text-gray-900"
                          >
                            <span className="text-orange-800">{v.label}:</span> ₹{v.price}
                          </span>
                        ))}
                      </div>
                    ) : (
                      <p className="text-base font-bold text-gray-900 mt-2">₹{item.price}</p>
                    )}

                    {hasAddons && (
                      <div className="mt-2 flex flex-wrap gap-1">
                        {item.addons!.map((a) => (
                          <span
                            key={a.name}
                            className="inline-flex items-center px-1.5 py-0.5 rounded bg-purple-50 border border-purple-200 text-[10px] font-medium text-purple-800"
                          >
                            +{a.name} ({a.price === 0 ? 'Free' : `₹${a.price}`})
                          </span>
                        ))}
                      </div>
                    )}
                  </div>

                  {item.imageUrl && (
                    <img
                      src={item.imageUrl}
                      alt={item.name}
                      className="w-16 h-16 rounded-xl object-cover border border-gray-100 shrink-0"
                    />
                  )}
                </div>

                <div className="flex items-center justify-between gap-2 pt-3 border-t border-gray-100">
                  <button
                    onClick={() => handleToggleStock(item._id)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition ${
                      item.isAvailable
                        ? 'bg-green-50 text-green-800 border-green-200 hover:bg-green-100'
                        : 'bg-red-50 text-red-700 border-red-200 hover:bg-red-100'
                    }`}
                  >
                    {item.isAvailable ? 'In Stock' : 'Out of Stock'}
                  </button>

                  {isOwner && (
                    <div className="flex items-center gap-1.5">
                      <button
                        onClick={() => openEditModal(item)}
                        className="p-2 rounded-lg border border-gray-200 text-gray-600 hover:bg-gray-100"
                        aria-label="Edit dish"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                      <button
                        onClick={() => handleDelete(item)}
                        className="p-2 rounded-lg border border-gray-200 text-red-600 hover:bg-red-50"
                        aria-label="Delete dish"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {isModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="w-full max-w-md max-h-[90vh] flex flex-col bg-white rounded-2xl shadow-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-gray-200 flex items-center justify-between shrink-0">
              <h2 className="text-base font-bold text-gray-900">
                {editingId ? 'Edit Dish' : 'Add New Dish'}
              </h2>
              <button
                onClick={() => setIsModalOpen(false)}
                className="p-1 text-gray-500 hover:text-gray-800"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSave} className="p-5 space-y-3.5 overflow-y-auto">
              {error && (
                <div className="p-2.5 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
                  {error}
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">
                  Dish Name *
                </label>
                <input
                  type="text"
                  required
                  value={form.name}
                  onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))}
                  placeholder="e.g. Matar Paneer"
                  className="w-full px-3 py-2 rounded-lg border border-gray-300 bg-white text-sm text-gray-900 placeholder:text-gray-400 focus:outline-none focus:ring-2 focus:ring-orange-500"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">
                  Category *
                </label>
                <input
                  type="text"
                  required
                  list="menu-category-list"
                  value={form.category}
                  onChange={(e) => setForm((p) => ({ ...p, category: e.target.value }))}
                  placeholder="Main Course"
                  className="w-full px-3 py-2 rounded-lg border border-gray-300 bg-white text-sm text-gray-900 placeholder:text-gray-400 focus:outline-none focus:ring-2 focus:ring-orange-500"
                />
                <datalist id="menu-category-list">
                  {CATEGORY_SUGGESTIONS.map((c) => (
                    <option key={c} value={c} />
                  ))}
                </datalist>
              </div>

              {/* Pricing Mode */}
              <div className="space-y-2.5 p-3 rounded-xl bg-gray-50 border border-gray-200">
                <div className="grid grid-cols-2 gap-1 bg-gray-200/70 p-1 rounded-lg">
                  <button
                    type="button"
                    onClick={() => setForm((p) => ({ ...p, pricingMode: 'SINGLE' }))}
                    className={`py-1.5 rounded-md text-xs font-semibold transition ${
                      form.pricingMode === 'SINGLE'
                        ? 'bg-white text-gray-900 shadow-xs'
                        : 'text-gray-600'
                    }`}
                  >
                    Single Price
                  </button>
                  <button
                    type="button"
                    onClick={() => setForm((p) => ({ ...p, pricingMode: 'VARIANTS' }))}
                    className={`py-1.5 rounded-md text-xs font-semibold transition ${
                      form.pricingMode === 'VARIANTS'
                        ? 'bg-white text-orange-700 shadow-xs'
                        : 'text-gray-600'
                    }`}
                  >
                    Quarter / Half / Full
                  </button>
                </div>

                {form.pricingMode === 'SINGLE' ? (
                  <div>
                    <label className="block text-xs font-semibold text-gray-700 mb-1">
                      Price (₹) *
                    </label>
                    <input
                      type="number"
                      required
                      min="0"
                      step="1"
                      value={form.price}
                      onChange={(e) => setForm((p) => ({ ...p, price: e.target.value }))}
                      placeholder="240"
                      className="w-full px-3 py-2 rounded-lg border border-gray-300 bg-white text-sm text-gray-900 placeholder:text-gray-400 focus:outline-none focus:ring-2 focus:ring-orange-500"
                    />
                  </div>
                ) : (
                  <div className="space-y-2">
                    <div className="flex flex-wrap gap-1.5">
                      <button
                        type="button"
                        onClick={applyPresetQHF}
                        className="px-2 py-1 rounded-md bg-orange-100 text-orange-800 text-[11px] font-semibold hover:bg-orange-200"
                      >
                        Preset: Qtr / Half / Full
                      </button>
                      <button
                        type="button"
                        onClick={() => addVariantRow('Plate')}
                        className="px-2 py-1 rounded-md bg-white border border-gray-300 text-gray-700 text-[11px] font-medium hover:bg-gray-100"
                      >
                        + Plate
                      </button>
                      <button
                        type="button"
                        onClick={() => addVariantRow('')}
                        className="px-2 py-1 rounded-md bg-white border border-gray-300 text-gray-700 text-[11px] font-medium hover:bg-gray-100"
                      >
                        + Custom
                      </button>
                    </div>

                    <div className="space-y-2">
                      {form.variants.map((row, index) => (
                        <div key={index} className="flex items-center gap-2">
                          <input
                            type="text"
                            value={row.label}
                            onChange={(e) => updateVariantRow(index, 'label', e.target.value)}
                            placeholder="e.g. Half"
                            className="flex-1 min-w-0 px-2.5 py-1.5 rounded-lg border border-gray-300 bg-white text-sm text-gray-900 placeholder:text-gray-400 focus:outline-none focus:ring-2 focus:ring-orange-500"
                          />
                          <input
                            type="number"
                            min="0"
                            step="1"
                            value={row.price}
                            onChange={(e) => updateVariantRow(index, 'price', e.target.value)}
                            placeholder="₹ Price"
                            className="w-24 px-2.5 py-1.5 rounded-lg border border-gray-300 bg-white text-sm text-gray-900 placeholder:text-gray-400 focus:outline-none focus:ring-2 focus:ring-orange-500"
                          />
                          <button
                            type="button"
                            onClick={() => removeVariantRow(index)}
                            disabled={form.variants.length <= 1}
                            className="p-1.5 rounded-lg border border-gray-200 bg-white text-red-600 hover:bg-red-50 disabled:opacity-40"
                            aria-label="Remove portion"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              {/* Paid Add-ons Section */}
              <div className="space-y-2.5 p-3 rounded-xl bg-purple-50/60 border border-purple-200">
                <div className="flex items-center justify-between gap-2">
                  <label className="text-xs font-bold text-purple-900">
                    Paid Add-ons (Optional Checkboxes)
                  </label>
                  <button
                    type="button"
                    onClick={() => addAddonRow('')}
                    className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-purple-600 text-white text-[11px] font-semibold hover:bg-purple-700"
                  >
                    <Plus className="w-3 h-3" />
                    Add
                  </button>
                </div>

                <div className="flex flex-wrap gap-1.5">
                  {ADDON_PRESETS.map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => addAddonRow(preset)}
                      className="px-2 py-0.5 rounded-md bg-white border border-purple-200 text-purple-800 text-[11px] font-medium hover:bg-purple-100"
                    >
                      + {preset}
                    </button>
                  ))}
                </div>

                {form.addons.length === 0 ? (
                  <p className="text-[11px] text-purple-700/80">
                    Extra Butter (+₹20), Extra Cheese (+₹30) jaise checkbox add-ons jodne ke liye upar click karein.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {form.addons.map((row, index) => (
                      <div key={index} className="flex items-center gap-2">
                        <input
                          type="text"
                          value={row.name}
                          onChange={(e) => updateAddonRow(index, 'name', e.target.value)}
                          placeholder="e.g. Extra Butter"
                          className="flex-1 min-w-0 px-2.5 py-1.5 rounded-lg border border-purple-200 bg-white text-sm text-gray-900 placeholder:text-gray-400 focus:outline-none focus:ring-2 focus:ring-purple-500"
                        />
                        <input
                          type="number"
                          min="0"
                          step="1"
                          value={row.price}
                          onChange={(e) => updateAddonRow(index, 'price', e.target.value)}
                          placeholder="₹ 20"
                          className="w-24 px-2.5 py-1.5 rounded-lg border border-purple-200 bg-white text-sm text-gray-900 placeholder:text-gray-400 focus:outline-none focus:ring-2 focus:ring-purple-500"
                        />
                        <button
                          type="button"
                          onClick={() => removeAddonRow(index)}
                          className="p-1.5 rounded-lg border border-purple-200 bg-white text-red-600 hover:bg-red-50"
                          aria-label="Remove add-on"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))}
                    <p className="text-[11px] text-purple-700/80">
                      Free add-on rakhna ho toh price <strong>0</strong> daalein.
                    </p>
                  </div>
                )}
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">
                    Diet Tag
                  </label>
                  <select
                    value={form.dietaryTag}
                    onChange={(e) =>
                      setForm((p) => ({
                        ...p,
                        dietaryTag: e.target.value as MenuItem['dietaryTag'],
                      }))
                    }
                    className="w-full px-3 py-2 rounded-lg border border-gray-300 bg-white text-sm text-gray-900 focus:outline-none focus:ring-2 focus:ring-orange-500"
                  >
                    <option value="VEG">Veg</option>
                    <option value="NON_VEG">Non-Veg</option>
                    <option value="JAIN">Jain</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">
                    Time Slot
                  </label>
                  <select
                    value={form.timeSlot}
                    onChange={(e) =>
                      setForm((p) => ({
                        ...p,
                        timeSlot: e.target.value as MenuItem['timeSlot'],
                      }))
                    }
                    className="w-full px-3 py-2 rounded-lg border border-gray-300 bg-white text-sm text-gray-900 focus:outline-none focus:ring-2 focus:ring-orange-500"
                  >
                    <option value="ALL">All Day</option>
                    <option value="BREAKFAST">Breakfast</option>
                    <option value="LUNCH">Lunch</option>
                    <option value="DINNER">Dinner</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">
                  Description (Optional)
                </label>
                <textarea
                  rows={2}
                  value={form.description}
                  onChange={(e) => setForm((p) => ({ ...p, description: e.target.value }))}
                  placeholder="Rich creamy gravy cooked with Indian spices"
                  className="w-full px-3 py-2 rounded-lg border border-gray-300 bg-white text-sm text-gray-900 placeholder:text-gray-400 focus:outline-none focus:ring-2 focus:ring-orange-500"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">
                  Image URL (Optional)
                </label>
                <input
                  type="url"
                  value={form.imageUrl}
                  onChange={(e) => setForm((p) => ({ ...p, imageUrl: e.target.value }))}
                  placeholder="https://..."
                  className="w-full px-3 py-2 rounded-lg border border-gray-300 bg-white text-sm text-gray-900 placeholder:text-gray-400 focus:outline-none focus:ring-2 focus:ring-orange-500"
                />
              </div>

              <label className="inline-flex items-center gap-2 text-sm text-gray-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.isBestseller}
                  onChange={(e) =>
                    setForm((p) => ({ ...p, isBestseller: e.target.checked }))
                  }
                  className="w-4 h-4 accent-orange-600"
                />
                Mark as Bestseller
              </label>

              <button
                type="submit"
                disabled={saving}
                className="w-full py-2.5 rounded-xl bg-orange-600 text-white text-sm font-bold hover:bg-orange-700 disabled:opacity-60 transition"
              >
                {saving ? 'Saving...' : editingId ? 'Update Dish' : 'Save Dish'}
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}