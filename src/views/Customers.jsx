import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import {
  Search,
  History,
  ShieldCheck,
  X,
  ShoppingBag,
  User,
  Loader2,
  Phone,
  Mail,
  RefreshCw,
  Calendar,
  AlertCircle,
  UserPlus,
  UserCheck,
  MapPin,
} from 'lucide-react';
import { io } from 'socket.io-client';
import { API_URL, BASE_URL } from '../config';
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

function normalizeOrderEntry(order, idx) {
  return {
    id: order?.id || order?._id || `ord-${idx}`,
    ticket_number:
      order?.ticket_number ||
      (order?.id ? String(order.id).slice(-6).toUpperCase() : String(idx + 1)),
    status: String(order?.status || 'PENDING').toUpperCase(),
    total_amount: Number(order?.total_amount ?? order?.total ?? 0) || 0,
    restaurant_name:
      order?.restaurant?.restaurant_name ||
      order?.restaurant?.name ||
      order?.restaurant_name ||
      'Restaurant',
    delivery_address: order?.delivery_address || order?.address || '',
    created_at: order?.created_at || order?.createdAt || null,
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
  ).filter((o) => !['CANCELLED', 'REJECTED', 'FAILED'].includes(String(o?.status || '').toUpperCase()));

  const orderCount =
    typeof raw?.orders_count === 'number'
      ? raw.orders_count
      : typeof raw?.total_orders === 'number'
        ? raw.total_orders
        : typeof raw?.orders === 'number'
          ? raw.orders
          : rawOrdersArr.length;

  const computedLtvFromHistory = rawOrdersArr.reduce(
    (sum, o) => sum + (Number(o?.total_amount ?? o?.total ?? 0) || 0),
    0
  );

  const ltv =
    Number(raw?.ltv ?? raw?.total_spent ?? raw?.totalSpent ?? computedLtvFromHistory) || 0;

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

export default function Customers() {
  const toast = useToast();
  const [searchTerm, setSearchTerm] = useState('');
  const [segment, setSegment] = useState('All'); // 'All' | 'New' | 'Guests' | 'WithOrders' | 'NoOrders'
  const [sortBy, setSortBy] = useState('newest'); // 'newest' | 'ltv' | 'orders'
  const [selectedCustomer, setSelectedCustomer] = useState(null);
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

        // Query customer endpoints + /admin/orders so both zero-order signups and
        // unauthenticated guest checkout orders are tracked in real time.
        const [custRes, usersRoleRes, usersRes, ordersRes] = await Promise.all([
          fetch(`${API_URL}/admin/customers`, { headers, cache: 'no-store' }).catch(() => null),
          fetch(`${API_URL}/admin/users?role=CUSTOMER`, { headers, cache: 'no-store' }).catch(
            () => null
          ),
          fetch(`${API_URL}/admin/users`, { headers, cache: 'no-store' }).catch(() => null),
          fetch(`${API_URL}/admin/orders`, { headers, cache: 'no-store' }).catch(() => null),
        ]);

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
            history:
              existing.history?.length > 0 ? existing.history : normalized.history,
          });
        };

        let anySuccess = false;

        if (custRes && custRes.ok) {
          anySuccess = true;
          const custJson = await custRes.json().catch(() => []);
          const custList = extractArray(custJson, ['customers', 'users', 'data', 'items']);
          custList.forEach((c) => upsertCustomer(c, false));
        }

        if (usersRoleRes && usersRoleRes.ok) {
          anySuccess = true;
          const usersJson = await usersRoleRes.json().catch(() => []);
          const usersList = extractArray(usersJson, ['users', 'customers', 'data', 'items']);
          usersList.forEach((u) => upsertCustomer(u, true));
        } else if (usersRes && usersRes.ok) {
          anySuccess = true;
          const usersJson = await usersRes.json().catch(() => []);
          const usersList = extractArray(usersJson, ['users', 'customers', 'data', 'items']);
          usersList.forEach((u) => upsertCustomer(u, true));
        }

        // Aggregate guest checkout orders from /admin/orders (grouped by phone/email/order id)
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
              rawOrder?.guest_phone ||
              rawOrder?.customer_phone ||
              rawOrder?.phone ||
              '';
            const guestEmail =
              rawOrder?.guest_email || rawOrder?.customer_email || '';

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

        if (anySuccess) {
          setCustomers(Array.from(mergedMap.values()));
          setGuestProfiles(Array.from(guestMap.values()));
          setReferenceNow(Date.now());
          setLoadError('');
          hasShownErrorRef.current = false;
        } else {
          setLoadError('Could not load customer directory from server.');
          if (!hasShownErrorRef.current || manual) {
            hasShownErrorRef.current = true;
            toast.error('Could not load customer directory.', 'Load Error');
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

  // Initial load + 15s polling + real-time Socket.IO refresh for new signups & guest orders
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

  if (loading) {
    return (
      <div className="p-20 text-center space-y-3">
        <Loader2 className="animate-spin mx-auto text-slate-400" size={32} />
        <p className="text-[10px] font-black uppercase tracking-widest text-slate-400">
          Syncing Customers &amp; Guest Orders...
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-6 animate-in fade-in duration-500 font-sans pb-24 max-w-7xl mx-auto">
      {/* HEADER & SEARCH */}
      <div className="flex flex-col lg:flex-row lg:justify-between lg:items-end border-b-2 border-slate-900 pb-6 gap-4">
        <div>
          <h2 className="text-slate-900 font-black text-xl sm:text-2xl uppercase tracking-tighter">
            Customers &amp; Guest Orders
          </h2>
          <p className="text-[10px] text-slate-500 font-bold uppercase tracking-widest mt-1">
            {stats.totalAccounts} Registered Accounts · {stats.guestOrderCount} Guest{' '}
            {stats.guestOrderCount === 1 ? 'Order' : 'Orders'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 w-full lg:w-auto">
          <div className="relative flex-1 sm:w-72">
            <Search
              className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400"
              size={14}
            />
            <input
              type="text"
              placeholder="Search name, phone, email, or #ticket..."
              className="w-full bg-white border border-slate-200 rounded-xl pl-9 pr-4 py-2 text-xs font-bold text-slate-800 outline-none focus:border-slate-900 transition-all shadow-sm min-h-[40px]"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
            />
          </div>

          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value)}
            aria-label="Sort customer directory"
            className="bg-white border border-slate-200 rounded-xl px-3 py-2 text-xs font-bold text-slate-700 outline-none focus:border-slate-900 min-h-[40px] cursor-pointer"
          >
            <option value="newest">Newest First</option>
            <option value="ltv">Highest Spend</option>
            <option value="orders">Most Orders</option>
          </select>

          <button
            type="button"
            onClick={() => fetchCustomers(true)}
            disabled={refreshing}
            aria-label="Refresh customer directory"
            className="p-2.5 bg-white border border-slate-200 rounded-xl text-slate-600 hover:text-slate-900 hover:border-slate-300 transition-colors min-h-[40px] min-w-[40px] flex items-center justify-center cursor-pointer"
          >
            <RefreshCw size={15} className={refreshing ? 'animate-spin' : ''} />
          </button>
        </div>
      </div>

      {/* SUMMARY STATS BAR */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">
            Registered Accounts
          </p>
          <p className="text-2xl font-black text-slate-900 tabular-nums mt-1">
            {stats.totalAccounts}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">
            New (Last 7 Days)
          </p>
          <p className="text-2xl font-black text-indigo-600 tabular-nums mt-1">
            {stats.recentCount}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">
            Guest Orders
          </p>
          <p className="text-2xl font-black text-amber-600 tabular-nums mt-1">
            {stats.guestOrderCount}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">
            Cumulative Spend
          </p>
          <p className="text-2xl font-black text-emerald-600 tabular-nums mt-1">
            {stats.totalLtv.toLocaleString()} XAF
          </p>
        </div>
      </div>

      {/* SEGMENT FILTERS */}
      <div className="flex items-center gap-1.5 bg-slate-100 p-1 rounded-xl w-full sm:w-max overflow-x-auto">
        {[
          { key: 'All', label: `All (${combinedDirectory.length})` },
          { key: 'Guests', label: `Guest Orders (${stats.guestProfileCount})` },
          { key: 'New', label: `New Accounts (${stats.recentCount})` },
          { key: 'NoOrders', label: `0 Orders (${stats.zeroOrderCount})` },
          { key: 'WithOrders', label: `Ordering (${stats.totalAccounts - stats.zeroOrderCount})` },
        ].map((tab) => (
          <button
            key={tab.key}
            type="button"
            onClick={() => setSegment(tab.key)}
            className={`px-3.5 py-2 rounded-lg text-[10px] font-black uppercase tracking-wider whitespace-nowrap transition-all cursor-pointer ${
              segment === tab.key
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-500 hover:text-slate-800'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {loadError && (
        <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 text-xs font-bold text-amber-800">
            <AlertCircle size={16} className="shrink-0 text-amber-600" />
            <span>{loadError}</span>
          </div>
          <button
            type="button"
            onClick={() => fetchCustomers(true)}
            className="px-4 py-2 rounded-lg bg-amber-600 text-white text-[10px] font-black uppercase tracking-wider hover:bg-amber-700 cursor-pointer"
          >
            Retry
          </button>
        </div>
      )}

      {/* CUSTOMER & GUEST LEDGER */}
      <div className="bg-white border border-slate-200 shadow-sm overflow-x-auto rounded-xl w-full">
        <table className="w-full text-left min-w-[740px]">
          <thead className="bg-slate-50 text-[10px] font-black text-slate-400 uppercase tracking-widest border-b border-slate-200">
            <tr>
              <th className="px-4 sm:px-6 py-4 whitespace-nowrap">Customer / Guest</th>
              <th className="px-4 sm:px-6 py-4 whitespace-nowrap">Date</th>
              <th className="px-4 sm:px-6 py-4 whitespace-nowrap">Spend &amp; Orders</th>
              <th className="px-4 sm:px-6 py-4 whitespace-nowrap">Account Type</th>
              <th className="px-4 sm:px-6 py-4 text-right whitespace-nowrap">Orders</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {filteredCustomers.map((customer) => {
              const isNew =
                !customer.isGuest && isWithinLast7Days(customer.created_at, referenceNow);
              return (
                <tr key={customer.id} className="hover:bg-slate-50/70 transition-colors">
                  <td className="px-4 sm:px-6 py-4">
                    <div className="flex items-center gap-3">
                      <div
                        className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 ${
                          customer.isGuest
                            ? 'bg-amber-50 text-amber-600'
                            : isNew
                              ? 'bg-indigo-50 text-indigo-600'
                              : 'bg-slate-100 text-slate-500'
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
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <p className="font-black text-slate-900 text-sm truncate">
                            {customer.name}
                          </p>
                          {isNew && (
                            <span className="text-[10px] font-extrabold uppercase text-indigo-600">
                              New
                            </span>
                          )}
                          {customer.isGuest && customer.latestTicket && (
                            <span className="text-[10px] font-extrabold uppercase text-amber-700 tabular-nums">
                              #{customer.latestTicket}
                            </span>
                          )}
                        </div>
                        <p className="text-[11px] font-medium text-slate-500 flex flex-wrap items-center gap-x-2 gap-y-0.5 mt-0.5">
                          <span className="inline-flex items-center gap-1 tabular-nums">
                            <Phone size={10} className="shrink-0" /> {customer.phone || 'No phone'}
                          </span>
                          {customer.email && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="inline-flex items-center gap-1 truncate max-w-[180px]">
                                <Mail size={10} className="shrink-0" /> {customer.email}
                              </span>
                            </>
                          )}
                          {customer.latest_address && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="inline-flex items-center gap-1 truncate max-w-[200px]">
                                <MapPin size={10} className="shrink-0" /> {customer.latest_address}
                              </span>
                            </>
                          )}
                        </p>
                      </div>
                    </div>
                  </td>

                  <td className="px-4 sm:px-6 py-4 whitespace-nowrap">
                    <span className="text-xs font-semibold text-slate-600 tabular-nums inline-flex items-center gap-1.5">
                      <Calendar size={12} className="text-slate-400" />
                      {formatJoinedDate(customer.created_at)}
                    </span>
                  </td>

                  <td className="px-4 sm:px-6 py-4 whitespace-nowrap">
                    <div className="flex items-center gap-2">
                      <span className="font-black text-slate-900 tabular-nums text-sm">
                        {customer.ltv.toLocaleString()} XAF
                      </span>
                      <span className="text-[11px] font-bold text-slate-500 tabular-nums">
                        · {customer.orders} {customer.orders === 1 ? 'order' : 'orders'}
                      </span>
                    </div>
                  </td>

                  <td className="px-4 sm:px-6 py-4 whitespace-nowrap">
                    {customer.isGuest ? (
                      <div className="flex flex-col items-start gap-0.5">
                        <span className="px-2.5 py-1 rounded-md text-[10px] font-black uppercase tracking-wider border bg-amber-50 text-amber-800 border-amber-200">
                          Guest Checkout
                        </span>
                        {customer.latestOrderStatus && (
                          <span className="text-[9px] font-bold uppercase text-slate-400">
                            Latest: {customer.latestOrderStatus.replace(/_/g, ' ')}
                          </span>
                        )}
                      </div>
                    ) : (
                      <span
                        className={`px-2.5 py-1 rounded-md text-[10px] font-black uppercase tracking-wider border ${
                          customer.status === 'Active'
                            ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                            : 'bg-rose-50 text-rose-700 border-rose-200'
                        }`}
                      >
                        {customer.status}
                      </span>
                    )}
                  </td>

                  <td className="px-4 sm:px-6 py-4 text-right space-x-1 whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() => setSelectedCustomer(customer)}
                      className="p-2 text-slate-400 hover:text-indigo-600 hover:bg-white rounded-lg transition-all border border-transparent hover:border-slate-200 cursor-pointer"
                      title="View Order History"
                    >
                      <History size={16} />
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        toast.info(
                          customer.isGuest
                            ? `Guest checkout profile (${customer.phone || 'no phone'}) has ${customer.orders} ${
                                customer.orders === 1 ? 'order' : 'orders'
                              }.`
                            : `${customer.name} account is ${customer.status} (Joined ${formatJoinedDate(
                                customer.created_at
                              )}).`,
                          customer.isGuest ? 'Guest Profile' : 'Customer Account'
                        )
                      }
                      className={`p-2 rounded-lg transition-all border border-transparent cursor-pointer ${
                        customer.isGuest
                          ? 'text-amber-600 hover:bg-amber-50'
                          : customer.status === 'Active'
                            ? 'text-emerald-600 hover:bg-emerald-50'
                            : 'text-rose-500 hover:bg-rose-50'
                      }`}
                      title="Profile Summary"
                    >
                      <ShieldCheck size={16} />
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>

        {filteredCustomers.length === 0 && (
          <div className="p-12 text-center space-y-2">
            <p className="text-slate-500 text-xs font-black uppercase tracking-widest">
              No matching customers or guest orders found
            </p>
            {(searchTerm || segment !== 'All') && (
              <button
                type="button"
                onClick={() => {
                  setSearchTerm('');
                  setSegment('All');
                }}
                className="text-xs font-bold text-indigo-600 hover:underline cursor-pointer"
              >
                Reset search &amp; filters
              </button>
            )}
          </div>
        )}
      </div>

      {/* ORDER HISTORY MODAL */}
      {selectedCustomer &&
        (() => {
          const history = Array.isArray(selectedCustomer.history) ? selectedCustomer.history : [];
          return (
            <div className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-900/40 backdrop-blur-[2px] p-4">
              <div className="bg-white w-full max-w-md border border-slate-200 shadow-2xl p-6 sm:p-8 animate-in zoom-in-95 relative rounded-2xl">
                <button
                  type="button"
                  onClick={() => setSelectedCustomer(null)}
                  className="absolute top-5 right-5 text-slate-400 hover:text-slate-900 transition-colors cursor-pointer"
                >
                  <X size={20} />
                </button>

                <div className="mb-6">
                  <div className="flex items-center gap-2">
                    <h3 className="text-xl font-black text-slate-900 tracking-tight">
                      {selectedCustomer.name}
                    </h3>
                    {selectedCustomer.isGuest && (
                      <span className="px-2 py-0.5 rounded bg-amber-100 text-amber-800 text-[10px] font-black uppercase">
                        Guest
                      </span>
                    )}
                  </div>
                  <p className="text-[11px] font-bold text-slate-400 uppercase tracking-widest mt-1">
                    {selectedCustomer.isGuest ? 'Last order' : 'Joined'}{' '}
                    {formatJoinedDate(selectedCustomer.created_at)} · Order Audit
                  </p>
                </div>

                <div className="space-y-3 max-h-[320px] overflow-y-auto pr-1">
                  {history.length === 0 ? (
                    <p className="text-xs font-bold text-slate-400 text-center py-6 uppercase">
                      No orders placed yet
                    </p>
                  ) : (
                    history.map((order, idx) => (
                      <div
                        key={order?.id ?? idx}
                        className="flex justify-between items-center p-4 bg-slate-50 border border-slate-100 rounded-xl gap-3"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <div className="p-2 bg-white text-indigo-600 rounded-lg shadow-sm shrink-0">
                            <ShoppingBag size={16} />
                          </div>
                          <div className="min-w-0">
                            <p className="font-black text-slate-900 text-xs tabular-nums">
                              #{String(order?.ticket_number ?? order?.id ?? idx).slice(-6)} ·{' '}
                              {order?.restaurant_name || 'Vendor'}
                            </p>
                            <p className="text-[10px] font-bold text-slate-400 uppercase truncate">
                              {order?.created_at ? formatJoinedDate(order.created_at) : 'N/A'}
                              {order?.delivery_address ? ` · ${order.delivery_address}` : ''}
                            </p>
                          </div>
                        </div>
                        <div className="text-right shrink-0">
                          <p className="font-black text-slate-900 text-xs tabular-nums">
                            {`${Number(order?.total_amount || 0).toLocaleString()} XAF`}
                          </p>
                          <p
                            className={`text-[9px] font-black uppercase ${
                              order?.status === 'DELIVERED' || order?.status === 'PAID'
                                ? 'text-emerald-600'
                                : order?.status === 'CANCELLED'
                                  ? 'text-rose-600'
                                  : 'text-amber-600'
                            }`}
                          >
                            {String(order?.status || 'UNKNOWN').replace(/_/g, ' ')}
                          </p>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>
          );
        })()}
    </div>
  );
}