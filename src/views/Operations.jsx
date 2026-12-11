import React, { useState, useEffect, useCallback, useRef } from 'react';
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
} from 'lucide-react';
import { io } from 'socket.io-client';
import { useToast } from '../context/ToastContext';
import { API_URL, BASE_URL } from '../config';

const PRE_DISPATCH_STATUSES = ['PENDING', 'CONFIRMED', 'PREPARING'];
const TRANSIT_STATUSES = ['ACCEPTED', 'RIDER_ASSIGNED', 'PICKED_UP', 'ON_THE_WAY'];

export default function Operations({ locations = [] }) {
  const toast = useToast();
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [updatingOrderId, setUpdatingOrderId] = useState(null);
  const [cancelTargetOrder, setCancelTargetOrder] = useState(null);
  const hasShownErrorRef = useRef(false);

  const fetchOperationsData = useCallback(async () => {
    try {
      const token = localStorage.getItem('token');
      const ordersRes = await fetch(`${API_URL}/admin/orders`, {
        headers: { Authorization: `Bearer ${token}` },
      });

      if (ordersRes.ok) {
        const ordersData = await ordersRes.json();
        if (Array.isArray(ordersData)) {
          setOrders(
            ordersData.filter((o) =>
              [...PRE_DISPATCH_STATUSES, 'READY_FOR_PICKUP', ...TRANSIT_STATUSES].includes(o.status)
            )
          );
        }
        hasShownErrorRef.current = false;
      } else if (!hasShownErrorRef.current) {
        hasShownErrorRef.current = true;
        toast.error('Could not load live operations queue.', 'Sync Failed');
      }
    } catch (error) {
      console.error('Sync Error:', error);
      if (!hasShownErrorRef.current) {
        hasShownErrorRef.current = true;
        toast.error('Network error syncing live operations.', 'Connection Error');
      }
    } finally {
      setLoading(false);
    }
  }, [toast]);

  // 1. SYNC DATA (Real-time Socket.IO + 5s polling fallback)
  useEffect(() => {
    fetchOperationsData();
    const interval = setInterval(fetchOperationsData, 5000);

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

    socket.on('order_broadcast', fetchOperationsData);
    socket.on('order_broadcast_global', fetchOperationsData);
    socket.on('broadcast_removed', fetchOperationsData);
    socket.on('handshake_complete', fetchOperationsData);
    socket.on('order_revoked', fetchOperationsData);
    socket.on('new_order', fetchOperationsData);

    return () => {
      clearInterval(interval);
      socket.off('connect', joinZones);
      socket.off('order_broadcast', fetchOperationsData);
      socket.off('order_broadcast_global', fetchOperationsData);
      socket.off('broadcast_removed', fetchOperationsData);
      socket.off('handshake_complete', fetchOperationsData);
      socket.off('order_revoked', fetchOperationsData);
      socket.off('new_order', fetchOperationsData);
      socket.disconnect();
    };
  }, [fetchOperationsData, locations]);

  // 2. ADMIN STATUS OVERRIDE FOR STUCK PENDING/PREPARING ORDERS
  const handleAdminOrderStatus = async (order, nextStatus) => {
    setUpdatingOrderId(order.id);
    const prevOrders = [...orders];
    setOrders((prev) =>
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
        setOrders(prevOrders);
        toast.error(data.error || data.message || 'Could not update order status.', 'Action Failed');
        return;
      }

      if (nextStatus === 'READY_FOR_PICKUP') {
        toast.success(
          `Order #${order.ticket_number} is now Ready for Pickup and visible to riders in that restaurant's zone.`,
          'Broadcasted to Fleet'
        );
      } else {
        toast.info(`Order #${order.ticket_number} cancelled and cleared from active queues.`, 'Order Cancelled');
      }
      await fetchOperationsData();
    } catch {
      setOrders(prevOrders);
      toast.error('Network error updating order status.', 'Connection Error');
    } finally {
      setUpdatingOrderId(null);
    }
  };

  // 3. THE SLA FAIL-SAFE (Admin Override)
  const handleForceUnassign = async (orderId, riderName) => {
    const prevOrders = [...orders];
    setOrders((prev) =>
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
        setOrders(prevOrders);
        toast.error(data.message || 'Failed to override rider assignment.', 'Override Failed');
        return;
      }
      toast.warning(`Order stripped from ${riderName}. Broadcasted back to zone channels.`, 'Rider Reassigned');
      fetchOperationsData();
    } catch {
      setOrders(prevOrders);
      toast.error('Network error overriding rider assignment.', 'Connection Error');
    }
  };

  // 4. UTILITIES
  const formatWaitTime = (dateStr) => {
    const mins = Math.max(0, Math.floor((Date.now() - new Date(dateStr)) / 60000));
    if (mins < 60) return `${mins}m`;
    const hrs = Math.floor(mins / 60);
    if (hrs < 24) return `${hrs}h ${mins % 60}m`;
    return `${Math.floor(hrs / 24)}d ${hrs % 24}h`;
  };

  const preDispatchOrders = orders.filter((o) => PRE_DISPATCH_STATUSES.includes(o.status));
  const broadcastingOrders = orders.filter((o) => o.status === 'READY_FOR_PICKUP');
  const claimedOrders = orders.filter((o) => TRANSIT_STATUSES.includes(o.status));

  return (
    <div className="grid grid-cols-1 lg:grid-cols-3 gap-5 font-sans text-slate-800 min-h-[calc(100vh-160px)] lg:h-[calc(100vh-140px)]">
      {/* ===================================================
          COL 1: KITCHEN QUEUE (Pending / Preparing — NOT YET ON RIDER RADAR)
      =================================================== */}
      <div className="flex flex-col bg-white border border-slate-200 rounded-2xl shadow-xl overflow-hidden min-h-[340px]">
        <div className="p-4 sm:p-5 border-b border-amber-100 bg-amber-50/70 flex justify-between items-center">
          <div>
            <h2 className="text-base sm:text-lg font-black text-amber-950 tracking-tight flex items-center gap-2">
              <ChefHat className="text-amber-600" size={19} /> Kitchen Queue ({preDispatchOrders.length})
            </h2>
            <p className="text-[10px] text-amber-700 font-bold uppercase tracking-widest mt-1">
              Hidden from riders until Ready for Pickup
            </p>
          </div>
          <button
            type="button"
            onClick={fetchOperationsData}
            aria-label="Refresh operations"
            className="p-2 hover:bg-amber-100 rounded-full transition-colors min-h-[40px] min-w-[40px] flex items-center justify-center cursor-pointer"
          >
            <RefreshCw className={`text-amber-700 ${loading ? 'animate-spin' : ''}`} size={16} />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-3.5 custom-scrollbar bg-slate-50/50">
          {preDispatchOrders.length === 0 && !loading && (
            <div className="flex flex-col items-center justify-center h-48 text-amber-300 opacity-75">
              <ChefHat size={48} className="mb-3" />
              <p className="font-black uppercase tracking-widest text-xs text-slate-400">No Pending Kitchen Orders</p>
            </div>
          )}

          {preDispatchOrders.map((order) => (
            <div key={order.id} className="p-4 rounded-2xl border border-amber-200 bg-white shadow-sm space-y-3">
              <div className="flex justify-between items-start gap-2">
                <div className="flex items-center gap-2">
                  <span className="bg-amber-100 text-amber-800 px-2.5 py-1 rounded-lg text-[10px] font-black uppercase">
                    {order.status.replace(/_/g, ' ')}
                  </span>
                  <span className="text-sm font-black text-slate-500">#{order.ticket_number}</span>
                </div>
                <div className="flex items-center gap-1 text-amber-700 font-bold text-xs bg-amber-50 px-2 py-1 rounded">
                  <Timer size={13} /> {formatWaitTime(order.created_at)}
                </div>
              </div>

              <div>
                <h3 className="font-black text-slate-900 text-sm uppercase truncate">
                  {order.restaurant?.restaurant_name || 'Vendor'}
                </h3>
                <p className="text-xs text-slate-500 font-semibold flex items-center gap-1 mt-1 truncate">
                  <MapPin size={12} className="text-amber-500 shrink-0" /> {order.delivery_address || 'Pickup'}
                </p>
              </div>

              <div className="pt-2 border-t border-slate-100 flex gap-2">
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
          ))}
        </div>
      </div>

      {/* ===================================================
          COL 2: BROADCASTING (Ready for Pickup — Unclaimed)
      =================================================== */}
      <div className="flex flex-col bg-white border border-slate-200 rounded-2xl shadow-xl overflow-hidden min-h-[340px]">
        <div className="p-4 sm:p-5 border-b border-indigo-100 bg-indigo-50/50 flex justify-between items-center">
          <div>
            <h2 className="text-base sm:text-lg font-black text-indigo-900 tracking-tight flex items-center gap-2">
              <Radar className="text-indigo-600 animate-pulse" size={19} /> Active Broadcasts ({broadcastingOrders.length})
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
              <p className="font-black uppercase tracking-widest text-xs">No Active Broadcasts</p>
            </div>
          )}

          {broadcastingOrders.map((order) => (
            <div key={order.id} className="p-4 rounded-2xl border-2 border-indigo-200 bg-white shadow-sm flex flex-col gap-3">
              <div className="flex justify-between items-start">
                <div className="flex items-center gap-2">
                  <span className="bg-indigo-100 text-indigo-700 px-2.5 py-1 rounded-lg text-[10px] font-black uppercase flex items-center gap-1">
                    <Radar size={12} className="animate-pulse" /> Broadcasting
                  </span>
                  <span className="text-sm font-black text-slate-400">#{order.ticket_number}</span>
                </div>
                <div className="flex items-center gap-1 text-rose-600 font-bold text-xs bg-rose-50 px-2 py-1 rounded">
                  <Timer size={13} /> {formatWaitTime(order.created_at)}
                </div>
              </div>

              <div>
                <h3 className="font-black text-slate-800 text-sm uppercase italic">
                  {order.restaurant?.restaurant_name || 'Restaurant'}
                </h3>
                <div className="flex items-center gap-1 text-xs text-slate-500 mt-1 font-bold">
                  <MapPin size={13} className="text-indigo-400 shrink-0" /> {order.delivery_address || 'Pickup'}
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
          ))}
        </div>
      </div>

      {/* ===================================================
          COL 3: THE LIVE FLEET (Claimed / In Transit / SLA Monitor)
      =================================================== */}
      <div className="flex flex-col bg-white border border-slate-200 rounded-2xl shadow-xl overflow-hidden min-h-[340px]">
        <div className="p-4 sm:p-5 border-b border-slate-100 bg-slate-50 flex justify-between items-center">
          <div>
            <h2 className="text-base sm:text-lg font-black text-slate-800 tracking-tight flex items-center gap-2">
              <Bike className="text-emerald-500" size={19} /> Live Fleet Transit ({claimedOrders.length})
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
              <p className="font-black uppercase tracking-widest text-xs">No Active Missions</p>
            </div>
          )}

          {claimedOrders.map((order) => {
            const riderName = order.rider?.user?.full_name || 'Unknown Rider';
            const minsSinceAccept = order.accepted_at
              ? Math.floor((Date.now() - new Date(order.accepted_at)) / 60000)
              : 0;
            const isSLABreached = order.status === 'ACCEPTED' && minsSinceAccept >= 10;

            return (
              <div
                key={order.id}
                className={`p-4 rounded-2xl border-2 shadow-sm flex flex-col gap-3 ${
                  isSLABreached ? 'border-rose-300 bg-rose-50' : 'border-emerald-200 bg-white'
                }`}
              >
                <div className="flex justify-between items-start">
                  <div className="flex items-center gap-2">
                    <span
                      className={`px-2.5 py-1 rounded-lg text-[10px] font-black uppercase flex items-center gap-1 ${
                        isSLABreached ? 'bg-rose-500 text-white' : 'bg-emerald-100 text-emerald-700'
                      }`}
                    >
                      {isSLABreached ? <AlertOctagon size={12} /> : <UserCheck size={12} />}
                      {isSLABreached ? 'SLA BREACHED' : order.status.replace(/_/g, ' ')}
                    </span>
                    <span className="text-sm font-black text-slate-400">#{order.ticket_number}</span>
                  </div>

                  <div
                    className={`flex items-center gap-1 font-bold text-xs px-2 py-1 rounded ${
                      isSLABreached ? 'text-white bg-rose-600' : 'text-slate-600 bg-slate-100'
                    }`}
                  >
                    <Timer size={13} /> {minsSinceAccept}m
                  </div>
                </div>

                <div>
                  <h3 className="font-black text-slate-800 text-sm uppercase">Agent: {riderName}</h3>
                  {order.rider?.user?.phone && (
                    <p className="text-[11px] text-slate-500 font-semibold flex items-center gap-1 mt-0.5">
                      <Phone size={11} className="shrink-0" /> {order.rider.user.phone}
                    </p>
                  )}
                  <p className="text-xs text-slate-500 font-bold mt-1">
                    {order.restaurant?.restaurant_name} → {order.delivery_address}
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

      {/* CANCEL ORDER CONFIRMATION MODAL */}
      {cancelTargetOrder && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm">
          <div className="bg-white w-full max-w-sm rounded-3xl p-6 shadow-2xl border border-slate-100 space-y-5">
            <div>
              <h3 className="text-lg font-black text-slate-900 uppercase">Cancel Order #{cancelTargetOrder.ticket_number}?</h3>
              <p className="text-xs text-slate-500 mt-1">
                This marks the order from <span className="font-bold text-slate-800">{cancelTargetOrder.restaurant?.restaurant_name || 'this vendor'}</span> as cancelled and removes it from dispatch queues.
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