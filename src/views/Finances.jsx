import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import { PieChart, Pie, Cell, ResponsiveContainer, Tooltip as RechartsTooltip } from 'recharts';
import {
  Wallet, RefreshCw, Loader2, ShieldCheck, CheckCircle2,
  Banknote, Clock, Smartphone, Search, Check, XCircle, Zap,
  AlertTriangle, X, Store, Bike
} from 'lucide-react';
import { io } from 'socket.io-client';
import { useToast } from '../context/ToastContext';
import { API_URL, BASE_URL } from '../config';

function normalizePayoutRequest(req, forcedType) {
  const isRider = forcedType === 'RIDER' || req.requester_type === 'RIDER' || Boolean(req.rider_id || req.rider);
  const party = isRider ? req.rider : req.restaurant;
  const recipientName = isRider
    ? (party?.user?.full_name || party?.name || req.rider_name || 'Rider Partner')
    : (party?.restaurant_name || party?.name || req.restaurant_name || 'Vendor Partner');

  return {
    ...req,
    requesterType: isRider ? 'RIDER' : 'RESTAURANT',
    recipientName,
    momo_provider: party?.momo_provider || req.momo_provider || '',
    momo_number: party?.momo_number || req.momo_number || '',
    momo_account_name: party?.momo_account_name || req.momo_account_name || '',
    amount: Math.round(Number(req.amount) || 0),
    statusNorm: String(req.status || 'PENDING').toUpperCase(),
  };
}

function getAdminPayoutStatusBadge(statusNorm) {
  if (statusNorm === 'PENDING') {
    return {
      className: 'bg-amber-100 text-amber-700',
      label: 'Pending',
      kind: 'PENDING',
    };
  }
  if (statusNorm === 'PROCESSING') {
    return {
      className: 'bg-blue-100 text-blue-700',
      label: 'Processing',
      kind: 'PROCESSING',
    };
  }
  if (statusNorm === 'CANCELLED' || statusNorm === 'REJECTED') {
    return {
      className: 'bg-rose-100 text-rose-700',
      label: 'Rejected & Refunded',
      kind: 'REJECTED',
    };
  }
  if (statusNorm === 'FAILED') {
    return {
      className: 'bg-rose-100 text-rose-700',
      label: 'Transfer Failed',
      kind: 'FAILED',
    };
  }
  if (statusNorm === 'COMPLETED' || statusNorm === 'PAID' || statusNorm === 'APPROVED') {
    return {
      className: 'bg-emerald-100 text-emerald-700',
      label: 'Paid',
      kind: 'PAID',
    };
  }
  return {
    className: 'bg-slate-100 text-slate-700',
    label: statusNorm || 'Processed',
    kind: 'OTHER',
  };
}

