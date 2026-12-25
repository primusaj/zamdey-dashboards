import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import { PieChart, Pie, Cell, ResponsiveContainer, Tooltip as RechartsTooltip } from 'recharts';
import {
  Wallet,
  RefreshCw,
  Loader2,
  ShieldCheck,
  CheckCircle2,
  Banknote,
  Clock,
  Smartphone,
  Search,
  Check,
  XCircle,
  Zap,
  AlertTriangle,
  X,
  Store,
  Bike,
  ArrowUpRight,
} from 'lucide-react';
import { io } from 'socket.io-client';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { useToast } from '../context/ToastContext';
import { momoNumberRegex } from '../schemas';
import { FormError, FormLabel } from '../components/FormField';
import { API_URL, BASE_URL, notifySessionExpired, getFriendlyErrorMessage } from '../config';

function normalizePayoutRequest(req, forcedType) {
  const rawType = String(forcedType || req.requester_type || '').toUpperCase();
  const isPlatform = rawType === 'PLATFORM';
  const isRider = !isPlatform && (rawType === 'RIDER' || Boolean(req.rider_id || req.rider));
  const party = isPlatform ? null : isRider ? req.rider : req.restaurant;
  const recipientName = isPlatform
    ? req.momo_account_name || 'Platform Treasury'
    : isRider
      ? party?.user?.full_name || party?.name || req.rider_name || 'Rider Partner'
      : party?.restaurant_name || party?.name || req.restaurant_name || 'Vendor Partner';

  return {
    ...req,
    requesterType: isPlatform ? 'PLATFORM' : isRider ? 'RIDER' : 'RESTAURANT',
    recipientName,
    momo_provider: req.momo_provider || party?.momo_provider || '',
    momo_number: req.momo_number || party?.momo_number || '',
    momo_account_name: req.momo_account_name || party?.momo_account_name || '',
    amount: Math.round(Number(req.amount) || 0),
    statusNorm: String(req.status || 'PENDING').toUpperCase(),
  };
}

function getPayoutStatusMeta(statusNorm) {
  if (statusNorm === 'PENDING') {
    return {
      textClass: 'text-amber-700',
      label: 'Pending',
      kind: 'PENDING',
    };
  }
  if (statusNorm === 'PROCESSING') {
    return {
      textClass: 'text-blue-700',
      label: 'Processing',
      kind: 'PROCESSING',
    };
  }
  if (statusNorm === 'CANCELLED' || statusNorm === 'REJECTED') {
    return {
      textClass: 'text-rose-700',
      label: 'Refunded',
      kind: 'REJECTED',
    };
  }
  if (statusNorm === 'FAILED') {
    return {
      textClass: 'text-rose-700',
      label: 'Failed',
      kind: 'FAILED',
    };
  }
  if (statusNorm === 'COMPLETED' || statusNorm === 'PAID' || statusNorm === 'APPROVED') {
    return {
      textClass: 'text-emerald-700',
      label: 'Paid',
      kind: 'PAID',
    };
  }
  return {
    textClass: 'text-slate-600',
    label: statusNorm || 'Processed',
    kind: 'OTHER',
  };
}

