import React, { useState, useEffect, useMemo, useCallback } from 'react';
import {
  Wallet,
  History,
  CheckCircle2,
  Loader2,
  ShieldCheck,
  Smartphone,
  Banknote,
  AlertCircle,
  X,
  Clock,
  XCircle,
  Pencil,
  RefreshCw,
} from 'lucide-react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { io } from 'socket.io-client';
import { useToast } from '../../context/ToastContext';
import { momoNumberRegex } from '../../schemas';
import { FormError, FormLabel } from '../../components/FormField';
import { API_URL, BASE_URL } from '../../config';

const riderMomoSchema = z.object({
  momo_provider: z.enum(['MTN', 'ORANGE'], {
    errorMap: () => ({ message: 'Select MTN or Orange Money' }),
  }),
  momo_number: z
    .string()
    .trim()
    .min(1, 'MoMo number is required')
    .refine((val) => momoNumberRegex.test(val.replace(/\s+/g, '')), {
      message: 'Enter a valid 9-digit Mobile Money number (e.g. 670 123 456)',
    }),
  momo_account_name: z
    .string()
    .trim()
    .min(3, 'Registered account holder name is required')
    .max(80, 'Account holder name cannot exceed 80 characters'),
});

function getRiderPayoutStatusBadge(status) {
  const s = String(status || 'PENDING').toUpperCase();
  if (s === 'COMPLETED' || s === 'PAID' || s === 'APPROVED') {
    return { className: 'bg-emerald-50 text-emerald-700', label: 'Paid', kind: 'PAID' };
  }
  if (s === 'CANCELLED' || s === 'REJECTED') {
    return { className: 'bg-rose-50 text-rose-700', label: 'Refunded', kind: 'REJECTED' };
  }
  if (s === 'FAILED') {
    return { className: 'bg-rose-50 text-rose-700', label: 'Failed', kind: 'FAILED' };
  }
  if (s === 'PROCESSING') {
    return { className: 'bg-blue-50 text-blue-700', label: 'Processing', kind: 'PROCESSING' };
  }
  return { className: 'bg-amber-50 text-amber-700', label: 'Pending', kind: 'PENDING' };
}

