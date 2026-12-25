import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import {
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
} from 'recharts';
import {
  TrendingUp,
  DollarSign,
  Package,
  Clock,
  Loader2,
  ArrowUpRight,
  Wallet,
  AlertCircle,
  X,
  Banknote,
  Activity,
  CheckCircle2,
  XCircle,
  RefreshCw,
  ShieldCheck,
} from 'lucide-react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { io } from 'socket.io-client';
import { useToast } from '../../context/ToastContext';
import { FormError, FormLabel } from '../../components/FormField';
import { API_URL, BASE_URL, notifySessionExpired, getFriendlyErrorMessage } from '../../config';

const SALES_STAT_COLORS = {
  emerald: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  indigo: 'bg-indigo-50 text-indigo-700 border-indigo-200',
  blue: 'bg-blue-50 text-blue-700 border-blue-200',
  slate: 'bg-slate-100 text-slate-700 border-slate-200',
};

function StatCard({ label, value, sub, icon: Icon, color = 'slate' }) {
  const badgeClass = SALES_STAT_COLORS[color] || SALES_STAT_COLORS.slate;
  return (
    <div className="bg-white p-5 rounded-2xl border border-slate-200 flex flex-col justify-between gap-4">
      <div className="flex items-start justify-between gap-3">
        <p className="text-xs font-medium text-slate-500">{label}</p>
        <div className={`w-9 h-9 rounded-xl border flex items-center justify-center shrink-0 ${badgeClass}`}>
          <Icon size={17} />
        </div>
      </div>
      <div>
        <h3 className="text-2xl font-bold text-slate-900 tracking-tight tabular-nums">{value}</h3>
        {sub && <p className="text-xs text-slate-500 mt-1 tabular-nums">{sub}</p>}
      </div>
    </div>
  );
}

function CustomTooltip({ active, payload, label }) {
  if (active && payload && payload.length) {
    return (
      <div className="bg-slate-900 text-white px-4 py-3 rounded-xl shadow-lg border border-slate-800">
        <p className="text-[11px] font-medium text-slate-400 mb-1 flex items-center gap-1.5">
          <Clock size={11} /> {label}
        </p>
        <p className="text-base font-bold text-white tabular-nums">
          {Math.round(Number(payload[0].value) || 0).toLocaleString()}{' '}
          <span className="text-xs font-medium text-slate-400">XAF</span>
        </p>
        <p className="text-[11px] font-medium text-emerald-400 mt-1">Net Food Sales</p>
      </div>
    );
  }
  return null;
}

function getVendorPayoutStatusMeta(status) {
  const s = String(status || 'PENDING').toUpperCase();
  if (s === 'COMPLETED' || s === 'PAID' || s === 'APPROVED') {
    return { textClass: 'text-emerald-700', label: 'Paid', kind: 'PAID' };
  }
  if (s === 'CANCELLED' || s === 'REJECTED') {
    return { textClass: 'text-rose-700', label: 'Refunded', kind: 'REJECTED' };
  }
  if (s === 'FAILED') {
    return { textClass: 'text-rose-700', label: 'Failed', kind: 'FAILED' };
  }
  if (s === 'PROCESSING') {
    return { textClass: 'text-blue-700', label: 'Processing', kind: 'PROCESSING' };
  }
  return { textClass: 'text-amber-700', label: 'Pending Approval', kind: 'PENDING' };
}

const formatSafeDateTime = (value) => {
  if (!value) return '—';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString();
};