export default function Finances() {
  const toast = useToast();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadError, setLoadError] = useState(null);

  const [processingId, setProcessingId] = useState(null);
  const [processingRiders, setProcessingRiders] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [queueFilter, setQueueFilter] = useState('PENDING'); // PENDING | ALL | RESTAURANT | RIDER | PLATFORM | HISTORY
  const [confirmAction, setConfirmAction] = useState(null); // { mode: 'APPROVE' | 'REJECT' | 'RIDER_BATCH', request?: obj }
  const [isPlatformWithdrawOpen, setIsPlatformWithdrawOpen] = useState(false);
  const inFlightRef = useRef(false);

  const fetchFinances = useCallback(
    async (manual = false) => {
      if (manual) setRefreshing(true);
      try {
        const token = localStorage.getItem('token');
        const res = await fetch(`${API_URL}/admin/finances`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (res.status === 401) {
          notifySessionExpired();
          return;
        }
        if (res.ok) {
          setData(await res.json());
          setLoadError(null);
        } else {
          const errBody = await res.json().catch(() => ({}));
          const msg = getFriendlyErrorMessage(
            errBody?.message || errBody?.error,
            'Failed to sync financial ledger from server.',
            res.status
          );
          setLoadError(`HTTP ${res.status}: ${msg}`);
          if (manual) {
            toast.error(`HTTP ${res.status}: ${msg}`, 'Sync Error');
          }
        }
      } catch (error) {
        console.error('Finance Sync Error:', error);
        const msg = 'Network error syncing financial ledger.';
        setLoadError(msg);
        if (manual) {
          toast.error(msg, 'Connection Error');
        }
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [toast]
  );

  useEffect(() => {
    fetchFinances(false);
  }, [fetchFinances]);

  useEffect(() => {
    const token = localStorage.getItem('token');
    if (!token) return undefined;

    const socket = io(BASE_URL, {
      auth: { token },
      reconnection: true,
      transports: ['websocket', 'polling'],
    });

    const handleRefresh = () => fetchFinances(false);
    socket.on('new_notification', handleRefresh);
    socket.on('payout_requested', handleRefresh);
    socket.on('payout_updated', handleRefresh);

    return () => {
      socket.off('new_notification', handleRefresh);
      socket.off('payout_requested', handleRefresh);
      socket.off('payout_updated', handleRefresh);
      socket.disconnect();
    };
  }, [fetchFinances]);

  const allRequests = useMemo(() => {
    if (!data) return [];
    const seen = new Set();
    const collected = [];

    const pushList = (list, forcedType) => {
      if (!Array.isArray(list)) return;
      list.forEach((item) => {
        if (!item?.id || seen.has(item.id)) return;
        seen.add(item.id);
        collected.push(normalizePayoutRequest(item, forcedType));
      });
    };

    pushList(data.payout_requests);
    pushList(data.processing_requests);
    pushList(data.vendor_requests, 'RESTAURANT');
    pushList(data.rider_requests, 'RIDER');
    pushList(data.platform_requests, 'PLATFORM');
    pushList(data.payout_history);

    return collected.sort(
      (a, b) => new Date(b.created_at || b.processed_at || 0) - new Date(a.created_at || a.processed_at || 0)
    );
  }, [data]);

  const executeApprovePayout = async (req) => {
    if (inFlightRef.current) return;
    if (!req?.momo_number) {
      toast.error(
        'Recipient has no Mobile Money number configured. Reject and refund instead.',
        'Missing MoMo'
      );
      return;
    }
    if ((Number(req?.amount) || 0) <= 0) {
      toast.error('Payout amount must be greater than 0 XAF.', 'Invalid Amount');
      return;
    }

    inFlightRef.current = true;
    setProcessingId(req.id);
    try {
      const token = localStorage.getItem('token');
      const res = await fetch(`${API_URL}/admin/payouts/${req.id}/approve`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      });

      const result = await res.json().catch(() => ({}));
      if (res.ok) {
        const isProcessing = res.status === 202 || result.status === 'PROCESSING';
        if (isProcessing) {
          toast.info(
            result.message ||
              `Transfer of ${req.amount.toLocaleString()} XAF to ${req.recipientName} is processing with PawaPay.`,
            res.status === 202 ? 'Awaiting Confirmation' : 'Transfer Processing'
          );
        } else {
          toast.success(
            result.message ||
              `Transfer of ${req.amount.toLocaleString()} XAF to ${req.recipientName} completed.`,
            'Payout Paid'
          );
        }
        setConfirmAction(null);
        await fetchFinances(false);
      } else {
        toast.error(
          result.message || result.error || 'Failed to approve payout via PawaPay.',
          'Payout Failed'
        );
      }
    } catch {
      toast.error('Network error approving payout. Please retry.', 'Connection Error');
    } finally {
      setProcessingId(null);
      inFlightRef.current = false;
    }
  };

  const executeRejectPayout = async (req) => {
    if (inFlightRef.current) return;
    inFlightRef.current = true;
    setProcessingId(req.id);
    try {
      const token = localStorage.getItem('token');
      const res = await fetch(`${API_URL}/admin/payouts/${req.id}/reject`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      });

      const result = await res.json().catch(() => ({}));
      if (res.ok) {
        toast.info(
          result.message ||
            `Payout of ${req.amount.toLocaleString()} XAF rejected and refunded to ${req.recipientName}'s wallet.`,
          'Payout Refunded'
        );
        setConfirmAction(null);
        await fetchFinances(false);
      } else {
        toast.error(
          result.message || result.error || 'Failed to reject and refund payout.',
          'Refund Failed'
        );
      }
    } catch {
      toast.error('Network error rejecting payout. Please retry.', 'Connection Error');
    } finally {
      setProcessingId(null);
      inFlightRef.current = false;
    }
  };

  const executeRunRiderPayroll = async () => {
    if (inFlightRef.current) return;
    inFlightRef.current = true;
    setProcessingRiders(true);
    try {
      const token = localStorage.getItem('token');
      const res = await fetch(`${API_URL}/admin/payouts/riders/process`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      });

      const result = await res.json().catch(() => ({}));
      if (res.ok) {
        const msg = String(result.message || '');
        const isProcessing = res.status === 202 || msg.toLowerCase().includes('processing');
        if (isProcessing) {
          toast.info(
            msg || 'Rider fleet batch payroll submitted and is processing with PawaPay.',
            'Payroll Processing'
          );
        } else {
          toast.success(
            msg || 'Rider fleet batch payroll completed via Mobile Money.',
            'Payroll Completed'
          );
        }
        setConfirmAction(null);
        await fetchFinances(false);
      } else {
        toast.error(
          result.message || result.error || 'Failed to process rider batch payroll.',
          'Payroll Failed'
        );
      }
    } catch {
      toast.error('Network error running rider payroll. Please retry.', 'Connection Error');
    } finally {
      setProcessingRiders(false);
      inFlightRef.current = false;
    }
  };

  const totalRevenue = Number(data?.gross_revenue) || 0;
  const netRevenue = Number(data?.net_revenue) || 0;
  const riderProfit = Number(data?.rider_payouts) || 0;
  const vendorEarnings = Math.max(0, totalRevenue - netRevenue - riderProfit);

  const splits = useMemo(
    () => [
      { name: 'Vendor Earnings', value: vendorEarnings, color: '#10B981' },
      { name: 'Rider Earnings', value: riderProfit, color: '#3B82F6' },
      { name: 'Platform Profit', value: netRevenue, color: '#4F46E5' },
    ],
    [vendorEarnings, riderProfit, netRevenue]
  );

  const filteredRequests = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return allRequests.filter((req) => {
      const matchesSearch =
        !q ||
        req.recipientName.toLowerCase().includes(q) ||
        req.momo_number.toLowerCase().includes(q) ||
        req.momo_account_name.toLowerCase().includes(q) ||
        String(req.pawapay_reference || '').toLowerCase().includes(q);

      const matchesFilter =
        queueFilter === 'ALL'
          ? true
          : queueFilter === 'PENDING'
            ? req.statusNorm === 'PENDING' || req.statusNorm === 'PROCESSING'
            : queueFilter === 'RESTAURANT'
              ? req.requesterType === 'RESTAURANT'
              : queueFilter === 'RIDER'
                ? req.requesterType === 'RIDER'
                : queueFilter === 'PLATFORM'
                  ? req.requesterType === 'PLATFORM'
                  : req.statusNorm !== 'PENDING' && req.statusNorm !== 'PROCESSING';

      return matchesSearch && matchesFilter;
    });
  }, [allRequests, queueFilter, searchQuery]);

  const pendingCount = useMemo(
    () => allRequests.filter((r) => r.statusNorm === 'PENDING').length,
    [allRequests]
  );
  const processingCount = useMemo(
    () => allRequests.filter((r) => r.statusNorm === 'PROCESSING').length,
    [allRequests]
  );
  const platformCount = useMemo(
    () => allRequests.filter((r) => r.requesterType === 'PLATFORM').length,
    [allRequests]
  );
  const inFlightPlatformAmount = useMemo(
    () =>
      allRequests
        .filter((r) => r.requesterType === 'PLATFORM' && r.statusNorm === 'PROCESSING')
        .reduce((sum, r) => sum + (Number(r.amount) || 0), 0),
    [allRequests]
  );

  const pendingVendorTotal = Math.round(Number(data?.pending_vendor_payouts) || 0);
  const pendingRiderTotal = Math.round(Number(data?.pending_rider_payouts) || 0);
  const availablePlatformBalance = Math.max(
    0,
    Math.floor(Number(data?.available_platform_balance ?? netRevenue))
  );

  if (loading) {
    return (
      <div className="max-w-7xl mx-auto pb-20 font-sans space-y-6">
        <div className="border-b border-slate-200 pb-5 animate-pulse flex justify-between items-end">
          <div className="space-y-2">
            <div className="h-7 w-48 bg-slate-200 rounded-lg" />
            <div className="h-4 w-72 bg-slate-100 rounded" />
          </div>
          <div className="h-10 w-36 bg-slate-200 rounded-xl" />
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-8 h-72 bg-white border border-slate-200 rounded-2xl animate-pulse" />
          <div className="lg:col-span-4 h-72 bg-slate-900/90 rounded-2xl animate-pulse" />
        </div>
        <div className="h-64 bg-white border border-slate-200 rounded-2xl animate-pulse" />
      </div>
    );
  }

  return (
    <div className="max-w-7xl mx-auto pb-20 font-sans space-y-6">
      {/* Header */}
      <div className="flex flex-col xl:flex-row justify-between items-start xl:items-end border-b border-slate-200 pb-5 gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 tracking-tight normal-case">
            Financial Ledger
          </h1>
          <p className="text-sm text-slate-500 mt-1 tabular-nums">
            <span>{pendingCount} pending</span>
            {processingCount > 0 && (
              <>
                <span aria-hidden="true"> · </span>
                <span className="text-blue-700 font-medium">{processingCount} processing</span>
              </>
            )}
            <span aria-hidden="true"> · </span>
            <span className="text-emerald-700 font-medium">
              {Math.round(pendingVendorTotal + pendingRiderTotal).toLocaleString()} XAF partner queue
            </span>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 w-full xl:w-auto">
          <button
            type="button"
            onClick={() => setConfirmAction({ mode: 'RIDER_BATCH' })}
            disabled={processingRiders}
            className="px-4 py-2.5 rounded-xl font-semibold text-white bg-indigo-600 hover:bg-indigo-700 flex items-center justify-center gap-1.5 text-xs min-h-[42px] whitespace-nowrap cursor-pointer transition-colors disabled:opacity-50"
          >
            {processingRiders ? <Loader2 size={15} className="animate-spin" /> : <Zap size={15} />}
            Run Rider Payroll
          </button>

          <button
            type="button"
            onClick={() => fetchFinances(true)}
            disabled={refreshing}
            className="px-3.5 py-2.5 rounded-xl bg-white border border-slate-200 text-slate-700 hover:bg-slate-50 text-xs font-semibold flex items-center justify-center gap-1.5 min-h-[42px] whitespace-nowrap cursor-pointer transition-colors disabled:opacity-50"
          >
            <RefreshCw size={14} className={refreshing ? 'animate-spin' : ''} />
            Sync Ledger
          </button>
        </div>
      </div>

      {loadError && (
        <div
          role="alert"
          className="p-4 rounded-2xl border border-amber-200 bg-amber-50 text-amber-900 text-xs font-medium flex flex-col sm:flex-row sm:items-center justify-between gap-3"
        >
          <div className="flex items-start sm:items-center gap-2.5">
            <AlertTriangle size={16} className="text-amber-600 shrink-0 mt-0.5 sm:mt-0" />
            <span>{loadError}</span>
          </div>
          <button
            type="button"
            onClick={() => fetchFinances(true)}
            disabled={refreshing}
            className="px-3.5 py-2 bg-white border border-amber-200 rounded-xl text-xs font-semibold text-amber-900 hover:bg-amber-100 shrink-0 cursor-pointer disabled:opacity-50"
          >
            Retry
          </button>
        </div>
      )}

      {/* Overview Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Revenue Distribution Chart */}
        <div className="lg:col-span-8 bg-white p-6 rounded-2xl border border-slate-200">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-6">
            <div>
              <h2 className="text-base font-bold text-slate-900">Revenue Distribution</h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Cumulative split across vendors, riders, and platform commission
              </p>
            </div>
            <span className="text-xs font-medium text-emerald-700 inline-flex items-center gap-1.5 whitespace-nowrap">
              <ShieldCheck size={14} /> PawaPay escrow verified
            </span>
          </div>

          <div className="flex flex-col md:flex-row items-center justify-center gap-8">
            <div className="h-[240px] w-full max-w-[240px] relative shrink-0">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={splits}
                    innerRadius={68}
                    outerRadius={98}
                    paddingAngle={4}
                    dataKey="value"
                    stroke="none"
                  >
                    {splits.map((entry, index) => (
                      <Cell key={`cell-${index}`} fill={entry.color} />
                    ))}
                  </Pie>
                  <RechartsTooltip
                    formatter={(value) => `${Math.round(Number(value) || 0).toLocaleString()} XAF`}
                    contentStyle={{
                      borderRadius: '12px',
                      border: '1px solid #E2E8F0',
                      boxShadow: '0 4px 12px rgba(15, 23, 42, 0.08)',
                      fontSize: '12px',
                      fontWeight: 600,
                    }}
                  />
                </PieChart>
              </ResponsiveContainer>
              <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
                <p className="text-[11px] font-medium text-slate-500">Total GMV</p>
                <p className="text-xl font-bold text-slate-900 tabular-nums mt-0.5">
                  {Math.round(totalRevenue).toLocaleString()}
                </p>
                <p className="text-[10px] font-medium text-slate-400">XAF</p>
              </div>
            </div>

            <div className="space-y-2.5 flex-1 w-full max-w-sm">
              {splits.map((item) => (
                <div
                  key={item.name}
                  className="flex items-center justify-between px-4 py-3 rounded-xl bg-slate-50 border border-slate-200/80"
                >
                  <div className="flex items-center gap-2.5">
                    <div
                      className="w-2.5 h-2.5 rounded-full shrink-0"
                      style={{ backgroundColor: item.color }}
                    />
                    <span className="text-xs font-semibold text-slate-700">{item.name}</span>
                  </div>
                  <div className="text-right tabular-nums">
                    <span className="block text-sm font-bold text-slate-900">
                      {Math.round(item.value).toLocaleString()} XAF
                    </span>
                    <span className="block text-[11px] text-slate-500">
                      {totalRevenue > 0 ? ((item.value / totalRevenue) * 100).toFixed(1) : '0.0'}%
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Platform Treasury Card */}
        <div className="lg:col-span-4 bg-slate-900 text-white p-6 rounded-2xl border border-slate-800 flex flex-col justify-between gap-6">
          <div>
            <div className="flex items-center justify-between mb-3">
              <p className="text-xs font-medium text-slate-400">Platform Net Revenue</p>
              <div className="w-9 h-9 rounded-xl bg-white/10 text-emerald-400 flex items-center justify-center">
                <Wallet size={18} />
              </div>
            </div>
            <h2 className="text-3xl font-bold tracking-tight tabular-nums">
              {Math.round(netRevenue).toLocaleString()}{' '}
              <span className="text-sm font-medium text-slate-400">XAF</span>
            </h2>
            <p className="text-xs text-slate-400 mt-2 leading-relaxed">
              Net commission retained after vendor and rider splits on settled deliveries.
            </p>
          </div>

          <div className="pt-4 border-t border-white/10 space-y-3">
            <div className="flex items-center justify-between text-xs gap-2">
              <span className="text-slate-400 font-medium">Available to withdraw</span>
              <span className="font-bold text-emerald-400 tabular-nums">
                {availablePlatformBalance.toLocaleString()} XAF
              </span>
            </div>
            {inFlightPlatformAmount > 0 && (
              <div className="flex items-center justify-between text-xs gap-2">
                <span className="text-slate-400 font-medium">Reserved in processing</span>
                <span className="font-semibold text-blue-300 tabular-nums">
                  {Math.round(inFlightPlatformAmount).toLocaleString()} XAF
                </span>
              </div>
            )}
            <button
              type="button"
              onClick={() => setIsPlatformWithdrawOpen(true)}
              className="w-full py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold text-xs flex items-center justify-center gap-1.5 min-h-[42px] transition-colors cursor-pointer"
            >
              <ArrowUpRight size={15} /> Withdraw Platform Funds
            </button>
          </div>
        </div>
      </div>

      {/* Payout Queue Controls */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 pt-2">
        <div className="relative flex-1 max-w-md">
          <Search
            className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none"
            size={16}
          />
          <input
            type="text"
            placeholder="Search partner, MoMo number, or reference..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="pl-10 pr-9 py-2.5 bg-white border border-slate-200 rounded-xl w-full outline-none focus:border-indigo-600 focus:ring-2 focus:ring-indigo-600/15 text-sm text-slate-900 placeholder:text-slate-400 min-h-[42px]"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              aria-label="Clear search"
              className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
            >
              <X size={15} />
            </button>
          )}
        </div>

        <div
          role="tablist"
          aria-label="Filter payout requests"
          className="flex items-center p-1 bg-slate-100 rounded-xl border border-slate-200/70 overflow-x-auto"
        >
          {[
            { key: 'PENDING', label: `Active (${pendingCount + processingCount})` },
            { key: 'ALL', label: `All (${allRequests.length})` },
            { key: 'RESTAURANT', label: 'Vendors' },
            { key: 'RIDER', label: 'Riders' },
            { key: 'PLATFORM', label: `Platform (${platformCount})` },
            { key: 'HISTORY', label: 'History' },
          ].map((tab) => {
            const isActive = queueFilter === tab.key;
            return (
              <button
                key={tab.key}
                type="button"
                role="tab"
                aria-selected={isActive}
                onClick={() => setQueueFilter(tab.key)}
                className={`px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 min-h-[38px] cursor-pointer tabular-nums ${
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

      {/* Payout Queue Table */}
      <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2 bg-slate-50/70">
          <div>
            <h2 className="text-sm font-bold text-slate-900">Payout Requests &amp; Disbursements</h2>
            <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
              Vendors queued: {pendingVendorTotal.toLocaleString()} XAF · Riders queued:{' '}
              {pendingRiderTotal.toLocaleString()} XAF
            </p>
          </div>
          <span className="text-xs text-slate-500 tabular-nums">
            Showing {filteredRequests.length} {filteredRequests.length === 1 ? 'record' : 'records'}
          </span>
        </div>

        {filteredRequests.length === 0 ? (
          <div className="text-center py-16 px-6">
            <Banknote size={38} className="mx-auto text-slate-300 mb-3" />
            <h3 className="text-base font-semibold text-slate-900">No matching payout records</h3>
            <p className="text-sm text-slate-500 mt-1 max-w-md mx-auto">
              {searchQuery || queueFilter !== 'ALL'
                ? 'Try clearing your search or switching to another status tab.'
                : 'Partner and platform payout requests will appear here automatically.'}
            </p>
            {(searchQuery || queueFilter !== 'ALL') && (
              <button
                type="button"
                onClick={() => {
                  setSearchQuery('');
                  setQueueFilter('ALL');
                }}
                className="mt-4 px-4 py-2 rounded-xl bg-slate-900 text-white text-xs font-semibold hover:bg-indigo-600 transition-colors cursor-pointer"
              >
                Show all records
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
                      Recipient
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
                      Action
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {filteredRequests.map((req) => {
                    const statusMeta = getPayoutStatusMeta(req.statusNorm);
                    const isOrange = String(req.momo_provider || '').toUpperCase().includes('ORANGE');
                    const canApprove = Boolean(req.momo_number) && req.amount > 0;
                    const typeLabel =
                      req.requesterType === 'PLATFORM'
                        ? 'Platform'
                        : req.requesterType === 'RIDER'
                          ? 'Rider'
                          : 'Vendor';

                    return (
                      <tr key={req.id} className="hover:bg-slate-50/90 transition-colors">
                        <td className="px-6 py-3.5">
                          <div className="flex items-center gap-3 min-w-0">
                            <div
                              className={`w-9 h-9 rounded-lg border flex items-center justify-center shrink-0 ${
                                req.requesterType === 'PLATFORM'
                                  ? 'bg-slate-900 text-emerald-400 border-slate-800'
                                  : req.requesterType === 'RIDER'
                                    ? 'bg-blue-50 text-blue-700 border-blue-200'
                                    : 'bg-indigo-50 text-indigo-700 border-indigo-200'
                              }`}
                            >
                              {req.requesterType === 'PLATFORM' ? (
                                <Wallet size={15} />
                              ) : req.requesterType === 'RIDER' ? (
                                <Bike size={15} />
                              ) : (
                                <Store size={15} />
                              )}
                            </div>
                            <div className="min-w-0">
                              <div className="font-semibold text-slate-900 truncate max-w-[210px]">
                                {req.recipientName}
                              </div>
                              <div className="text-xs text-slate-500 truncate max-w-[240px] tabular-nums">
                                {typeLabel}
                                <span aria-hidden="true"> · </span>
                                {new Date(req.created_at).toLocaleString()}
                              </div>
                            </div>
                          </div>
                        </td>

                        <td className="px-4 py-3.5 whitespace-nowrap">
                          {req.momo_number ? (
                            <div className="flex items-center gap-2.5">
                              <div
                                className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${
                                  isOrange
                                    ? 'bg-orange-50 text-orange-700 border border-orange-200'
                                    : 'bg-amber-50 text-amber-700 border border-amber-200'
                                }`}
                              >
                                <Smartphone size={14} />
                              </div>
                              <div>
                                <div className="text-sm font-medium text-slate-900 tabular-nums">
                                  {req.momo_provider || 'MoMo'} · {req.momo_number}
                                </div>
                                <div className="text-xs text-slate-500 truncate max-w-[180px]">
                                  {req.momo_account_name ||
                                    (req.requesterType === 'PLATFORM'
                                      ? 'Platform withdrawal'
                                      : 'Name not saved')}
                                </div>
                              </div>
                            </div>
                          ) : (
                            <span className="inline-flex items-center gap-1 text-xs font-medium text-rose-700">
                              <AlertTriangle size={13} /> Missing MoMo number
                            </span>
                          )}
                        </td>

                        <td className="px-4 py-3.5 text-right whitespace-nowrap font-bold text-slate-900 tabular-nums">
                          {req.amount.toLocaleString()} <span className="text-xs font-medium text-slate-500">XAF</span>
                        </td>

                        <td className="px-4 py-3.5 whitespace-nowrap">
                          <span
                            className={`inline-flex items-center gap-1.5 text-xs font-semibold ${statusMeta.textClass}`}
                          >
                            {statusMeta.kind === 'PENDING' ? (
                              <Clock size={13} />
                            ) : statusMeta.kind === 'PROCESSING' ? (
                              <Loader2 size={13} className="animate-spin" />
                            ) : statusMeta.kind === 'REJECTED' || statusMeta.kind === 'FAILED' ? (
                              <XCircle size={13} />
                            ) : (
                              <CheckCircle2 size={13} />
                            )}
                            {statusMeta.label}
                          </span>
                        </td>

                        <td className="px-6 py-3.5 text-right whitespace-nowrap">
                          {req.statusNorm === 'PENDING' && req.requesterType !== 'PLATFORM' ? (
                            <div className="inline-flex items-center gap-2">
                              <button
                                type="button"
                                onClick={() => setConfirmAction({ mode: 'REJECT', request: req })}
                                disabled={processingId === req.id}
                                className="px-3 py-1.5 rounded-lg border border-rose-200 bg-white text-rose-600 hover:bg-rose-50 text-xs font-semibold inline-flex items-center gap-1.5 min-h-[36px] cursor-pointer disabled:opacity-50 transition-colors"
                              >
                                <XCircle size={13} /> Reject
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmAction({ mode: 'APPROVE', request: req })}
                                disabled={processingId === req.id || !canApprove}
                                title={
                                  !req.momo_number
                                    ? 'Cannot disburse without recipient MoMo number'
                                    : req.amount <= 0
                                      ? 'Invalid payout amount'
                                      : undefined
                                }
                                className="px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-emerald-600 text-white text-xs font-semibold inline-flex items-center gap-1.5 min-h-[36px] cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
                              >
                                {processingId === req.id ? (
                                  <Loader2 size={13} className="animate-spin" />
                                ) : (
                                  <Check size={13} />
                                )}
                                Approve &amp; Pay
                              </button>
                            </div>
                          ) : (
                            <span className="text-xs text-slate-500 tabular-nums">
                              {req.statusNorm === 'PROCESSING'
                                ? 'In flight'
                                : req.processed_at
                                  ? new Date(req.processed_at).toLocaleDateString()
                                  : 'Processed'}
                            </span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Mobile List */}
            <div className="md:hidden divide-y divide-slate-100">
              {filteredRequests.map((req) => {
                const statusMeta = getPayoutStatusMeta(req.statusNorm);
                const canApprove = Boolean(req.momo_number) && req.amount > 0;
                const typeLabel =
                  req.requesterType === 'PLATFORM'
                    ? 'Platform'
                    : req.requesterType === 'RIDER'
                      ? 'Rider'
                      : 'Vendor';

                return (
                  <div key={req.id} className="p-4 space-y-3">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="font-semibold text-sm text-slate-900 truncate">
                          {req.recipientName}
                        </p>
                        <p className="text-xs text-slate-500 mt-0.5 tabular-nums truncate">
                          {typeLabel}
                          <span aria-hidden="true"> · </span>
                          {req.momo_number
                            ? `${req.momo_provider || 'MoMo'} ${req.momo_number}`
                            : 'No MoMo'}
                        </p>
                      </div>
                      <div className="text-right shrink-0">
                        <p className="text-sm font-bold text-slate-900 tabular-nums">
                          {req.amount.toLocaleString()} XAF
                        </p>
                        <p
                          className={`text-xs font-semibold inline-flex items-center gap-1 mt-0.5 ${statusMeta.textClass}`}
                        >
                          {statusMeta.kind === 'PROCESSING' && (
                            <Loader2 size={11} className="animate-spin" />
                          )}
                          {statusMeta.label}
                        </p>
                      </div>
                    </div>

                    {req.statusNorm === 'PENDING' && req.requesterType !== 'PLATFORM' ? (
                      <div className="grid grid-cols-2 gap-2">
                        <button
                          type="button"
                          onClick={() => setConfirmAction({ mode: 'REJECT', request: req })}
                          disabled={processingId === req.id}
                          className="py-2 rounded-xl border border-rose-200 bg-white text-rose-600 text-xs font-semibold min-h-[40px] cursor-pointer disabled:opacity-50"
                        >
                          Reject &amp; Refund
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmAction({ mode: 'APPROVE', request: req })}
                          disabled={processingId === req.id || !canApprove}
                          className="py-2 rounded-xl bg-slate-900 text-white text-xs font-semibold min-h-[40px] cursor-pointer disabled:opacity-40"
                        >
                          Approve &amp; Pay
                        </button>
                      </div>
                    ) : (
                      <p className="text-xs text-slate-400 tabular-nums">
                        {req.statusNorm === 'PROCESSING'
                          ? 'Awaiting PawaPay confirmation'
                          : req.processed_at
                            ? `Processed ${new Date(req.processed_at).toLocaleString()}`
                            : `Created ${new Date(req.created_at).toLocaleString()}`}
                      </p>
                    )}
                  </div>
                );
              })}
            </div>
          </>
        )}
      </div>

      {/* Payout Confirmation Modal */}
      {confirmAction && (
        <PayoutConfirmationModal
          action={confirmAction}
          busy={Boolean(processingId) || processingRiders}
          onClose={() => !processingId && !processingRiders && setConfirmAction(null)}
          onConfirm={() => {
            if (confirmAction.mode === 'APPROVE') executeApprovePayout(confirmAction.request);
            else if (confirmAction.mode === 'REJECT') executeRejectPayout(confirmAction.request);
            else if (confirmAction.mode === 'RIDER_BATCH') executeRunRiderPayroll();
          }}
        />
      )}

      {/* Platform Funds Withdrawal Modal */}
      <PlatformWithdrawModal
        isOpen={isPlatformWithdrawOpen}
        availableBalance={availablePlatformBalance}
        onClose={() => setIsPlatformWithdrawOpen(false)}
        onSuccess={() => fetchFinances(false)}
      />
    </div>
  );
}