export default function Finances() {
  const toast = useToast();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  // Action & Filter States
  const [processingId, setProcessingId] = useState(null);
  const [processingRiders, setProcessingRiders] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [queueFilter, setQueueFilter] = useState('PENDING'); // ALL | PENDING | RESTAURANT | RIDER | HISTORY
  const [confirmAction, setConfirmAction] = useState(null); // { mode: 'APPROVE' | 'REJECT' | 'RIDER_BATCH', request?: obj }
  const inFlightRef = useRef(false);

  const fetchFinances = useCallback(async (manual = false) => {
    if (manual) setRefreshing(true);
    try {
      const token = localStorage.getItem('token');
      const res = await fetch(`${API_URL}/admin/finances`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        setData(await res.json());
      } else if (manual) {
        toast.error('Failed to sync financial ledger from server.', 'Sync Error');
      }
    } catch (error) {
      console.error('Finance Sync Error:', error);
      if (manual) {
        toast.error('Network error syncing financial ledger.', 'Connection Error');
      }
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [toast]);

  useEffect(() => {
    fetchFinances(false);
  }, [fetchFinances]);

  // Real-time refresh when new withdrawal requests arrive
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
    pushList(data.vendor_requests, 'RESTAURANT');
    pushList(data.rider_requests, 'RIDER');
    pushList(data.payout_history);

    return collected.sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
  }, [data]);

  const executeApprovePayout = async (req) => {
    if (inFlightRef.current) return;
    if (!req?.momo_number) {
      toast.error('Recipient has no Mobile Money number configured. Reject & refund instead.', 'Missing MoMo');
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
        toast.success(
          result.message ||
            `Mobile Money transfer of ${req.amount.toLocaleString()} XAF to ${req.recipientName} processed.`,
          'Payout Approved'
        );
        setConfirmAction(null);
        await fetchFinances(false);
      } else {
        toast.error(result.message || result.error || 'Failed to approve payout via PawaPay.', 'Payout Failed');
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
            `Payout of ${req.amount.toLocaleString()} XAF rejected and refunded back to ${req.recipientName}'s wallet.`,
          'Payout Refunded'
        );
        setConfirmAction(null);
        await fetchFinances(false);
      } else {
        toast.error(result.message || result.error || 'Failed to reject and refund payout.', 'Refund Failed');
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
        toast.success(
          result.message || 'Rider fleet batch payroll transfers executed successfully via Mobile Money.',
          'Payroll Executed'
        );
        setConfirmAction(null);
        await fetchFinances(false);
      } else {
        toast.error(result.message || result.error || 'Failed to process rider batch payroll.', 'Payroll Failed');
      }
    } catch {
      toast.error('Network error running rider payroll. Please retry.', 'Connection Error');
    } finally {
      setProcessingRiders(false);
      inFlightRef.current = false;
    }
  };

  const splits = useMemo(() => {
    if (!data) return [];
    const totalGMV = Number(data.gross_revenue) || 0;
    const platform = Number(data.net_revenue) || 0;
    const riders = Number(data.rider_payouts) || 0;
    const vendors = Math.max(0, totalGMV - platform - riders);

    return [
      { name: 'Vendor Earnings', value: vendors, color: '#10B981' },
      { name: 'Rider Earnings', value: riders, color: '#3B82F6' },
      { name: 'Platform Profit', value: platform, color: '#6366F1' },
    ];
  }, [data]);

  const filteredRequests = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return allRequests.filter((req) => {
      const matchesSearch =
        !q ||
        req.recipientName.toLowerCase().includes(q) ||
        req.momo_number.toLowerCase().includes(q) ||
        req.momo_account_name.toLowerCase().includes(q);

      const matchesFilter =
        queueFilter === 'ALL'
          ? true
          : queueFilter === 'PENDING'
            ? req.statusNorm === 'PENDING'
            : queueFilter === 'RESTAURANT'
              ? req.requesterType === 'RESTAURANT'
              : queueFilter === 'RIDER'
                ? req.requesterType === 'RIDER'
                : req.statusNorm !== 'PENDING';

      return matchesSearch && matchesFilter;
    });
  }, [allRequests, queueFilter, searchQuery]);

  const pendingCount = useMemo(
    () => allRequests.filter((r) => r.statusNorm === 'PENDING').length,
    [allRequests]
  );

  if (loading) {
    return (
      <div className="flex h-96 items-center justify-center flex-col">
        <Loader2 className="animate-spin text-slate-300 mb-4" size={40} />
        <p className="text-xs font-bold text-slate-400 uppercase tracking-widest">Auditing Ledger...</p>
      </div>
    );
  }

  const totalRevenue = data?.gross_revenue || 0;

  return (
    <div className="space-y-8 animate-in fade-in duration-500 pb-20 max-w-7xl mx-auto font-sans">
      {/* HEADER */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-end border-b-2 border-slate-900 pb-6 gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-black text-slate-900 uppercase tracking-tighter leading-none">
            Financial Ledger
          </h1>
          <p className="text-[10px] text-slate-400 font-bold uppercase tracking-widest mt-2">
            Revenue Splits &amp; Verified Partner Payouts
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3 sm:gap-4 w-full sm:w-auto">
          <button
            type="button"
            onClick={() => setConfirmAction({ mode: 'RIDER_BATCH' })}
            disabled={processingRiders}
            className="flex-1 sm:flex-none bg-blue-600 text-white px-5 sm:px-6 py-3 rounded-2xl border border-blue-700 flex items-center justify-center gap-3 hover:bg-blue-700 transition-all shadow-lg shadow-blue-600/20 disabled:opacity-50 min-h-[44px] cursor-pointer"
          >
            {processingRiders ? <Loader2 size={20} className="animate-spin" /> : <Zap size={20} />}
            <div className="text-left">
              <p className="text-[9px] font-black uppercase tracking-widest text-blue-200">Fleet Operations</p>
              <p className="text-xs font-black uppercase">Run Rider Payroll</p>
            </div>
          </button>

          <div className="flex-1 sm:flex-none bg-emerald-50 text-emerald-700 px-5 sm:px-6 py-3 rounded-2xl border border-emerald-100 flex items-center justify-center gap-3 min-h-[44px]">
            <ShieldCheck size={20} />
            <div>
              <p className="text-[9px] font-black uppercase tracking-widest text-emerald-500">Escrow Guard</p>
              <p className="text-xs font-black uppercase flex items-center gap-1">
                PawaPay Ready <CheckCircle2 size={12} />
              </p>
            </div>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-12 gap-6 lg:gap-8">
        {/* THE SPLIT CHART */}
        <div className="col-span-12 lg:col-span-8 bg-white p-4 sm:p-8 rounded-3xl sm:rounded-[40px] border border-slate-100 shadow-xl relative overflow-hidden">
          <div className="flex justify-between items-center mb-6 sm:mb-8">
            <h3 className="font-black text-lg sm:text-xl text-slate-900 uppercase">Revenue Distribution</h3>
            <button
              type="button"
              onClick={() => fetchFinances(true)}
              disabled={refreshing}
              className="px-3 py-1.5 bg-slate-100 rounded-lg text-[10px] font-bold uppercase text-slate-600 hover:bg-slate-200 transition-colors flex items-center gap-1.5 min-h-[36px] cursor-pointer"
            >
              <RefreshCw size={12} className={refreshing ? 'animate-spin' : ''} /> Sync Live Data
            </button>
          </div>

          <div className="flex flex-col md:flex-row items-center justify-center gap-8 sm:gap-12">
            <div className="h-[260px] sm:h-[300px] w-full max-w-[260px] sm:max-w-[300px] relative">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie data={splits} innerRadius={70} outerRadius={105} paddingAngle={5} dataKey="value" stroke="none">
                    {splits.map((entry, index) => (
                      <Cell key={`cell-${index}`} fill={entry.color} />
                    ))}
                  </Pie>
                  <RechartsTooltip
                    formatter={(value) => `${value.toLocaleString()} XAF`}
                    contentStyle={{ borderRadius: '12px', border: 'none', boxShadow: '0 10px 15px -3px rgba(0,0,0,0.1)', fontWeight: 'bold' }}
                  />
                </PieChart>
              </ResponsiveContainer>
              <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
                <p className="text-xs font-bold text-slate-400 uppercase">Total GMV</p>
                <p className="text-xl sm:text-2xl font-black text-slate-900">{Math.round(totalRevenue).toLocaleString()}</p>
                <p className="text-[10px] font-bold text-slate-300">XAF</p>
              </div>
            </div>

            <div className="space-y-4 sm:space-y-6 flex-1 w-full max-w-xs">
              {splits.map((item, idx) => (
                <div key={idx} className="flex items-center justify-between p-3.5 sm:p-4 rounded-2xl bg-slate-50 border border-slate-100 hover:bg-white hover:shadow-md transition-all">
                  <div className="flex items-center gap-3">
                    <div className="w-3 h-3 rounded-full" style={{ backgroundColor: item.color }} />
                    <span className="text-xs font-black text-slate-700 uppercase">{item.name}</span>
                  </div>
                  <div className="text-right">
                    <span className="block text-xs sm:text-sm font-black text-slate-900">{Math.round(item.value).toLocaleString()} XAF</span>
                    <span className="block text-[9px] font-bold text-slate-400">
                      {totalRevenue > 0 ? ((item.value / totalRevenue) * 100).toFixed(1) : 0}%
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* PLATFORM PROFIT CARD */}
        <div className="col-span-12 lg:col-span-4">
          <div className="bg-slate-900 text-white p-6 sm:p-8 rounded-3xl sm:rounded-[40px] shadow-2xl relative overflow-hidden group h-full flex flex-col justify-center min-h-[200px]">
            <div className="absolute top-0 right-0 p-6 opacity-10 group-hover:opacity-20 transition-opacity">
              <Wallet size={120} />
            </div>
            <p className="text-[10px] font-black uppercase tracking-[0.2em] text-slate-400 mb-2">Platform Net Revenue</p>
            <h3 className="text-3xl sm:text-5xl font-black tracking-tighter">
              {Math.round(data?.net_revenue || 0).toLocaleString()} <span className="text-lg text-slate-500">XAF</span>
            </h3>
            <p className="text-xs font-medium text-slate-400 mt-4 leading-relaxed">
              Net commission retained after vendor and rider splits on settled deliveries.
            </p>
          </div>
        </div>

        {/* UNIFIED PARTNER PAYOUT QUEUE */}
        <div className="col-span-12 bg-white rounded-2xl sm:rounded-[40px] border border-slate-100 shadow-xl overflow-hidden mt-4">
          <div className="p-4 sm:p-8 border-b border-slate-100 space-y-4 bg-slate-50/50">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div>
                <h3 className="text-lg sm:text-xl font-black text-slate-900 uppercase flex items-center gap-2">
                  <Banknote className="text-emerald-500" /> Partner Withdrawal Queue ({pendingCount} Pending)
                </h3>
                <p className="text-xs font-bold text-slate-400 uppercase tracking-widest mt-1">
                  Verify MoMo destination before approving PawaPay Mobile Money transfer
                </p>
              </div>

              <div className="relative w-full md:w-72">
                <Search className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400" size={18} />
                <input
                  type="text"
                  placeholder="Search partner or MoMo..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="w-full bg-white border-2 border-slate-200 rounded-2xl py-3 pl-12 pr-4 text-xs font-bold text-slate-900 outline-none focus:border-indigo-500 transition-colors min-h-[44px]"
                />
              </div>
            </div>

            <div className="flex flex-wrap gap-2">
              {[
                { key: 'PENDING', label: `Pending (${pendingCount})` },
                { key: 'ALL', label: `All (${allRequests.length})` },
                { key: 'RESTAURANT', label: 'Vendors' },
                { key: 'RIDER', label: 'Riders' },
                { key: 'HISTORY', label: 'Processed History' },
              ].map((tab) => (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => setQueueFilter(tab.key)}
                  className={`px-3.5 py-2 rounded-xl text-[10px] font-black uppercase tracking-wider transition-colors cursor-pointer ${
                    queueFilter === tab.key
                      ? 'bg-slate-900 text-white'
                      : 'bg-white border border-slate-200 text-slate-500 hover:text-slate-800'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          <div className="overflow-x-auto w-full">
            <table className="w-full text-left border-collapse min-w-[700px]">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-100">
                  <th className="py-3.5 sm:py-4 px-4 sm:px-8 whitespace-nowrap">Partner</th>
                  <th className="py-3.5 sm:py-4 px-4 sm:px-8 whitespace-nowrap">Amount (XAF)</th>
                  <th className="py-3.5 sm:py-4 px-4 sm:px-8 whitespace-nowrap">MoMo Destination</th>
                  <th className="py-3.5 sm:py-4 px-4 sm:px-8 whitespace-nowrap">Status</th>
                  <th className="py-3.5 sm:py-4 px-4 sm:px-8 text-right whitespace-nowrap">Actions</th>
                </tr>
              </thead>
              <tbody>
                {filteredRequests.length > 0 ? (
                  filteredRequests.map((req) => {
                    const statusBadge = getAdminPayoutStatusBadge(req.statusNorm);
                    const isOrange = String(req.momo_provider || '').toUpperCase().includes('ORANGE');
                    const canApprove = Boolean(req.momo_number) && req.amount > 0;
                    return (
                    <tr key={req.id} className="border-b border-slate-50 hover:bg-slate-50/50 transition-colors group">
                      <td className="py-4 sm:py-5 px-4 sm:px-8">
                        <div className="flex items-center gap-2">
                          <span
                            className={`p-1.5 rounded-lg ${
                              req.requesterType === 'RIDER'
                                ? 'bg-blue-50 text-blue-600'
                                : 'bg-indigo-50 text-indigo-600'
                            }`}
                          >
                            {req.requesterType === 'RIDER' ? <Bike size={14} /> : <Store size={14} />}
                          </span>
                          <div>
                            <p className="text-sm font-black text-slate-900 uppercase">{req.recipientName}</p>
                            <p className="text-[10px] font-bold text-slate-400 flex items-center gap-1 mt-0.5">
                              <span>{req.requesterType === 'RIDER' ? 'Rider' : 'Vendor'}</span>
                              <span>·</span>
                              <Clock size={10} /> {new Date(req.created_at).toLocaleString()}
                            </p>
                          </div>
                        </div>
                      </td>

                      <td className="py-4 sm:py-5 px-4 sm:px-8">
                        <span className="text-base sm:text-lg font-black text-emerald-600 tabular-nums">
                          {req.amount.toLocaleString()}
                        </span>
                      </td>

                      <td className="py-4 sm:py-5 px-4 sm:px-8">
                        {req.momo_number ? (
                          <div className="flex items-center gap-3">
                            <div
                              className={`p-2 rounded-xl ${
                                isOrange
                                  ? 'bg-orange-100 text-orange-700'
                                  : 'bg-yellow-100 text-yellow-700'
                              }`}
                            >
                              <Smartphone size={16} />
                            </div>
                            <div>
                              <p className="text-xs font-black text-slate-900">
                                {req.momo_provider || 'MoMo'} · {req.momo_number}
                              </p>
                              <p className="text-[10px] font-bold text-slate-500 uppercase">
                                {req.momo_account_name || 'Unverified Name'}
                              </p>
                            </div>
                          </div>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-xs font-bold text-rose-600">
                            <AlertTriangle size={14} /> Missing MoMo Number
                          </span>
                        )}
                      </td>

                      <td className="py-4 sm:py-5 px-4 sm:px-8">
                        <span className={`${statusBadge.className} px-3 py-1.5 rounded-lg text-[9px] font-black uppercase tracking-widest flex items-center gap-1 w-max`}>
                          {statusBadge.kind === 'PENDING' ? (
                            <Clock size={10} />
                          ) : statusBadge.kind === 'PROCESSING' ? (
                            <Loader2 size={10} className="animate-spin" />
                          ) : statusBadge.kind === 'REJECTED' || statusBadge.kind === 'FAILED' ? (
                            <XCircle size={10} />
                          ) : (
                            <CheckCircle2 size={10} />
                          )}
                          {statusBadge.label}
                        </span>
                      </td>

                      <td className="py-4 sm:py-5 px-4 sm:px-8 text-right">
                        {req.statusNorm === 'PENDING' ? (
                          <div className="flex items-center justify-end gap-2">
                            <button
                              type="button"
                              onClick={() => setConfirmAction({ mode: 'REJECT', request: req })}
                              disabled={processingId === req.id}
                              className="bg-rose-50 text-rose-600 px-4 py-2.5 rounded-xl text-[10px] font-black uppercase tracking-widest hover:bg-rose-100 transition-all flex items-center gap-2 disabled:opacity-50 min-h-[40px] cursor-pointer"
                            >
                              {processingId === req.id ? <Loader2 size={14} className="animate-spin" /> : <XCircle size={14} />}
                              Reject &amp; Refund
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmAction({ mode: 'APPROVE', request: req })}
                              disabled={processingId === req.id || !canApprove}
                              title={!req.momo_number ? 'Cannot disburse without recipient MoMo number' : req.amount <= 0 ? 'Invalid payout amount' : undefined}
                              className="bg-slate-900 text-white px-4 py-2.5 rounded-xl text-[10px] font-black uppercase tracking-widest hover:bg-emerald-600 transition-all shadow-lg flex items-center gap-2 disabled:opacity-40 disabled:cursor-not-allowed min-h-[40px] cursor-pointer"
                            >
                              {processingId === req.id ? <Loader2 size={14} className="animate-spin" /> : <Check size={14} />}
                              Approve &amp; Pay
                            </button>
                          </div>
                        ) : (
                          <span className="text-[11px] font-bold text-slate-400">
                            {req.processed_at ? new Date(req.processed_at).toLocaleDateString() : 'Processed'}
                          </span>
                        )}
                      </td>
                    </tr>
                    );
                  })
                ) : (
                  <tr>
                    <td colSpan="5" className="py-16 text-center">
                      <Banknote size={32} className="mx-auto text-slate-300 mb-3" />
                      <p className="text-xs font-black text-slate-400 uppercase tracking-widest">
                        No withdrawal requests match this filter
                      </p>
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* PAYOUT CONFIRMATION MODAL */}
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
    </div>
  );
}

function PayoutConfirmationModal({ action, busy, onClose, onConfirm }) {
  const isApprove = action.mode === 'APPROVE';
  const isReject = action.mode === 'REJECT';
  const req = action.request;

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-slate-900/60 backdrop-blur-sm" onClick={onClose} />
      <div className="bg-white rounded-3xl w-full max-w-md relative z-10 shadow-2xl border border-slate-100 overflow-hidden">
        <div
          className={`p-6 text-white flex justify-between items-center ${
            isReject ? 'bg-rose-600' : isApprove ? 'bg-slate-900' : 'bg-blue-600'
          }`}
        >
          <div>
            <h3 className="text-lg font-black uppercase tracking-tight">
              {isApprove
                ? 'Confirm PawaPay Transfer'
                : isReject
                  ? 'Confirm Reject & Refund'
                  : 'Confirm Fleet Batch Payroll'}
            </h3>
            <p className="text-[11px] font-semibold text-white/80 mt-0.5">
              {isApprove
                ? 'Review recipient details before releasing real funds'
                : isReject
                  ? 'Funds will be credited back to the partner wallet'
                  : 'Disburse all positive rider wallet balances'}
            </p>
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={onClose}
            className="w-8 h-8 rounded-lg bg-white/15 flex items-center justify-center text-white hover:bg-white/25 cursor-pointer"
          >
            <X size={16} />
          </button>
        </div>

        <div className="p-6 space-y-5">
          {req ? (
            <div className="bg-slate-50 border border-slate-200 rounded-2xl p-4 space-y-2.5 text-xs">
              <div className="flex justify-between">
                <span className="text-slate-500 font-bold uppercase">Recipient</span>
                <span className="font-black text-slate-900">
                  {req.recipientName} ({req.requesterType === 'RIDER' ? 'Rider' : 'Vendor'})
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500 font-bold uppercase">Amount</span>
                <span className="font-black text-emerald-600 text-base tabular-nums">
                  {req.amount.toLocaleString()} XAF
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500 font-bold uppercase">MoMo Account</span>
                <span className="font-bold text-slate-900">
                  {req.momo_provider || 'MoMo'} · {req.momo_number || 'Missing'}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500 font-bold uppercase">Account Holder</span>
                <span className="font-bold text-slate-900">{req.momo_account_name || 'N/A'}</span>
              </div>
            </div>
          ) : (
            <div className="bg-blue-50 border border-blue-200 rounded-2xl p-4 text-xs text-blue-900 font-medium leading-relaxed">
              This will initiate Mobile Money transfers via PawaPay for every active rider who has a positive wallet balance and a registered MoMo number.
            </div>
          )}

          <div className="grid grid-cols-2 gap-3">
            <button
              type="button"
              disabled={busy}
              onClick={onClose}
              className="py-3 rounded-xl bg-slate-100 text-slate-700 hover:bg-slate-200 text-xs font-black uppercase tracking-wider cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={busy || (isApprove && (!req?.momo_number || (Number(req?.amount) || 0) <= 0))}
              onClick={onConfirm}
              className={`py-3 rounded-xl text-white text-xs font-black uppercase tracking-wider flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
                isReject
                  ? 'bg-rose-600 hover:bg-rose-700'
                  : isApprove
                    ? 'bg-emerald-600 hover:bg-emerald-700'
                    : 'bg-blue-600 hover:bg-blue-700'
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