export default function RiderEarnings({ user }) {
  const toast = useToast();
  const [rider, setRider] = useState(null);
  const [history, setHistory] = useState([]);
  const [payoutRequests, setPayoutRequests] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const [isWithdrawModalOpen, setIsWithdrawModalOpen] = useState(false);
  const [isMomoModalOpen, setIsMomoModalOpen] = useState(false);

  const fetchEarnings = useCallback(async (manual = false) => {
    if (manual) setRefreshing(true);
    try {
      const token = localStorage.getItem('token');
      if (!token) {
        setLoading(false);
        setRefreshing(false);
        return;
      }
      const headers = { Authorization: `Bearer ${token}` };

      const [profileRes, requestsRes] = await Promise.all([
        fetch(`${API_URL}/rider/profile`, { headers }),
        fetch(`${API_URL}/rider/payout-requests`, { headers }).catch(() => null),
      ]);

      let profileData = null;
      if (profileRes.ok) {
        profileData = await profileRes.json();
        setRider(profileData);

        const fullName = profileData?.user?.full_name;
        const ordersUrl = fullName
          ? `${API_URL}/orders?rider=${encodeURIComponent(fullName)}&status=DELIVERED`
          : `${API_URL}/orders?status=DELIVERED`;

        const ordersRes = await fetch(ordersUrl, { headers });
        if (ordersRes.ok) {
          const ordersData = await ordersRes.json();
          const list = Array.isArray(ordersData) ? ordersData : [];
          const myDelivered = list.filter(
            (o) => o.status === 'DELIVERED' && (!o.rider_id || o.rider_id === profileData.id)
          );
          setHistory(myDelivered);
        }
      }

      if (requestsRes && requestsRes.ok) {
        const reqData = await requestsRes.json();
        const reqList = Array.isArray(reqData) ? reqData : reqData?.requests || [];
        setPayoutRequests(reqList);
      } else if (Array.isArray(profileData?.payout_requests)) {
        setPayoutRequests(profileData.payout_requests);
      }
    } catch (error) {
      console.error('Earnings sync error:', error);
      if (manual) {
        toast.error('Could not sync latest wallet balance.', 'Sync Error');
      }
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [toast]);

  useEffect(() => {
    fetchEarnings(false);
  }, [fetchEarnings]);

  // Real-time refresh on payout approval / payroll execution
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
        socket.emit('join_profile_room', { role: 'RIDER', profileId: user.id });
      }
      if (rider?.id) {
        socket.emit('join_profile_room', { role: 'RIDER', profileId: rider.id });
      }
    };

    const handlePayoutEvent = (payload) => {
      if (!payload?.type || payload.type === 'PAYOUT_UPDATE') {
        fetchEarnings(false);
      }
    };

    socket.on('connect', joinRooms);
    if (socket.connected) joinRooms();
    socket.on('new_notification', handlePayoutEvent);
    socket.on('payout_updated', () => fetchEarnings(false));

    return () => {
      socket.off('connect', joinRooms);
      socket.off('new_notification', handlePayoutEvent);
      socket.off('payout_updated');
      socket.disconnect();
    };
  }, [fetchEarnings, rider?.id, user?.id]);

  const walletBalance = Math.max(0, Math.floor(Number(rider?.wallet_balance) || 0));
  const hasMoMoDetails = Boolean(
    rider?.momo_provider && rider?.momo_number && rider?.momo_account_name
  );
  const pendingTotal = useMemo(
    () =>
      payoutRequests
        .filter((r) => r.status === 'PENDING')
        .reduce((sum, r) => sum + (Number(r.amount) || 0), 0),
    [payoutRequests]
  );

  if (loading) {
    return (
      <div className="h-64 flex items-center justify-center">
        <Loader2 className="animate-spin text-slate-900" size={28} />
      </div>
    );
  }

  return (
    <div className="max-w-[520px] mx-auto space-y-5 sm:space-y-6 pb-24 px-1 sm:px-4 font-sans pt-2">
      {/* WALLET */}
      <div className="bg-slate-900 p-6 sm:p-8 rounded-3xl text-white shadow-xl relative overflow-hidden">
        <div className="flex justify-between items-start mb-4">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
              Available Balance
            </p>
            {pendingTotal > 0 && (
              <p className="text-[11px] text-amber-300 font-semibold mt-0.5">
                {pendingTotal.toLocaleString()} FRS pending admin payout
              </p>
            )}
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => fetchEarnings(true)}
              disabled={refreshing}
              aria-label="Refresh wallet"
              className="bg-white/10 hover:bg-white/20 p-2 rounded-full transition-colors cursor-pointer"
            >
              <RefreshCw size={15} className={refreshing ? 'animate-spin text-emerald-400' : 'text-slate-300'} />
            </button>
            <div className="bg-emerald-500/20 p-2 rounded-full">
              <Wallet size={20} className="text-emerald-400" />
            </div>
          </div>
        </div>

        <h3 className="text-3xl sm:text-4xl font-extrabold tabular-nums tracking-tight mb-2">
          {walletBalance.toLocaleString()} FRS
        </h3>
        <p className="text-xs text-slate-400 mb-5">
          Request cash-out anytime (min 1,000 FRS) to your verified Mobile Money account
        </p>

        <div className="bg-white/10 border border-white/10 rounded-xl p-3.5 mb-5 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <Smartphone size={16} className={hasMoMoDetails ? 'text-emerald-400 shrink-0' : 'text-amber-400 shrink-0'} />
            <div className="min-w-0">
              {hasMoMoDetails ? (
                <>
                  <p className="text-xs font-bold text-white truncate">
                    {rider.momo_provider} · {rider.momo_number}
                  </p>
                  <p className="text-[11px] text-slate-300 truncate">
                    {rider.momo_account_name}
                  </p>
                </>
              ) : (
                <>
                  <p className="text-xs font-bold text-amber-200">
                    MoMo payout details incomplete
                  </p>
                  <p className="text-[11px] text-slate-300">
                    Add provider, number, and account name to cash out
                  </p>
                </>
              )}
            </div>
          </div>
          <button
            type="button"
            onClick={() => setIsMomoModalOpen(true)}
            className="text-[11px] font-bold px-2.5 py-1.5 rounded-lg bg-white/15 hover:bg-white/25 text-white shrink-0 inline-flex items-center gap-1 cursor-pointer transition-colors"
          >
            <Pencil size={11} /> {hasMoMoDetails ? 'Edit' : 'Set MoMo'}
          </button>
        </div>

        <button
          type="button"
          onClick={() => setIsWithdrawModalOpen(true)}
          className="w-full bg-emerald-500 hover:bg-emerald-400 text-white py-3.5 rounded-xl font-bold text-xs uppercase tracking-wider transition-colors min-h-[46px] cursor-pointer flex items-center justify-center gap-2 shadow-lg shadow-emerald-950/30"
        >
          <Banknote size={16} /> Request Withdrawal
        </button>

        <div className="flex items-center gap-2 mt-5 justify-center opacity-70">
          <ShieldCheck size={12} className="text-emerald-400" />
          <span className="text-[11px] font-medium">
            Disbursed via MTN MoMo &amp; Orange Money
          </span>
        </div>
      </div>

      {/* WITHDRAWAL REQUESTS */}
      <div className="space-y-3">
        <h4 className="text-xs font-bold text-slate-900 uppercase tracking-wider flex items-center gap-2 px-1">
          <Banknote size={14} className="text-emerald-600" /> Withdrawal Requests ({payoutRequests.length})
        </h4>

        {payoutRequests.length > 0 ? (
          payoutRequests.map((req) => {
            const badge = getRiderPayoutStatusBadge(req.status);
            return (
            <div
              key={req.id}
              className="bg-white border border-slate-200 rounded-2xl p-4 flex justify-between items-center shadow-sm gap-3"
            >
              <div className="min-w-0">
                <p className="text-sm font-extrabold text-slate-900 tabular-nums">
                  {Math.round(Number(req.amount) || 0).toLocaleString()} FRS
                </p>
                <p className="text-[11px] text-slate-500 truncate mt-0.5">
                  {req.momo_provider || rider?.momo_provider || 'MoMo'} · {req.momo_number || rider?.momo_number || 'Configured'}
                </p>
                <p className="text-[10px] text-slate-400 mt-0.5">
                  {new Date(req.created_at).toLocaleString()}
                </p>
              </div>
              <div className="shrink-0 text-right">
                <span className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg ${badge.className} text-[10px] font-bold uppercase`}>
                  {badge.kind === 'PAID' ? (
                    <CheckCircle2 size={12} />
                  ) : badge.kind === 'REJECTED' || badge.kind === 'FAILED' ? (
                    <XCircle size={12} />
                  ) : badge.kind === 'PROCESSING' ? (
                    <Loader2 size={12} className="animate-spin" />
                  ) : (
                    <Clock size={12} />
                  )}
                  {badge.label}
                </span>
              </div>
            </div>
            );
          })
        ) : (
          <div className="text-center py-6 bg-white rounded-2xl border border-dashed border-slate-200">
            <p className="text-xs font-semibold text-slate-400">
              No withdrawal requests submitted yet
            </p>
          </div>
        )}
      </div>

      {/* COMPLETED DELIVERIES HISTORY */}
      <div className="space-y-3.5">
        <h4 className="text-xs font-bold text-slate-900 uppercase tracking-wider flex items-center gap-2 px-1">
          <History size={14} className="text-slate-400" /> Completed Deliveries ({history.length})
        </h4>

        {history.length > 0 ? (
          history.map((order) => (
            <div
              key={order.id}
              className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 flex justify-between items-center shadow-sm"
            >
              <div className="flex items-center gap-3.5 min-w-0">
                <div className="w-10 h-10 bg-emerald-50 rounded-full flex items-center justify-center text-emerald-600 shrink-0">
                  <CheckCircle2 size={18} />
                </div>
                <div className="min-w-0">
                  <p className="text-xs font-bold text-slate-900 truncate max-w-[180px]">
                    {typeof order.restaurant === 'string'
                      ? order.restaurant
                      : order.restaurant?.restaurant_name ||
                        order.restaurant_name ||
                        'Delivery'}
                  </p>
                  <p className="text-[11px] font-mono text-slate-500">
                    #{order.ticket_number || order.ticket || order.id?.slice(0, 8)}
                  </p>
                </div>
              </div>
              <div className="text-right shrink-0">
                <p className="text-sm font-extrabold text-emerald-600 tabular-nums">
                  + {Math.round(Number(order.rider_profit ?? order.delivery_fee ?? 0)).toLocaleString()} FRS
                </p>
                <p className="text-[11px] text-slate-400">
                  {new Date(order.updated_at || order.created_at || Date.now()).toLocaleDateString()}
                </p>
              </div>
            </div>
          ))
        ) : (
          <div className="text-center py-10 bg-white rounded-2xl border border-dashed border-slate-200">
            <p className="text-xs font-semibold text-slate-400">
              No completed deliveries yet
            </p>
          </div>
        )}
      </div>

      {/* REQUEST WITHDRAWAL MODAL */}
      <RiderWithdrawalModal
        isOpen={isWithdrawModalOpen}
        onClose={() => setIsWithdrawModalOpen(false)}
        maxEarnings={walletBalance}
        rider={rider}
        onOpenMomoSettings={() => {
          setIsWithdrawModalOpen(false);
          setIsMomoModalOpen(true);
        }}
        onSuccess={(createdReq) => {
          if (createdReq) {
            setPayoutRequests((prev) => [createdReq, ...prev]);
          }
          fetchEarnings(false);
        }}
      />

      {/* EDIT MOMO DETAILS MODAL */}
      <RiderMoMoModal
        isOpen={isMomoModalOpen}
        onClose={() => setIsMomoModalOpen(false)}
        rider={rider}
        onSuccess={(updatedProfile) => {
          if (updatedProfile) {
            setRider((prev) => ({ ...(prev || {}), ...updatedProfile }));
          }
          fetchEarnings(false);
        }}
      />
    </div>
  );
}

function RiderWithdrawalModal({
  isOpen,
  onClose,
  maxEarnings,
  rider,
  onOpenMomoSettings,
  onSuccess,
}) {
  const toast = useToast();
  const [submittingLock, setSubmittingLock] = useState(false);
  const balance = Math.max(0, Math.floor(Number(maxEarnings) || 0));
  const hasMoMoDetails = Boolean(
    rider?.momo_provider && rider?.momo_number && rider?.momo_account_name
  );

  const withdrawSchema = useMemo(
    () =>
      z.object({
        amount: z
          .coerce
          .number({ invalid_type_error: 'Amount must be a numeric number' })
          .int('Withdrawal amount must be a whole FRS amount')
          .min(1000, 'Minimum withdrawal amount is 1,000 FRS')
          .max(
            Math.max(1000, balance),
            `Amount cannot exceed your available balance (${balance.toLocaleString()} FRS)`
          ),
      }),
    [balance]
  );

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
    if (submittingLock) return;
    if (balance < 1000) {
      toast.warning('Minimum withdrawal is 1,000 FRS.', 'Insufficient Balance');
      return;
    }

    setSubmittingLock(true);
    try {
      const token = localStorage.getItem('token');
      const requestedAmount = Math.round(values.amount);
      const res = await fetch(`${API_URL}/rider/payout-request`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ amount: requestedAmount }),
      });

      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(
          body.message ||
            body.error ||
            (res.status === 404
              ? 'Rider withdrawal request endpoint (/api/rider/payout-request) is not deployed on the backend yet.'
              : 'Failed to submit withdrawal request.'),
          'Withdrawal Failed'
        );
        return;
      }

      toast.success(
        `Withdrawal request of ${requestedAmount.toLocaleString()} FRS submitted. Funds are reserved until Admin sends your Mobile Money transfer.`,
        'Withdrawal Requested'
      );
      onSuccess?.(body.request || null);
      onClose();
    } catch {
      toast.error('Network error submitting withdrawal request. Please retry.', 'Connection Error');
    } finally {
      setSubmittingLock(false);
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center p-3 sm:p-4">
      <div
        className="absolute inset-0 bg-slate-900/60 backdrop-blur-sm animate-in fade-in"
        onClick={() => !isSubmitting && onClose()}
      />

      <div className="bg-white rounded-2xl sm:rounded-3xl w-full max-w-md relative z-10 shadow-2xl border border-slate-100 overflow-hidden max-h-[90vh] flex flex-col">
        <div className="p-5 sm:p-6 bg-slate-900 text-white flex justify-between items-center shrink-0">
          <div>
            <h3 className="text-lg sm:text-xl font-black uppercase tracking-tight">Request Withdrawal</h3>
            <p className="text-[11px] font-bold text-emerald-400 mt-0.5">
              Available: {balance.toLocaleString()} FRS
            </p>
          </div>
          <button
            type="button"
            onClick={() => !isSubmitting && onClose()}
            className="w-9 h-9 bg-slate-800 rounded-xl flex items-center justify-center text-slate-400 hover:text-white transition-colors cursor-pointer"
          >
            <X size={18} />
          </button>
        </div>

        <div className="p-5 sm:p-6 overflow-y-auto flex-1">
          {!hasMoMoDetails ? (
            <div className="bg-rose-50 border border-rose-200 rounded-2xl p-6 text-center space-y-4">
              <AlertCircle className="mx-auto text-rose-500" size={34} />
              <div>
                <h4 className="text-sm font-bold text-rose-900 uppercase">Missing MoMo Payout Info</h4>
                <p className="text-xs text-rose-700 mt-1">
                  Configure your Mobile Money provider, number, and registered account holder name before requesting a withdrawal.
                </p>
              </div>
              <button
                type="button"
                onClick={onOpenMomoSettings}
                className="w-full py-3 rounded-xl bg-slate-900 text-white text-xs font-bold uppercase tracking-wider hover:bg-indigo-700 transition-colors cursor-pointer"
              >
                Configure MoMo Details Now
              </button>
            </div>
          ) : balance < 1000 ? (
            <div className="bg-amber-50 border border-amber-200 rounded-2xl p-6 text-center">
              <AlertCircle className="mx-auto text-amber-500 mb-2" size={34} />
              <h4 className="text-sm font-bold text-amber-900 uppercase">Minimum 1,000 FRS Required</h4>
              <p className="text-xs text-amber-800 mt-1">
                Your available balance is <b>{balance.toLocaleString()} FRS</b>. Complete more deliveries to reach 1,000 FRS.
              </p>
            </div>
          ) : (
            <form onSubmit={handleSubmit(onSubmit)} className="space-y-5">
              <div className="bg-slate-50 p-4 rounded-2xl border border-slate-200 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">
                    Verified MoMo Destination
                  </p>
                  <p className="text-sm font-bold text-slate-900 truncate mt-0.5">
                    {rider.momo_account_name}
                  </p>
                  <p className="text-xs font-bold text-indigo-600 mt-0.5">
                    {rider.momo_provider} · {rider.momo_number}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={onOpenMomoSettings}
                  className="px-3 py-1.5 rounded-lg bg-white border border-slate-200 text-xs font-bold text-slate-700 hover:bg-slate-100 shrink-0 cursor-pointer"
                >
                  Edit
                </button>
              </div>

              <div>
                <FormLabel required htmlFor="rider-withdraw-amount" hint={`Max: ${balance.toLocaleString()} FRS`}>
                  Withdrawal Amount (FRS)
                </FormLabel>
                <div className="relative">
                  <Banknote className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400" size={18} />
                  <input
                    id="rider-withdraw-amount"
                    type="number"
                    step="1"
                    min="1000"
                    max={balance}
                    className={`w-full bg-white border-2 rounded-xl py-3.5 pl-12 pr-4 font-extrabold text-lg text-slate-900 outline-none transition-colors ${
                      errors.amount ? 'border-rose-400 bg-rose-50/20' : 'border-slate-200 focus:border-emerald-500'
                    }`}
                    {...register('amount')}
                  />
                </div>
                <FormError message={errors.amount?.message} />
              </div>

              <button
                type="submit"
                disabled={isSubmitting || submittingLock || balance < 1000}
                className="w-full py-3.5 rounded-xl font-bold text-xs uppercase tracking-wider bg-emerald-600 hover:bg-emerald-700 text-white shadow-lg flex items-center justify-center gap-2 disabled:opacity-50 cursor-pointer"
              >
                {isSubmitting || submittingLock ? <Loader2 size={16} className="animate-spin" /> : <Banknote size={16} />}
                Submit Withdrawal Request
              </button>
              <p className="text-center text-[10px] font-semibold text-slate-400">
                Requested funds are held safely until Admin completes or refunds the transfer.
              </p>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}

function RiderMoMoModal({ isOpen, onClose, rider, onSuccess }) {
  const toast = useToast();

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: zodResolver(riderMomoSchema),
    defaultValues: {
      momo_provider: String(rider?.momo_provider || '').toUpperCase().includes('ORANGE') ? 'ORANGE' : 'MTN',
      momo_number: rider?.momo_number || '',
      momo_account_name: rider?.momo_account_name || '',
    },
    mode: 'onTouched',
  });

  useEffect(() => {
    if (isOpen) {
      reset({
        momo_provider: String(rider?.momo_provider || '').toUpperCase().includes('ORANGE') ? 'ORANGE' : 'MTN',
        momo_number: rider?.momo_number || '',
        momo_account_name: rider?.momo_account_name || '',
      });
    }
  }, [isOpen, rider, reset]);

  const onSubmit = async (values) => {
    try {
      const token = localStorage.getItem('token');
      const payload = {
        momo_provider: values.momo_provider,
        momo_number: values.momo_number.replace(/\s+/g, ''),
        momo_account_name: values.momo_account_name.trim(),
      };

      const res = await fetch(`${API_URL}/rider/profile`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(payload),
      });

      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(
          body.message ||
            body.error ||
            (res.status === 404
              ? 'Rider profile MoMo update endpoint (/api/rider/profile PUT) is not deployed on the backend yet.'
              : 'Failed to update Mobile Money details.'),
          'Update Failed'
        );
        return;
      }

      toast.success('Mobile Money payout account updated.', 'MoMo Saved');
      onSuccess?.(body.profile || body || payload);
      onClose();
    } catch {
      toast.error('Network error updating MoMo details. Please retry.', 'Connection Error');
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center p-3 sm:p-4">
      <div
        className="absolute inset-0 bg-slate-900/60 backdrop-blur-sm animate-in fade-in"
        onClick={() => !isSubmitting && onClose()}
      />

      <div className="bg-white rounded-2xl sm:rounded-3xl w-full max-w-md relative z-10 shadow-2xl border border-slate-100 overflow-hidden max-h-[90vh] flex flex-col">
        <div className="p-5 sm:p-6 bg-slate-900 text-white flex justify-between items-center shrink-0">
          <div>
            <h3 className="text-lg font-black uppercase tracking-tight">Payout MoMo Account</h3>
            <p className="text-[11px] font-semibold text-slate-400 mt-0.5">
              Used for rider withdrawals &amp; fleet payroll
            </p>
          </div>
          <button
            type="button"
            onClick={() => !isSubmitting && onClose()}
            className="w-9 h-9 bg-slate-800 rounded-xl flex items-center justify-center text-slate-400 hover:text-white cursor-pointer"
          >
            <X size={18} />
          </button>
        </div>

        <form onSubmit={handleSubmit(onSubmit)} className="p-5 sm:p-6 space-y-4 overflow-y-auto flex-1">
          <div>
            <FormLabel required htmlFor="rider-momo-provider">Provider</FormLabel>
            <select
              id="rider-momo-provider"
              className="w-full bg-slate-50 border border-slate-200 rounded-xl py-3 px-4 text-sm font-semibold text-slate-900 outline-none focus:border-indigo-500"
              {...register('momo_provider')}
            >
              <option value="MTN">MTN MoMo</option>
              <option value="ORANGE">Orange Money</option>
            </select>
            <FormError message={errors.momo_provider?.message} />
          </div>

          <div>
            <FormLabel required htmlFor="rider-momo-number">MoMo Phone Number</FormLabel>
            <input
              id="rider-momo-number"
              type="tel"
              placeholder="670 123 456"
              className={`w-full bg-slate-50 border rounded-xl py-3 px-4 text-sm font-semibold text-slate-900 outline-none ${
                errors.momo_number ? 'border-rose-400 bg-rose-50/20' : 'border-slate-200 focus:border-indigo-500'
              }`}
              {...register('momo_number')}
            />
            <FormError message={errors.momo_number?.message} />
          </div>

          <div>
            <FormLabel required htmlFor="rider-momo-name">Registered Account Holder Name</FormLabel>
            <input
              id="rider-momo-name"
              type="text"
              placeholder="Full name on SIM registration"
              className={`w-full bg-slate-50 border rounded-xl py-3 px-4 text-sm font-semibold text-slate-900 outline-none ${
                errors.momo_account_name ? 'border-rose-400 bg-rose-50/20' : 'border-slate-200 focus:border-indigo-500'
              }`}
              {...register('momo_account_name')}
            />
            <FormError message={errors.momo_account_name?.message} />
          </div>

          <button
            type="submit"
            disabled={isSubmitting}
            className="w-full py-3.5 rounded-xl bg-slate-900 hover:bg-indigo-700 text-white font-bold text-xs uppercase tracking-wider flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
          >
            {isSubmitting ? <Loader2 size={16} className="animate-spin" /> : <ShieldCheck size={16} />}
            Save MoMo Details
          </button>
        </form>
      </div>
    </div>
  );
}