function PayoutConfirmationModal({ action, busy, onClose, onConfirm }) {
  const isApprove = action.mode === 'APPROVE';
  const isReject = action.mode === 'REJECT';
  const req = action.request;

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-slate-950/50 backdrop-blur-[1px]" onClick={onClose} />
      <div
        role="dialog"
        aria-modal="true"
        className="bg-white rounded-2xl w-full max-w-md relative z-10 shadow-2xl border border-slate-200 overflow-hidden"
      >
        <div
          className={`px-6 py-5 text-white flex justify-between items-center ${
            isReject ? 'bg-rose-600' : isApprove ? 'bg-slate-900' : 'bg-indigo-600'
          }`}
        >
          <div>
            <h3 className="text-base font-bold leading-tight">
              {isApprove
                ? 'Confirm PawaPay Transfer'
                : isReject
                  ? 'Confirm Reject & Refund'
                  : 'Confirm Fleet Batch Payroll'}
            </h3>
            <p className="text-xs text-white/80 mt-0.5">
              {isApprove
                ? 'Review recipient details before releasing funds'
                : isReject
                  ? 'Funds will be returned to the partner wallet'
                  : 'Disburse all eligible rider wallet balances'}
            </p>
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={onClose}
            aria-label="Close modal"
            className="w-8 h-8 rounded-lg bg-white/15 flex items-center justify-center text-white hover:bg-white/25 cursor-pointer disabled:opacity-50"
          >
            <X size={16} />
          </button>
        </div>

        <div className="p-6 space-y-5">
          {req ? (
            <dl className="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-2.5 text-xs">
              <div className="flex justify-between gap-4">
                <dt className="text-slate-500 font-medium">Recipient</dt>
                <dd className="font-semibold text-slate-900 text-right">
                  {req.recipientName} ({req.requesterType === 'RIDER' ? 'Rider' : 'Vendor'})
                </dd>
              </div>
              <div className="flex justify-between gap-4 items-baseline">
                <dt className="text-slate-500 font-medium">Amount</dt>
                <dd className="font-bold text-emerald-700 text-base tabular-nums">
                  {req.amount.toLocaleString()} XAF
                </dd>
              </div>
              <div className="flex justify-between gap-4">
                <dt className="text-slate-500 font-medium">MoMo Account</dt>
                <dd className="font-semibold text-slate-900 tabular-nums text-right">
                  {req.momo_provider || 'MoMo'} · {req.momo_number || 'Missing'}
                </dd>
              </div>
              <div className="flex justify-between gap-4">
                <dt className="text-slate-500 font-medium">Account Holder</dt>
                <dd className="font-semibold text-slate-900 text-right">
                  {req.momo_account_name || 'N/A'}
                </dd>
              </div>
            </dl>
          ) : (
            <div className="bg-indigo-50 border border-indigo-200 rounded-xl p-4 text-xs text-indigo-950 leading-relaxed">
              This will initiate Mobile Money transfers via PawaPay for every rider who has a
              positive wallet balance and a valid Cameroon MoMo number and provider.
            </div>
          )}

          <div className="grid grid-cols-2 gap-3">
            <button
              type="button"
              disabled={busy}
              onClick={onClose}
              className="py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold min-h-[42px] cursor-pointer disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={busy || (isApprove && (!req?.momo_number || (Number(req?.amount) || 0) <= 0))}
              onClick={onConfirm}
              className={`py-2.5 rounded-xl text-white text-xs font-semibold flex items-center justify-center gap-2 min-h-[42px] cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed transition-colors ${
                isReject
                  ? 'bg-rose-600 hover:bg-rose-700'
                  : isApprove
                    ? 'bg-emerald-600 hover:bg-emerald-700'
                    : 'bg-indigo-600 hover:bg-indigo-700'
              }`}
            >
              {busy && <Loader2 size={14} className="animate-spin" />}
              {isApprove ? 'Send Money Now' : isReject ? 'Reject & Refund' : 'Run Payroll'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

function PlatformWithdrawModal({ isOpen, availableBalance, onClose, onSuccess }) {
  const toast = useToast();
  const inFlightRef = useRef(false);
  const balance = Math.max(0, Math.floor(Number(availableBalance) || 0));

  const schema = useMemo(
    () =>
      z.object({
        amount: z.coerce
          .number({ invalid_type_error: 'Enter a valid amount' })
          .int('Amount must be a whole XAF value')
          .min(500, 'Minimum platform withdrawal is 500 XAF')
          .max(
            Math.max(500, balance),
            `Amount cannot exceed available balance (${balance.toLocaleString()} XAF)`
          ),
        momo_provider: z.enum(['MTN', 'ORANGE']),
        momo_number: z
          .string()
          .trim()
          .min(1, 'Destination MoMo number is required')
          .refine((val) => momoNumberRegex.test(val.replace(/\s+/g, '')), {
            message: 'Enter a valid 9-digit Cameroon MoMo number (e.g. 670 123 456)',
          }),
        description: z
          .string()
          .trim()
          .max(22, 'Description max 22 chars for PawaPay')
          .optional()
          .or(z.literal('')),
      }),
    [balance]
  );

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: zodResolver(schema),
    defaultValues: {
      amount: balance >= 500 ? balance : 500,
      momo_provider: 'MTN',
      momo_number: '',
      description: 'Zamdey Platform Pay',
    },
    mode: 'onTouched',
  });

  useEffect(() => {
    if (isOpen) {
      reset({
        amount: balance >= 500 ? balance : 500,
        momo_provider: 'MTN',
        momo_number: '',
        description: 'Zamdey Platform Pay',
      });
    }
  }, [isOpen, balance, reset]);

  const onSubmit = async (values) => {
    if (inFlightRef.current) return;
    if (balance < 500) {
      toast.warning('Minimum platform withdrawal is 500 XAF.', 'Insufficient Balance');
      return;
    }

    inFlightRef.current = true;
    try {
      const token = localStorage.getItem('token');
      const requestedAmount = Math.round(values.amount);
      const cleanPhone = values.momo_number.replace(/\s+/g, '');
      const res = await fetch(`${API_URL}/admin/payout/withdraw`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          amount: requestedAmount,
          momo_provider: values.momo_provider,
          momo_number: cleanPhone,
          description: values.description?.trim() || 'Zamdey Platform Pay',
        }),
      });

      const result = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(
          result.message || result.error || 'Failed to withdraw platform funds.',
          'Withdrawal Failed'
        );
        return;
      }

      const isProcessing = res.status === 202 || result.status === 'PROCESSING';
      if (isProcessing) {
        toast.info(
          result.message ||
            `Platform withdrawal of ${requestedAmount.toLocaleString()} XAF is processing with PawaPay.`,
          res.status === 202 ? 'Awaiting Confirmation' : 'Withdrawal Processing'
        );
      } else {
        toast.success(
          result.message ||
            `Platform withdrawal of ${requestedAmount.toLocaleString()} XAF completed.`,
          'Withdrawal Completed'
        );
      }
      onSuccess?.();
      onClose();
    } catch {
      toast.error('Network error withdrawing platform funds. Please retry.', 'Connection Error');
    } finally {
      inFlightRef.current = false;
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
            <h3 className="text-base font-bold leading-tight">Withdraw Platform Funds</h3>
            <p className="text-xs font-medium text-emerald-400 mt-0.5 tabular-nums">
              Available: {balance.toLocaleString()} XAF
            </p>
          </div>
          <button
            type="button"
            disabled={isSubmitting}
            onClick={() => !isSubmitting && onClose()}
            aria-label="Close modal"
            className="w-8 h-8 rounded-lg bg-white/15 flex items-center justify-center text-white hover:bg-white/25 cursor-pointer disabled:opacity-50"
          >
            <X size={16} />
          </button>
        </div>

        <div className="p-6 overflow-y-auto flex-1">
          {balance < 500 ? (
            <div className="bg-amber-50 border border-amber-200 rounded-xl p-6 text-center space-y-2">
              <AlertTriangle className="mx-auto text-amber-600" size={28} />
              <h4 className="text-sm font-semibold text-amber-900">Minimum 500 XAF required</h4>
              <p className="text-xs text-amber-800">
                Current withdrawable platform profit is{' '}
                <strong className="tabular-nums">{balance.toLocaleString()} XAF</strong>.
              </p>
            </div>
          ) : (
            <form
              onSubmit={(e) => {
                if (inFlightRef.current) {
                  e.preventDefault();
                  return;
                }
                handleSubmit(onSubmit)(e);
              }}
              className="space-y-4"
            >
              <div>
                <FormLabel
                  required
                  htmlFor="plat-amount"
                  hint={`Max: ${balance.toLocaleString()} XAF`}
                >
                  Amount (XAF)
                </FormLabel>
                <input
                  id="plat-amount"
                  type="number"
                  step="1"
                  min="500"
                  max={balance}
                  className={`w-full px-3.5 py-2.5 rounded-xl border text-sm font-semibold text-slate-900 tabular-nums outline-none min-h-[42px] ${
                    errors.amount
                      ? 'border-rose-400 bg-rose-50/30'
                      : 'border-slate-200 focus:border-indigo-600 focus:ring-2 focus:ring-indigo-600/15'
                  }`}
                  {...register('amount')}
                />
                <FormError message={errors.amount?.message} />
              </div>

              <div>
                <FormLabel required htmlFor="plat-provider">
                  Mobile Money Network
                </FormLabel>
                <select
                  id="plat-provider"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm font-medium text-slate-900 outline-none focus:border-indigo-600 focus:ring-2 focus:ring-indigo-600/15 min-h-[42px]"
                  {...register('momo_provider')}
                >
                  <option value="MTN">MTN Mobile Money</option>
                  <option value="ORANGE">Orange Money</option>
                </select>
                <FormError message={errors.momo_provider?.message} />
              </div>

              <div>
                <FormLabel required htmlFor="plat-phone">
                  Destination MoMo Number
                </FormLabel>
                <input
                  id="plat-phone"
                  type="tel"
                  placeholder="670 123 456"
                  className={`w-full px-3.5 py-2.5 rounded-xl border text-sm font-medium text-slate-900 tabular-nums outline-none min-h-[42px] ${
                    errors.momo_number
                      ? 'border-rose-400 bg-rose-50/30'
                      : 'border-slate-200 focus:border-indigo-600 focus:ring-2 focus:ring-indigo-600/15'
                  }`}
                  {...register('momo_number')}
                />
                <FormError message={errors.momo_number?.message} />
              </div>

              <div>
                <FormLabel htmlFor="plat-desc" hint="Optional (max 22 chars)">
                  Statement Description
                </FormLabel>
                <input
                  id="plat-desc"
                  type="text"
                  maxLength={22}
                  placeholder="Zamdey Platform Pay"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm font-medium text-slate-900 outline-none focus:border-indigo-600 focus:ring-2 focus:ring-indigo-600/15 min-h-[42px]"
                  {...register('description')}
                />
                <FormError message={errors.description?.message} />
              </div>

              <div className="pt-2 grid grid-cols-2 gap-3">
                <button
                  type="button"
                  disabled={isSubmitting}
                  onClick={onClose}
                  className="py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold min-h-[42px] cursor-pointer disabled:opacity-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold flex items-center justify-center gap-1.5 min-h-[42px] cursor-pointer disabled:opacity-50 transition-colors"
                >
                  {isSubmitting ? (
                    <Loader2 size={14} className="animate-spin" />
                  ) : (
                    <Banknote size={14} />
                  )}
                  Send via PawaPay
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}