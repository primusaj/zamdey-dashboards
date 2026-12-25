import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  Search,
  MapPin,
  Phone,
  Mail,
  Store,
  Power,
  Edit2,
  Check,
  X,
  Loader2,
  Trash2,
  PowerOff,
  Plus,
  RefreshCw,
  ChevronRight,
  ChevronLeft,
  Percent,
  Wallet,
} from 'lucide-react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useToast } from '../context/ToastContext';
import { restaurantPartnerSchema, commissionRateSchema } from '../schemas';
import { FormError, FormLabel } from '../components/FormField';
import { API_URL, notifySessionExpired, getFriendlyErrorMessage } from '../config';

function RestaurantDetailDrawer({
  restaurant,
  zoneLabel,
  locations = [],
  onClose,
  onSaveCommission,
  onSaveZone,
  onToggleSuspend,
  onRequestDelete,
  onPrev,
  onNext,
  hasPrev,
  hasNext,
  positionLabel,
}) {
  const [editingCommission, setEditingCommission] = useState(false);
  const [commissionInput, setCommissionInput] = useState('');
  const [savingCommission, setSavingCommission] = useState(false);
  const [savingZone, setSavingZone] = useState(false);
  const [togglingStatus, setTogglingStatus] = useState(false);

  useEffect(() => {
    if (!restaurant) return;
    setEditingCommission(false);
    setCommissionInput(
      String(restaurant.food_commission_rate ?? restaurant.commission_rate ?? 20)
    );
  }, [restaurant]);

  useEffect(() => {
    const onKeyDown = (e) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  if (!restaurant) return null;

  const accountStatus = String(restaurant.account_status || 'ACTIVE').toUpperCase();
  const isInactive = accountStatus !== 'ACTIVE';
  const displayName = restaurant.name || restaurant.restaurant_name || 'Restaurant Partner';
  const currentRate = restaurant.food_commission_rate ?? restaurant.commission_rate ?? 20;

  const handleSave = async () => {
    setSavingCommission(true);
    const ok = await onSaveCommission(restaurant.id, commissionInput);
    setSavingCommission(false);
    if (ok) setEditingCommission(false);
  };

  const handleStatusToggle = async () => {
    setTogglingStatus(true);
    await onToggleSuspend(restaurant);
    setTogglingStatus(false);
  };

  return (
    <div
      className="fixed inset-0 z-[90] flex justify-end bg-slate-950/40 backdrop-blur-[1px]"
      onClick={onClose}
    >
      <aside
        role="dialog"
        aria-modal="true"
        aria-label={`Details for ${displayName}`}
        className="w-full max-w-xl bg-white h-full border-l border-slate-200 flex flex-col shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Bar */}
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div
              className={`w-10 h-10 rounded-xl flex items-center justify-center font-bold text-sm shrink-0 border ${
                accountStatus === 'SUSPENDED'
                  ? 'bg-rose-50 text-rose-700 border-rose-200'
                  : accountStatus === 'PENDING'
                    ? 'bg-amber-50 text-amber-700 border-amber-200'
                    : 'bg-indigo-50 text-indigo-700 border-indigo-200'
              }`}
            >
              {displayName.charAt(0).toUpperCase()}
            </div>
            <div className="min-w-0">
              <h2 className="text-base font-bold text-slate-900 truncate leading-tight">
                {displayName}
              </h2>
              <p className="text-xs text-slate-500 mt-0.5 truncate">
                <span>{restaurant.is_open ? 'Open now' : 'Closed'}</span>
                <span aria-hidden="true"> · </span>
                <span
                  className={
                    accountStatus === 'SUSPENDED'
                      ? 'text-rose-700 font-medium'
                      : accountStatus === 'PENDING'
                        ? 'text-amber-700 font-medium'
                        : 'text-emerald-700 font-medium'
                  }
                >
                  {accountStatus === 'ACTIVE'
                    ? 'Active Account'
                    : accountStatus === 'PENDING'
                      ? 'Pending Approval'
                      : 'Suspended'}
                </span>
                {positionLabel && (
                  <>
                    <span aria-hidden="true"> · </span>
                    <span className="tabular-nums">{positionLabel}</span>
                  </>
                )}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={onPrev}
              disabled={!hasPrev}
              aria-label="Previous restaurant"
              className="p-2 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 disabled:opacity-35 disabled:cursor-not-allowed transition-colors cursor-pointer"
            >
              <ChevronLeft size={16} />
            </button>
            <button
              type="button"
              onClick={onNext}
              disabled={!hasNext}
              aria-label="Next restaurant"
              className="p-2 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 disabled:opacity-35 disabled:cursor-not-allowed transition-colors cursor-pointer"
            >
              <ChevronRight size={16} />
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close restaurant details"
              className="p-2 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100 transition-colors cursor-pointer ml-1"
            >
              <X size={18} />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto divide-y divide-slate-100">
          <section className="px-6 py-5 space-y-4">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              Storefront &amp; Contact Details
            </h3>
            <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-4 text-sm">
              <div>
                <dt className="text-xs text-slate-500 flex items-center gap-1.5">
                  <Store size={13} className="text-slate-400" />
                  Owner / Contact
                </dt>
                <dd className="font-semibold text-slate-900 mt-1 break-words">
                  {restaurant.owner || restaurant.owner_name || displayName}
                </dd>
              </div>

              <div>
                <dt className="text-xs text-slate-500 flex items-center gap-1.5">
                  <Phone size={13} className="text-slate-400" />
                  Phone Number
                </dt>
                <dd className="font-semibold text-slate-900 mt-1 tabular-nums">
                  {restaurant.phone || 'Not provided'}
                </dd>
              </div>

              <div>
                <dt className="text-xs text-slate-500 flex items-center gap-1.5">
                  <Mail size={13} className="text-slate-400" />
                  Login Email
                </dt>
                <dd className="font-medium text-slate-800 mt-1 break-all">
                  {restaurant.email || 'Not provided'}
                </dd>
              </div>

              <div>
                <dt className="text-xs text-slate-500 flex items-center gap-1.5">
                  <MapPin size={13} className="text-slate-400" />
                  Operating Zone
                </dt>
                <dd className="mt-1">
                  {locations.length > 0 ? (
                    <div className="flex items-center gap-2">
                      <select
                        value={restaurant.zone_id || ''}
                        disabled={savingZone}
                        onChange={async (e) => {
                          const nextZoneId = e.target.value;
                          if (!nextZoneId) return;
                          setSavingZone(true);
                          await onSaveZone(restaurant.id, nextZoneId);
                          setSavingZone(false);
                        }}
                        aria-label="Operating zone"
                        className="w-full bg-white border border-slate-200 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-slate-900 outline-none focus:border-indigo-600 disabled:opacity-50"
                      >
                        <option value="" disabled>
                          {zoneLabel || 'Select zone'}
                        </option>
                        {locations.map((z) => (
                          <option key={z.id} value={z.id}>
                            {z.name}
                          </option>
                        ))}
                      </select>
                      {savingZone && <Loader2 size={14} className="animate-spin text-indigo-600 shrink-0" />}
                    </div>
                  ) : (
                    <span className="font-medium text-slate-800">{zoneLabel || 'Unassigned'}</span>
                  )}
                </dd>
              </div>

              <div className="sm:col-span-2">
                <dt className="text-xs text-slate-500 flex items-center gap-1.5">
                  <MapPin size={13} className="text-slate-400" />
                  Physical Address
                </dt>
                <dd className="font-medium text-slate-800 mt-1">
                  {restaurant.address || 'No street address provided'}
                </dd>
              </div>
            </dl>
          </section>

          <section className="px-6 py-5 space-y-4">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              Revenue &amp; Commission Terms
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="p-4 rounded-xl bg-slate-50 border border-slate-200/80">
                <div className="flex items-center justify-between">
                  <span className="text-xs text-slate-500 flex items-center gap-1.5">
                    <Percent size={13} className="text-slate-400" />
                    Platform Commission
                  </span>
                  {!editingCommission && (
                    <button
                      type="button"
                      onClick={() => setEditingCommission(true)}
                      className="text-xs font-semibold text-indigo-600 hover:text-indigo-700 flex items-center gap-1 cursor-pointer"
                    >
                      <Edit2 size={12} /> Edit
                    </button>
                  )}
                </div>

                {editingCommission ? (
                  <div className="flex items-center gap-2 mt-2">
                    <input
                      type="number"
                      min="0"
                      max="100"
                      value={commissionInput}
                      onChange={(e) => setCommissionInput(e.target.value)}
                      aria-label="Commission rate percentage"
                      autoFocus
                      className="w-20 px-2.5 py-1.5 bg-white border border-indigo-400 rounded-lg text-sm font-bold text-slate-900 tabular-nums outline-none"
                    />
                    <span className="text-xs font-semibold text-slate-500">%</span>
                    <button
                      type="button"
                      onClick={handleSave}
                      disabled={savingCommission}
                      aria-label="Save commission rate"
                      className="p-1.5 rounded-lg bg-emerald-600 text-white hover:bg-emerald-700 cursor-pointer disabled:opacity-50"
                    >
                      {savingCommission ? (
                        <Loader2 size={14} className="animate-spin" />
                      ) : (
                        <Check size={14} />
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setEditingCommission(false);
                        setCommissionInput(String(currentRate));
                      }}
                      aria-label="Cancel editing commission rate"
                      className="p-1.5 rounded-lg bg-white border border-slate-200 text-slate-500 hover:text-slate-800 cursor-pointer"
                    >
                      <X size={14} />
                    </button>
                  </div>
                ) : (
                  <p className="text-2xl font-bold text-slate-900 tabular-nums mt-1.5">
                    {currentRate}%
                  </p>
                )}
              </div>

              <div className="p-4 rounded-xl bg-slate-50 border border-slate-200/80">
                <span className="text-xs text-slate-500 flex items-center gap-1.5">
                  <Wallet size={13} className="text-slate-400" />
                  Cumulative Sales
                </span>
                <p className="text-2xl font-bold text-slate-900 tabular-nums mt-1.5">
                  {(Number(restaurant.total_revenue) || 0).toLocaleString()} XAF
                </p>
              </div>
            </div>
          </section>

          {restaurant.momo_number && (
            <section className="px-6 py-5 space-y-3">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                Payout MoMo Account
              </h3>
              <dl className="grid grid-cols-1 sm:grid-cols-2 gap-4 bg-slate-50 border border-slate-200/80 rounded-xl p-4 text-sm">
                <div>
                  <dt className="text-xs text-slate-500">Number</dt>
                  <dd className="font-bold text-slate-900 tabular-nums mt-0.5">
                    {restaurant.momo_number}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-slate-500">Provider</dt>
                  <dd className="font-semibold text-slate-900 mt-0.5">
                    {restaurant.momo_provider || 'MoMo'}
                  </dd>
                </div>
              </dl>
            </section>
          )}
        </div>

        {/* Footer Actions */}
        <div className="px-6 py-4 border-t border-slate-200 bg-slate-50/90 flex items-center justify-between gap-3 shrink-0">
          <button
            type="button"
            onClick={() => onRequestDelete({ id: restaurant.id, name: displayName })}
            className="px-4 py-2.5 rounded-xl bg-white border border-rose-200 text-rose-600 hover:bg-rose-50 text-xs font-semibold flex items-center gap-1.5 min-h-[42px] whitespace-nowrap cursor-pointer transition-colors"
          >
            <Trash2 size={14} /> Delete
          </button>

          <button
            type="button"
            onClick={handleStatusToggle}
            disabled={togglingStatus}
            className={`px-5 py-2.5 rounded-xl text-xs font-semibold flex items-center gap-2 min-h-[42px] whitespace-nowrap cursor-pointer transition-colors disabled:opacity-50 ${
              isInactive
                ? 'bg-emerald-600 hover:bg-emerald-700 text-white'
                : 'bg-slate-900 hover:bg-rose-600 text-white'
            }`}
          >
            {togglingStatus ? (
              <Loader2 size={14} className="animate-spin" />
            ) : isInactive ? (
              <Power size={14} />
            ) : (
              <PowerOff size={14} />
            )}
            {isInactive ? 'Activate Storefront' : 'Suspend Storefront'}
          </button>
        </div>
      </aside>
    </div>
  );
}

export default function Restaurants({ locations = [] }) {
  const toast = useToast();
  const [restaurants, setRestaurants] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [filter, setFilter] = useState('ALL');
  const [search, setSearch] = useState('');

  const [selectedId, setSelectedId] = useState(null);
  const [isOnboardModalOpen, setIsOnboardModalOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState(null);

  const fetchRestaurants = useCallback(
    async (manual = false) => {
      if (manual) setRefreshing(true);
      try {
        const token = localStorage.getItem('token');
        const headers = { Authorization: `Bearer ${token}` };
        const res = await fetch(`${API_URL}/admin/restaurants`, { headers });

        if (res.status === 401) {
          notifySessionExpired();
          return;
        }
        if (res.ok) {
          const data = await res.json();
          const list = Array.isArray(data) ? data : data?.restaurants || [];
          setRestaurants(
            list.map((r) => ({
              ...r,
              email: r.email || r.owner_email || r.user?.email || '',
              account_status: String(r.account_status || r.status || 'ACTIVE').toUpperCase(),
            }))
          );
        } else {
          const errBody = await res.json().catch(() => ({}));
          const msg = getFriendlyErrorMessage(
            errBody?.message || errBody?.error,
            'Could not load restaurant partners.',
            res.status
          );
          toast.error(`HTTP ${res.status}: ${msg}`, 'Sync Failed');
        }
      } catch (error) {
        console.error('Fetch Error:', error);
        toast.error('Network error loading restaurant partners.', 'Connection Error');
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [toast]
  );

  useEffect(() => {
    fetchRestaurants(false);
  }, [fetchRestaurants]);

  const handleSaveCommission = async (id, rawRate) => {
    const parsed = commissionRateSchema.safeParse({ commission_rate: rawRate });
    if (!parsed.success) {
      toast.warning(
        parsed.error.issues[0]?.message || 'Commission rate must be between 0 and 100%.',
        'Invalid Rate'
      );
      return false;
    }

    const rate = parsed.data.commission_rate;
    try {
      const token = localStorage.getItem('token');
      const res = await fetch(`${API_URL}/admin/restaurants/${id}/commission`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ rate }),
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(data.message || 'Failed to update commission rate.', 'Update Failed');
        return false;
      }

      setRestaurants((prev) =>
        prev.map((r) =>
          r.id === id ? { ...r, commission_rate: rate, food_commission_rate: rate } : r
        )
      );
      toast.success(`Commission rate updated to ${rate}%.`, 'Commission Saved');
      return true;
    } catch {
      toast.error('Network error updating commission rate. Please retry.', 'Connection Error');
      return false;
    }
  };

  const handleSaveZone = async (id, zoneId) => {
    try {
      const token = localStorage.getItem('token');
      const matchedZone = (locations || []).find((z) => String(z.id) === String(zoneId));
      const res = await fetch(`${API_URL}/admin/restaurants/${id}/zone`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          zone_id: zoneId,
          ...(matchedZone?.name ? { zone_name: matchedZone.name } : {}),
        }),
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(data.message || data.error || 'Failed to update operating zone.', 'Zone Update Failed');
        return false;
      }

      const resolvedName = data.zone || matchedZone?.name || '';
      setRestaurants((prev) =>
        prev.map((r) =>
          r.id === id
            ? {
                ...r,
                zone_id: data.zone_id || zoneId,
                zone: resolvedName ? { ...(typeof r.zone === 'object' ? r.zone : {}), id: zoneId, name: resolvedName } : r.zone,
                current_zone: resolvedName || r.current_zone,
              }
            : r
        )
      );
      toast.success(`Operating zone updated to ${resolvedName || 'selected zone'}.`, 'Zone Saved');
      return true;
    } catch {
      toast.error('Network error updating operating zone.', 'Connection Error');
      return false;
    }
  };

  const handleToggleSuspend = async (restaurant) => {
    const prevRestaurants = [...restaurants];
    const currentStatus = String(restaurant.account_status || 'ACTIVE').toUpperCase();
    const isSuspending = currentStatus === 'ACTIVE';
    const nextStatus = isSuspending ? 'SUSPENDED' : 'ACTIVE';

    setRestaurants((prev) =>
      prev.map((r) => (r.id === restaurant.id ? { ...r, account_status: nextStatus } : r))
    );

    try {
      const token = localStorage.getItem('token');
      const endpoint = isSuspending ? '/admin/approvals/suspend' : '/admin/approvals/approve';

      const payload = isSuspending
        ? { profile_id: restaurant.id, type: 'RESTAURANT' }
        : {
            profile_id: restaurant.id,
            type: 'RESTAURANT',
            commission_rate: restaurant.food_commission_rate ?? restaurant.commission_rate ?? 20,
            zone_id: restaurant.zone_id,
          };

      const res = await fetch(`${API_URL}${endpoint}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify(payload),
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setRestaurants(prevRestaurants);
        toast.error(data.message || 'Failed to update restaurant account status.', 'Status Error');
        return;
      }

      toast.info(
        `Storefront "${restaurant.name || restaurant.restaurant_name}" is now ${
          isSuspending ? 'Suspended' : 'Active'
        }.`,
        'Partner Status'
      );
    } catch {
      setRestaurants(prevRestaurants);
      toast.error('Network error updating partner status.', 'Connection Error');
    }
  };

  const handleDelete = async (id, name) => {
    if (!id) {
      toast.error(`Missing vendor ID for "${name}". Refresh the page and retry.`, 'Delete Failed');
      return;
    }
    const prevRestaurants = [...restaurants];
    setRestaurants((prev) => prev.filter((r) => r.id !== id));
    if (selectedId === id) setSelectedId(null);

    try {
      const token = localStorage.getItem('token');
      const res = await fetch(`${API_URL}/admin/restaurants/${id}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setRestaurants(prevRestaurants);
        toast.error(
          data.message || data.error || `Could not delete "${name}".`,
          'Delete Failed'
        );
        return;
      }
      toast.success(`"${name}" deleted from platform database.`, 'Restaurant Removed');
    } catch {
      setRestaurants(prevRestaurants);
      toast.error(`Network error deleting "${name}". Please retry.`, 'Connection Error');
    }
  };

  const zoneNameById = useMemo(() => {
    const map = new Map();
    (locations || []).forEach((z) => {
      if (z?.id) map.set(String(z.id), z.name);
    });
    return map;
  }, [locations]);

  const resolveZoneLabel = useCallback(
    (r) => {
      if (r?.current_zone) return r.current_zone;
      if (r?.zone && typeof r.zone === 'string') return r.zone;
      if (r?.zone?.name) return r.zone.name;
      if (r?.zone_id && zoneNameById.has(String(r.zone_id))) {
        return zoneNameById.get(String(r.zone_id));
      }
      return 'Unassigned';
    },
    [zoneNameById]
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return restaurants.filter((r) => {
      const matchesSearch =
        !q ||
        (r.name || r.restaurant_name || '').toLowerCase().includes(q) ||
        (r.owner || r.owner_name || '').toLowerCase().includes(q) ||
        (r.email || '').toLowerCase().includes(q) ||
        (r.phone || '').toLowerCase().includes(q) ||
        (r.address || '').toLowerCase().includes(q);
      const statusNorm = String(r.account_status || 'ACTIVE').toUpperCase();
      const matchesFilter =
        filter === 'ALL'
          ? true
          : filter === 'OPEN'
            ? Boolean(r.is_open)
            : filter === 'CLOSED'
              ? !r.is_open
              : filter === 'PENDING'
                ? statusNorm === 'PENDING'
                : filter === 'SUSPENDED'
                  ? statusNorm === 'SUSPENDED'
                  : true;
      return matchesSearch && matchesFilter;
    });
  }, [restaurants, search, filter]);

  const selectedIndex = useMemo(
    () => filtered.findIndex((r) => r.id === selectedId),
    [filtered, selectedId]
  );
  const selectedRestaurant = selectedIndex >= 0 ? filtered[selectedIndex] : null;

  const activeCount = restaurants.filter((r) => r.is_open).length;
  const suspendedCount = restaurants.filter(
    (r) => String(r.account_status || '').toUpperCase() === 'SUSPENDED'
  ).length;

  return (
    <div className="max-w-7xl mx-auto space-y-6 pb-20 font-sans">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 border-b border-slate-200 pb-5">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 tracking-tight normal-case">
            Partner Network
          </h1>
          <p className="text-sm text-slate-500 mt-1 tabular-nums">
            <span>{restaurants.length} locations</span>
            <span aria-hidden="true"> · </span>
            <span className="text-emerald-700 font-medium">{activeCount} open now</span>
            {suspendedCount > 0 && (
              <>
                <span aria-hidden="true"> · </span>
                <span className="text-rose-700 font-medium">{suspendedCount} suspended</span>
              </>
            )}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => setIsOnboardModalOpen(true)}
            className="px-4 py-2.5 rounded-xl font-semibold text-white bg-indigo-600 hover:bg-indigo-700 flex items-center justify-center gap-1.5 text-xs min-h-[42px] whitespace-nowrap cursor-pointer transition-colors"
          >
            <Plus size={15} /> Add Partner
          </button>

          <button
            type="button"
            onClick={() => fetchRestaurants(true)}
            disabled={refreshing || loading}
            className="px-3.5 py-2.5 rounded-xl bg-white border border-slate-200 text-slate-700 hover:bg-slate-50 text-xs font-semibold flex items-center justify-center gap-2 min-h-[42px] whitespace-nowrap cursor-pointer transition-colors disabled:opacity-50"
          >
            <RefreshCw size={14} className={refreshing ? 'animate-spin' : ''} />
            Refresh
          </button>
        </div>
      </div>

      {/* Search & Filter Controls */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-md">
          <Search
            className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none"
            size={16}
          />
          <input
            type="text"
            placeholder="Search by restaurant, owner, email, or phone..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full pl-10 pr-9 py-2.5 bg-white border border-slate-200 rounded-xl text-sm text-slate-900 placeholder:text-slate-400 outline-none focus:border-indigo-600 focus:ring-2 focus:ring-indigo-600/15 min-h-[42px]"
          />
          {search && (
            <button
              type="button"
              onClick={() => setSearch('')}
              aria-label="Clear search"
              className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
            >
              <X size={15} />
            </button>
          )}
        </div>

        <div
          role="tablist"
          aria-label="Filter restaurants by status"
          className="flex items-center p-1 bg-slate-100 rounded-xl border border-slate-200/70 overflow-x-auto"
        >
          {[
            { id: 'ALL', label: 'All' },
            { id: 'OPEN', label: 'Open' },
            { id: 'CLOSED', label: 'Closed' },
            { id: 'PENDING', label: 'Pending' },
            { id: 'SUSPENDED', label: 'Suspended' },
          ].map((tab) => {
            const isActive = filter === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={isActive}
                onClick={() => setFilter(tab.id)}
                className={`px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 min-h-[38px] cursor-pointer ${
                  isActive
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Table / List */}
      <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
        {loading ? (
          <div className="divide-y divide-slate-100">
            {Array.from({ length: 6 }).map((_, idx) => (
              <div
                key={idx}
                className="px-6 py-4 flex items-center justify-between gap-4 animate-pulse"
              >
                <div className="flex items-center gap-3 flex-1 min-w-0">
                  <div className="w-9 h-9 rounded-lg bg-slate-100 shrink-0" />
                  <div className="space-y-1.5 flex-1 max-w-xs">
                    <div className="h-3.5 bg-slate-100 rounded w-2/3" />
                    <div className="h-3 bg-slate-100 rounded w-1/2" />
                  </div>
                </div>
                <div className="hidden md:block h-3.5 bg-slate-100 rounded w-28" />
                <div className="hidden md:block h-3.5 bg-slate-100 rounded w-16" />
                <div className="h-8 bg-slate-100 rounded-lg w-20" />
              </div>
            ))}
          </div>
        ) : filtered.length === 0 ? (
          <div className="text-center py-16 px-6">
            <Store size={40} className="mx-auto text-slate-300 mb-3" />
            <h2 className="text-base font-semibold text-slate-900">
              No matching restaurants
            </h2>
            <p className="text-sm text-slate-500 mt-1 max-w-md mx-auto">
              {search || filter !== 'ALL'
                ? 'Try clearing your search or switching the status filter.'
                : 'Onboard your first restaurant partner to get started.'}
            </p>
            {(search || filter !== 'ALL') && (
              <button
                type="button"
                onClick={() => {
                  setSearch('');
                  setFilter('ALL');
                }}
                className="mt-4 px-4 py-2 rounded-xl bg-slate-900 text-white text-xs font-semibold hover:bg-indigo-600 transition-colors cursor-pointer"
              >
                Reset filters
              </button>
            )}
          </div>
        ) : (
          <>
            {/* Desktop Table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead className="bg-slate-50 border-b border-slate-200">
                  <tr>
                    <th className="px-6 py-3.5 font-semibold text-[11px] uppercase tracking-wider text-slate-500">
                      Restaurant
                    </th>
                    <th className="px-4 py-3.5 font-semibold text-[11px] uppercase tracking-wider text-slate-500">
                      Contact
                    </th>
                    <th className="px-4 py-3.5 font-semibold text-[11px] uppercase tracking-wider text-slate-500">
                      Zone
                    </th>
                    <th className="px-4 py-3.5 text-right font-semibold text-[11px] uppercase tracking-wider text-slate-500">
                      Commission
                    </th>
                    <th className="px-4 py-3.5 text-right font-semibold text-[11px] uppercase tracking-wider text-slate-500">
                      Total Sales
                    </th>
                    <th className="px-4 py-3.5 font-semibold text-[11px] uppercase tracking-wider text-slate-500">
                      Status
                    </th>
                    <th className="px-6 py-3.5 text-right font-semibold text-[11px] uppercase tracking-wider text-slate-500">
                      Action
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {filtered.map((restaurant) => {
                    const accountStatus = String(
                      restaurant.account_status || 'ACTIVE'
                    ).toUpperCase();
                    const isSelected = selectedId === restaurant.id;
                    const displayName =
                      restaurant.name || restaurant.restaurant_name || 'Restaurant';
                    const rate =
                      restaurant.food_commission_rate ?? restaurant.commission_rate ?? 20;

                    return (
                      <tr
                        key={restaurant.id}
                        onClick={() => setSelectedId(restaurant.id)}
                        tabIndex={0}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            setSelectedId(restaurant.id);
                          }
                        }}
                        className={`transition-colors cursor-pointer focus-visible:outline-none focus-visible:bg-indigo-50/70 ${
                          isSelected ? 'bg-indigo-50/60' : 'hover:bg-slate-50/90'
                        }`}
                      >
                        <td className="px-6 py-3.5">
                          <div className="flex items-center gap-3 min-w-0">
                            <div
                              className={`w-9 h-9 rounded-lg flex items-center justify-center font-bold text-sm shrink-0 border ${
                                accountStatus === 'SUSPENDED'
                                  ? 'bg-rose-50 text-rose-700 border-rose-200'
                                  : accountStatus === 'PENDING'
                                    ? 'bg-amber-50 text-amber-700 border-amber-200'
                                    : 'bg-slate-100 text-slate-700 border-slate-200'
                              }`}
                            >
                              {displayName.charAt(0).toUpperCase()}
                            </div>
                            <div className="min-w-0">
                              <div
                                className={`font-semibold truncate max-w-[220px] ${
                                  accountStatus === 'SUSPENDED'
                                    ? 'text-rose-800 line-through decoration-rose-300'
                                    : 'text-slate-900'
                                }`}
                              >
                                {displayName}
                              </div>
                              <div className="text-xs text-slate-500 truncate max-w-[220px]">
                                {restaurant.address || 'No address listed'}
                              </div>
                            </div>
                          </div>
                        </td>

                        <td className="px-4 py-3.5 whitespace-nowrap">
                          <div className="text-sm font-medium text-slate-900 tabular-nums">
                            {restaurant.phone || 'No phone'}
                          </div>
                          {restaurant.email && (
                            <div className="text-xs text-slate-500 truncate max-w-[180px]">
                              {restaurant.email}
                            </div>
                          )}
                        </td>

                        <td className="px-4 py-3.5">
                          <span className="text-xs font-medium text-slate-700 line-clamp-1 max-w-[150px]">
                            {resolveZoneLabel(restaurant)}
                          </span>
                        </td>

                        <td className="px-4 py-3.5 text-right whitespace-nowrap font-semibold text-indigo-700 tabular-nums">
                          {rate}%
                        </td>

                        <td className="px-4 py-3.5 text-right whitespace-nowrap font-semibold text-slate-900 tabular-nums">
                          {(Number(restaurant.total_revenue) || 0).toLocaleString()} XAF
                        </td>

                        <td className="px-4 py-3.5 whitespace-nowrap">
                          <div className="text-xs font-semibold">
                            <span
                              className={
                                accountStatus === 'SUSPENDED'
                                  ? 'text-rose-700'
                                  : accountStatus === 'PENDING'
                                    ? 'text-amber-700'
                                    : 'text-emerald-700'
                              }
                            >
                              {accountStatus === 'ACTIVE'
                                ? 'Active'
                                : accountStatus === 'PENDING'
                                  ? 'Pending'
                                  : 'Suspended'}
                            </span>
                            <span className="text-slate-300 mx-1.5" aria-hidden="true">
                              ·
                            </span>
                            <span
                              className={
                                restaurant.is_open ? 'text-slate-700' : 'text-slate-400'
                              }
                            >
                              {restaurant.is_open ? 'Open' : 'Closed'}
                            </span>
                          </div>
                        </td>

                        <td className="px-6 py-3.5 text-right whitespace-nowrap">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setSelectedId(restaurant.id);
                            }}
                            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-800 hover:border-indigo-500 hover:text-indigo-600 transition-colors cursor-pointer"
                          >
                            Manage <ChevronRight size={14} />
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Mobile List */}
            <div className="md:hidden divide-y divide-slate-100">
              {filtered.map((restaurant) => {
                const accountStatus = String(
                  restaurant.account_status || 'ACTIVE'
                ).toUpperCase();
                const displayName =
                  restaurant.name || restaurant.restaurant_name || 'Restaurant';
                const rate =
                  restaurant.food_commission_rate ?? restaurant.commission_rate ?? 20;

                return (
                  <button
                    key={restaurant.id}
                    type="button"
                    onClick={() => setSelectedId(restaurant.id)}
                    className="w-full text-left px-4 py-4 flex items-center justify-between gap-3 hover:bg-slate-50 active:bg-slate-100 transition-colors cursor-pointer min-h-[68px]"
                  >
                    <div className="flex items-center gap-3 min-w-0 flex-1">
                      <div
                        className={`w-10 h-10 rounded-xl flex items-center justify-center font-bold text-sm shrink-0 border ${
                          accountStatus === 'SUSPENDED'
                            ? 'bg-rose-50 text-rose-700 border-rose-200'
                            : accountStatus === 'PENDING'
                              ? 'bg-amber-50 text-amber-700 border-amber-200'
                              : 'bg-slate-100 text-slate-700 border-slate-200'
                        }`}
                      >
                        {displayName.charAt(0).toUpperCase()}
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="font-semibold text-sm text-slate-900 truncate">
                          {displayName}
                        </p>
                        <p className="text-xs text-slate-500 mt-0.5 truncate tabular-nums">
                          <span>{restaurant.is_open ? 'Open' : 'Closed'}</span>
                          <span aria-hidden="true"> · </span>
                          <span>{rate}% split</span>
                          <span aria-hidden="true"> · </span>
                          <span>
                            {(Number(restaurant.total_revenue) || 0).toLocaleString()} XAF
                          </span>
                        </p>
                      </div>
                    </div>
                    <ChevronRight size={18} className="text-slate-400 shrink-0" />
                  </button>
                );
              })}
            </div>
          </>
        )}
      </div>

      {/* Restaurant Detail Drawer */}
      {selectedRestaurant && (
        <RestaurantDetailDrawer
          restaurant={selectedRestaurant}
          zoneLabel={resolveZoneLabel(selectedRestaurant)}
          locations={locations}
          onClose={() => setSelectedId(null)}
          onSaveCommission={handleSaveCommission}
          onSaveZone={handleSaveZone}
          onToggleSuspend={handleToggleSuspend}
          onRequestDelete={(target) => setDeleteTarget(target)}
          onPrev={() => {
            if (selectedIndex > 0) setSelectedId(filtered[selectedIndex - 1].id);
          }}
          onNext={() => {
            if (selectedIndex < filtered.length - 1) {
              setSelectedId(filtered[selectedIndex + 1].id);
            }
          }}
          hasPrev={selectedIndex > 0}
          hasNext={selectedIndex >= 0 && selectedIndex < filtered.length - 1}
          positionLabel={
            selectedIndex >= 0 ? `${selectedIndex + 1} of ${filtered.length}` : ''
          }
        />
      )}

      {/* ONBOARD MODAL */}
      {isOnboardModalOpen && (
        <OnboardPartnerModal
          isOpen={isOnboardModalOpen}
          zones={locations}
          onClose={() => setIsOnboardModalOpen(false)}
          onSuccess={async (newPartner) => {
            if (newPartner?.id) {
              setRestaurants((prev) => [newPartner, ...prev]);
            }
            setIsOnboardModalOpen(false);
            await fetchRestaurants(false);
          }}
        />
      )}

      {/* DELETE CONFIRMATION MODAL */}
      {deleteTarget && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm">
          <div className="bg-white w-full max-w-sm rounded-2xl p-6 shadow-2xl border border-slate-200 space-y-5">
            <div>
              <h3 className="text-base font-bold text-slate-900">Delete Vendor?</h3>
              <p className="text-xs text-slate-500 mt-1">
                Remove <span className="font-semibold text-slate-800">{deleteTarget.name}</span>{' '}
                from the platform database? This cannot be undone.
              </p>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                className="py-2.5 rounded-xl bg-slate-100 text-slate-700 text-xs font-semibold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  const target = deleteTarget;
                  setDeleteTarget(null);
                  handleDelete(target.id, target.name);
                }}
                className="py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold cursor-pointer"
              >
                Delete
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function OnboardPartnerModal({ isOpen, zones = [], onClose, onSuccess }) {
  const toast = useToast();

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: zodResolver(restaurantPartnerSchema),
    defaultValues: {
      name: '',
      owner_name: '',
      email: '',
      password: '',
      phone: '',
      address: '',
      zone_id: zones[0]?.id || '',
      commission_rate: 20,
    },
    mode: 'onTouched',
  });

  const onSubmit = async (values) => {
    try {
      const token = localStorage.getItem('token');
      const payload = {
        restaurant_name: values.name,
        full_name: values.owner_name || values.name,
        email: values.email,
        password: values.password,
        phone: values.phone,
        address: values.address,
        zone_id: values.zone_id,
        commission_rate: values.commission_rate,
      };
      const res = await fetch(`${API_URL}/admin/restaurants`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify(payload),
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(
          data.message ||
            (res.status === 404
              ? 'Direct restaurant creation is not enabled on the server. Partners must apply via the signup portal and be approved in Approvals.'
              : 'Failed to register partner storefront.'),
          'Onboarding Error'
        );
        return;
      }

      const raw = data.restaurant || data;
      const partner = raw?.id
        ? {
            id: raw.id,
            name: raw.restaurant_name || values.name,
            restaurant_name: raw.restaurant_name || values.name,
            phone: raw.phone || values.phone,
            address: raw.address || values.address,
            commission_rate: Number(raw.food_commission_rate ?? values.commission_rate),
            is_open: raw.is_open ?? true,
            account_status: raw.account_status || 'ACTIVE',
            total_revenue: 0,
          }
        : null;

      toast.success(`Partner "${values.name}" successfully onboarded!`, 'Partner Created');
      onSuccess(partner);
    } catch {
      toast.error('Network error registering partner storefront. Please retry.', 'Connection Error');
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center z-[100] p-4">
      <div className="bg-white rounded-2xl p-6 sm:p-8 w-full max-w-lg shadow-2xl relative max-h-[90vh] overflow-y-auto border border-slate-200">
        <div className="flex justify-between items-center mb-6">
          <div>
            <h3 className="text-lg font-bold text-slate-900">Onboard Food Merchant</h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Register new restaurant partner storefront
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-lg bg-slate-100 text-slate-500 hover:text-slate-900 flex items-center justify-center cursor-pointer"
          >
            <X size={16} />
          </button>
        </div>

        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <FormLabel required htmlFor="name">
                Business / Brand Name
              </FormLabel>
              <input
                id="name"
                type="text"
                placeholder="e.g. Saveurs du Terroir"
                className={`w-full px-4 py-2.5 rounded-xl border text-sm font-medium text-slate-900 outline-none ${
                  errors.name
                    ? 'border-rose-400 bg-rose-50/20'
                    : 'border-slate-200 focus:border-indigo-600'
                }`}
                {...register('name')}
              />
              <FormError message={errors.name?.message} />
            </div>

            <div>
              <FormLabel htmlFor="owner_name">Owner Full Name</FormLabel>
              <input
                id="owner_name"
                type="text"
                placeholder="Optional"
                className={`w-full px-4 py-2.5 rounded-xl border text-sm font-medium text-slate-900 outline-none ${
                  errors.owner_name
                    ? 'border-rose-400 bg-rose-50/20'
                    : 'border-slate-200 focus:border-indigo-600'
                }`}
                {...register('owner_name')}
              />
              <FormError message={errors.owner_name?.message} />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <FormLabel required htmlFor="vendor_email">
                Login Email
              </FormLabel>
              <input
                id="vendor_email"
                type="email"
                placeholder="vendor@zamdey.com"
                className={`w-full px-4 py-2.5 rounded-xl border text-sm font-medium text-slate-900 outline-none ${
                  errors.email
                    ? 'border-rose-400 bg-rose-50/20'
                    : 'border-slate-200 focus:border-indigo-600'
                }`}
                {...register('email')}
              />
              <FormError message={errors.email?.message} />
            </div>

            <div>
              <FormLabel required htmlFor="vendor_password">
                Temporary Password
              </FormLabel>
              <input
                id="vendor_password"
                type="password"
                placeholder="Min 6 chars"
                className={`w-full px-4 py-2.5 rounded-xl border text-sm font-medium text-slate-900 outline-none ${
                  errors.password
                    ? 'border-rose-400 bg-rose-50/20'
                    : 'border-slate-200 focus:border-indigo-600'
                }`}
                {...register('password')}
              />
              <FormError message={errors.password?.message} />
            </div>
          </div>

          <div>
            <FormLabel required htmlFor="phone">
              Contact Phone Line
            </FormLabel>
            <input
              id="phone"
              type="tel"
              placeholder="e.g. 670 123 456"
              className={`w-full px-4 py-2.5 rounded-xl border text-sm font-medium text-slate-900 outline-none ${
                errors.phone
                  ? 'border-rose-400 bg-rose-50/20'
                  : 'border-slate-200 focus:border-indigo-600'
              }`}
              {...register('phone')}
            />
            <FormError message={errors.phone?.message} />
          </div>

          <div>
            <FormLabel required htmlFor="address">
              Physical Street Address
            </FormLabel>
            <input
              id="address"
              type="text"
              placeholder="e.g. Rue des Palmiers, Akwa, Douala"
              className={`w-full px-4 py-2.5 rounded-xl border text-sm font-medium text-slate-900 outline-none ${
                errors.address
                  ? 'border-rose-400 bg-rose-50/20'
                  : 'border-slate-200 focus:border-indigo-600'
              }`}
              {...register('address')}
            />
            <FormError message={errors.address?.message} />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <FormLabel required htmlFor="zone_id">
                Operating Zone
              </FormLabel>
              <select
                id="zone_id"
                className="w-full px-4 py-2.5 rounded-xl border border-slate-200 text-sm font-medium text-slate-900 outline-none focus:border-indigo-600"
                {...register('zone_id')}
              >
                <option value="">Select Zone...</option>
                {zones.map((z) => (
                  <option key={z.id} value={z.id}>
                    {z.name}
                  </option>
                ))}
              </select>
              <FormError message={errors.zone_id?.message} />
            </div>

            <div>
              <FormLabel required htmlFor="commission_rate" hint="% on food sales">
                Commission (%)
              </FormLabel>
              <input
                id="commission_rate"
                type="number"
                step="1"
                className={`w-full px-4 py-2.5 rounded-xl border text-sm font-medium text-slate-900 outline-none tabular-nums ${
                  errors.commission_rate
                    ? 'border-rose-400 bg-rose-50/20'
                    : 'border-slate-200 focus:border-indigo-600'
                }`}
                {...register('commission_rate')}
              />
              <FormError message={errors.commission_rate?.message} />
            </div>
          </div>

          <div className="pt-3">
            <button
              type="submit"
              disabled={isSubmitting}
              className="w-full py-3 bg-indigo-600 text-white font-semibold text-xs rounded-xl hover:bg-indigo-700 cursor-pointer flex items-center justify-center gap-2"
            >
              {isSubmitting ? <Loader2 size={16} className="animate-spin" /> : 'Register Storefront'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}