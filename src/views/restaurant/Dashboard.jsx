import React, { useState, useEffect, useRef, useCallback } from 'react';
import { 
  ShoppingBag, 
  Clock, 
  CheckCircle, 
  DollarSign, 
  RefreshCw,
  Loader2,
  XCircle,
  PowerOff,
  Radar,
  Package,
  AlertCircle
} from 'lucide-react';
import { io } from 'socket.io-client';
import { API_URL, BASE_URL, notifySessionExpired, getFriendlyErrorMessage } from '../../config';
import { useToast } from '../../context/ToastContext';

// --- COMPONENTS ---
const StatCard = ({ title, value, icon: Icon, color, subtext }) => (
  <div className="bg-white p-4 sm:p-6 rounded-2xl shadow-sm border border-slate-100">
    <div className="flex justify-between items-start">
      <div>
        <p className="text-slate-500 text-xs sm:text-sm font-medium mb-1">{title}</p>
        <h3 className="text-xl sm:text-2xl font-black text-slate-800">{value}</h3>
        {subtext && <p className="text-[11px] text-slate-400 mt-1 sm:mt-2">{subtext}</p>}
      </div>
      <div className={`p-2.5 sm:p-3 rounded-xl ${color} shrink-0`}>
        <Icon size={20} className="text-white sm:w-6 sm:h-6" />
      </div>
    </div>
  </div>
);

