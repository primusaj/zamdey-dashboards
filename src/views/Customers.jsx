import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import {
  Search,
  X,
  ShoppingBag,
  User,
  Phone,
  Mail,
  RefreshCw,
  Calendar,
  AlertCircle,
  UserPlus,
  UserCheck,
  MapPin,
  ChevronRight,
  ChevronLeft,
  Wallet,
} from 'lucide-react';
import { io } from 'socket.io-client';
import { API_URL, BASE_URL, notifySessionExpired, getFriendlyErrorMessage } from '../config';
import { useToast } from '../context/ToastContext';

const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;

function extractArray(payload, keys = []) {
  if (Array.isArray(payload)) return payload;
  if (!payload || typeof payload !== 'object') return [];
  for (const key of keys) {
    if (Array.isArray(payload[key])) return payload[key];
  }
  return [];
}

function isGuestOrderRecord(order) {
  if (!order || typeof order !== 'object') return false;
  if (order.is_guest === true || String(order.order_type || '').toUpperCase() === 'GUEST') {
    return true;
  }
  const hasRegisteredUser = Boolean(
    order.customer_id ||
      order.user_id ||
      order.customer?.id ||
      order.customer?.user_id ||
      order.customer?.user?.id ||
      order.user?.id
  );
  if (!hasRegisteredUser) return true;
  return Boolean((order.guest_name || order.guest_phone) && !order.customer_id && !order.user_id);
}

function parseCurrencyAmount(value) {
  if (typeof value === 'number') return Number.isFinite(value) ? value : 0;
  if (typeof value === 'string') {
    const cleaned = value.replace(/,/g, '').replace(/[^0-9.-]/g, '');
    const parsed = Number(cleaned);
    return Number.isFinite(parsed) ? parsed : 0;
  }
  return 0;
}

function normalizeOrderEntry(order, idx) {
  const rawTotal = order?.total_amount ?? order?.total ?? 0;
  return {
    id: order?.id || order?._id || `ord-${idx}`,
    ticket_number:
      order?.ticket_number ||
      (order?.id ? String(order.id).slice(-6).toUpperCase() : String(idx + 1)),
    status: String(order?.status || 'PENDING').toUpperCase(),
    total_amount: parseCurrencyAmount(rawTotal),
    restaurant_name:
      order?.restaurant?.restaurant_name ||
      order?.restaurant?.name ||
      order?.restaurant_name ||
      'Restaurant',
    delivery_address: order?.delivery_address || order?.address || '',
    created_at: order?.created_at || order?.createdAt || order?.date || null,
    is_guest: isGuestOrderRecord(order),
  };
}

function normalizeCustomerRecord(raw, idx) {
  const userObj = raw?.user && typeof raw.user === 'object' ? raw.user : {};
  const rawOrdersArr = (
    Array.isArray(raw?.history)
      ? raw.history
      : Array.isArray(raw?.orders)
        ? raw.orders
        : []
  ).filter(
    (o) => !['CANCELLED', 'REJECTED', 'FAILED'].includes(String(o?.status || '').toUpperCase())
  );

  const orderCount =
    typeof raw?.orders_count === 'number'
      ? raw.orders_count
      : typeof raw?.total_orders === 'number'
        ? raw.total_orders
        : typeof raw?.orders === 'number'
          ? raw.orders
          : rawOrdersArr.length;

  const computedLtvFromHistory = rawOrdersArr.reduce(
    (sum, o) => sum + parseCurrencyAmount(o?.total_amount ?? o?.total ?? 0),
    0
  );

  const ltv =
    parseCurrencyAmount(raw?.ltv ?? raw?.total_spent ?? raw?.totalSpent ?? computedLtvFromHistory);

  const createdAt =
    raw?.created_at ||
    raw?.createdAt ||
    userObj?.created_at ||
    userObj?.createdAt ||
    raw?.joined_at ||
    null;

  const rawStatus = String(
    raw?.status ||
      userObj?.status ||
      (raw?.is_active === false || raw?.is_suspended || userObj?.is_active === false
        ? 'Suspended'
        : 'Active')
  );

  const normalizedStatus =
    rawStatus.toUpperCase() === 'SUSPENDED' || rawStatus.toUpperCase() === 'INACTIVE'
      ? 'Suspended'
      : 'Active';

  return {
    id: raw?.id || raw?._id || userObj?.id || `cust-${idx}`,
    isGuest: false,
    name:
      raw?.full_name ||
      raw?.name ||
      userObj?.full_name ||
      userObj?.name ||
      raw?.email ||
      userObj?.email ||
      'Customer',
    email: raw?.email || userObj?.email || '',
    phone: raw?.phone || raw?.phone_number || userObj?.phone || userObj?.phone_number || '',
    role: String(raw?.role || userObj?.role || 'CUSTOMER').toUpperCase(),
    orders: Number(orderCount) || 0,
    ltv,
    status: normalizedStatus,
    created_at: createdAt,
    latest_address: '',
    history: rawOrdersArr.map((o, i) => normalizeOrderEntry(o, i)),
  };
}

