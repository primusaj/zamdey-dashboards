import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  Wallet,
  MessageSquare,
  MapPin,
  ShieldCheck,
  Power,
  Phone,
  Loader2,
  LogOut,
  MessageCircle,
  Navigation,
  Box,
  Layers,
  Key,
  Radar,
  RefreshCw,
  AlertCircle,
  Store,
} from 'lucide-react';
import { useToast } from '../../context/ToastContext';
import { otpVerificationSchema } from '../../schemas';
import { io } from 'socket.io-client';

const BASE_URL =
  import.meta.env.VITE_API_URL?.replace(/\/api\/?$/, '') ||
  'https://zamdey-backend.onrender.com';
const API_URL = import.meta.env.VITE_API_URL || `${BASE_URL}/api`;

export default function RiderDashboard() {
  const toast = useToast();
  const [riderProfile, setRiderProfile] = useState(null);
  const [isOnline, setIsOnline] = useState(false);
  const [isToggling, setIsToggling] = useState(false);

  const [broadcastMissions, setBroadcastMissions] = useState([]);
  const [activeMissions, setActiveMissions] = useState([]);

  const [loading, setLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [syncError, setSyncError] = useState(null);
  const [isLogoutModalOpen, setIsLogoutModalOpen] = useState(false);

  // Escrow OTP state
  const [otpModalOpen, setOtpModalOpen] = useState(false);
  const [currentDeliveryId, setCurrentDeliveryId] = useState(null);
  const [otpValue, setOtpValue] = useState('');
  const [isVerifying, setIsVerifying] = useState(false);

  // Refs to prevent stale closures in Socket.IO listeners
  const socketRef = useRef(null);
  const audioCtxRef = useRef(null);
  const isOnlineRef = useRef(false);
  const activeCountRef = useRef(0);
  const socketBroadcastsRef = useRef(new Map());

  useEffect(() => {
    isOnlineRef.current = isOnline;
  }, [isOnline]);

  useEffect(() => {
    activeCountRef.current = activeMissions.length;
  }, [activeMissions.length]);

  const playChime = useCallback(() => {
    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;
      if (!audioCtxRef.current) {
        audioCtxRef.current = new AudioCtx();
      }
      if (audioCtxRef.current.state === 'suspended') {
        audioCtxRef.current.resume().catch(() => {});
      }

      const ctx = audioCtxRef.current;
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(784, now);
      osc.frequency.setValueAtTime(1046.5, now + 0.14);

      gain.gain.setValueAtTime(0.25, now);
      gain.gain.exponentialRampToValueAtTime(0.01, now + 0.45);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.45);
    } catch {
      // Audio playback may be blocked prior to user interaction
    }
  }, []);

  const getWhatsAppLink = (phone) => {
    if (!phone || phone.includes('Locked')) return '#';
    let clean = phone.replace(/\D/g, '');
    if (!clean.startsWith('237')) clean = `237${clean}`;
    return `https://wa.me/${clean}`;
  };

  const formatOrder = useCallback((raw) => {
    const current = raw?.order || raw || {};
    const isLocked = current.status === 'ACCEPTED';
    const id = current.id || current._id;
    return {
      id,
      ticket:
        current.ticket ||
        current.ticket_number ||
        (id ? String(id).slice(0, 8).toUpperCase() : 'NEW'),
      restaurant:
        current.restaurant_name ||
        current.restaurant?.restaurant_name ||
        current.restaurant?.name ||
        'Restaurant Partner',
      pickupAddress:
        current.restaurant?.address ||
        current.pickup_address ||
        current.restaurant_address ||
        current.zone_name ||
        current.zone?.name ||
        '',
      location:
        current.delivery_address ||
        current.address ||
        'Customer Delivery Address',
      clientPhone:
        current.customer_phone ||
        current.guest_phone ||
        current.customer?.user?.phone ||
        current.customer?.phone ||
        '',
      clientName:
        current.customer_name ||
        current.guest_name ||
        current.customer?.user?.full_name ||
        current.customer?.name ||
        'Customer',
      instructions: current.delivery_instructions || current.notes || '',
      isLocked,
      status: current.status || 'READY_FOR_PICKUP',
      payout: Number(
        current.delivery_fee ?? current.rider_profit ?? current.payout ?? 0
      ),
      createdAt: current.created_at || new Date().toISOString(),
    };
  }, []);

  const extractOrdersList = (payload) => {
    if (Array.isArray(payload)) return payload;
    if (Array.isArray(payload?.orders)) return payload.orders;
    if (Array.isArray(payload?.data)) return payload.data;
    return [];
  };

  const getZoneKeys = useCallback((profile) => {
    if (!profile) return [];
    const candidates = [
      profile.current_zone,
      profile.zone_id,
      profile.zone_name,
      typeof profile.zone === 'string' ? profile.zone : null,
      profile.zone?.id,
      profile.zone?.name,
    ];
    return [...new Set(candidates.filter(Boolean).map((v) => String(v)))];
  }, []);

  const joinRooms = useCallback(
    (socket, profile) => {
      if (!socket || !profile) return;

      const zones = getZoneKeys(profile);
      zones.forEach((zoneKey) => {
        socket.emit('join_zone_room', zoneKey);
      });

      if (profile.id) {
        socket.emit('join_profile_room', {
          role: 'RIDER',
          profileId: profile.id,
        });
      }
      if (profile.user_id && profile.user_id !== profile.id) {
        socket.emit('join_profile_room', {
          role: 'RIDER',
          profileId: profile.user_id,
        });
      }
    },
    [getZoneKeys]
  );

  const fetchDashboardState = useCallback(
    async (manual = false) => {
      if (manual) setIsRefreshing(true);
      try {
        const token = localStorage.getItem('token');
        if (!token) {
          setLoading(false);
          setIsRefreshing(false);
          return null;
        }
        const headers = { Authorization: `Bearer ${token}` };

        const [profileRes, ordersRes] = await Promise.all([
          fetch(`${API_URL}/rider/profile`, { headers }),
          fetch(`${API_URL}/rider/orders`, { headers }),
        ]);

        let profileData = null;
        if (profileRes.ok) {
          profileData = await profileRes.json();
          setRiderProfile(profileData);
          setIsOnline(Boolean(profileData.is_online));
          setSyncError(null);
        } else if (profileRes.status === 401 || profileRes.status === 403) {
          setSyncError('Session could not be verified with the rider server.');
        }

        const rawAllOrders = [];
        let explicitBroadcasts = [];

        if (ordersRes.ok) {
          const ordersPayload = await ordersRes.json();
          rawAllOrders.push(...extractOrdersList(ordersPayload));
          if (Array.isArray(ordersPayload?.broadcasts)) {
            explicitBroadcasts = ordersPayload.broadcasts;
          }
        }

        // If /rider/orders had no READY_FOR_PICKUP broadcasts, also check /rider/broadcasts or /rider/dashboard
        const hasBroadcastInOrders =
          explicitBroadcasts.length > 0 ||
          rawAllOrders.some((o) => o.status === 'READY_FOR_PICKUP');

        if (!hasBroadcastInOrders) {
          try {
            const bRes = await fetch(`${API_URL}/rider/broadcasts`, { headers });
            if (bRes.ok) {
              const bData = await bRes.json();
              explicitBroadcasts = extractOrdersList(bData);
              if (
                explicitBroadcasts.length === 0 &&
                Array.isArray(bData?.broadcasts)
              ) {
                explicitBroadcasts = bData.broadcasts;
              }
            }
          } catch {
            // Optional fallback endpoint
          }
        }

        if (!hasBroadcastInOrders && explicitBroadcasts.length === 0) {
          try {
            const dRes = await fetch(`${API_URL}/rider/dashboard`, { headers });
            if (dRes.ok) {
              const dData = await dRes.json();
              if (Array.isArray(dData?.broadcasts)) {
                explicitBroadcasts = dData.broadcasts;
              } else if (Array.isArray(dData?.orders)) {
                explicitBroadcasts = dData.orders.filter(
                  (o) => o.status === 'READY_FOR_PICKUP'
                );
              }
            }
          } catch {
            // Optional fallback endpoint
          }
        }

        const formattedOrders = rawAllOrders
          .map(formatOrder)
          .filter((o) => o.id);

        const ongoing = formattedOrders.filter((o) =>
          ['ACCEPTED', 'PICKED_UP', 'ON_THE_WAY'].includes(o.status)
        );
        setActiveMissions(ongoing);

        // Remove any cached socket broadcast that is now assigned/completed/cancelled
        const ongoingIds = new Set(ongoing.map((o) => o.id));
        const nonReadyIds = new Set(
          formattedOrders
            .filter((o) => o.status !== 'READY_FOR_PICKUP')
            .map((o) => o.id)
        );
        nonReadyIds.forEach((id) => socketBroadcastsRef.current.delete(id));

        const apiBroadcasts = [
          ...formattedOrders.filter((o) => o.status === 'READY_FOR_PICKUP'),
          ...explicitBroadcasts.map(formatOrder).filter((o) => o.id),
        ];

        // Deduplicate API broadcasts + preserve recent live socket broadcasts not yet in API list
        const mergedMap = new Map();
        apiBroadcasts.forEach((b) => {
          if (!ongoingIds.has(b.id)) {
            mergedMap.set(b.id, b);
          }
        });
        socketBroadcastsRef.current.forEach((b, id) => {
          if (!ongoingIds.has(id) && !mergedMap.has(id)) {
            mergedMap.set(id, b);
          }
        });

        setBroadcastMissions(Array.from(mergedMap.values()));

        return profileData;
      } catch (error) {
        console.error('Rider sync error:', error);
        setSyncError('Unable to reach the dispatch server. Retrying automatically.');
        return null;
      } finally {
        setLoading(false);
        if (manual) setIsRefreshing(false);
      }
    },
    [formatOrder]
  );

  useEffect(() => {
    let mounted = true;
    const token = localStorage.getItem('token');

    const socket = io(BASE_URL, {
      autoConnect: false,
      auth: token ? { token } : undefined,
      reconnection: true,
      reconnectionAttempts: Infinity,
      reconnectionDelay: 2000,
    });
    socketRef.current = socket;

    let currentProfile = null;

    const handleInboundBroadcast = (orderData) => {
      const formatted = formatOrder(orderData);
      if (!formatted.id) return;

      socketBroadcastsRef.current.set(formatted.id, formatted);
      setBroadcastMissions((prev) => {
        if (prev.some((o) => o.id === formatted.id)) {
          return prev.map((o) => (o.id === formatted.id ? formatted : o));
        }
        return [formatted, ...prev];
      });

      if (isOnlineRef.current && activeCountRef.current === 0) {
        playChime();
      }
    };

    const handleBroadcastRemoved = (payload) => {
      const orderId = payload?.orderId || payload?.id;
      if (!orderId) return;
      socketBroadcastsRef.current.delete(orderId);
      setBroadcastMissions((prev) => prev.filter((o) => o.id !== orderId));
    };

    socket.on('connect', () => {
      if (currentProfile && mounted) {
        joinRooms(socket, currentProfile);
        fetchDashboardState(false);
      }
    });

    socket.on('order_broadcast', handleInboundBroadcast);
    socket.on('new_broadcast', handleInboundBroadcast);
    socket.on('zone_broadcast', handleInboundBroadcast);
    socket.on('broadcast_removed', handleBroadcastRemoved);
    socket.on('order_claimed', handleBroadcastRemoved);

    socket.on('claim_success', () => fetchDashboardState(false));
    socket.on('handshake_complete', () => fetchDashboardState(false));
    socket.on('order_revoked', () => fetchDashboardState(false));

    const initialize = async () => {
      const profile = await fetchDashboardState(false);
      currentProfile = profile;
      if (profile && mounted) {
        socket.connect();
        joinRooms(socket, profile);
      }
    };

    initialize();

    const interval = setInterval(() => {
      fetchDashboardState(false);
    }, 10000);

    return () => {
      mounted = false;
      clearInterval(interval);
      socket.off('connect');
      socket.off('order_broadcast', handleInboundBroadcast);
      socket.off('new_broadcast', handleInboundBroadcast);
      socket.off('zone_broadcast', handleInboundBroadcast);
      socket.off('broadcast_removed', handleBroadcastRemoved);
      socket.off('order_claimed', handleBroadcastRemoved);
      socket.off('claim_success');
      socket.off('handshake_complete');
      socket.off('order_revoked');
      socket.disconnect();
    };
  }, [fetchDashboardState, formatOrder, joinRooms, playChime]);

  const toggleStatus = async () => {
    if (isToggling) return;
    setIsToggling(true);

    try {
      const token = localStorage.getItem('token');
      const res = await fetch(`${API_URL}/rider/status`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
      });

      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        const nextOnline = Boolean(data.is_online);
        setIsOnline(nextOnline);
        setRiderProfile((prev) =>
          prev ? { ...prev, is_online: nextOnline } : prev
        );

        if (nextOnline) {
          toast.success(
            'You are now Online and listening for zone broadcasts.',
            'Status Online'
          );
          if (socketRef.current && riderProfile) {
            if (!socketRef.current.connected) socketRef.current.connect();
            joinRooms(socketRef.current, riderProfile);
          }
          await fetchDashboardState(false);
        } else {
          toast.info(
            'You are now Offline. New dispatches will be paused.',
            'Status Offline'
          );
        }
      } else {
        toast.error(
          data.message || 'Could not update your availability status.',
          'Status Error'
        );
      }
    } catch {
      toast.error(
        'Unable to reach server to change availability.',
        'Connection Error'
      );
    } finally {
      setIsToggling(false);
    }
  };

  const handleAcceptMission = async (orderId) => {
    if (!isOnline) {
      toast.warning(
        'Go Online first before accepting a delivery mission.',
        'Rider Offline'
      );
      return;
    }

    try {
      const token = localStorage.getItem('token');
      const res = await fetch(`${API_URL}/orders/${orderId}/accept`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      });

      const data = await res.json().catch(() => ({}));

      if (res.ok) {
        socketBroadcastsRef.current.delete(orderId);
        setBroadcastMissions((prev) => prev.filter((o) => o.id !== orderId));
        toast.success(
          'Mission claimed! Head to the restaurant for pickup.',
          'Mission Accepted'
        );
        await fetchDashboardState(false);
      } else {
        toast.warning(
          data.message || 'This mission is no longer available.',
          'Assignment Notice'
        );
        socketBroadcastsRef.current.delete(orderId);
        setBroadcastMissions((prev) => prev.filter((o) => o.id !== orderId));
      }
    } catch {
      toast.error(
        'Network issue claiming mission. Please retry.',
        'Connection Error'
      );
    }
  };

  const handleHandover = async (orderId) => {
    try {
      const token = localStorage.getItem('token');
      const res = await fetch(`${API_URL}/orders/${orderId}/handshake`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.message || data.error || 'Failed to register handover');
      }
      toast.success(
        'Food pickup confirmed! Proceed to the customer destination.',
        'Pickup Confirmed'
      );
      await fetchDashboardState(false);
    } catch (error) {
      toast.error(
        error.message || 'Unable to confirm pickup right now. Please retry.',
        'Handover Failed'
      );
    }
  };

  const handleVerifyDelivery = async () => {
    const parsed = otpVerificationSchema.safeParse({ otp: otpValue });
    if (!parsed.success) {
      toast.warning(
        parsed.error.issues[0]?.message || 'PIN must be exactly 4 digits.',
        'Invalid Delivery PIN'
      );
      return;
    }

    setIsVerifying(true);

    try {
      const token = localStorage.getItem('token');
      const res = await fetch(
        `${API_URL}/orders/${currentDeliveryId}/verify-delivery`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ otp: otpValue }),
        }
      );

      const data = await res.json().catch(() => ({}));

      if (res.ok) {
        setOtpModalOpen(false);
        setOtpValue('');
        setCurrentDeliveryId(null);
        toast.success(
          'Delivery confirmed! Delivery fee credited to your wallet.',
          'Mission Completed'
        );
        await fetchDashboardState(false);
      } else {
        toast.error(
          data.error ||
            data.message ||
            'Incorrect 4-digit PIN. Please verify with the customer.',
          'Verification Failed'
        );
      }
    } catch {
      toast.error(
        'Network error verifying delivery PIN. Please check connection and retry.',
        'Connection Error'
      );
    } finally {
      setIsVerifying(false);
    }
  };

  const confirmLogout = () => {
    localStorage.removeItem('token');
    localStorage.removeItem('zamdey_user');
    localStorage.removeItem('zamdey_last_view');
    window.location.reload();
  };

  if (loading) {
    return (
      <div className="h-64 flex flex-col items-center justify-center gap-3">
        <Loader2 className="animate-spin text-slate-900" size={28} />
        <p className="text-xs font-semibold text-slate-500">
          Syncing rider dispatch...
        </p>
      </div>
    );
  }

  const zoneLabel =
    riderProfile?.current_zone ||
    riderProfile?.zone_name ||
    riderProfile?.zone?.name ||
    'Assigned Zone';

  return (
    <div className="max-w-[520px] mx-auto space-y-5 sm:space-y-6 pb-24 px-1 sm:px-4 font-sans">
      {/* HEADER */}
      <div className="flex items-center justify-between px-1">
        <div>
          <h1 className="text-xl sm:text-2xl font-extrabold text-slate-900 tracking-tight">
            Rider Portal
          </h1>
          <p className="text-xs font-medium text-slate-500 mt-0.5">
            {riderProfile?.user?.full_name || 'Active Partner'} · {zoneLabel}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => fetchDashboardState(true)}
            disabled={isRefreshing}
            aria-label="Refresh broadcasts"
            className="w-10 h-10 bg-white text-slate-600 hover:text-indigo-600 rounded-xl flex items-center justify-center shadow-sm border border-slate-200 min-h-[44px] min-w-[44px] cursor-pointer transition-colors"
          >
            <RefreshCw size={17} className={isRefreshing ? 'animate-spin' : ''} />
          </button>
          <button
            type="button"
            onClick={() => setIsLogoutModalOpen(true)}
            aria-label="Sign out"
            className="w-10 h-10 bg-white text-rose-500 hover:bg-rose-50 rounded-xl flex items-center justify-center shadow-sm border border-slate-200 min-h-[44px] min-w-[44px] cursor-pointer transition-colors"
          >
            <LogOut size={17} />
          </button>
        </div>
      </div>

      {/* SYNC ERROR BANNER */}
      {syncError && (
        <div
          role="alert"
          className="p-3.5 rounded-xl border border-amber-200 bg-amber-50 text-amber-900 text-xs font-medium flex items-center justify-between gap-3"
        >
          <div className="flex items-center gap-2">
            <AlertCircle size={16} className="text-amber-600 shrink-0" />
            <span>{syncError}</span>
          </div>
          <button
            type="button"
            onClick={() => fetchDashboardState(true)}
            className="px-2.5 py-1 bg-white border border-amber-200 rounded-lg text-xs font-semibold text-amber-900 hover:bg-amber-100 shrink-0 cursor-pointer"
          >
            Retry
          </button>
        </div>
      )}

      {/* STATUS & WALLET ROW */}
      <div className="grid grid-cols-2 gap-3 sm:gap-4">
        <div
          className={`p-4 rounded-2xl border flex flex-col justify-between min-h-[124px] transition-colors duration-200 ${
            isOnline
              ? 'bg-emerald-600 border-emerald-700 text-white'
              : 'bg-white border-slate-200 text-slate-700'
          }`}
        >
          <div className="flex justify-between items-start gap-2">
            <Power
              size={20}
              className={isOnline ? 'text-emerald-200' : 'text-slate-400'}
            />
            <button
              type="button"
              onClick={toggleStatus}
              disabled={isToggling}
              className={`text-[11px] font-bold px-2.5 py-1.5 rounded-lg border transition-all min-h-[34px] cursor-pointer ${
                isOnline
                  ? 'border-white/30 bg-white/10 text-white hover:bg-white/20'
                  : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
              }`}
            >
              {isToggling ? (
                <Loader2 className="animate-spin" size={13} />
              ) : isOnline ? (
                'Go Offline'
              ) : (
                'Go Online'
              )}
            </button>
          </div>
          <div>
            <h3 className="text-base sm:text-lg font-bold">
              {isOnline ? 'Online' : 'Offline'}
            </h3>
            <p
              className={`text-[11px] ${
                isOnline ? 'text-emerald-100' : 'text-slate-500'
              }`}
            >
              {isOnline ? 'Receiving zone broadcasts' : 'Tap Go Online to claim'}
            </p>
          </div>
        </div>

        <div className="bg-slate-900 p-4 rounded-2xl text-white shadow-sm min-h-[124px] flex flex-col justify-between relative overflow-hidden">
          <div className="flex items-center justify-between">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              Wallet Balance
            </p>
            <Wallet size={18} className="text-emerald-400" />
          </div>
          <h3 className="text-xl sm:text-2xl font-extrabold tabular-nums tracking-tight truncate">
            {(riderProfile?.wallet_balance ?? 0).toLocaleString()}{' '}
            <span className="text-xs font-semibold text-slate-400">FRS</span>
          </h3>
        </div>
      </div>

      {/* OFFLINE NOTICE */}
      {!isOnline && broadcastMissions.length === 0 && activeMissions.length === 0 && (
        <div className="p-5 bg-white rounded-2xl border border-slate-200 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div>
            <p className="text-sm font-bold text-slate-900">
              You are currently Offline
            </p>
            <p className="text-xs text-slate-500 mt-0.5">
              Go Online to accept incoming restaurant pickup broadcasts in your zone.
            </p>
          </div>
          <button
            type="button"
            onClick={toggleStatus}
            disabled={isToggling}
            className="px-4 py-2.5 bg-emerald-600 text-white rounded-xl text-xs font-bold hover:bg-emerald-700 transition-colors shrink-0 min-h-[42px] cursor-pointer"
          >
            Go Online Now
          </button>
        </div>
      )}

      {/* VENDOR BROADCASTS (Always displayed when broadcasts exist) */}
      {broadcastMissions.length > 0 && (
        <div className="space-y-3">
          <div className="flex items-center justify-between px-1">
            <div className="flex items-center gap-2">
              <Radar size={16} className="text-indigo-600" />
              <span className="text-xs font-bold text-slate-900 uppercase tracking-wider">
                Vendor Broadcasts ({broadcastMissions.length})
              </span>
            </div>
            {!isOnline && (
              <button
                type="button"
                onClick={toggleStatus}
                className="text-xs font-semibold text-emerald-700 hover:underline cursor-pointer"
              >
                Go Online to Accept
              </button>
            )}
          </div>

          <div className="space-y-3.5">
            {broadcastMissions.map((mission) => (
              <div
                key={mission.id}
                className="bg-white border border-indigo-200 rounded-2xl p-5 shadow-sm"
              >
                <div className="flex justify-between items-start gap-2 mb-3">
                  <div>
                    <span className="text-xs font-bold text-indigo-700">
                      Ready for Pickup
                    </span>
                    <span className="text-slate-300 mx-1.5">·</span>
                    <span className="text-xs font-mono font-semibold text-slate-500">
                      #{mission.ticket}
                    </span>
                  </div>
                  {mission.payout > 0 && (
                    <span className="text-sm font-extrabold text-emerald-700 tabular-nums">
                      {mission.payout.toLocaleString()} FRS
                    </span>
                  )}
                </div>

                <div className="space-y-3 mb-5">
                  <div className="flex items-start gap-2.5">
                    <Store size={16} className="text-indigo-600 mt-0.5 shrink-0" />
                    <div>
                      <p className="text-[11px] font-semibold text-slate-400">
                        Pickup Restaurant
                      </p>
                      <p className="text-sm font-bold text-slate-900 leading-tight">
                        {mission.restaurant}
                      </p>
                      {mission.pickupAddress && (
                        <p className="text-xs text-slate-500 mt-0.5">
                          {mission.pickupAddress}
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="flex items-start gap-2.5">
                    <MapPin size={16} className="text-slate-400 mt-0.5 shrink-0" />
                    <div>
                      <p className="text-[11px] font-semibold text-slate-400">
                        Delivery Destination
                      </p>
                      <p className="text-sm font-semibold text-slate-800 leading-tight">
                        {mission.location}
                      </p>
                    </div>
                  </div>

                  {mission.instructions && (
                    <p className="text-xs text-slate-600 bg-slate-50 border border-slate-100 rounded-lg p-2.5">
                      Note: {mission.instructions}
                    </p>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => handleAcceptMission(mission.id)}
                  disabled={activeMissions.length > 0}
                  className="w-full py-3.5 bg-slate-900 text-white rounded-xl font-bold text-xs uppercase tracking-wider flex items-center justify-center gap-2 hover:bg-indigo-700 transition-colors disabled:opacity-50 disabled:cursor-not-allowed min-h-[46px] cursor-pointer"
                >
                  <Layers size={16} />
                  {activeMissions.length > 0
                    ? 'Complete Active Mission First'
                    : !isOnline
                      ? 'Go Online to Accept'
                      : 'Accept Mission'}
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ACTIVE MISSIONS */}
      {activeMissions.length > 0 && (
        <div className="space-y-3.5">
          <h4 className="text-xs font-bold text-slate-900 uppercase tracking-wider flex items-center gap-2 px-1">
            <Navigation size={14} className="text-indigo-600" /> Active Mission
          </h4>

          {activeMissions.map((order) => (
            <div
              key={order.id}
              className="bg-white border border-slate-200 rounded-2xl p-5 shadow-sm"
            >
              <div className="flex justify-between items-start mb-4 border-b border-slate-100 pb-3.5">
                <div>
                  <span className="text-xs font-bold text-indigo-600 uppercase">
                    {order.status.replace(/_/g, ' ')}
                  </span>
                  <h5 className="text-lg font-extrabold text-slate-900 mt-0.5">
                    {order.restaurant}
                  </h5>
                </div>
                <div className="text-right">
                  <span className="block text-[11px] font-medium text-slate-400">
                    Ticket
                  </span>
                  <span className="block text-sm font-mono font-bold text-slate-700">
                    #{order.ticket}
                  </span>
                </div>
              </div>

              <div className="space-y-3.5 mb-5">
                {order.pickupAddress && (
                  <div className="flex gap-3">
                    <div className="w-8 h-8 rounded-full bg-indigo-50 flex items-center justify-center shrink-0">
                      <Store size={15} className="text-indigo-600" />
                    </div>
                    <div>
                      <p className="text-[11px] font-semibold text-slate-400">
                        Pickup Address
                      </p>
                      <p className="text-sm font-semibold text-slate-800 leading-tight">
                        {order.pickupAddress}
                      </p>
                    </div>
                  </div>
                )}

                <div className="flex gap-3">
                  <div className="w-8 h-8 rounded-full bg-slate-100 flex items-center justify-center shrink-0">
                    <MapPin size={15} className="text-slate-500" />
                  </div>
                  <div>
                    <p className="text-[11px] font-semibold text-slate-400">
                      Customer Destination
                    </p>
                    <p className="text-sm font-semibold text-slate-800 leading-tight">
                      {order.location}
                    </p>
                  </div>
                </div>

                {!order.isLocked && (
                  <div className="flex gap-3">
                    <div className="w-8 h-8 rounded-full bg-slate-100 flex items-center justify-center shrink-0">
                      <MessageSquare size={15} className="text-slate-500" />
                    </div>
                    <div className="w-full">
                      <p className="text-[11px] font-semibold text-slate-400">
                        Client Details
                      </p>
                      <div className="flex justify-between items-center mt-0.5">
                        <p className="text-sm font-bold text-slate-800">
                          {order.clientName}
                        </p>
                        {order.clientPhone && (
                          <div className="flex gap-2">
                            <a
                              href={`tel:${order.clientPhone}`}
                              aria-label="Call customer"
                              className="w-9 h-9 rounded-full bg-slate-100 flex items-center justify-center text-slate-700 hover:bg-slate-200"
                            >
                              <Phone size={14} />
                            </a>
                            <a
                              href={getWhatsAppLink(order.clientPhone)}
                              target="_blank"
                              rel="noreferrer"
                              aria-label="WhatsApp customer"
                              className="w-9 h-9 rounded-full bg-emerald-100 flex items-center justify-center text-emerald-700 hover:bg-emerald-200"
                            >
                              <MessageCircle size={14} />
                            </a>
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                )}
              </div>

              {order.status === 'ACCEPTED' && (
                <div className="w-full bg-amber-50 text-amber-800 py-3.5 rounded-xl border border-amber-200 font-semibold flex items-center justify-center gap-2.5 px-4 text-xs">
                  <Loader2 size={15} className="animate-spin shrink-0" />
                  <span>Head to kitchen. Waiting for vendor handover.</span>
                </div>
              )}

              {order.status === 'PICKED_UP' && (
                <div className="space-y-2.5">
                  <p className="text-xs font-medium text-slate-500 text-center">
                    Vendor has marked the order as handed over.
                  </p>
                  <button
                    type="button"
                    onClick={() => handleHandover(order.id)}
                    className="w-full bg-indigo-600 text-white py-3.5 rounded-xl font-bold flex items-center justify-center gap-2 text-xs uppercase tracking-wider hover:bg-indigo-700 transition-colors min-h-[46px] cursor-pointer"
                  >
                    <Box size={17} /> Confirm: I Have The Food
                  </button>
                </div>
              )}

              {order.status === 'ON_THE_WAY' && (
                <button
                  type="button"
                  onClick={() => {
                    setCurrentDeliveryId(order.id);
                    setOtpModalOpen(true);
                  }}
                  className="w-full bg-emerald-600 text-white py-3.5 rounded-xl font-bold flex items-center justify-center gap-2 text-xs uppercase tracking-wider hover:bg-emerald-700 transition-colors min-h-[46px] cursor-pointer"
                >
                  <ShieldCheck size={17} /> Verify Delivery PIN
                </button>
              )}
            </div>
          ))}
        </div>
      )}

      {/* EMPTY STATE */}
      {isOnline && broadcastMissions.length === 0 && activeMissions.length === 0 && (
        <div className="p-10 text-center bg-white rounded-2xl border border-dashed border-slate-200 mt-4">
          <Radar className="mx-auto text-indigo-400 mb-3" size={40} />
          <p className="text-sm font-bold text-slate-700">
            Listening for vendor broadcasts
          </p>
          <p className="text-xs text-slate-400 mt-1">
            New pickup missions in {zoneLabel} will appear here automatically.
          </p>
        </div>
      )}

      {/* OTP ESCROW MODAL */}
      {otpModalOpen && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-4">
          <div
            className="absolute inset-0 bg-slate-900/75 backdrop-blur-sm"
            onClick={() => !isVerifying && setOtpModalOpen(false)}
          />
          <div className="bg-white rounded-2xl p-6 sm:p-8 w-full max-w-sm relative z-10 shadow-2xl border border-slate-200">
            <div className="text-center">
              <div className="w-14 h-14 bg-emerald-100 rounded-full flex items-center justify-center mx-auto mb-4">
                <Key size={22} className="text-emerald-700" />
              </div>
              <h3 className="text-lg font-bold text-slate-900">Delivery PIN</h3>
              <p className="text-xs text-slate-500 mt-1.5 mb-5">
                Ask the customer for their 4-digit PIN to complete delivery and release payment.
              </p>

              <input
                type="text"
                inputMode="numeric"
                maxLength={4}
                value={otpValue}
                onChange={(e) => setOtpValue(e.target.value.replace(/\D/g, ''))}
                className="w-full text-center text-3xl font-bold font-mono tracking-[0.5em] text-slate-900 bg-slate-50 border border-slate-200 rounded-xl py-3.5 focus:border-emerald-600 focus:outline-none"
                placeholder="••••"
              />

              <div className="grid grid-cols-2 gap-3 w-full pt-5">
                <button
                  type="button"
                  onClick={() => {
                    setOtpModalOpen(false);
                    setOtpValue('');
                  }}
                  disabled={isVerifying}
                  className="py-3 rounded-xl font-semibold text-xs bg-slate-100 text-slate-700 hover:bg-slate-200 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleVerifyDelivery}
                  disabled={isVerifying || otpValue.length !== 4}
                  className="py-3 rounded-xl font-semibold text-xs bg-emerald-600 text-white hover:bg-emerald-700 disabled:opacity-50 flex justify-center items-center gap-2 cursor-pointer"
                >
                  {isVerifying ? (
                    <Loader2 className="animate-spin" size={16} />
                  ) : (
                    'Verify & Complete'
                  )}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* LOGOUT MODAL */}
      {isLogoutModalOpen && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-4">
          <div
            className="absolute inset-0 bg-slate-900/60 backdrop-blur-sm"
            onClick={() => setIsLogoutModalOpen(false)}
          />
          <div className="bg-white rounded-2xl p-6 sm:p-8 w-full max-w-sm relative z-10 shadow-2xl border border-slate-200">
            <div className="text-center">
              <h3 className="text-lg font-bold text-slate-900">Sign Out?</h3>
              <p className="text-xs text-slate-500 mt-1">
                You will stop receiving live dispatch alerts on this device.
              </p>
              <div className="grid grid-cols-2 gap-3 w-full pt-6">
                <button
                  type="button"
                  onClick={() => setIsLogoutModalOpen(false)}
                  className="py-3 rounded-xl font-semibold text-xs bg-slate-100 text-slate-700 hover:bg-slate-200 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={confirmLogout}
                  className="py-3 rounded-xl font-semibold text-xs bg-rose-600 text-white hover:bg-rose-700 cursor-pointer"
                >
                  Sign Out
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}