const OrderCard = ({ order, onUpdateStatus, onHandover }) => {
  const [confirmingReject, setConfirmingReject] = useState(false);
  const status = String(order.status || '').toUpperCase();
  const paymentStatus = String(order.payment_status || 'PENDING').toUpperCase();
  const isPaid = paymentStatus === 'IN_ESCROW' || paymentStatus === 'SETTLED';
  const isPaymentFailed = paymentStatus === 'FAILED';
  const isPending = status === 'PENDING';
  const isConfirmed = status === 'CONFIRMED';
  const isNewOrConfirmed = isPending || isConfirmed;
  const isPreparing = status === 'PREPARING';
  const isBroadcasting = status === 'READY_FOR_PICKUP';
  const isAccepted = status === 'ACCEPTED' || status === 'RIDER_ASSIGNED';

  const paymentBadge =
    paymentStatus === 'IN_ESCROW'
      ? { label: 'Paid (Escrow)', cls: 'bg-emerald-50 text-emerald-700 border-emerald-200' }
      : paymentStatus === 'SETTLED'
        ? { label: 'Paid', cls: 'bg-emerald-50 text-emerald-700 border-emerald-200' }
        : paymentStatus === 'FAILED'
          ? { label: 'Payment Failed', cls: 'bg-rose-50 text-rose-700 border-rose-200' }
          : { label: 'Awaiting Payment', cls: 'bg-amber-50 text-amber-700 border-amber-200' };

  return (
    <div className={`bg-white p-3.5 sm:p-4 rounded-xl shadow-sm border mb-4 animate-in fade-in slide-in-from-bottom-2 ${isAccepted ? 'border-emerald-200 bg-emerald-50/30' : isPaymentFailed ? 'border-rose-200' : 'border-slate-200'}`}>
      <div className="flex justify-between items-start mb-3 gap-2">
        <div>
          <span className="font-bold text-base sm:text-lg text-slate-800">#{order.ticket_number}</span>
          <p className="text-xs text-slate-500">{new Date(order.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</p>
        </div>
        <div className="flex flex-col items-end gap-1 shrink-0">
          <span className={`px-2 py-0.5 rounded-md text-[10px] font-bold uppercase
            ${isNewOrConfirmed ? 'bg-orange-100 text-orange-700' : 
              isPreparing ? 'bg-blue-100 text-blue-700' : 
              isBroadcasting ? 'bg-indigo-100 text-indigo-700' :
              'bg-emerald-100 text-emerald-700'}`}>
            {isBroadcasting ? 'BROADCASTING' : status.replace(/_/g, ' ')}
          </span>
          <span className={`px-2 py-0.5 rounded-md text-[10px] font-semibold border ${paymentBadge.cls}`}>
            {paymentBadge.label}
          </span>
        </div>
      </div>

      <div className="space-y-2 mb-4">
        {order.items?.map((item, index) => (
          <div key={index} className="flex justify-between text-xs sm:text-sm">
            <span className="text-slate-700">
              <span className="font-bold text-slate-900">{item.quantity}x</span> {item.menu_item?.name || 'Unknown Item'}
            </span>
            <span className="text-slate-500 whitespace-nowrap ml-2">
              {Number(item.menu_item?.price || item.price_at_time || 0).toLocaleString()} XAF
            </span>
          </div>
        ))}
      </div>

      <div className="pt-3 border-t border-slate-100 flex flex-col gap-3">
        <div className="flex justify-between items-center">
          <p className="font-bold text-xs sm:text-sm text-slate-800">
            Total: {Number(order.total_amount || 0).toLocaleString()} XAF
          </p>
        </div>
        
        {/* ACTION BUTTONS */}
        {isNewOrConfirmed && (
          confirmingReject ? (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setConfirmingReject(false)}
                className="bg-slate-100 text-slate-700 px-3 py-2.5 rounded-lg text-xs font-bold hover:bg-slate-200 transition-colors flex-1 min-h-[44px] cursor-pointer"
              >
                Keep Order
              </button>
              <button
                type="button"
                onClick={() => {
                  setConfirmingReject(false);
                  onUpdateStatus(order.id, 'CANCELLED');
                }}
                className="bg-red-600 text-white px-3 py-2.5 rounded-lg text-xs font-bold hover:bg-red-700 transition-colors flex-1 min-h-[44px] cursor-pointer"
              >
                Confirm Reject
              </button>
            </div>
          ) : (
            <div className="flex items-center gap-2">
              <button 
                type="button"
                onClick={() => setConfirmingReject(true)}
                className="bg-red-50 text-red-600 px-3 py-2.5 rounded-lg text-xs font-bold hover:bg-red-100 transition-colors flex items-center justify-center gap-1 border border-red-200 flex-1 min-h-[44px] cursor-pointer"
                title="Reject Order"
              >
                <XCircle size={16} /> Reject
              </button>
              {isPaid && isPending && (
                <button 
                  type="button"
                  onClick={() => onUpdateStatus(order.id, 'CONFIRMED')}
                  className="bg-indigo-600 text-white px-4 py-2.5 rounded-lg text-xs font-bold hover:bg-indigo-700 transition-colors flex items-center justify-center gap-1.5 flex-1 min-h-[44px] cursor-pointer"
                >
                  Confirm <CheckCircle size={15} />
                </button>
              )}
              {isPaid && (
                <button 
                  type="button"
                  onClick={() => onUpdateStatus(order.id, 'PREPARING')}
                  className="bg-slate-900 text-white px-4 py-2.5 rounded-lg text-xs font-bold hover:bg-slate-800 transition-colors flex items-center justify-center gap-1.5 flex-1 min-h-[44px] cursor-pointer"
                >
                  Start Cooking <Clock size={15} />
                </button>
              )}
              {!isPaid && !isPaymentFailed && (
                <div className="flex-1 flex items-center justify-center gap-1.5 text-amber-800 text-[11px] font-semibold bg-amber-50 border border-amber-200 px-3 py-2.5 rounded-lg min-h-[44px]">
                  <Clock size={13} className="shrink-0" />
                  Awaiting Payment
                </div>
              )}
            </div>
          )
        )}

        {isPreparing && (
          <button 
            type="button"
            onClick={() => onUpdateStatus(order.id, 'READY_FOR_PICKUP')}
            className="w-full bg-indigo-600 text-white px-4 py-3 rounded-lg text-xs sm:text-sm font-bold hover:bg-indigo-700 transition-colors flex items-center justify-center gap-2 min-h-[44px] cursor-pointer"
          >
            Ready (Broadcast) <Radar size={16} className="animate-pulse" />
          </button>
        )}

        {/* 🚀 OPERATION FLEETPULSE OUTBOUND STATES */}
        {isBroadcasting && (
          <div className="flex items-center justify-center gap-2 text-indigo-600 text-xs font-bold bg-indigo-50 border border-indigo-100 px-3 py-3 rounded-lg w-full min-h-[44px]">
            <RefreshCw size={14} className="animate-spin" /> Pinging Zone Riders...
          </div>
        )}

        {isAccepted && (
          <div className="space-y-2 w-full">
            <div className="flex items-center gap-2 text-[10px] font-black text-emerald-600 uppercase tracking-widest bg-white p-2 rounded border border-emerald-100">
              <Package size={14} /> Rider: {order.rider?.user?.full_name || 'Assigned'}
            </div>
            <button 
              type="button"
              onClick={() => onHandover(order.id)}
              className="w-full bg-emerald-600 text-white px-4 py-3 rounded-lg text-xs sm:text-sm font-bold hover:bg-emerald-700 transition-colors flex items-center justify-center gap-2 shadow-sm min-h-[44px] cursor-pointer"
            >
              Handed to Rider <CheckCircle size={16} />
            </button>
          </div>
        )}
      </div>
    </div>
  );
};

export default function RestaurantDashboard({ restaurantName }) {
  const toast = useToast();
  const [stats, setStats] = useState({ net_earnings: 0, active_count: 0 });
  const [profile, setProfile] = useState(null); 
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(null);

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

  const fetchDashboard = useCallback(async () => {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 15000);
    try {
      const token = localStorage.getItem('token');
      if (!token) return null;

      const [dashboardRes, statsRes] = await Promise.all([
        fetch(`${API_URL}/restaurant/dashboard`, { headers: { 'Authorization': `Bearer ${token}` }, signal: controller.signal }),
        fetch(`${API_URL}/restaurant/stats`, { headers: { 'Authorization': `Bearer ${token}` }, signal: controller.signal })
      ]);

      if (dashboardRes.status === 401 || statsRes.status === 401) {
        notifySessionExpired();
        return null;
      }
      
      if (dashboardRes.ok) {
        const dashData = await dashboardRes.json();

        const activeOrders = (Array.isArray(dashData.orders) ? dashData.orders : []).filter((o) =>
          ['PENDING', 'CONFIRMED', 'PREPARING', 'READY_FOR_PICKUP', 'RIDER_ASSIGNED', 'ACCEPTED'].includes(o.status)
        );

        setOrders(activeOrders);
        setProfile(dashData.profile);

        if (dashData.profile) {
          const prevZoneId = profileRef.current?.zone_id;
          profileRef.current = dashData.profile;
          if (socketRef.current?.connected && prevZoneId !== dashData.profile.zone_id) {
            joinVendorRooms(socketRef.current, dashData.profile);
          }
        }

        if (statsRes.ok) {
          const statsData = await statsRes.json();
          setStats(statsData);
          setLoadError(null);
        } else {
          const statsErr = await statsRes.json().catch(() => ({}));
          const msg = getFriendlyErrorMessage(
            statsErr?.message || statsErr?.error,
            'Could not load earnings stats.',
            statsRes.status
          );
          setLoadError(`Stats HTTP ${statsRes.status}: ${msg}`);
        }
        hasShownErrorRef.current = false;
        
        return dashData.profile;
      } else {
        const errBody = await dashboardRes.json().catch(() => ({}));
        const msg = getFriendlyErrorMessage(
          errBody?.message || errBody?.error,
          'Could not load restaurant kitchen overview.',
          dashboardRes.status
        );
        setLoadError(`HTTP ${dashboardRes.status}: ${msg}`);
        if (!hasShownErrorRef.current) {
          hasShownErrorRef.current = true;
          toast.error(`HTTP ${dashboardRes.status}: ${msg}`, 'Sync Failed');
        }
      }
    } catch (error) {
      console.error('Dashboard Fetch Error:', error);
      const isTimeout = error?.name === 'AbortError';
      const msg = isTimeout
        ? 'Request timed out waiting for the kitchen server.'
        : 'Network error syncing dashboard.';
      setLoadError(msg);
      if (!hasShownErrorRef.current) {
        hasShownErrorRef.current = true;
        toast.error(msg, 'Connection Error');
      }
    } finally {
      clearTimeout(timeoutId);
      setLoading(false);
    }
    return null;
  }, [joinVendorRooms, toast]);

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
      if (mounted) fetchDashboard();
    };

    const handleWakeUp = () => {
      refresh();
    };

    socket.on('connect', () => {
      if (!mounted) return;
      if (profileRef.current) {
        joinVendorRooms(socket, profileRef.current);
      }
      fetchDashboard();
    });

    socket.on('kitchen_wake_up', handleWakeUp);
    socket.on('order_paid', handleWakeUp);
    socket.on('new_notification', refresh);
    socket.on('broadcast_removed', refresh);
    socket.on('handshake_complete', refresh);
    socket.on('order_revoked', refresh);

    const setupSocket = async () => {
      const fetchedProfile = await fetchDashboard();
      if (fetchedProfile && mounted) {
        socket.connect();
      }
    };

    setupSocket();
    const interval = setInterval(fetchDashboard, 5000);

    return () => {
      mounted = false;
      clearInterval(interval);
      socket.off('connect');
      socket.off('kitchen_wake_up', handleWakeUp);
      socket.off('order_paid', handleWakeUp);
      socket.off('new_notification', refresh);
      socket.off('broadcast_removed', refresh);
      socket.off('handshake_complete', refresh);
      socket.off('order_revoked', refresh);
      socket.disconnect();
    };
  }, [fetchDashboard, joinVendorRooms]);

  const updateStatus = async (orderId, newStatus) => {
    const previousOrders = [...orders];

    try {
      setOrders((prev) => prev.map((o) => (o.id === orderId ? { ...o, status: newStatus } : o)));

      const token = localStorage.getItem('token');
      const headers = {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${token}`,
      };
      const body = JSON.stringify({ status: newStatus });

      const res = await fetch(`${API_URL}/restaurant/orders/${orderId}/status`, {
        method: 'PATCH',
        headers,
        body,
      });

      if (!res.ok) {
        const errorData = await res.json().catch(() => ({}));
        throw new Error(errorData.error || errorData.message || 'Server rejected update');
      }

      if (newStatus === 'CONFIRMED') {
        toast.success('Order confirmed! Customer has been notified.', 'Order Confirmed');
      } else if (newStatus === 'PREPARING') {
        toast.success('Order moved to Cooking.', 'Preparing Order');
      } else if (newStatus === 'READY_FOR_PICKUP') {
        toast.success('Order marked ready and broadcasted to zone riders.', 'Broadcast Active');
      } else if (newStatus === 'CANCELLED') {
        toast.info('Order cancelled.', 'Order Rejected');
      }
      setTimeout(fetchDashboard, 400);
    } catch (error) {
      toast.error(`Failed to update status: ${error.message}`, 'Update Error');
      setOrders(previousOrders);
    }
  };

  // 🤝 OPERATION FLEETPULSE: The Vendor Handshake
  const handleHandover = async (orderId) => {
    const previousOrders = [...orders];
    setOrders((prev) => prev.filter((o) => o.id !== orderId));

    try {
      const token = localStorage.getItem('token');
      const res = await fetch(`${API_URL}/orders/${orderId}/handshake`, {
        method: 'POST',
        headers: { 'Authorization': `Bearer ${token}` }
      });

      if (!res.ok) throw new Error('Handshake failed to verify');
      toast.success('Meal handed over to rider!', 'Handover Recorded');
      setTimeout(fetchDashboard, 400);
    } catch (error) {
      toast.error(`Handover sync failed: ${error.message}. Please check connection.`, 'Handover Error');
      setOrders(previousOrders);
    }
  };

  const pendingOrders = orders.filter((o) => o.status === 'PENDING' || o.status === 'CONFIRMED');
  const preparingOrders = orders.filter((o) => o.status === 'PREPARING');
  const outboundOrders = orders.filter((o) =>
    ['READY_FOR_PICKUP', 'RIDER_ASSIGNED', 'ACCEPTED'].includes(o.status)
  );

  if (loading) return (
    <div className="flex h-96 items-center justify-center flex-col">
      <Loader2 className="animate-spin text-slate-300 mb-4" size={40} />
      <p className="text-xs font-bold text-slate-400 uppercase tracking-widest">Opening Kitchen...</p>
    </div>
  );

  return (
    <div className="max-w-7xl mx-auto pb-20">
      <div className="mb-6 sm:mb-8 flex flex-col sm:flex-row sm:justify-between sm:items-end gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-black text-slate-800">Kitchen Dashboard 👨‍🍳</h1>
          <p className="text-xs sm:text-sm text-slate-500">Managing: <span className="font-bold">{restaurantName || profile?.restaurant_name}</span></p>
        </div>
      </div>

      {loadError && (
        <div
          role="alert"
          className="mb-6 p-4 rounded-xl border border-amber-200 bg-amber-50 text-amber-900 text-xs font-medium flex flex-col sm:flex-row sm:items-center justify-between gap-3"
        >
          <div className="flex items-start sm:items-center gap-2.5">
            <AlertCircle size={16} className="text-amber-600 shrink-0 mt-0.5 sm:mt-0" />
            <span>{loadError}</span>
          </div>
          <button
            type="button"
            onClick={() => fetchDashboard()}
            className="px-3.5 py-2 bg-white border border-amber-200 rounded-lg text-xs font-semibold text-amber-900 hover:bg-amber-100 shrink-0 cursor-pointer"
          >
            Retry
          </button>
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-4 sm:gap-6 mb-8 sm:mb-10">
        <StatCard 
          title="Net Earnings" 
          value={`${Number(stats?.net_earnings || 0).toLocaleString()} XAF`}
          icon={DollarSign} 
          color="bg-emerald-500" 
          subtext="After platform fees"
        />
        <StatCard 
          title="Active Orders" 
          value={pendingOrders.length + preparingOrders.length}
          icon={ShoppingBag} 
          color="bg-blue-500" 
          subtext="In progress"
        />
        <StatCard 
          title="Kitchen Status" 
          value={profile?.is_open ? 'Open' : 'Closed'} 
          icon={profile?.is_open ? CheckCircle : PowerOff} 
          color={profile?.is_open ? 'bg-slate-900' : 'bg-red-500'} 
          subtext={profile?.is_open ? 'Receiving orders' : 'Store offline'}
        />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 sm:gap-8">
        
        {/* COL 1: NEW */}
        <div className="bg-slate-50 p-4 rounded-2xl min-h-[220px] lg:min-h-[500px] border border-slate-200 relative overflow-hidden">
          {pendingOrders.length > 0 && <div className="absolute inset-0 bg-orange-500/5 animate-pulse rounded-2xl pointer-events-none"></div>}
          
          <div className="flex items-center gap-2 mb-4 px-2 relative z-10">
            <div className={`w-3 h-3 rounded-full ${pendingOrders.length > 0 ? 'bg-orange-500 animate-bounce' : 'bg-slate-300'}`}></div>
            <h2 className="font-bold text-slate-700 uppercase tracking-wide text-sm sm:text-base">New Orders ({pendingOrders.length})</h2>
          </div>
          <div className="relative z-10">
            {pendingOrders.map((order) => <OrderCard key={order.id} order={order} onUpdateStatus={updateStatus} onHandover={handleHandover} />)}
          </div>
          {pendingOrders.length === 0 && (
            <div className="h-36 sm:h-64 flex flex-col items-center justify-center text-slate-400 relative z-10">
              <ShoppingBag size={32} className="mb-2 opacity-20" />
              <p className="text-xs font-bold uppercase">No new orders</p>
            </div>
          )}
        </div>

        {/* COL 2: COOKING */}
        <div className="bg-slate-50 p-4 rounded-2xl min-h-[220px] lg:min-h-[500px] border border-slate-200">
          <div className="flex items-center gap-2 mb-4 px-2">
            <div className="w-3 h-3 rounded-full bg-blue-500"></div>
            <h2 className="font-bold text-slate-700 uppercase tracking-wide text-sm sm:text-base">Cooking ({preparingOrders.length})</h2>
          </div>
          {preparingOrders.map((order) => <OrderCard key={order.id} order={order} onUpdateStatus={updateStatus} onHandover={handleHandover} />)}
          {preparingOrders.length === 0 && (
            <div className="h-36 sm:h-64 flex flex-col items-center justify-center text-slate-400">
              <Clock size={32} className="mb-2 opacity-20" />
              <p className="text-xs font-bold uppercase">Stove is idle</p>
            </div>
          )}
        </div>

        {/* COL 3: OUTBOUND LOGISTICS */}
        <div className="bg-slate-50 p-4 rounded-2xl min-h-[220px] lg:min-h-[500px] border border-slate-200">
          <div className="flex items-center gap-2 mb-4 px-2">
            <div className="w-3 h-3 rounded-full bg-emerald-500"></div>
            <h2 className="font-bold text-slate-700 uppercase tracking-wide text-sm sm:text-base">Outbound ({outboundOrders.length})</h2>
          </div>
          {outboundOrders.map((order) => <OrderCard key={order.id} order={order} onUpdateStatus={updateStatus} onHandover={handleHandover} />)}
          {outboundOrders.length === 0 && (
            <div className="h-36 sm:h-64 flex flex-col items-center justify-center text-slate-400">
              <CheckCircle size={32} className="mb-2 opacity-20" />
              <p className="text-xs font-bold uppercase">Queue Clear</p>
            </div>
          )}
        </div>

      </div>
    </div>
  );
}