function isWithinLast7Days(dateStr, nowMs) {
  if (!dateStr) return false;
  const ts = new Date(dateStr).getTime();
  if (Number.isNaN(ts)) return false;
  return nowMs - ts <= SEVEN_DAYS_MS;
}

function formatJoinedDate(dateStr) {
  if (!dateStr) return 'Recently';
  const d = new Date(dateStr);
  if (Number.isNaN(d.getTime())) return 'Recently';
  return d.toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' });
}

function CustomerDetailDrawer({
  customer,
  isNew,
  onClose,
  onPrev,
  onNext,
  hasPrev,
  hasNext,
  positionLabel,
}) {
  useEffect(() => {
    const onKeyDown = (e) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  if (!customer) return null;

  const history = Array.isArray(customer.history) ? customer.history : [];

  return (
    <div
      className="fixed inset-0 z-[90] flex justify-end bg-slate-950/40 backdrop-blur-[1px]"
      onClick={onClose}
    >
      <aside
        role="dialog"
        aria-modal="true"
        aria-label={`Details for ${customer.name}`}
        className="w-full max-w-xl bg-white h-full border-l border-slate-200 flex flex-col shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Bar */}
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div
              className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 border ${
                customer.isGuest
                  ? 'bg-amber-50 text-amber-700 border-amber-200'
                  : isNew
                    ? 'bg-indigo-50 text-indigo-700 border-indigo-200'
                    : 'bg-slate-100 text-slate-700 border-slate-200'
              }`}
            >
              {customer.isGuest ? (
                <UserCheck size={18} />
              ) : isNew ? (
                <UserPlus size={18} />
              ) : (
                <User size={18} />
              )}
            </div>
            <div className="min-w-0">
              <h2 className="text-base font-bold text-slate-900 truncate leading-tight">
                {customer.name}
              </h2>
              <p className="text-xs text-slate-500 mt-0.5 truncate">
                <span>
                  {customer.isGuest
                    ? 'Guest Checkout'
                    : isNew
                      ? 'New Customer'
                      : 'Registered Customer'}
                </span>
                <span aria-hidden="true"> · </span>
                <span
                  className={
                    customer.isGuest
                      ? 'text-amber-700 font-medium'
                      : customer.status === 'Active'
                        ? 'text-emerald-700 font-medium'
                        : 'text-rose-700 font-medium'
                  }
                >
                  {customer.isGuest ? 'Guest Profile' : customer.status}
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
              aria-label="Previous customer"
              className="p-2 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 disabled:opacity-35 disabled:cursor-not-allowed transition-colors cursor-pointer"
            >
              <ChevronLeft size={16} />
            </button>
            <button
              type="button"
              onClick={onNext}
              disabled={!hasNext}
              aria-label="Next customer"
              className="p-2 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 disabled:opacity-35 disabled:cursor-not-allowed transition-colors cursor-pointer"
            >
              <ChevronRight size={16} />
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close customer details"
              className="p-2 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100 transition-colors cursor-pointer ml-1"
            >
              <X size={18} />
            </button>
          </div>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto divide-y divide-slate-100">
          <section className="px-6 py-5 space-y-4">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              Contact &amp; Account Summary
            </h3>
            <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-4 text-sm">
              <div>
                <dt className="text-xs text-slate-500 flex items-center gap-1.5">
                  <Phone size={13} className="text-slate-400" />
                  Phone Number
                </dt>
                <dd className="font-semibold text-slate-900 mt-1 tabular-nums">
                  {customer.phone || 'Not provided'}
                </dd>
              </div>

              <div>
                <dt className="text-xs text-slate-500 flex items-center gap-1.5">
                  <Mail size={13} className="text-slate-400" />
                  Email Address
                </dt>
                <dd className="font-medium text-slate-800 mt-1 break-all">
                  {customer.email || 'Not provided'}
                </dd>
              </div>

              <div>
                <dt className="text-xs text-slate-500 flex items-center gap-1.5">
                  <Calendar size={13} className="text-slate-400" />
                  {customer.isGuest ? 'Last Order Date' : 'Joined Date'}
                </dt>
                <dd className="font-medium text-slate-800 mt-1 tabular-nums">
                  {formatJoinedDate(customer.created_at)}
                </dd>
              </div>

              <div>
                <dt className="text-xs text-slate-500 flex items-center gap-1.5">
                  <Wallet size={13} className="text-slate-400" />
                  Cumulative Spend
                </dt>
                <dd className="font-bold text-slate-900 mt-1 tabular-nums">
                  {customer.ltv.toLocaleString()} XAF · {customer.orders}{' '}
                  {customer.orders === 1 ? 'order' : 'orders'}
                </dd>
              </div>

              {customer.latest_address && (
                <div className="sm:col-span-2">
                  <dt className="text-xs text-slate-500 flex items-center gap-1.5">
                    <MapPin size={13} className="text-slate-400" />
                    Latest Delivery Address
                  </dt>
                  <dd className="font-medium text-slate-800 mt-1">{customer.latest_address}</dd>
                </div>
              )}
            </dl>
          </section>

          <section className="px-6 py-5 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                Order History
              </h3>
              <span className="text-xs font-medium text-slate-500 tabular-nums">
                {history.length} {history.length === 1 ? 'record' : 'records'}
              </span>
            </div>

            {history.length === 0 ? (
              <div className="py-10 text-center bg-slate-50 border border-dashed border-slate-200 rounded-xl">
                <ShoppingBag size={28} className="mx-auto text-slate-300 mb-2" />
                <p className="text-xs font-medium text-slate-500">No orders placed yet</p>
              </div>
            ) : (
              <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl overflow-hidden">
                {history.map((order, idx) => (
                  <div
                    key={order?.id ?? idx}
                    className="px-4 py-3.5 bg-white flex items-center justify-between gap-3"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="p-2 bg-slate-50 border border-slate-200 text-indigo-600 rounded-lg shrink-0">
                        <ShoppingBag size={15} />
                      </div>
                      <div className="min-w-0">
                        <p className="font-semibold text-slate-900 text-xs tabular-nums truncate">
                          #{String(order?.ticket_number ?? order?.id ?? idx).slice(-6)} ·{' '}
                          {order?.restaurant_name || 'Vendor'}
                        </p>
                        <p className="text-[11px] text-slate-500 truncate mt-0.5">
                          {order?.created_at ? formatJoinedDate(order.created_at) : 'N/A'}
                          {order?.delivery_address ? ` · ${order.delivery_address}` : ''}
                        </p>
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <p className="font-semibold text-slate-900 text-xs tabular-nums">
                        {`${Number(order?.total_amount || 0).toLocaleString()} XAF`}
                      </p>
                      <p
                        className={`text-[11px] font-semibold mt-0.5 ${
                          order?.status === 'DELIVERED' || order?.status === 'PAID'
                            ? 'text-emerald-700'
                            : order?.status === 'CANCELLED'
                              ? 'text-rose-700'
                              : 'text-amber-700'
                        }`}
                      >
                        {String(order?.status || 'UNKNOWN').replace(/_/g, ' ')}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      </aside>
    </div>
  );
}

export default function Customers() {
  const toast = useToast();
  const [searchTerm, setSearchTerm] = useState('');
  const [segment, setSegment] = useState('All');
  const [sortBy, setSortBy] = useState('newest');
  const [selectedId, setSelectedId] = useState(null);
  const [customers, setCustomers] = useState([]);
  const [guestProfiles, setGuestProfiles] = useState([]);
  const [referenceNow, setReferenceNow] = useState(() => Date.now());
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadError, setLoadError] = useState('');
  const hasShownErrorRef = useRef(false);

  const fetchCustomers = useCallback(
    async (manual = false) => {
      if (manual) setRefreshing(true);
      try {
        const token = localStorage.getItem('token');
        if (!token) {
          setLoading(false);
          setRefreshing(false);
          return;
        }
        const headers = { Authorization: `Bearer ${token}` };

        const [custRes, ordersRes] = await Promise.all([
          fetch(`${API_URL}/admin/customers`, { headers, cache: 'no-store' }).catch((err) => ({
            __networkError: err,
          })),
          fetch(`${API_URL}/admin/orders`, { headers, cache: 'no-store' }).catch((err) => ({
            __networkError: err,
          })),
        ]);

        if (custRes?.status === 401 || ordersRes?.status === 401) {
          notifySessionExpired();
          setLoadError('HTTP 401: Session expired. Please sign in again.');
          setLoading(false);
          setRefreshing(false);
          return;
        }

        const describeFailure = async (res, label) => {
          if (!res || res.__networkError) {
            return `${label}: network error`;
          }
          const body = await res.json().catch(() => ({}));
          const safe = getFriendlyErrorMessage(
            body?.message || body?.error,
            `Failed to load ${label}`,
            res.status
          );
          return `${label} (HTTP ${res.status}): ${safe}`;
        };

        const mergedMap = new Map();

        const upsertCustomer = (record, preferExisting = false) => {
          const normalized = normalizeCustomerRecord(record, mergedMap.size);
          if (
            normalized.role &&
            !['CUSTOMER', 'USER', 'CLIENT', ''].includes(normalized.role)
          ) {
            return;
          }

          const key = String(
            normalized.id || normalized.email || normalized.phone || mergedMap.size
          ).toLowerCase();

          const existing = mergedMap.get(key);
          if (!existing) {
            mergedMap.set(key, normalized);
            return;
          }

          mergedMap.set(key, {
            ...existing,
            name:
              preferExisting && existing.name !== 'Customer'
                ? existing.name
                : normalized.name !== 'Customer'
                  ? normalized.name
                  : existing.name,
            email: existing.email || normalized.email,
            phone: existing.phone || normalized.phone,
            orders: Math.max(existing.orders, normalized.orders),
            ltv: Math.max(existing.ltv, normalized.ltv),
            created_at: existing.created_at || normalized.created_at,
            history: existing.history?.length > 0 ? existing.history : normalized.history,
          });
        };

        let anySuccess = false;

        if (custRes && custRes.ok) {
          anySuccess = true;
          const custJson = await custRes.json().catch(() => []);
          const custList = extractArray(custJson, ['customers', 'users', 'data', 'items']);
          custList.forEach((c) => upsertCustomer(c, false));
        }

        const guestMap = new Map();
        if (ordersRes && ordersRes.ok) {
          anySuccess = true;
          const ordersJson = await ordersRes.json().catch(() => []);
          const ordersList = extractArray(ordersJson, ['orders', 'data', 'items']);

          ordersList.forEach((rawOrder, idx) => {
            const st = String(rawOrder?.status || '').toUpperCase();
            if (['CANCELLED', 'REJECTED', 'FAILED'].includes(st)) return;
            if (!isGuestOrderRecord(rawOrder)) return;
            const entry = normalizeOrderEntry(rawOrder, idx);
            const guestName =
              rawOrder?.guest_name ||
              rawOrder?.customer_name ||
              rawOrder?.customer?.name ||
              'Guest Customer';
            const guestPhone =
              rawOrder?.guest_phone || rawOrder?.customer_phone || rawOrder?.phone || '';
            const guestEmail = rawOrder?.guest_email || rawOrder?.customer_email || '';

            const normalizedPhone = guestPhone.replace(/\s+/g, '').trim();
            const groupKey = normalizedPhone
              ? `guest-phone-${normalizedPhone}`
              : guestEmail
                ? `guest-email-${guestEmail.toLowerCase()}`
                : `guest-order-${entry.id}`;

            const existingGuest = guestMap.get(groupKey);
            const orderTs = entry.created_at ? new Date(entry.created_at).getTime() : 0;

            if (!existingGuest) {
              guestMap.set(groupKey, {
                id: groupKey,
                isGuest: true,
                name: guestName,
                email: guestEmail,
                phone: guestPhone,
                role: 'GUEST',
                orders: 1,
                ltv: entry.status === 'CANCELLED' ? 0 : entry.total_amount,
                status: 'Guest',
                latestOrderStatus: entry.status,
                latestTicket: entry.ticket_number,
                latest_address: entry.delivery_address,
                created_at: entry.created_at,
                history: [entry],
              });
            } else {
              const existingTs = existingGuest.created_at
                ? new Date(existingGuest.created_at).getTime()
                : 0;
              const isNewer = orderTs >= existingTs;
              existingGuest.orders += 1;
              if (entry.status !== 'CANCELLED') {
                existingGuest.ltv += entry.total_amount;
              }
              if (existingGuest.name === 'Guest Customer' && guestName !== 'Guest Customer') {
                existingGuest.name = guestName;
              }
              if (!existingGuest.email && guestEmail) existingGuest.email = guestEmail;
              if (isNewer) {
                existingGuest.created_at = entry.created_at || existingGuest.created_at;
                existingGuest.latestOrderStatus = entry.status;
                existingGuest.latestTicket = entry.ticket_number;
                if (entry.delivery_address) {
                  existingGuest.latest_address = entry.delivery_address;
                }
              }
              existingGuest.history.push(entry);
            }
          });
        }

        const errors = [];
        if (!custRes || custRes.__networkError || !custRes.ok) {
          errors.push(await describeFailure(custRes, 'Customers'));
        }
        if (!ordersRes || ordersRes.__networkError || !ordersRes.ok) {
          errors.push(await describeFailure(ordersRes, 'Orders'));
        }

        if (anySuccess) {
          setCustomers(Array.from(mergedMap.values()));
          setGuestProfiles(Array.from(guestMap.values()));
          setReferenceNow(Date.now());
          if (errors.length > 0) {
            setLoadError(errors.join(' · '));
          } else {
            setLoadError('');
            hasShownErrorRef.current = false;
          }
        } else {
          const msg = errors.join(' · ') || 'Could not load customer directory from server.';
          setLoadError(msg);
          if (!hasShownErrorRef.current || manual) {
            hasShownErrorRef.current = true;
            toast.error(msg, 'Load Error');
          }
        }
      } catch (error) {
        console.warn('Customer fetch warning:', error);
        setLoadError('Network error loading customer accounts.');
        if (!hasShownErrorRef.current || manual) {
          hasShownErrorRef.current = true;
          toast.error('Network error loading customers.', 'Connection Error');
        }
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [toast]
  );

  useEffect(() => {
    fetchCustomers(false);
    const interval = setInterval(() => fetchCustomers(false), 15000);

    const handleFocus = () => {
      if (document.visibilityState === 'visible') {
        fetchCustomers(false);
      }
    };
    document.addEventListener('visibilitychange', handleFocus);

    const token = localStorage.getItem('token');
    const socket = io(BASE_URL, {
      auth: token ? { token } : undefined,
      reconnection: true,
      reconnectionAttempts: Infinity,
      reconnectionDelay: 3000,
      transports: ['websocket', 'polling'],
    });

    const handleRealtimeRefresh = () => fetchCustomers(false);
    socket.on('new_user', handleRealtimeRefresh);
    socket.on('new_customer', handleRealtimeRefresh);
    socket.on('customer_registered', handleRealtimeRefresh);
    socket.on('new_order', handleRealtimeRefresh);
    socket.on('order_broadcast', handleRealtimeRefresh);
    socket.on('handshake_complete', handleRealtimeRefresh);

    return () => {
      clearInterval(interval);
      document.removeEventListener('visibilitychange', handleFocus);
      socket.off('new_user', handleRealtimeRefresh);
      socket.off('new_customer', handleRealtimeRefresh);
      socket.off('customer_registered', handleRealtimeRefresh);
      socket.off('new_order', handleRealtimeRefresh);
      socket.off('order_broadcast', handleRealtimeRefresh);
      socket.off('handshake_complete', handleRealtimeRefresh);
      socket.disconnect();
    };
  }, [fetchCustomers]);

  const combinedDirectory = useMemo(
    () => [...customers, ...guestProfiles],
    [customers, guestProfiles]
  );

  const stats = useMemo(() => {
    const totalAccounts = customers.length;
    const recentCount = customers.filter((c) =>
      isWithinLast7Days(c.created_at, referenceNow)
    ).length;
    const guestOrderCount = guestProfiles.reduce((sum, g) => sum + (g.orders || 0), 0);
    const totalLtv = combinedDirectory.reduce((sum, c) => sum + (Number(c.ltv) || 0), 0);
    const zeroOrderCount = customers.filter((c) => c.orders === 0).length;
    return {
      totalAccounts,
      recentCount,
      guestOrderCount,
      guestProfileCount: guestProfiles.length,
      zeroOrderCount,
      totalLtv,
    };
  }, [customers, guestProfiles, combinedDirectory, referenceNow]);

  const filteredCustomers = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();

    const baseList =
      segment === 'Guests'
        ? guestProfiles
        : segment === 'All'
          ? combinedDirectory
          : customers;

    const filtered = baseList.filter((c) => {
      if (segment === 'New' && !isWithinLast7Days(c.created_at, referenceNow)) return false;
      if (segment === 'WithOrders' && c.orders <= 0) return false;
      if (segment === 'NoOrders' && c.orders > 0) return false;

      if (!q) return true;
      const matchesHistoryTicket = Array.isArray(c.history)
        ? c.history.some((o) => String(o.ticket_number || '').toLowerCase().includes(q))
        : false;
      return (
        String(c.name || '').toLowerCase().includes(q) ||
        String(c.email || '').toLowerCase().includes(q) ||
        String(c.phone || '').toLowerCase().includes(q) ||
        String(c.latestTicket || '').toLowerCase().includes(q) ||
        String(c.latest_address || '').toLowerCase().includes(q) ||
        String(c.id || '').toLowerCase().includes(q) ||
        matchesHistoryTicket
      );
    });

    return [...filtered].sort((a, b) => {
      if (sortBy === 'ltv') return (b.ltv || 0) - (a.ltv || 0);
      if (sortBy === 'orders') return (b.orders || 0) - (a.orders || 0);
      const tA = a.created_at ? new Date(a.created_at).getTime() : 0;
      const tB = b.created_at ? new Date(b.created_at).getTime() : 0;
      if (tB !== tA) return tB - tA;
      return String(b.id).localeCompare(String(a.id));
    });
  }, [combinedDirectory, customers, guestProfiles, searchTerm, segment, sortBy, referenceNow]);

  const selectedIndex = useMemo(
    () => filteredCustomers.findIndex((c) => c.id === selectedId),
    [filteredCustomers, selectedId]
  );
  const selectedCustomer = selectedIndex >= 0 ? filteredCustomers[selectedIndex] : null;

  return (
    <div className="space-y-6 font-sans pb-24 max-w-7xl mx-auto">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:justify-between lg:items-end border-b border-slate-200 pb-5 gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 tracking-tight normal-case">
            Customers &amp; Guest Orders
          </h1>
          <p className="text-sm text-slate-500 mt-1 tabular-nums">
            <span>{stats.totalAccounts} registered accounts</span>
            <span aria-hidden="true"> · </span>
            <span className="text-indigo-700 font-medium">{stats.recentCount} new (7d)</span>
            <span aria-hidden="true"> · </span>
            <span className="text-amber-700 font-medium">
              {stats.guestOrderCount} guest {stats.guestOrderCount === 1 ? 'order' : 'orders'}
            </span>
            <span aria-hidden="true"> · </span>
            <span className="text-emerald-700 font-medium">
              {stats.totalLtv.toLocaleString()} XAF spend
            </span>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value)}
            aria-label="Sort customer directory"
            className="bg-white border border-slate-200 rounded-xl px-3.5 py-2 text-xs font-semibold text-slate-700 outline-none focus:border-indigo-600 min-h-[42px] cursor-pointer"
          >
            <option value="newest">Newest First</option>
            <option value="ltv">Highest Spend</option>
            <option value="orders">Most Orders</option>
          </select>

          <button
            type="button"
            onClick={() => fetchCustomers(true)}
            disabled={refreshing || loading}
            className="px-3.5 py-2 rounded-xl bg-white border border-slate-200 text-slate-700 hover:bg-slate-50 text-xs font-semibold flex items-center justify-center gap-2 min-h-[42px] whitespace-nowrap cursor-pointer transition-colors disabled:opacity-50"
          >
            <RefreshCw size={14} className={refreshing ? 'animate-spin' : ''} />
            Refresh
          </button>
        </div>
      </div>

      {/* Search & Segment Filters */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-md">
          <Search
            className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none"
            size={16}
          />
          <input
            type="text"
            placeholder="Search name, phone, email, or #ticket..."
            className="w-full bg-white border border-slate-200 rounded-xl pl-10 pr-9 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 outline-none focus:border-indigo-600 focus:ring-2 focus:ring-indigo-600/15 min-h-[42px]"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
          />
          {searchTerm && (
            <button
              type="button"
              onClick={() => setSearchTerm('')}
              aria-label="Clear search"
              className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
            >
              <X size={15} />
            </button>
          )}
        </div>

        <div
          role="tablist"
          aria-label="Filter customer segments"
          className="flex items-center p-1 bg-slate-100 rounded-xl border border-slate-200/70 overflow-x-auto"
        >
          {[
            { key: 'All', label: `All (${combinedDirectory.length})` },
            { key: 'Guests', label: `Guest Orders (${stats.guestProfileCount})` },
            { key: 'New', label: `New (${stats.recentCount})` },
            { key: 'NoOrders', label: `0 Orders (${stats.zeroOrderCount})` },
            {
              key: 'WithOrders',
              label: `Ordering (${stats.totalAccounts - stats.zeroOrderCount})`,
            },
          ].map((tab) => {
            const isActive = segment === tab.key;
            return (
              <button
                key={tab.key}
                type="button"
                role="tab"
                aria-selected={isActive}
                onClick={() => setSegment(tab.key)}
                className={`px-3.5 py-2 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 min-h-[38px] transition-colors cursor-pointer tabular-nums ${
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

      {loadError && (
        <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 text-xs font-semibold text-amber-800">
            <AlertCircle size={16} className="shrink-0 text-amber-600" />
            <span>{loadError}</span>
          </div>
          <button
            type="button"
            onClick={() => fetchCustomers(true)}
            className="px-4 py-2 rounded-lg bg-amber-600 text-white text-xs font-semibold hover:bg-amber-700 cursor-pointer"
          >
            Retry
          </button>
        </div>
      )}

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
                <div className="hidden md:block h-3.5 bg-slate-100 rounded w-24" />
                <div className="hidden md:block h-3.5 bg-slate-100 rounded w-20" />
                <div className="h-8 bg-slate-100 rounded-lg w-20" />
              </div>
            ))}
          </div>
        ) : filteredCustomers.length === 0 ? (
          <div className="p-14 text-center space-y-2">
            <User size={36} className="mx-auto text-slate-300 mb-2" />
            <h2 className="text-base font-semibold text-slate-900">
              No matching customers or guest orders
            </h2>
            <p className="text-sm text-slate-500">
              Try adjusting your search term or switching segments.
            </p>
            {(searchTerm || segment !== 'All') && (
              <button
                type="button"
                onClick={() => {
                  setSearchTerm('');
                  setSegment('All');
                }}
                className="mt-3 px-4 py-2 rounded-xl bg-slate-900 text-white text-xs font-semibold hover:bg-indigo-600 transition-colors cursor-pointer"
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
                      Customer / Guest
                    </th>
                    <th className="px-4 py-3.5 font-semibold text-[11px] uppercase tracking-wider text-slate-500">
                      Contact
                    </th>
                    <th className="px-4 py-3.5 font-semibold text-[11px] uppercase tracking-wider text-slate-500">
                      Joined / Last Order
                    </th>
                    <th className="px-4 py-3.5 text-right font-semibold text-[11px] uppercase tracking-wider text-slate-500">
                      Orders
                    </th>
                    <th className="px-4 py-3.5 text-right font-semibold text-[11px] uppercase tracking-wider text-slate-500">
                      Spend
                    </th>
                    <th className="px-4 py-3.5 font-semibold text-[11px] uppercase tracking-wider text-slate-500">
                      Account
                    </th>
                    <th className="px-6 py-3.5 text-right font-semibold text-[11px] uppercase tracking-wider text-slate-500">
                      Action
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {filteredCustomers.map((customer) => {
                    const isNew =
                      !customer.isGuest && isWithinLast7Days(customer.created_at, referenceNow);
                    const isSelected = selectedId === customer.id;

                    return (
                      <tr
                        key={customer.id}
                        onClick={() => setSelectedId(customer.id)}
                        tabIndex={0}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            setSelectedId(customer.id);
                          }
                        }}
                        className={`transition-colors cursor-pointer focus-visible:outline-none focus-visible:bg-indigo-50/70 ${
                          isSelected ? 'bg-indigo-50/60' : 'hover:bg-slate-50/90'
                        }`}
                      >
                        <td className="px-6 py-3.5">
                          <div className="flex items-center gap-3 min-w-0">
                            <div
                              className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 border ${
                                customer.isGuest
                                  ? 'bg-amber-50 text-amber-700 border-amber-200'
                                  : isNew
                                    ? 'bg-indigo-50 text-indigo-700 border-indigo-200'
                                    : 'bg-slate-100 text-slate-600 border-slate-200'
                              }`}
                            >
                              {customer.isGuest ? (
                                <UserCheck size={16} />
                              ) : isNew ? (
                                <UserPlus size={16} />
                              ) : (
                                <User size={16} />
                              )}
                            </div>
                            <div className="min-w-0">
                              <div className="font-semibold text-slate-900 truncate max-w-[210px]">
                                {customer.name}
                              </div>
                              <div className="text-xs text-slate-500 truncate max-w-[210px] tabular-nums">
                                {customer.isGuest && customer.latestTicket
                                  ? `Ticket #${customer.latestTicket}`
                                  : customer.latest_address ||
                                    (isNew ? 'New account (7d)' : 'Registered account')}
                              </div>
                            </div>
                          </div>
                        </td>

                        <td className="px-4 py-3.5 whitespace-nowrap">
                          <div className="text-sm font-medium text-slate-900 tabular-nums">
                            {customer.phone || 'No phone'}
                          </div>
                          {customer.email && (
                            <div className="text-xs text-slate-500 truncate max-w-[180px]">
                              {customer.email}
                            </div>
                          )}
                        </td>

                        <td className="px-4 py-3.5 whitespace-nowrap text-xs font-medium text-slate-600 tabular-nums">
                          {formatJoinedDate(customer.created_at)}
                        </td>

                        <td className="px-4 py-3.5 text-right whitespace-nowrap font-semibold text-slate-900 tabular-nums">
                          {customer.orders}
                        </td>

                        <td className="px-4 py-3.5 text-right whitespace-nowrap font-semibold text-slate-900 tabular-nums">
                          {customer.ltv.toLocaleString()} XAF
                        </td>

                        <td className="px-4 py-3.5 whitespace-nowrap">
                          {customer.isGuest ? (
                            <div className="text-xs">
                              <span className="font-semibold text-amber-700">Guest</span>
                              {customer.latestOrderStatus && (
                                <>
                                  <span className="text-slate-300 mx-1.5" aria-hidden="true">
                                    ·
                                  </span>
                                  <span className="text-slate-500">
                                    {customer.latestOrderStatus.replace(/_/g, ' ')}
                                  </span>
                                </>
                              )}
                            </div>
                          ) : (
                            <span
                              className={`text-xs font-semibold ${
                                customer.status === 'Active'
                                  ? 'text-emerald-700'
                                  : 'text-rose-700'
                              }`}
                            >
                              {customer.status}
                            </span>
                          )}
                        </td>

                        <td className="px-6 py-3.5 text-right whitespace-nowrap">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setSelectedId(customer.id);
                            }}
                            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-800 hover:border-indigo-500 hover:text-indigo-600 transition-colors cursor-pointer"
                          >
                            Details <ChevronRight size={14} />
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
              {filteredCustomers.map((customer) => {
                const isNew =
                  !customer.isGuest && isWithinLast7Days(customer.created_at, referenceNow);
                return (
                  <button
                    key={customer.id}
                    type="button"
                    onClick={() => setSelectedId(customer.id)}
                    className="w-full text-left px-4 py-4 flex items-center justify-between gap-3 hover:bg-slate-50 active:bg-slate-100 transition-colors cursor-pointer min-h-[68px]"
                  >
                    <div className="flex items-center gap-3 min-w-0 flex-1">
                      <div
                        className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 border ${
                          customer.isGuest
                            ? 'bg-amber-50 text-amber-700 border-amber-200'
                            : isNew
                              ? 'bg-indigo-50 text-indigo-700 border-indigo-200'
                              : 'bg-slate-100 text-slate-600 border-slate-200'
                        }`}
                      >
                        {customer.isGuest ? (
                          <UserCheck size={17} />
                        ) : isNew ? (
                          <UserPlus size={17} />
                        ) : (
                          <User size={17} />
                        )}
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="font-semibold text-sm text-slate-900 truncate">
                          {customer.name}
                        </p>
                        <p className="text-xs text-slate-500 mt-0.5 truncate tabular-nums">
                          <span>{customer.isGuest ? 'Guest' : customer.status}</span>
                          <span aria-hidden="true"> · </span>
                          <span>
                            {customer.orders} {customer.orders === 1 ? 'order' : 'orders'}
                          </span>
                          <span aria-hidden="true"> · </span>
                          <span>{customer.ltv.toLocaleString()} XAF</span>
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

      {/* Customer Detail Drawer */}
      {selectedCustomer && (
        <CustomerDetailDrawer
          customer={selectedCustomer}
          isNew={
            !selectedCustomer.isGuest &&
            isWithinLast7Days(selectedCustomer.created_at, referenceNow)
          }
          onClose={() => setSelectedId(null)}
          onPrev={() => {
            if (selectedIndex > 0) setSelectedId(filteredCustomers[selectedIndex - 1].id);
          }}
          onNext={() => {
            if (selectedIndex < filteredCustomers.length - 1) {
              setSelectedId(filteredCustomers[selectedIndex + 1].id);
            }
          }}
          hasPrev={selectedIndex > 0}
          hasNext={selectedIndex >= 0 && selectedIndex < filteredCustomers.length - 1}
          positionLabel={
            selectedIndex >= 0 ? `${selectedIndex + 1} of ${filteredCustomers.length}` : ''
          }
        />
      )}
    </div>
  );
}