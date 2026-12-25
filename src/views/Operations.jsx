import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import {
  Package,
  Bike,
  MapPin,
  Timer,
  RefreshCw,
  Radar,
  AlertOctagon,
  UserX,
  UserCheck,
  ChefHat,
  Send,
  XCircle,
  Loader2,
  Phone,
  Search,
  User,
  ClipboardList,
} from 'lucide-react';
import { io } from 'socket.io-client';
import { useToast } from '../context/ToastContext';
import { API_URL, BASE_URL, notifySessionExpired, getFriendlyErrorMessage } from '../config';

const PRE_DISPATCH_STATUSES = ['PENDING', 'CONFIRMED', 'PREPARING'];
const TRANSIT_STATUSES = ['ACCEPTED', 'RIDER_ASSIGNED', 'PICKED_UP', 'ON_THE_WAY'];
const EXCLUDED_ORDER_STATUSES = ['CANCELLED', 'REJECTED', 'FAILED'];

function extractOrdersArray(payload) {
  if (Array.isArray(payload)) return payload;
  if (!payload || typeof payload !== 'object') return [];
  for (const key of ['orders', 'data', 'items']) {
    if (Array.isArray(payload[key])) return payload[key];
  }
  return [];
}

function isGuestOrder(order) {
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

function getOrderRecipient(order) {
  const guest = isGuestOrder(order);
  const name =
    order?.guest_name ||
    order?.customer_name ||
    order?.customer?.user?.full_name ||
    order?.customer?.full_name ||
    order?.customer?.name ||
    order?.user?.full_name ||
    (guest ? 'Guest Customer' : 'Customer');
  const phone =
    order?.guest_phone ||
    order?.customer_phone ||
    order?.customer?.user?.phone ||
    order?.customer?.phone ||
    order?.user?.phone ||
    '';
  return { isGuest: guest, name, phone };
}

function getStatusBadgeClass(status) {
  const s = String(status || '').toUpperCase();
  if (s === 'DELIVERED') return 'bg-emerald-50 text-emerald-700 border-emerald-200';
  if (s === 'CANCELLED') return 'bg-rose-50 text-rose-700 border-rose-200';
  if (s === 'READY_FOR_PICKUP') return 'bg-indigo-50 text-indigo-700 border-indigo-200';
  if (TRANSIT_STATUSES.includes(s)) return 'bg-blue-50 text-blue-700 border-blue-200';
  return 'bg-amber-50 text-amber-800 border-amber-200';
}

export default function Operations({ locations = [] }) {
  const toast = useToast();
  const [allOrders, setAllOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [updatingOrderId, setUpdatingOrderId] = useState(null);
  const [cancelTargetOrder, setCancelTargetOrder] = useState(null);
  const [viewMode, setViewMode] = useState('queue'); // 'queue' | 'tracker'
  const [trackerFilter, setTrackerFilter] = useState('GUESTS'); // 'ALL' | 'GUESTS' | 'ACTIVE' | 'DELIVERED'
  const [searchTerm, setSearchTerm] = useState('');
  const [nowMs, setNowMs] = useState(() => Date.now());
  const hasShownErrorRef = useRef(false);

  const fetchOperationsData = useCallback(
    async (manual = false) => {
      if (manual) setRefreshing(true);
      try {
        const token = localStorage.getItem('token');
        const ordersRes = await fetch(`${API_URL}/admin/orders`, {
          headers: { Authorization: `Bearer ${token}` },
          cache: 'no-store',
        });

        if (ordersRes.status === 401) {
          notifySessionExpired();
          return;
        }
        if (ordersRes.ok) {
          const ordersData = await ordersRes.json();
          const list = extractOrdersArray(ordersData).filter(
            (o) => !EXCLUDED_ORDER_STATUSES.includes(String(o?.status || '').toUpperCase())
          );
          setAllOrders(list);
          setNowMs(Date.now());
          hasShownErrorRef.current = false;
        } else if (!hasShownErrorRef.current) {
          hasShownErrorRef.current = true;
          const errBody = await ordersRes.json().catch(() => ({}));
          const msg = getFriendlyErrorMessage(
            errBody?.message || errBody?.error,
            'Could not load live operations queue.',
            ordersRes.status
          );
          toast.error(`HTTP ${ordersRes.status}: ${msg}`, 'Sync Failed');
        }
      } catch (error) {
        console.error('Sync Error:', error);
        if (!hasShownErrorRef.current) {
          hasShownErrorRef.current = true;
          toast.error('Network error syncing live operations.', 'Connection Error');
        }
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [toast]
  );

  // 1. SYNC DATA (Real-time Socket.IO + 5s polling fallback)
  useEffect(() => {
    fetchOperationsData(false);
    const interval = setInterval(() => fetchOperationsData(false), 5000);

    const token = localStorage.getItem('token');
    const socket = io(BASE_URL, {
      auth: token ? { token } : undefined,
      reconnection: true,
      reconnectionAttempts: Infinity,
      reconnectionDelay: 2000,
      transports: ['websocket', 'polling'],
    });

    const joinZones = () => {
      (locations || []).forEach((z) => {
        if (z?.id) socket.emit('join_zone_room', String(z.id));
        if (z?.name) socket.emit('join_zone_room', String(z.name));
      });
    };

    socket.on('connect', joinZones);
    if (socket.connected) joinZones();

    const refresh = () => fetchOperationsData(false);
    socket.on('order_broadcast', refresh);
    socket.on('order_broadcast_global', refresh);
    socket.on('broadcast_removed', refresh);
    socket.on('handshake_complete', refresh);
    socket.on('order_revoked', refresh);
    socket.on('new_order', refresh);

    return () => {
      clearInterval(interval);
      socket.off('connect', joinZones);
      socket.off('order_broadcast', refresh);
      socket.off('order_broadcast_global', refresh);
      socket.off('broadcast_removed', refresh);
      socket.off('handshake_complete', refresh);
      socket.off('order_revoked', refresh);
      socket.off('new_order', refresh);
      socket.disconnect();
    };
  }, [fetchOperationsData, locations]);

  // 2. ADMIN STATUS OVERRIDE FOR STUCK PENDING/PREPARING ORDERS
  const handleAdminOrderStatus = async (order, nextStatus) => {
    setUpdatingOrderId(order.id);
    const prevOrders = [...allOrders];
    setAllOrders((prev) =>
      nextStatus === 'CANCELLED'
        ? prev.filter((o) => o.id !== order.id)
        : prev.map((o) => (o.id === order.id ? { ...o, status: nextStatus } : o))
    );

    try {
      const token = localStorage.getItem('token');
      const res = await fetch(`${API_URL}/orders/${order.id}/status`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ status: nextStatus }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setAllOrders(prevOrders);
        toast.error(data.error || data.message || 'Could not update order status.', 'Action Failed');
        return;
      }

      if (nextStatus === 'CONFIRMED') {
        toast.success(
          `Order #${order.ticket_number} confirmed! Customer has been notified.`,
          'Order Confirmed'
        );
      } else if (nextStatus === 'READY_FOR_PICKUP') {
        toast.success(
          `Order #${order.ticket_number} is now Ready for Pickup and visible to riders in that restaurant's zone.`,
          'Broadcasted to Fleet'
        );
      } else {
        toast.info(
          `Order #${order.ticket_number} cancelled and cleared from active queues.`,
          'Order Cancelled'
        );
      }
      await fetchOperationsData(false);
    } catch {
      setAllOrders(prevOrders);
      toast.error('Network error updating order status.', 'Connection Error');
    } finally {
      setUpdatingOrderId(null);
    }
  };

  // 3. THE SLA FAIL-SAFE (Admin Override)
  const handleForceUnassign = async (orderId, riderName) => {
    const prevOrders = [...allOrders];
    setAllOrders((prev) =>
      prev.map((o) => (o.id === orderId ? { ...o, status: 'READY_FOR_PICKUP', rider: null } : o))
    );

    try {
      const token = localStorage.getItem('token');
      const res = await fetch(`${API_URL}/orders/${orderId}/override`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setAllOrders(prevOrders);
        toast.error(data.message || 'Failed to override rider assignment.', 'Override Failed');
        return;
      }
      toast.warning(
        `Order stripped from ${riderName}. Broadcasted back to zone channels.`,
        'Rider Reassigned'
      );
      fetchOperationsData(false);
    } catch {
      setAllOrders(prevOrders);
      toast.error('Network error overriding rider assignment.', 'Connection Error');
    }
  };

  // 4. UTILITIES
  const formatWaitTime = (dateStr) => {
    if (!dateStr) return '0m';
    const mins = Math.max(0, Math.floor((nowMs - new Date(dateStr).getTime()) / 60000));
    if (mins < 60) return `${mins}m`;
    const hrs = Math.floor(mins / 60);
    if (hrs < 24) return `${hrs}h ${mins % 60}m`;
    return `${Math.floor(hrs / 24)}d ${hrs % 24}h`;
  };

  const activeOrders = useMemo(
    () =>
      allOrders.filter((o) =>
        [...PRE_DISPATCH_STATUSES, 'READY_FOR_PICKUP', ...TRANSIT_STATUSES].includes(o.status)
      ),
    [allOrders]
  );

  const preDispatchOrders = useMemo(
    () => activeOrders.filter((o) => PRE_DISPATCH_STATUSES.includes(o.status)),
    [activeOrders]
  );
  const broadcastingOrders = useMemo(
    () => activeOrders.filter((o) => o.status === 'READY_FOR_PICKUP'),
    [activeOrders]
  );
  const claimedOrders = useMemo(
    () => activeOrders.filter((o) => TRANSIT_STATUSES.includes(o.status)),
    [activeOrders]
  );

  const guestOrdersCount = useMemo(
    () => allOrders.filter((o) => isGuestOrder(o)).length,
    [allOrders]
  );

  const trackedOrders = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return [...allOrders]
      .filter((o) => {
        const guest = isGuestOrder(o);
        if (trackerFilter === 'GUESTS' && !guest) return false;
        if (
          trackerFilter === 'ACTIVE' &&
          ![...PRE_DISPATCH_STATUSES, 'READY_FOR_PICKUP', ...TRANSIT_STATUSES].includes(o.status)
        ) {
          return false;
        }
        if (trackerFilter === 'DELIVERED' && o.status !== 'DELIVERED') return false;

        if (!q) return true;
        const recipient = getOrderRecipient(o);
        return (
          String(o.ticket_number || '').toLowerCase().includes(q) ||
          String(o.id || '').toLowerCase().includes(q) ||
          recipient.name.toLowerCase().includes(q) ||
          recipient.phone.toLowerCase().includes(q) ||
          String(o.restaurant?.restaurant_name || o.restaurant_name || '')
            .toLowerCase()
            .includes(q) ||
          String(o.delivery_address || '').toLowerCase().includes(q)
        );
      })
      .sort((a, b) => new Date(b.created_at || 0) - new Date(a.created_at || 0));
  }, [allOrders, trackerFilter, searchTerm]);

  return (
    <div className="space-y-5 font-sans text-slate-800 max-w-7xl mx-auto pb-20">
      {/* TOP BAR: SWITCH BETWEEN LIVE QUEUE & GUEST/ALL ORDER TRACKER */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white border border-slate-200 rounded-2xl p-3 sm:p-4 shadow-sm">
        <div className="flex items-center gap-1.5 bg-slate-100 p-1 rounded-xl w-full sm:w-max">
          <button
            type="button"
            onClick={() => setViewMode('queue')}
            className={`flex-1 sm:flex-none px-4 py-2 rounded-lg text-[10px] font-black uppercase tracking-wider flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
              viewMode === 'queue'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-500 hover:text-slate-800'
            }`}
          >
            <Radar size={13} /> Live Dispatch ({activeOrders.length})
          </button>
          <button
            type="button"
            onClick={() => setViewMode('tracker')}
            className={`flex-1 sm:flex-none px-4 py-2 rounded-lg text-[10px] font-black uppercase tracking-wider flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
              viewMode === 'tracker'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-500 hover:text-slate-800'
            }`}
          >
            <ClipboardList size={13} /> Guest &amp; Order Tracker ({guestOrdersCount} Guests)
          </button>
        </div>

        <button
          type="button"
          onClick={() => fetchOperationsData(true)}
          disabled={refreshing || loading}
          aria-label="Refresh operations"
          className="px-3.5 py-2 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-xl text-[10px] font-black uppercase tracking-wider text-slate-600 flex items-center justify-center gap-1.5 min-h-[38px] cursor-pointer"
        >
          <RefreshCw size={13} className={refreshing || loading ? 'animate-spin' : ''} /> Sync Orders
        </button>
      </div>

      {viewMode === 'queue' ? (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5 min-h-[calc(100vh-220px)] lg:h-[calc(100vh-210px)]">
          {/* ===================================================
              COL 1: KITCHEN QUEUE (Pending / Preparing — NOT YET ON RIDER RADAR)
          =================================================== */}
          <div className="flex flex-col bg-white border border-slate-200 rounded-2xl shadow-xl overflow-hidden min-h-[340px]">
            <div className="p-4 sm:p-5 border-b border-amber-100 bg-amber-50/70 flex justify-between items-center">
              <div>
                <h2 className="text-base sm:text-lg font-black text-amber-950 tracking-tight flex items-center gap-2">
                  <ChefHat className="text-amber-600" size={19} /> Kitchen Queue (
                  {preDispatchOrders.length})
                </h2>
                <p className="text-[10px] text-amber-700 font-bold uppercase tracking-widest mt-1">
                  Hidden from riders until Ready for Pickup
                </p>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-4 space-y-3.5 custom-scrollbar bg-slate-50/50">
              {preDispatchOrders.length === 0 && !loading && (
                <div className="flex flex-col items-center justify-center h-48 text-amber-300 opacity-75">
                  <ChefHat size={48} className="mb-3" />
                  <p className="font-black uppercase tracking-widest text-xs text-slate-400">
                    No Pending Kitchen Orders
                  </p>
                </div>
              )}

              {preDispatchOrders.map((order) => {
                const recipient = getOrderRecipient(order);
                const paymentStatus = String(order.payment_status || 'PENDING').toUpperCase();
                const isPaid = paymentStatus === 'IN_ESCROW' || paymentStatus === 'SETTLED';
                const isPaymentFailed = paymentStatus === 'FAILED';
                return (
                  <div
                    key={order.id}
                    className={`p-4 rounded-2xl border bg-white shadow-sm space-y-3 ${isPaymentFailed ? 'border-rose-200' : 'border-amber-200'}`}
                  >
                    <div className="flex justify-between items-start gap-2">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="bg-amber-100 text-amber-800 px-2.5 py-1 rounded-lg text-[10px] font-black uppercase">
                          {order.status.replace(/_/g, ' ')}
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded text-[9px] font-black uppercase border ${
                            isPaid
                              ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                              : isPaymentFailed
                                ? 'bg-rose-50 text-rose-700 border-rose-200'
                                : 'bg-slate-50 text-slate-600 border-slate-200'
                          }`}
                        >
                          {paymentStatus === 'IN_ESCROW' ? 'Paid' : paymentStatus}
                        </span>
                        {recipient.isGuest && (
                          <span className="bg-slate-900 text-white px-2 py-0.5 rounded text-[9px] font-black uppercase tracking-wider">
                            Guest
                          </span>
                        )}
                        <span className="text-sm font-black text-slate-500 tabular-nums">
                          #{order.ticket_number}
                        </span>
                      </div>
                      <div className="flex items-center gap-1 text-amber-700 font-bold text-xs bg-amber-50 px-2 py-1 rounded shrink-0 tabular-nums">
                        <Timer size={13} /> {formatWaitTime(order.created_at)}
                      </div>
                    </div>

                    <div>
                      <h3 className="font-black text-slate-900 text-sm uppercase truncate">
                        {order.restaurant?.restaurant_name || order.restaurant_name || 'Vendor'}
                      </h3>
                      <p className="text-xs text-slate-700 font-bold flex items-center gap-1.5 mt-1 truncate">
                        <User size={12} className="text-slate-400 shrink-0" /> {recipient.name}
                        {recipient.phone && (
                          <span className="text-slate-500 font-semibold tabular-nums">
                            · {recipient.phone}
                          </span>
                        )}
                      </p>
                      <p className="text-xs text-slate-500 font-semibold flex items-center gap-1 mt-1 truncate">
                        <MapPin size={12} className="text-amber-500 shrink-0" />{' '}
                        {order.delivery_address || 'Pickup'}
                      </p>
                    </div>

                    <div className="pt-2 border-t border-slate-100 flex gap-2">
                      {isPaid ? (
                        <button
                          type="button"
                          disabled={updatingOrderId === order.id}
                          onClick={() => handleAdminOrderStatus(order, 'READY_FOR_PICKUP')}
                          className="flex-1 py-2 px-3 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-[10px] font-black uppercase tracking-wider flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                        >
                          {updatingOrderId === order.id ? (
                            <Loader2 size={12} className="animate-spin" />
                          ) : (
                            <Send size={12} />
                          )}
                          Broadcast to Riders
                        </button>
                      ) : (
                        <div className="flex-1 py-2 px-3 rounded-xl bg-slate-100 text-slate-500 text-[10px] font-bold flex items-center justify-center">
                          {isPaymentFailed ? 'Payment failed' : 'Awaiting payment'}
                        </div>
                      )}
                      <button
                        type="button"
                        disabled={updatingOrderId === order.id}
                        onClick={() => setCancelTargetOrder(order)}
                        title="Cancel stale order"
                        className="py-2 px-3 rounded-xl border border-rose-200 text-rose-600 hover:bg-rose-50 text-[10px] font-black uppercase tracking-wider flex items-center justify-center gap-1 cursor-pointer disabled:opacity-50"
                      >
                        <XCircle size={13} /> Cancel
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* ===================================================
              COL 2: BROADCASTING (Ready for Pickup — Unclaimed)
          =================================================== */}
          <div className="flex flex-col bg-white border border-slate-200 rounded-2xl shadow-xl overflow-hidden min-h-[340px]">
            <div className="p-4 sm:p-5 border-b border-indigo-100 bg-indigo-50/50 flex justify-between items-center">
              <div>
                <h2 className="text-base sm:text-lg font-black text-indigo-900 tracking-tight flex items-center gap-2">
                  <Radar className="text-indigo-600 animate-pulse" size={19} /> Active Broadcasts (
                  {broadcastingOrders.length})
                </h2>
                <p className="text-[10px] text-indigo-500 font-bold uppercase tracking-widest mt-1">
                  Visible to online riders in matching zone
                </p>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-4 space-y-3.5 custom-scrollbar bg-slate-50/50">
              {broadcastingOrders.length === 0 && !loading && (
                <div className="flex flex-col items-center justify-center h-48 text-indigo-300 opacity-60">
                  <Package size={48} className="mb-3" />
                  <p className="font-black uppercase tracking-widest text-xs">
                    No Active Broadcasts
                  </p>
                </div>
              )}

              {broadcastingOrders.map((order) => {
                const recipient = getOrderRecipient(order);
                return (
                  <div
                    key={order.id}
                    className="p-4 rounded-2xl border-2 border-indigo-200 bg-white shadow-sm flex flex-col gap-3"
                  >
                    <div className="flex justify-between items-start gap-2">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="bg-indigo-100 text-indigo-700 px-2.5 py-1 rounded-lg text-[10px] font-black uppercase flex items-center gap-1">
                          <Radar size={12} className="animate-pulse" /> Broadcasting
                        </span>
                        {recipient.isGuest && (
                          <span className="bg-slate-900 text-white px-2 py-0.5 rounded text-[9px] font-black uppercase tracking-wider">
                            Guest
                          </span>
                        )}
                        <span className="text-sm font-black text-slate-400 tabular-nums">
                          #{order.ticket_number}
                        </span>
                      </div>
                      <div className="flex items-center gap-1 text-rose-600 font-bold text-xs bg-rose-50 px-2 py-1 rounded shrink-0 tabular-nums">
                        <Timer size={13} /> {formatWaitTime(order.created_at)}
                      </div>
                    </div>

                    <div>
                      <h3 className="font-black text-slate-800 text-sm uppercase">
                        {order.restaurant?.restaurant_name || order.restaurant_name || 'Restaurant'}
                      </h3>
                      <p className="text-xs text-slate-700 font-bold flex items-center gap-1.5 mt-1 truncate">
                        <User size={12} className="text-slate-400 shrink-0" /> {recipient.name}
                        {recipient.phone && (
                          <span className="text-slate-500 font-semibold tabular-nums">
                            · {recipient.phone}
                          </span>
                        )}
                      </p>
                      <div className="flex items-center gap-1 text-xs text-slate-500 mt-1 font-bold">
                        <MapPin size={13} className="text-indigo-400 shrink-0" />{' '}
                        {order.delivery_address || 'Pickup'}
                      </div>
                    </div>

                    <div className="pt-2 border-t border-slate-100 flex justify-end">
                      <button
                        type="button"
                        disabled={updatingOrderId === order.id}
                        onClick={() => setCancelTargetOrder(order)}
                        className="py-1.5 px-3 rounded-lg border border-slate-200 text-slate-500 hover:text-rose-600 hover:border-rose-200 text-[10px] font-black uppercase tracking-wider flex items-center gap-1 cursor-pointer"
                      >
                        <XCircle size={12} /> Cancel Broadcast
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* ===================================================
              COL 3: THE LIVE FLEET (Claimed / In Transit / SLA Monitor)
          =================================================== */}
          <div className="flex flex-col bg-white border border-slate-200 rounded-2xl shadow-xl overflow-hidden min-h-[340px]">
            <div className="p-4 sm:p-5 border-b border-slate-100 bg-slate-50 flex justify-between items-center">
              <div>
                <h2 className="text-base sm:text-lg font-black text-slate-800 tracking-tight flex items-center gap-2">
                  <Bike className="text-emerald-500" size={19} /> Live Fleet Transit (
                  {claimedOrders.length})
                </h2>
                <p className="text-[10px] text-slate-500 font-bold uppercase tracking-widest mt-1">
                  Claimed &amp; in-progress deliveries
                </p>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-4 space-y-3.5 custom-scrollbar bg-slate-50/30">
              {claimedOrders.length === 0 && (
                <div className="h-48 flex flex-col items-center justify-center text-slate-300 opacity-60">
                  <UserCheck size={48} className="mb-3 text-slate-200" />
                  <p className="font-black uppercase tracking-widest text-xs">
                    No Active Missions
                  </p>
                </div>
              )}

              {claimedOrders.map((order) => {
                const recipient = getOrderRecipient(order);
                const riderName = order.rider?.user?.full_name || 'Unknown Rider';
                const minsSinceAccept = order.accepted_at
                  ? Math.max(0, Math.floor((nowMs - new Date(order.accepted_at).getTime()) / 60000))
                  : 0;
                const isSLABreached = order.status === 'ACCEPTED' && minsSinceAccept >= 10;

                return (
                  <div
                    key={order.id}
                    className={`p-4 rounded-2xl border-2 shadow-sm flex flex-col gap-3 ${
                      isSLABreached ? 'border-rose-300 bg-rose-50' : 'border-emerald-200 bg-white'
                    }`}
                  >
                    <div className="flex justify-between items-start gap-2">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span
                          className={`px-2.5 py-1 rounded-lg text-[10px] font-black uppercase flex items-center gap-1 ${
                            isSLABreached
                              ? 'bg-rose-500 text-white'
                              : 'bg-emerald-100 text-emerald-700'
                          }`}
                        >
                          {isSLABreached ? <AlertOctagon size={12} /> : <UserCheck size={12} />}
                          {isSLABreached ? 'SLA BREACHED' : order.status.replace(/_/g, ' ')}
                        </span>
                        {recipient.isGuest && (
                          <span className="bg-slate-900 text-white px-2 py-0.5 rounded text-[9px] font-black uppercase tracking-wider">
                            Guest
                          </span>
                        )}
                        <span className="text-sm font-black text-slate-400 tabular-nums">
                          #{order.ticket_number}
                        </span>
                      </div>

                      <div
                        className={`flex items-center gap-1 font-bold text-xs px-2 py-1 rounded shrink-0 tabular-nums ${
                          isSLABreached ? 'text-white bg-rose-600' : 'text-slate-600 bg-slate-100'
                        }`}
                      >
                        <Timer size={13} /> {minsSinceAccept}m
                      </div>
                    </div>

                    <div>
                      <h3 className="font-black text-slate-800 text-sm uppercase">
                        Agent: {riderName}
                      </h3>
                      {order.rider?.user?.phone && (
                        <p className="text-[11px] text-slate-500 font-semibold flex items-center gap-1 mt-0.5 tabular-nums">
                          <Phone size={11} className="shrink-0" /> {order.rider.user.phone}
                        </p>
                      )}
                      <p className="text-xs text-slate-700 font-bold flex items-center gap-1.5 mt-1.5 truncate">
                        <User size={12} className="text-slate-400 shrink-0" /> {recipient.name}
                        {recipient.phone && (
                          <span className="text-slate-500 font-semibold tabular-nums">
                            · {recipient.phone}
                          </span>
                        )}
                      </p>
                      <p className="text-xs text-slate-500 font-bold mt-1">
                        {order.restaurant?.restaurant_name || order.restaurant_name} →{' '}
                        {order.delivery_address}
                      </p>
                    </div>

                    <div className="pt-3 border-t border-slate-100 flex justify-end">
                      <button
                        type="button"
                        onClick={() => handleForceUnassign(order.id, riderName)}
                        className={`flex items-center gap-1.5 px-3 py-2 rounded-lg text-[10px] font-black uppercase tracking-widest transition-all cursor-pointer ${
                          isSLABreached
                            ? 'bg-rose-600 text-white hover:bg-rose-700 shadow-md shadow-rose-200'
                            : 'bg-white border border-slate-200 text-slate-500 hover:text-rose-600 hover:border-rose-200'
                        }`}
                      >
                        <UserX size={13} /> Force Unassign
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      ) : (
        /* ===================================================
           GUEST & ALL ORDERS TRACKER VIEW
        =================================================== */
        <div className="space-y-4">
          <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-1.5 bg-slate-100 p-1 rounded-xl w-full md:w-max">
              {[
                { key: 'GUESTS', label: `Guest Orders (${guestOrdersCount})` },
                { key: 'ALL', label: `All Orders (${allOrders.length})` },
                { key: 'ACTIVE', label: `In Flight (${activeOrders.length})` },
                {
                  key: 'DELIVERED',
                  label: `Delivered (${allOrders.filter((o) => o.status === 'DELIVERED').length})`,
                },
              ].map((tab) => (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => setTrackerFilter(tab.key)}
                  className={`px-3.5 py-2 rounded-lg text-[10px] font-black uppercase tracking-wider transition-all cursor-pointer ${
                    trackerFilter === tab.key
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-500 hover:text-slate-800'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <div className="relative w-full md:w-80">
              <Search
                size={14}
                className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400"
              />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Track #ticket, guest phone, name, or vendor..."
                className="w-full bg-slate-50 border border-slate-200 rounded-xl pl-9 pr-4 py-2 text-xs font-bold text-slate-800 outline-none focus:border-slate-900 min-h-[40px]"
              />
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-2xl shadow-sm overflow-x-auto">
            <table className="w-full text-left min-w-[780px]">
              <thead className="bg-slate-50 text-[10px] font-black text-slate-400 uppercase tracking-widest border-b border-slate-200">
                <tr>
                  <th className="px-5 py-3.5 whitespace-nowrap">Ticket &amp; Time</th>
                  <th className="px-5 py-3.5 whitespace-nowrap">Customer / Guest</th>
                  <th className="px-5 py-3.5 whitespace-nowrap">Vendor &amp; Address</th>
                  <th className="px-5 py-3.5 whitespace-nowrap">Rider</th>
                  <th className="px-5 py-3.5 whitespace-nowrap">Amount</th>
                  <th className="px-5 py-3.5 text-right whitespace-nowrap">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {trackedOrders.map((order) => {
                  const recipient = getOrderRecipient(order);
                  const riderName = order.rider?.user?.full_name || '';
                  return (
                    <tr key={order.id} className="hover:bg-slate-50/70 transition-colors">
                      <td className="px-5 py-4 whitespace-nowrap">
                        <p className="font-black text-slate-900 text-xs tabular-nums">
                          #{order.ticket_number || String(order.id).slice(-6).toUpperCase()}
                        </p>
                        <p className="text-[10px] font-semibold text-slate-400 tabular-nums mt-0.5">
                          {order.created_at
                            ? new Date(order.created_at).toLocaleString([], {
                                month: 'short',
                                day: 'numeric',
                                hour: '2-digit',
                                minute: '2-digit',
                              })
                            : 'N/A'}
                        </p>
                      </td>

                      <td className="px-5 py-4">
                        <div className="flex items-center gap-2">
                          <span className="font-bold text-slate-900 text-xs">{recipient.name}</span>
                          {recipient.isGuest && (
                            <span className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 text-[9px] font-black uppercase">
                              Guest
                            </span>
                          )}
                        </div>
                        <p className="text-[11px] text-slate-500 tabular-nums mt-0.5">
                          {recipient.phone || 'No phone provided'}
                        </p>
                      </td>

                      <td className="px-5 py-4 max-w-[260px]">
                        <p className="font-bold text-slate-800 text-xs truncate">
                          {order.restaurant?.restaurant_name ||
                            order.restaurant_name ||
                            'Restaurant'}
                        </p>
                        <p className="text-[11px] text-slate-500 truncate mt-0.5">
                          {order.delivery_address || 'Pickup'}
                        </p>
                      </td>

                      <td className="px-5 py-4 whitespace-nowrap">
                        <p className="text-xs font-semibold text-slate-700">
                          {riderName || <span className="text-slate-400">Unassigned</span>}
                        </p>
                      </td>

                      <td className="px-5 py-4 whitespace-nowrap">
                        <span className="font-black text-slate-900 text-xs tabular-nums">
                          {(Number(order.total_amount) || 0).toLocaleString()} XAF
                        </span>
                      </td>

                      <td className="px-5 py-4 text-right whitespace-nowrap">
                        <div className="flex flex-col items-end gap-1">
                          <span
                            className={`inline-block px-2.5 py-1 rounded-md text-[10px] font-black uppercase tracking-wider border ${getStatusBadgeClass(
                              order.status
                            )}`}
                          >
                            {String(order.status || 'PENDING').replace(/_/g, ' ')}
                          </span>
                          <span className="text-[10px] font-semibold text-slate-400">
                            {String(order.payment_status || 'PENDING').replace(/_/g, ' ')}
                          </span>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>

            {trackedOrders.length === 0 && (
              <div className="p-12 text-center space-y-2">
                <p className="text-slate-500 text-xs font-black uppercase tracking-widest">
                  No orders match this filter
                </p>
                {searchTerm && (
                  <button
                    type="button"
                    onClick={() => setSearchTerm('')}
                    className="text-xs font-bold text-indigo-600 hover:underline cursor-pointer"
                  >
                    Clear search
                  </button>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* CANCEL ORDER CONFIRMATION MODAL */}
      {cancelTargetOrder && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm">
          <div className="bg-white w-full max-w-sm rounded-3xl p-6 shadow-2xl border border-slate-100 space-y-5">
            <div>
              <h3 className="text-lg font-black text-slate-900 uppercase">
                Cancel Order #{cancelTargetOrder.ticket_number}?
              </h3>
              <p className="text-xs text-slate-500 mt-1">
                This marks the order from{' '}
                <span className="font-bold text-slate-800">
                  {cancelTargetOrder.restaurant?.restaurant_name || 'this vendor'}
                </span>{' '}
                as cancelled and removes it from dispatch queues.
              </p>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => setCancelTargetOrder(null)}
                className="py-3 rounded-xl bg-slate-100 text-slate-700 text-xs font-black uppercase cursor-pointer"
              >
                Keep Order
              </button>
              <button
                type="button"
                onClick={() => {
                  const target = cancelTargetOrder;
                  setCancelTargetOrder(null);
                  handleAdminOrderStatus(target, 'CANCELLED');
                }}
                className="py-3 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-black uppercase cursor-pointer"
              >
                Cancel Order
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}