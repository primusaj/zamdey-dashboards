import React, { useState, useEffect, useRef, useCallback } from 'react';
import { CheckCircle, Package, ChefHat, Loader2, Radar, ArrowRight } from 'lucide-react';
import { io } from 'socket.io-client';
import { useToast } from '../../context/ToastContext';
import { API_URL, BASE_URL } from '../../config';

export default function Kitchen({ restaurantName }) {
  const toast = useToast();
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [socketConnected, setSocketConnected] = useState(false);

  const socketRef = useRef(null);
  const profileRef = useRef(null);
  const hasShownErrorRef = useRef(false);

  const joinVendorRooms = useCallback((socket, prof) => {
    if (!socket || !prof) return;
    if (prof.id) {
      socket.emit('join_profile_room', { role: 'RESTAURANT', profileId: prof.id });
      socket.emit('join_vendor_room', prof.id);
    }
    if (prof.user_id && prof.user_id !== prof.id) {
      socket.emit('join_profile_room', { role: 'RESTAURANT', profileId: prof.user_id });
    }
    if (prof.zone_id) {
      socket.emit('join_zone_room', String(prof.zone_id));
    }
  }, []);

  // 🛰️ LIVE SYNC: Pulls active tickets scoped to this vendor
  const fetchKitchenRail = useCallback(async () => {
    try {
      const token = localStorage.getItem('token');
      if (!token) return null;

      const res = await fetch(`${API_URL}/restaurant/dashboard`, {
        headers: { 'Authorization': `Bearer ${token}` }
      });

      if (res.ok) {
        const dashData = await res.json();
        const rawOrders = Array.isArray(dashData?.orders) ? dashData.orders : [];
        const activeTickets = rawOrders.filter((o) =>
          ['PENDING', 'CONFIRMED', 'PREPARING', 'READY_FOR_PICKUP', 'ACCEPTED'].includes(o.status)
        );
        setOrders(activeTickets);
        if (dashData?.profile) {
          const prevZoneId = profileRef.current?.zone_id;
          profileRef.current = dashData.profile;
          if (socketRef.current?.connected && prevZoneId !== dashData.profile.zone_id) {
            joinVendorRooms(socketRef.current, dashData.profile);
          }
        }
        hasShownErrorRef.current = false;
        return dashData?.profile || null;
      } else if (!hasShownErrorRef.current) {
        hasShownErrorRef.current = true;
        toast.error('Could not sync live kitchen orders.', 'Sync Failed');
      }
    } catch (error) {
      console.error('Kitchen Sync Error:', error);
      if (!hasShownErrorRef.current) {
        hasShownErrorRef.current = true;
        toast.error('Network error syncing kitchen orders.', 'Connection Error');
      }
    } finally {
      setLoading(false);
    }
    return null;
  }, [joinVendorRooms, toast]);

  // Socket.IO + 5s polling fallback
  useEffect(() => {
    let mounted = true;
    const token = localStorage.getItem('token');

    const socket = io(BASE_URL, {
      autoConnect: false,
      auth: token ? { token } : undefined,
      reconnection: true,
      reconnectionAttempts: Infinity,
      reconnectionDelay: 2000,
      transports: ['websocket', 'polling'],
    });
    socketRef.current = socket;

    const refresh = () => {
      if (mounted) fetchKitchenRail();
    };

    socket.on('connect', () => {
      if (!mounted) return;
      setSocketConnected(true);
      if (profileRef.current) {
        joinVendorRooms(socket, profileRef.current);
      }
      fetchKitchenRail();
    });

    socket.on('disconnect', () => {
      if (mounted) setSocketConnected(false);
    });

    socket.on('kitchen_wake_up', refresh);
    socket.on('new_notification', refresh);
    socket.on('broadcast_removed', refresh);
    socket.on('handshake_complete', refresh);
    socket.on('order_revoked', refresh);

    const init = async () => {
      const prof = await fetchKitchenRail();
      if (prof && mounted) {
        socket.connect();
      }
    };
    init();

    const interval = setInterval(fetchKitchenRail, 5000);
    return () => {
      mounted = false;
      clearInterval(interval);
      socket.off('connect');
      socket.off('disconnect');
      socket.off('kitchen_wake_up', refresh);
      socket.off('new_notification', refresh);
      socket.off('broadcast_removed', refresh);
      socket.off('handshake_complete', refresh);
      socket.off('order_revoked', refresh);
      socket.disconnect();
    };
  }, [fetchKitchenRail, joinVendorRooms]);

  // ⚡ STATUS UPDATER: Triggers Prep and FleetPulse Broadcasts
  const updateStatus = async (orderId, newStatus) => {
    const prevOrders = [...orders];
    setOrders((prev) => prev.map((o) => (o.id === orderId ? { ...o, status: newStatus } : o)));

    try {
      const token = localStorage.getItem('token');
      const headers = {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${token}`,
      };
      const body = JSON.stringify({ status: newStatus });

      // Use /restaurant/orders/:id/status for READY_FOR_PICKUP so backend emits both zone and global broadcasts
      const primaryUrl =
        newStatus === 'READY_FOR_PICKUP'
          ? `${API_URL}/restaurant/orders/${orderId}/status`
          : `${API_URL}/orders/${orderId}/status`;

      let res = await fetch(primaryUrl, { method: 'PATCH', headers, body });

      if (!res.ok && newStatus === 'READY_FOR_PICKUP' && (res.status === 404 || res.status === 405)) {
        res = await fetch(`${API_URL}/orders/${orderId}/status`, { method: 'PATCH', headers, body });
      }

      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.message || errData.error || 'Server rejected status update');
      }

      if (newStatus === 'READY_FOR_PICKUP') {
        toast.success('Order marked ready and broadcasted to zone riders.', 'Broadcast Active');
      } else {
        toast.info(`Ticket status updated to ${newStatus}.`, 'Kitchen Station');
      }
      setTimeout(fetchKitchenRail, 400);
    } catch (error) {
      setOrders(prevOrders);
      toast.error(error.message || `Failed to update ticket to ${newStatus}.`, 'Kitchen Station');
    }
  };

  // 🤝 OPERATION FLEETPULSE: The Vendor Handshake
  const handleHandover = async (orderId) => {
    const prevOrders = [...orders];
    setOrders((prev) => prev.filter((o) => o.id !== orderId));

    try {
      const token = localStorage.getItem('token');
      const res = await fetch(`${API_URL}/orders/${orderId}/handshake`, {
        method: 'POST',
        headers: { 'Authorization': `Bearer ${token}` }
      });

      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.error || errData.message || 'Handshake failed');
      }

      toast.success('Meal handed over to rider! Out for delivery.', 'Handover Recorded');
      setTimeout(fetchKitchenRail, 400);
    } catch (error) {
      setOrders(prevOrders);
      toast.error(error.message || 'Failed to record handover. Please retry.', 'Handover Error');
    }
  };

  // Grouping logic
  const pendingOrders = orders.filter((o) => o.status === 'PENDING' || o.status === 'CONFIRMED');
  const preparingOrders = orders.filter((o) => o.status === 'PREPARING');
  const readyOrders = orders.filter((o) => o.status === 'READY_FOR_PICKUP');
  const acceptedOrders = orders.filter((o) => o.status === 'ACCEPTED');

  if (loading) return (
    <div className="flex h-96 items-center justify-center flex-col">
      <Loader2 className="animate-spin text-slate-300 mb-4" size={40} />
      <p className="text-xs font-bold text-slate-400 uppercase tracking-widest">Loading Kitchen Rail...</p>
    </div>
  );

  return (
    <div className="space-y-8 animate-in fade-in duration-500 font-sans pb-24">
      
      {/* 🔝 KITCHEN HEADLINE */}
      <div className="flex flex-col sm:flex-row sm:justify-between sm:items-end border-b-2 border-slate-900 pb-6 gap-4">
        <div>
          <h2 className="text-slate-900 font-black text-xl sm:text-2xl uppercase tracking-tighter leading-none mb-1">
            Kitchen Rail
          </h2>
          <p className="text-[10px] text-slate-400 font-bold uppercase tracking-widest">
            {restaurantName} • Active Preparation Queue
          </p>
        </div>
        <div className="flex items-center gap-3">
          <div className={`px-3.5 sm:px-4 py-2 rounded-lg border flex items-center gap-2 ${
            socketConnected
              ? 'bg-emerald-50 text-emerald-600 border-emerald-100'
              : 'bg-amber-50 text-amber-600 border-amber-100'
          }`}>
            <div className={`w-2 h-2 rounded-full ${socketConnected ? 'bg-emerald-500 animate-pulse' : 'bg-amber-500'}`} />
            <span className="text-[9px] font-black uppercase tracking-widest">
              {socketConnected ? 'Live Connection' : 'Syncing Polling'}
            </span>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-12 gap-6 sm:gap-8">
        
        {/* 🔥 ACTIVE PREP COLUMN */}
        <div className="col-span-12 lg:col-span-7 space-y-4">
          <h3 className="text-[10px] font-black text-slate-900 uppercase tracking-[0.2em] mb-4 flex items-center gap-2">
            <ChefHat size={14} /> To Prepare ({pendingOrders.length + preparingOrders.length})
          </h3>
          
          {/* COMBINE PENDING & PREPARING FOR MAIN RAIL */}
          {[...pendingOrders, ...preparingOrders].map((order) => (
            <div key={order.id} className="bg-white border-2 border-slate-900 rounded-xl p-4 sm:p-6 shadow-[3px_3px_0px_0px_rgba(15,23,42,1)] sm:shadow-[4px_4px_0px_0px_rgba(15,23,42,1)] relative overflow-hidden">
              <div className="flex justify-between items-start mb-4 sm:mb-6 gap-2">
                <div className="min-w-0">
                  <p className="text-[10px] font-black text-indigo-600 uppercase tracking-widest mb-1">#{order.ticket_number}</p>
                  <h4 className="text-lg sm:text-xl font-black text-slate-900 uppercase truncate">
                    {order.items?.length || 0} Items
                  </h4>
                  <div className="mt-2 text-xs sm:text-sm text-slate-600 space-y-0.5">
                    {order.items?.map((i, idx) => (
                      <div key={idx}><span className="font-bold">{i.quantity}x</span> {i.menu_item?.name}</div>
                    ))}
                  </div>
                </div>
                <div className={`px-2.5 sm:px-3 py-1 rounded font-black text-[9px] uppercase tracking-widest shrink-0 ${
                  order.status === 'PREPARING' ? 'bg-amber-100 text-amber-700' : 'bg-slate-100 text-slate-600'
                }`}>
                  {order.status}
                </div>
              </div>

              {/* ACTION BUTTONS */}
              <div className="flex gap-3">
                {order.status === 'PENDING' || order.status === 'CONFIRMED' ? (
                  <button 
                    onClick={() => updateStatus(order.id, 'PREPARING')}
                    className="flex-1 bg-slate-900 text-white py-3.5 sm:py-4 rounded-lg font-black text-xs uppercase tracking-widest hover:bg-black transition-all min-h-[44px] cursor-pointer"
                  >
                    Start Preparing
                  </button>
                ) : (
                  <button 
                    onClick={() => updateStatus(order.id, 'READY_FOR_PICKUP')}
                    className="flex-1 bg-indigo-600 text-white py-3.5 sm:py-4 rounded-lg font-black text-xs uppercase tracking-widest hover:bg-indigo-700 transition-all flex items-center justify-center gap-2 min-h-[44px] cursor-pointer"
                  >
                    <CheckCircle size={16} /> Mark as Ready (Broadcast)
                  </button>
                )}
              </div>
            </div>
          ))}

          {pendingOrders.length === 0 && preparingOrders.length === 0 && (
            <div className="py-20 text-center border-2 border-dashed border-slate-200 rounded-xl opacity-40">
              <p className="text-[10px] font-black uppercase tracking-widest text-slate-400">No active tickets</p>
            </div>
          )}
        </div>

        {/* 📦 OUTBOUND LOGISTICS COLUMN */}
        <div className="col-span-12 lg:col-span-5 space-y-4">
          <h3 className="text-[10px] font-black text-slate-400 uppercase tracking-[0.2em] mb-4">
            Outbound Logistics ({readyOrders.length + acceptedOrders.length})
          </h3>
          
          {/* PHASE 1: BROADCASTING */}
          {readyOrders.map((order) => (
            <div key={order.id} className="bg-slate-50 border border-indigo-200 rounded-xl p-5 flex items-center justify-between shadow-inner">
              <div className="flex items-center gap-4">
                <div className="w-10 h-10 bg-indigo-100 rounded-lg flex items-center justify-center text-indigo-500 shadow-sm border border-indigo-200 relative overflow-hidden">
                  <Radar size={20} className="animate-pulse absolute" />
                </div>
                <div>
                  <p className="text-[10px] font-black text-slate-900 uppercase">#{order.ticket_number}</p>
                  <p className="text-[9px] font-bold text-indigo-500 uppercase tracking-tighter">Broadcasting to Zone...</p>
                </div>
              </div>
            </div>
          ))}

          {/* PHASE 2: CLAIMED & AWAITING HANDOVER */}
          {acceptedOrders.map((order) => (
            <div key={order.id} className="bg-emerald-50 border border-emerald-200 rounded-xl p-5 flex flex-col gap-4 shadow-sm">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-4">
                  <div className="w-10 h-10 bg-emerald-500 rounded-lg flex items-center justify-center text-white shadow-sm border border-emerald-600">
                    <Package size={20} />
                  </div>
                  <div>
                    <p className="text-[10px] font-black text-slate-900 uppercase">#{order.ticket_number}</p>
                    <p className="text-[9px] font-bold text-emerald-600 uppercase tracking-tighter">
                      Rider: {order.rider?.user?.full_name || 'En Route'}
                    </p>
                  </div>
                </div>
              </div>
              
              {/* THE HANDSHAKE BUTTON */}
              <button 
                onClick={() => handleHandover(order.id)}
                className="w-full bg-emerald-600 text-white py-3 rounded-lg font-black text-xs uppercase tracking-widest hover:bg-emerald-700 transition-all flex items-center justify-center gap-2 cursor-pointer"
              >
                Handed to Rider <ArrowRight size={14} />
              </button>
            </div>
          ))}

          {readyOrders.length === 0 && acceptedOrders.length === 0 && (
            <div className="py-12 text-center border border-slate-100 rounded-xl bg-slate-50 opacity-50">
              <p className="text-[10px] font-black uppercase tracking-widest text-slate-400">Dispatch Queue Clear</p>
            </div>
          )}
        </div>

      </div>
    </div>
  );
}