const formatSafeShortDateTime = (value) => {
  if (!value) return '—';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString([], {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
};

const formatSafeDate = (value) => {
  if (!value) return '—';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString();
};

export default function Sales({ user, onNavigateSettings }) {
  const toast = useToast();
  const [data, setData] = useState(null);
  const [profile, setProfile] = useState(null);
  const [payoutRequests, setPayoutRequests] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadError, setLoadError] = useState(null);
  const [period, setPeriod] = useState('7 Days');
  const [isWithdrawModalOpen, setIsWithdrawModalOpen] = useState(false);
  const profileIdRef = useRef(null);
  const isMountedRef = useRef(true);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  const fetchData = useCallback(
    async (manual = false) => {
      if (manual) setRefreshing(true);
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 15000);
      try {
        const token = localStorage.getItem('token');
        if (!token) {
          if (isMountedRef.current) {
            setLoading(false);
            setRefreshing(false);
          }
          notifySessionExpired();
          return;
        }

        const headers = { Authorization: `Bearer ${token}` };
        const [statsRes, profileRes, requestsRes] = await Promise.all([
          fetch(`${API_URL}/restaurant/stats`, { headers, signal: controller.signal }),
          fetch(`${API_URL}/restaurant/profile`, { headers, signal: controller.signal }),
          fetch(`${API_URL}/restaurant/payout-requests`, { headers, signal: controller.signal }).catch(() => null),
        ]);

        if (!isMountedRef.current) return;

        if (
          statsRes.status === 401 ||
          profileRes.status === 401 ||
          requestsRes?.status === 401
        ) {
          notifySessionExpired();
          return;
        }

        const errors = [];
        let statsJson = null;
        if (statsRes.ok) {
          statsJson = await statsRes.json().catch(() => ({}));
          if (isMountedRef.current) setData(statsJson);
        } else {
          const errBody = await statsRes.json().catch(() => ({}));
          errors.push(
            `Stats HTTP ${statsRes.status}: ${getFriendlyErrorMessage(
              errBody?.message || errBody?.error,
              'Could not load earnings stats.',
              statsRes.status
            )}`
          );
        }

        if (profileRes.ok) {
          const profileJson = await profileRes.json().catch(() => null);
          if (profileJson && isMountedRef.current) {
            const resolvedProfile = profileJson.profile || profileJson.restaurant || profileJson;
            setProfile(resolvedProfile);
            profileIdRef.current = resolvedProfile?.id || null;
          }
        } else {
          const errBody = await profileRes.json().catch(() => ({}));
          errors.push(
            `Profile HTTP ${profileRes.status}: ${getFriendlyErrorMessage(
              errBody?.message || errBody?.error,
              'Could not load restaurant profile.',
              profileRes.status
            )}`
          );
        }

        if (requestsRes && requestsRes.ok) {
          const reqPayload = await requestsRes.json().catch(() => []);
          const list = Array.isArray(reqPayload) ? reqPayload : reqPayload?.requests || [];
          if (isMountedRef.current) setPayoutRequests(Array.isArray(list) ? list : []);
        } else if (Array.isArray(statsJson?.payout_requests)) {
          if (isMountedRef.current) setPayoutRequests(statsJson.payout_requests);
        } else if (requestsRes && !requestsRes.ok) {
          const errBody = await requestsRes.json().catch(() => ({}));
          errors.push(
            `Payouts HTTP ${requestsRes.status}: ${getFriendlyErrorMessage(
              errBody?.message || errBody?.error,
              'Could not load withdrawal requests.',
              requestsRes.status
            )}`
          );
        }

        if (isMountedRef.current) setLoadError(errors.length > 0 ? errors.join(' · ') : null);
      } catch (error) {
        if (!isMountedRef.current) return;
        console.error('Fetch error:', error);
        const msg =
          error?.name === 'AbortError'
            ? 'Request timed out syncing financial ledger.'
            : 'Could not sync latest financial ledger.';
        setLoadError(msg);
        if (manual) {
          toast.error(msg, 'Sync Error');
        }
      } finally {
        clearTimeout(timeoutId);
        if (isMountedRef.current) {
          setLoading(false);
          setRefreshing(false);
        }
      }
    },
    [toast]
  );

  useEffect(() => {
    fetchData(false);
  }, [fetchData]);

  useEffect(() => {
    const token = localStorage.getItem('token');
    if (!token) return undefined;

    const socket = io(BASE_URL, {
      auth: { token },
      reconnection: true,
      transports: ['websocket', 'polling'],
    });

    const joinRooms = () => {
      if (user?.id) {
        socket.emit('join_profile_room', { role: 'RESTAURANT', profileId: user.id });
        socket.emit('join_profile_room', { role: 'restaurant', profileId: user.id });
      }
      const profileId = user?.profile_id || profileIdRef.current;
      if (profileId) {
        socket.emit('join_profile_room', { role: 'RESTAURANT', profileId });
        socket.emit('join_profile_room', { role: 'restaurant', profileId });
        socket.emit('join_vendor_room', profileId);
      }
    };

    const handlePayoutEvent = (payload) => {
      if (!payload?.type || payload.type === 'PAYOUT_UPDATE') {
        fetchData(false);
      }
    };

    const handlePayoutUpdated = () => fetchData(false);

    socket.on('connect', joinRooms);
    if (socket.connected) joinRooms();
    socket.on('new_notification', handlePayoutEvent);
    socket.on('payout_updated', handlePayoutUpdated);

    return () => {
      socket.off('connect', joinRooms);
      socket.off('new_notification', handlePayoutEvent);
      socket.off('payout_updated', handlePayoutUpdated);
      socket.disconnect();
    };
  }, [fetchData, user?.id, user?.profile_id]);

  const chartData = useMemo(() => {
    if (!Array.isArray(data?.orders)) return [];

    const now = new Date();
    const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const map = new Map();

    const getBucketKey = (date) => {
      if (period === '7 Days' || period === '1 Month') {
        return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(
          date.getDate()
        ).padStart(2, '0')}`;
      }
      return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
    };

    const getDisplayLabel = (date) => {
      if (period === '7 Days') return date.toLocaleDateString('en-US', { weekday: 'short' });
      if (period === '1 Month')
        return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
      return date.toLocaleDateString('en-US', { month: 'short', year: 'numeric' });
    };

    if (period === '7 Days') {
      for (let i = 6; i >= 0; i--) {
        const d = new Date(todayStart);
        d.setDate(d.getDate() - i);
        map.set(getBucketKey(d), { name: getDisplayLabel(d), value: 0 });
      }
    } else if (period === '1 Month') {
      for (let i = 29; i >= 0; i--) {
        const d = new Date(todayStart);
        d.setDate(d.getDate() - i);
        map.set(getBucketKey(d), { name: getDisplayLabel(d), value: 0 });
      }
    } else if (period === '6 Months') {
      for (let i = 5; i >= 0; i--) {
        const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
        map.set(getBucketKey(d), { name: getDisplayLabel(d), value: 0 });
      }
    }

    data.orders
      .filter((o) => String(o?.status || '').toUpperCase() === 'DELIVERED')
      .forEach((order) => {
        const date = new Date(order.created_at);
        if (Number.isNaN(date.getTime())) return;
        const orderDayStart = new Date(date.getFullYear(), date.getMonth(), date.getDate());
        const amount = Number(order.restaurant_profit) || 0;

        const diffDays = Math.round((todayStart - orderDayStart) / (1000 * 60 * 60 * 24));
        const diffMonths =
          (now.getFullYear() - date.getFullYear()) * 12 + now.getMonth() - date.getMonth();

        let include = false;
        if (period === '7 Days' && diffDays >= 0 && diffDays < 7) include = true;
        else if (period === '1 Month' && diffDays >= 0 && diffDays < 30) include = true;
        else if (period === '6 Months' && diffMonths >= 0 && diffMonths < 6) include = true;
        else if (period === 'All Time') include = true;

        if (include) {
          const key = getBucketKey(date);
          if (period === 'All Time' && !map.has(key)) {
            map.set(key, { name: getDisplayLabel(date), value: 0, sortTime: date.getTime() });
          }
          if (map.has(key)) {
            const entry = map.get(key);
            entry.value += amount;
          }
        }
      });

    if (period === 'All Time') {
      return Array.from(map.values())
        .sort((a, b) => (a.sortTime || 0) - (b.sortTime || 0))
        .map(({ name, value }) => ({ name, value }));
    }

    return Array.from(map.values());
  }, [data, period]);

  const availableBalance = Math.max(0, Math.floor(Number(data?.net_earnings) || 0));
  const pendingPayoutTotal = useMemo(
    () =>
      payoutRequests
        .filter((r) => ['PENDING', 'PROCESSING'].includes(String(r.status || '').toUpperCase()))
        .reduce((sum, r) => sum + (Number(r.amount) || 0), 0),
    [payoutRequests]
  );

  const periodTotal = useMemo(
    () => Math.round(chartData.reduce((acc, item) => acc + (Number(item.value) || 0), 0)),
    [chartData]
  );

  if (loading) {
    return (
      <div className="max-w-7xl mx-auto pb-20 font-sans space-y-6">
        <div className="border-b border-slate-200 pb-5 animate-pulse flex justify-between items-end">
          <div className="space-y-2">
            <div className="h-7 w-48 bg-slate-200 rounded-lg" />
            <div className="h-4 w-64 bg-slate-100 rounded" />
          </div>
          <div className="h-10 w-32 bg-slate-200 rounded-xl" />
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="h-28 bg-white border border-slate-200 rounded-2xl animate-pulse" />
          ))}
        </div>
        <div className="h-80 bg-white border border-slate-200 rounded-2xl animate-pulse" />
      </div>
    );
  }

  return (
    <div className="max-w-7xl mx-auto space-y-6 pb-20 font-sans">
      {/* Header */}
      <div className="flex flex-col xl:flex-row xl:items-end justify-between gap-4 border-b border-slate-200 pb-5">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 tracking-tight normal-case">
            Earnings &amp; Payouts
          </h1>
          <p className="text-sm text-slate-500 mt-1 tabular-nums">
            <span>Net food revenue</span>
            {pendingPayoutTotal > 0 && (
              <>
                <span aria-hidden="true"> · </span>
                <span className="text-amber-700 font-medium">
                  {Math.round(pendingPayoutTotal).toLocaleString()} XAF in active payout
                </span>
              </>
            )}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div
            role="tablist"
            aria-label="Chart time period"
            className="flex items-center p-1 bg-slate-100 rounded-xl border border-slate-200/70 overflow-x-auto"
          >
            {['7 Days', '1 Month', '6 Months', 'All Time'].map((p) => {
              const isActive = period === p;
              return (
                <button
                  key={p}
                  type="button"
                  role="tab"
                  aria-selected={isActive}
                  onClick={() => setPeriod(p)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 min-h-[36px] cursor-pointer ${
                    isActive
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {p}
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={() => fetchData(true)}
            disabled={refreshing}
            className="flex items-center justify-center gap-1.5 px-3.5 py-2.5 bg-white border border-slate-200 text-slate-700 rounded-xl text-xs font-semibold hover:bg-slate-50 transition-colors min-h-[42px] whitespace-nowrap cursor-pointer disabled:opacity-50"
          >
            <RefreshCw size={14} className={refreshing ? 'animate-spin' : ''} />
            Sync
          </button>

          <button
            type="button"
            onClick={() => setIsWithdrawModalOpen(true)}
            className="flex items-center justify-center gap-1.5 px-4 py-2.5 bg-slate-900 hover:bg-emerald-600 text-white rounded-xl text-xs font-semibold transition-colors min-h-[42px] whitespace-nowrap cursor-pointer"
          >
            <Banknote size={15} /> Cash Out
          </button>
        </div>
      </div>

      {loadError && (
        <div
          role="alert"
          className="p-4 rounded-2xl border border-amber-200 bg-amber-50 text-amber-900 text-xs font-medium flex flex-col sm:flex-row sm:items-center justify-between gap-3"
        >
          <div className="flex items-start sm:items-center gap-2.5">
            <AlertCircle size={16} className="text-amber-600 shrink-0 mt-0.5 sm:mt-0" />
            <span>{loadError}</span>
          </div>
          <button
            type="button"
            onClick={() => fetchData(true)}
            disabled={refreshing}
            className="px-3.5 py-2 bg-white border border-amber-200 rounded-xl text-xs font-semibold text-amber-900 hover:bg-amber-100 shrink-0 cursor-pointer disabled:opacity-50"
          >
            Retry
          </button>
        </div>
      )}

      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard
          label="Available Balance"
          value={`${availableBalance.toLocaleString()} XAF`}
          sub={
            pendingPayoutTotal > 0
              ? `${Math.round(pendingPayoutTotal).toLocaleString()} XAF reserved`
              : 'Ready for withdrawal'
          }
          icon={Wallet}
          color="emerald"
        />
        <StatCard
          label="Lifetime Earnings"
          value={`${Math.round(Number(data?.lifetime_earnings) || 0).toLocaleString()} XAF`}
          sub="Total net food sales"
          icon={Banknote}
          color="indigo"
        />
        <StatCard
          label="Active Orders"
          value={data?.active_count || 0}
          sub="Currently in progress"
          icon={Activity}
          color="blue"
        />
        <StatCard
          label="Completed Orders"
          value={data?.completed_count || 0}
          sub="Lifetime delivered"
          icon={Package}
          color="slate"
        />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Net Profit Trend Chart */}
        <div className="lg:col-span-8 bg-white p-6 rounded-2xl border border-slate-200 flex flex-col">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-6">
            <div>
              <h2 className="text-base font-bold text-slate-900">Net Profit Trend</h2>
              <p className="text-xs text-slate-500 mt-0.5">Food sales · {period}</p>
            </div>
            <span className="inline-flex items-center gap-1.5 text-sm font-bold text-emerald-700 tabular-nums whitespace-nowrap">
              <TrendingUp size={15} /> +{periodTotal.toLocaleString()} XAF
            </span>
          </div>

          <div className="w-full min-w-0 h-[260px] sm:h-[320px]">
            <ResponsiveContainer width="100%" height="100%" minWidth={0}>
              <AreaChart data={chartData} margin={{ top: 10, right: 10, left: -16, bottom: 0 }}>
                <defs>
                  <linearGradient id="colorProfit" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#10B981" stopOpacity={0.28} />
                    <stop offset="95%" stopColor="#10B981" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#F1F5F9" />
                <XAxis
                  dataKey="name"
                  axisLine={false}
                  tickLine={false}
                  tick={{ fontSize: 11, fontWeight: 600, fill: '#64748B' }}
                  dy={10}
                />
                <YAxis
                  axisLine={false}
                  tickLine={false}
                  tick={{ fontSize: 11, fontWeight: 600, fill: '#64748B' }}
                  tickFormatter={(v) => `${v > 0 ? v / 1000 + 'k' : '0'}`}
                />
                <Tooltip
                  content={<CustomTooltip />}
                  cursor={{ stroke: '#10B981', strokeWidth: 1.5, strokeDasharray: '4 4' }}
                />
                <Area
                  type="monotone"
                  dataKey="value"
                  stroke="#10B981"
                  strokeWidth={3}
                  fillOpacity={1}
                  fill="url(#colorProfit)"
                  activeDot={{ r: 6, strokeWidth: 2, stroke: '#ffffff', fill: '#10B981' }}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Settled Ledger */}
        <div className="lg:col-span-4 bg-white rounded-2xl border border-slate-200 flex flex-col overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between bg-slate-50/70">
            <div>
              <h2 className="text-sm font-bold text-slate-900">Settled Ledger</h2>
              <p className="text-xs text-slate-500 mt-0.5">Recent delivered orders</p>
            </div>
            <ArrowUpRight size={16} className="text-slate-400" />
          </div>

          <div className="flex-1 overflow-y-auto divide-y divide-slate-100 max-h-[380px]">
            {(Array.isArray(data?.orders) ? data.orders : [])
              .filter((o) => String(o?.status || '').toUpperCase() === 'DELIVERED')
              .slice(0, 10)
              .map((order) => (
                <div key={order.id} className="px-5 py-3.5 flex justify-between items-center gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-8 h-8 rounded-lg bg-emerald-50 border border-emerald-200 flex items-center justify-center text-emerald-700 shrink-0">
                      <DollarSign size={15} />
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-slate-900 truncate tabular-nums">
                        #{order.ticket_number}
                      </p>
                      <p className="text-[11px] text-slate-500 tabular-nums">
                        {formatSafeShortDateTime(order.created_at)}
                      </p>
                    </div>
                  </div>
                  <div className="text-right shrink-0 tabular-nums">
                    <p className="text-sm font-bold text-emerald-700">
                      +{Math.round(Number(order.restaurant_profit || 0)).toLocaleString()} XAF
                    </p>
                    <p className="text-[11px] text-slate-400">Settled</p>
                  </div>
                </div>
              ))}

            {(!Array.isArray(data?.orders) || data.orders.filter((o) => String(o?.status || '').toUpperCase() === 'DELIVERED').length === 0) && (
              <div className="text-center py-14 px-4">
                <Wallet size={30} className="mx-auto text-slate-300 mb-2" />
                <p className="text-xs font-semibold text-slate-600">No settled orders yet</p>
                <p className="text-xs text-slate-400 mt-0.5">
                  Completed deliveries will appear here.
                </p>
              </div>
            )}
          </div>
        </div>

        {/* Withdrawal Requests History */}
        <div className="lg:col-span-12 bg-white rounded-2xl border border-slate-200 overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2 bg-slate-50/70">
            <div>
              <h2 className="text-sm font-bold text-slate-900">Withdrawal History</h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Track Mobile Money cash-out requests and refunds
              </p>
            </div>
            {profile?.momo_number && (
              <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-700 tabular-nums">
                <ShieldCheck size={14} className="text-emerald-600" />
                {profile.momo_provider} · {profile.momo_number}
              </span>
            )}
          </div>

          {payoutRequests.length > 0 ? (
            <>
              {/* Desktop Table */}
              <div className="hidden md:block overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead className="bg-slate-50 border-b border-slate-200">
                    <tr>
                      <th className="px-6 py-3.5 font-semibold text-[11px] uppercase tracking-wider text-slate-500">
                        Requested
                      </th>
                      <th className="px-4 py-3.5 font-semibold text-[11px] uppercase tracking-wider text-slate-500">
                        MoMo Destination
                      </th>
                      <th className="px-4 py-3.5 text-right font-semibold text-[11px] uppercase tracking-wider text-slate-500">
                        Amount
                      </th>
                      <th className="px-4 py-3.5 font-semibold text-[11px] uppercase tracking-wider text-slate-500">
                        Status
                      </th>
                      <th className="px-6 py-3.5 text-right font-semibold text-[11px] uppercase tracking-wider text-slate-500">
                        Processed
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-sm">
                    {payoutRequests.map((req) => {
                      const statusMeta = getVendorPayoutStatusMeta(req.status);
                      const provider = req.momo_provider || profile?.momo_provider || 'MoMo';
                      const number = req.momo_number || profile?.momo_number || 'Configured';
                      const accountName = req.momo_account_name || profile?.momo_account_name;

                      return (
                        <tr key={req.id} className="hover:bg-slate-50/90 transition-colors">
                          <td className="px-6 py-3.5 font-medium text-slate-700 tabular-nums whitespace-nowrap">
                            {formatSafeDateTime(req.created_at)}
                          </td>
                          <td className="px-4 py-3.5 whitespace-nowrap">
                            <p className="font-medium text-slate-900 tabular-nums">
                              {provider} · {number}
                            </p>
                            {accountName && (
                              <p className="text-xs text-slate-500 truncate max-w-[200px]">
                                {accountName}
                              </p>
                            )}
                          </td>
                          <td className="px-4 py-3.5 text-right font-bold text-slate-900 tabular-nums whitespace-nowrap">
                            {Math.round(Number(req.amount) || 0).toLocaleString()}{' '}
                            <span className="text-xs font-medium text-slate-500">XAF</span>
                          </td>
                          <td className="px-4 py-3.5 whitespace-nowrap">
                            <span
                              className={`inline-flex items-center gap-1.5 text-xs font-semibold ${statusMeta.textClass}`}
                            >
                              {statusMeta.kind === 'PAID' ? (
                                <CheckCircle2 size={13} />
                              ) : statusMeta.kind === 'REJECTED' || statusMeta.kind === 'FAILED' ? (
                                <XCircle size={13} />
                              ) : statusMeta.kind === 'PROCESSING' ? (
                                <Loader2 size={13} className="animate-spin" />
                              ) : (
                                <Clock size={13} />
                              )}
                              {statusMeta.label}
                            </span>
                          </td>
                          <td className="px-6 py-3.5 text-right text-xs text-slate-500 tabular-nums whitespace-nowrap">
                            {req.processed_at ? formatSafeDate(req.processed_at) : '—'}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* Mobile List */}
              <div className="md:hidden divide-y divide-slate-100">
                {payoutRequests.map((req) => {
                  const statusMeta = getVendorPayoutStatusMeta(req.status);
                  const provider = req.momo_provider || profile?.momo_provider || 'MoMo';
                  const number = req.momo_number || profile?.momo_number || 'Configured';
                  return (
                    <div key={req.id} className="p-4 flex justify-between items-start gap-3">
                      <div className="min-w-0">
                        <p className="text-sm font-bold text-slate-900 tabular-nums">
                          {Math.round(Number(req.amount) || 0).toLocaleString()} XAF
                        </p>
                        <p className="text-xs text-slate-600 tabular-nums truncate mt-0.5">
                          {provider} · {number}
                        </p>
                        <p className="text-[11px] text-slate-400 tabular-nums mt-0.5">
                          {formatSafeDateTime(req.created_at)}
                        </p>
                      </div>
                      <span
                        className={`shrink-0 inline-flex items-center gap-1 text-xs font-semibold ${statusMeta.textClass}`}
                      >
                        {statusMeta.kind === 'PROCESSING' && (
                          <Loader2 size={11} className="animate-spin" />
                        )}
                        {statusMeta.label}
                      </span>
                    </div>
                  );
                })}
              </div>
            </>
          ) : (
            <div className="text-center py-12 px-4">
              <Banknote size={30} className="mx-auto text-slate-300 mb-2" />
              <p className="text-xs font-medium text-slate-500">
                No withdrawal requests submitted yet.
              </p>
            </div>
          )}
        </div>
      </div>

      <RestaurantWithdrawalModal
        isOpen={isWithdrawModalOpen}
        onClose={() => setIsWithdrawModalOpen(false)}
        maxEarnings={availableBalance}
        profile={profile}
        onNavigateSettings={onNavigateSettings}
        onSuccess={(createdReq) => {
          if (createdReq) {
            setPayoutRequests((prev) => [createdReq, ...prev]);
          }
          fetchData(false);
        }}
      />
    </div>
  );
}

function RestaurantWithdrawalModal({
  isOpen,
  onClose,
  maxEarnings,
  profile,
  onNavigateSettings,
  onSuccess,
}) {
  const toast = useToast();
  const [submittingLock, setSubmittingLock] = useState(false);
  const inFlightRef = useRef(false);
  const balance = Math.max(0, Math.floor(Number(maxEarnings) || 0));
  const hasMoMoDetails = Boolean(
    profile && profile.momo_provider && profile.momo_number && profile.momo_account_name
  );

  const withdrawSchema = useMemo(() => {
    return z.object({
      amount: z.coerce
        .number({ error: 'Amount must be a numeric number' })
        .int('Withdrawal amount must be a whole XAF amount')
        .min(1000, 'Minimum withdrawal amount is 1,000 XAF')
        .max(
          Math.max(1000, balance),
          `Amount cannot exceed your available balance (${balance.toLocaleString()} XAF)`
        ),
    });
  }, [balance]);

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: zodResolver(withdrawSchema),
    defaultValues: {
      amount: balance >= 1000 ? balance : 1000,
    },
    mode: 'onTouched',
  });

  useEffect(() => {
    if (isOpen) {
      reset({ amount: balance >= 1000 ? balance : 1000 });
    }
  }, [isOpen, balance, reset]);

  const onSubmit = async (values) => {
    if (inFlightRef.current || submittingLock) return;
    if (balance < 1000) {
      toast.warning('Minimum withdrawal is 1,000 XAF.', 'Insufficient Balance');
      return;
    }

    inFlightRef.current = true;
    setSubmittingLock(true);
    try {
      const token = localStorage.getItem('token');
      const requestedAmount = Math.round(values.amount);
      const res = await fetch(`${API_URL}/restaurant/payout-request`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ amount: requestedAmount }),
      });

      const responseBody = await res.json().catch(() => ({}));
      if (res.status === 401) {
        notifySessionExpired();
        return;
      }
      if (!res.ok) {
        toast.error(
          getFriendlyErrorMessage(
            responseBody.message || responseBody.error,
            'Failed to submit payout request.',
            res.status
          ),
          'Withdrawal Failed'
        );
        return;
      }

      toast.success(
        `Payout request of ${requestedAmount.toLocaleString()} XAF submitted. Funds are reserved while Admin processes the Mobile Money transfer.`,
        'Payout Request Sent'
      );
      onSuccess?.(responseBody.request || null);
      onClose();
    } catch {
      toast.error('Network error submitting payout request. Please retry.', 'Connection Error');
    } finally {
      inFlightRef.current = false;
      setSubmittingLock(false);
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center p-4">
      <div
        className="absolute inset-0 bg-slate-950/50 backdrop-blur-[1px]"
        onClick={() => !isSubmitting && onClose()}
      />

      <div
        role="dialog"
        aria-modal="true"
        className="bg-white rounded-2xl w-full max-w-md relative z-10 shadow-2xl border border-slate-200 overflow-hidden max-h-[90vh] flex flex-col"
      >
        <div className="px-6 py-5 bg-slate-900 text-white flex justify-between items-center shrink-0">
          <div>
            <h3 className="text-base font-bold leading-tight">Request Payout</h3>
            <p className="text-xs font-medium text-emerald-400 mt-0.5 tabular-nums">
              Available: {balance.toLocaleString()} XAF
            </p>
          </div>
          <button
            type="button"
            disabled={isSubmitting}
            onClick={() => !isSubmitting && onClose()}
            aria-label="Close modal"
            className="w-8 h-8 bg-white/15 hover:bg-white/25 rounded-lg flex items-center justify-center text-white transition-colors cursor-pointer disabled:opacity-50"
          >
            <X size={16} />
          </button>
        </div>

        <div className="p-6 overflow-y-auto flex-1">
          {!hasMoMoDetails ? (
            <div className="bg-rose-50 border border-rose-200 rounded-xl p-5 text-center space-y-4">
              <AlertCircle className="mx-auto text-rose-600" size={28} />
              <div>
                <h4 className="text-sm font-semibold text-rose-900">Missing Payment Info</h4>
                <p className="text-xs text-rose-700 mt-1">
                  Configure your Mobile Money provider, number, and registered account holder name
                  in <strong>Settings</strong> before withdrawing funds.
                </p>
              </div>
              {onNavigateSettings && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onNavigateSettings();
                  }}
                  className="w-full py-2.5 rounded-xl bg-slate-900 text-white text-xs font-semibold hover:bg-indigo-700 transition-colors min-h-[42px] cursor-pointer"
                >
                  Configure MoMo in Settings
                </button>
              )}
            </div>
          ) : balance < 1000 ? (
            <div className="bg-amber-50 border border-amber-200 rounded-xl p-5 text-center space-y-1.5">
              <AlertCircle className="mx-auto text-amber-600 mb-1" size={28} />
              <h4 className="text-sm font-semibold text-amber-900">Minimum 1,000 XAF Required</h4>
              <p className="text-xs text-amber-800">
                Your current available balance is{' '}
                <strong className="tabular-nums">{balance.toLocaleString()} XAF</strong>. Complete
                additional orders to reach 1,000 XAF.
              </p>
            </div>
          ) : (
            <form
              noValidate
              onSubmit={(e) => {
                if (inFlightRef.current) {
                  e.preventDefault();
                  return;
                }
                handleSubmit(onSubmit)(e);
              }}
              className="space-y-4"
            >
              <dl className="bg-slate-50 p-4 rounded-xl border border-slate-200 text-xs space-y-1">
                <dt className="text-slate-500 font-medium flex items-center gap-1.5">
                  <Wallet size={12} /> Verified MoMo Destination
                </dt>
                <dd>
                  <p className="text-sm font-semibold text-slate-900">
                    {profile?.momo_account_name || 'Verified Account'}
                  </p>
                  <p className="text-xs font-medium text-indigo-700 mt-0.5 tabular-nums">
                    {profile?.momo_provider} · {profile?.momo_number}
                  </p>
                </dd>
              </dl>

              <div>
                <FormLabel
                  required
                  htmlFor="amount"
                  hint={`Max: ${balance.toLocaleString()} XAF`}
                >
                  Withdrawal Amount (XAF)
                </FormLabel>
                <div className="relative">
                  <Banknote
                    className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none"
                    size={16}
                  />
                  <input
                    id="amount"
                    type="number"
                    step="1"
                    min="1000"
                    max={balance}
                    placeholder="1000"
                    className={`w-full bg-white border rounded-xl py-2.5 pl-10 pr-4 font-semibold text-base text-slate-900 tabular-nums outline-none min-h-[44px] ${
                      errors.amount
                        ? 'border-rose-400 bg-rose-50/30'
                        : 'border-slate-200 focus:border-indigo-600 focus:ring-2 focus:ring-indigo-600/15'
                    }`}
                    {...register('amount')}
                  />
                </div>
                <FormError message={errors.amount?.message} />
              </div>

              <button
                type="submit"
                disabled={isSubmitting || submittingLock || balance < 1000}
                className="w-full py-2.5 rounded-xl font-semibold text-xs bg-emerald-600 hover:bg-emerald-700 text-white transition-colors flex items-center justify-center gap-2 min-h-[44px] disabled:opacity-50 cursor-pointer"
              >
                {isSubmitting || submittingLock ? (
                  <Loader2 size={15} className="animate-spin" />
                ) : (
                  <Banknote size={15} />
                )}
                Submit Transfer Request
              </button>
              <p className="text-center text-xs text-slate-500">
                Requested funds are reserved until Admin approves or refunds your Mobile Money
                transfer.
              </p>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}