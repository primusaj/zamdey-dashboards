import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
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
import {
  API_URL,
  BASE_URL,
  isRoleMismatchMessage,
  notifyRoleMismatch,
  notifySessionExpired,
  getFriendlyErrorMessage,
} from '../../config';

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

function getRiderPayoutStatusMeta(status) {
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
  return { textClass: 'text-amber-700', label: 'Pending', kind: 'PENDING' };
}

export default function RiderEarnings({ user }) {
  const toast = useToast();
  const [rider, setRider] = useState(null);
  const [history, setHistory] = useState([]);
  const [payoutRequests, setPayoutRequests] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadError, setLoadError] = useState(null);

  const [isWithdrawModalOpen, setIsWithdrawModalOpen] = useState(false);
  const [isMomoModalOpen, setIsMomoModalOpen] = useState(false);

  const fetchEarnings = useCallback(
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

        const [profileRes, requestsRes] = await Promise.all([
          fetch(`${API_URL}/rider/profile`, { headers }),
          fetch(`${API_URL}/rider/payout-requests`, { headers }).catch(() => null),
        ]);

        if (profileRes.status === 401 || requestsRes?.status === 401) {
          notifySessionExpired();
          return;
        }

        const errors = [];
        let profileData = null;
        if (profileRes.ok) {
          profileData = await profileRes.json();
          setRider(profileData);

          const fullName = profileData?.user?.full_name;
          const orderParams = new URLSearchParams({ status: 'DELIVERED' });
          if (profileData?.id) orderParams.set('riderId', profileData.id);
          if (fullName) orderParams.set('rider', fullName);
          const ordersUrl = `${API_URL}/orders?${orderParams.toString()}`;

          const ordersRes = await fetch(ordersUrl, { headers });
          if (ordersRes.status === 401) {
            notifySessionExpired();
            return;
          }
          if (ordersRes.ok) {
            const ordersData = await ordersRes.json();
            const list = Array.isArray(ordersData) ? ordersData : [];
            const myDelivered = list.filter(
              (o) => o.status === 'DELIVERED' && (!o.rider_id || o.rider_id === profileData.id)
            );
            setHistory(myDelivered);
          } else {
            const errBody = await ordersRes.json().catch(() => ({}));
            const rawMsg = errBody?.message || errBody?.error || '';
            if (ordersRes.status === 403 && isRoleMismatchMessage(rawMsg)) {
              const match = rawMsg.match(/but got\s*\[([^\]]+)\]/i);
              notifyRoleMismatch('RIDER', match?.[1] || null);
              return;
            }
            errors.push(
              `Orders HTTP ${ordersRes.status}: ${getFriendlyErrorMessage(
                rawMsg,
                'Could not load completed deliveries.',
                ordersRes.status
              )}`
            );
          }
        } else {
          const errBody = await profileRes.json().catch(() => ({}));
          const rawMsg = errBody?.message || errBody?.error || '';
          if (profileRes.status === 403 && isRoleMismatchMessage(rawMsg)) {
            const match = rawMsg.match(/but got\s*\[([^\]]+)\]/i);
            notifyRoleMismatch('RIDER', match?.[1] || null);
            return;
          }
          errors.push(
            `Profile HTTP ${profileRes.status}: ${getFriendlyErrorMessage(
              rawMsg,
              'Could not load rider wallet profile.',
              profileRes.status
            )}`
          );
        }

        if (requestsRes && requestsRes.ok) {
          const reqData = await requestsRes.json();
          const reqList = Array.isArray(reqData) ? reqData : reqData?.requests || [];
          setPayoutRequests(reqList);
        } else if (Array.isArray(profileData?.payout_requests)) {
          setPayoutRequests(profileData.payout_requests);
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

        setLoadError(errors.length > 0 ? errors.join(' · ') : null);
      } catch (error) {
        console.error('Earnings sync error:', error);
        const msg = 'Could not sync latest wallet balance.';
        setLoadError(msg);
        if (manual) {
          toast.error(msg, 'Sync Error');
        }
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [toast]
  );

  useEffect(() => {
    fetchEarnings(false);
  }, [fetchEarnings]);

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
        .filter((r) => ['PENDING', 'PROCESSING'].includes(String(r.status || '').toUpperCase()))
        .reduce((sum, r) => sum + (Number(r.amount) || 0), 0),
    [payoutRequests]
  );

  if (loading) {
    return (
      <div className="max-w-[520px] mx-auto space-y-5 px-1 sm:px-4 pt-2 pb-24">
        <div className="h-64 bg-slate-900/90 rounded-2xl animate-pulse" />
        <div className="h-28 bg-white border border-slate-200 rounded-2xl animate-pulse" />
        <div className="h-28 bg-white border border-slate-200 rounded-2xl animate-pulse" />
      </div>
    );
  }

  return (
    <div className="max-w-[520px] mx-auto space-y-5 pb-24 px-1 sm:px-4 font-sans pt-2">
      {loadError && (
        <div
          role="alert"
          className="p-3.5 rounded-xl border border-amber-200 bg-amber-50 text-amber-900 text-xs font-medium flex items-center justify-between gap-3"
        >
          <div className="flex items-start gap-2">
            <AlertCircle size={16} className="text-amber-600 shrink-0 mt-0.5" />
            <span>{loadError}</span>
          </div>
          <button
            type="button"
            onClick={() => fetchEarnings(true)}
            disabled={refreshing}
            className="px-3 py-1.5 bg-white border border-amber-200 rounded-lg text-xs font-semibold text-amber-900 hover:bg-amber-100 shrink-0 cursor-pointer disabled:opacity-50"
          >
            Retry
          </button>
        </div>
      )}

      {/* Wallet Summary */}
      <div className="bg-slate-900 p-6 rounded-2xl border border-slate-800 text-white">
        <div className="flex justify-between items-start gap-3 mb-3">
          <div>
            <p className="text-xs font-medium text-slate-400">Available Balance</p>
            {pendingTotal > 0 && (
              <p className="text-xs text-amber-300 font-medium mt-0.5 tabular-nums">
                {Math.round(pendingTotal).toLocaleString()} FRS in active payout
              </p>
            )}
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => fetchEarnings(true)}
              disabled={refreshing}
              aria-label="Refresh wallet"
              className="w-9 h-9 bg-white/10 hover:bg-white/20 rounded-xl flex items-center justify-center transition-colors cursor-pointer disabled:opacity-50"
            >
              <RefreshCw
                size={15}
                className={refreshing ? 'animate-spin text-emerald-400' : 'text-slate-300'}
              />
            </button>
            <div className="w-9 h-9 bg-emerald-500/20 rounded-xl flex items-center justify-center">
              <Wallet size={18} className="text-emerald-400" />
            </div>
          </div>
        </div>

        <h3 className="text-3xl sm:text-4xl font-bold tabular-nums tracking-tight mb-1.5">
          {walletBalance.toLocaleString()}{' '}
          <span className="text-base font-medium text-slate-400">FRS</span>
        </h3>
        <p className="text-xs text-slate-400 mb-5">
          Request cash-out anytime (min 1,000 FRS) to your verified Mobile Money account.
        </p>

        <div className="bg-white/10 border border-white/10 rounded-xl p-3.5 mb-5 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <Smartphone
              size={16}
              className={hasMoMoDetails ? 'text-emerald-400 shrink-0' : 'text-amber-400 shrink-0'}
            />
            <div className="min-w-0">
              {hasMoMoDetails ? (
                <>
                  <p className="text-xs font-semibold text-white truncate tabular-nums">
                    {rider.momo_provider} · {rider.momo_number}
                  </p>
                  <p className="text-xs text-slate-300 truncate">{rider.momo_account_name}</p>
                </>
              ) : (
                <>
                  <p className="text-xs font-semibold text-amber-200">
                    MoMo payout details incomplete
                  </p>
                  <p className="text-xs text-slate-300">
                    Add provider, number, and account name to cash out
                  </p>
                </>
              )}
            </div>
          </div>
          <button
            type="button"
            onClick={() => setIsMomoModalOpen(true)}
            className="text-xs font-semibold px-3 py-1.5 rounded-lg bg-white/15 hover:bg-white/25 text-white shrink-0 inline-flex items-center gap-1 cursor-pointer transition-colors whitespace-nowrap"
          >
            <Pencil size={12} /> {hasMoMoDetails ? 'Edit' : 'Set MoMo'}
          </button>
        </div>

        <button
          type="button"
          onClick={() => setIsWithdrawModalOpen(true)}
          className="w-full bg-emerald-500 hover:bg-emerald-400 text-slate-950 py-3 rounded-xl font-semibold text-xs transition-colors min-h-[44px] cursor-pointer flex items-center justify-center gap-2"
        >
          <Banknote size={16} /> Request Withdrawal
        </button>

        <div className="flex items-center gap-1.5 mt-4 justify-center text-slate-400">
          <ShieldCheck size={13} className="text-emerald-400" />
          <span className="text-xs">Disbursed via MTN MoMo &amp; Orange Money</span>
        </div>
      </div>

      {/* Withdrawal Requests */}
      <section className="space-y-3">
        <div className="flex items-center justify-between px-1">
          <h4 className="text-sm font-bold text-slate-900 flex items-center gap-2">
            <Banknote size={15} className="text-emerald-600" /> Withdrawal Requests
          </h4>
          <span className="text-xs text-slate-500 tabular-nums">{payoutRequests.length} total</span>
        </div>

        {payoutRequests.length > 0 ? (
          <div className="bg-white border border-slate-200 rounded-2xl divide-y divide-slate-100 overflow-hidden">
            {payoutRequests.map((req) => {
              const statusMeta = getRiderPayoutStatusMeta(req.status);
              const provider = req.momo_provider || rider?.momo_provider || 'MoMo';
              const number = req.momo_number || rider?.momo_number || 'Configured';
              const accountName = req.momo_account_name || rider?.momo_account_name;
              return (
                <div key={req.id} className="p-4 flex justify-between items-start gap-3">
                  <div className="min-w-0">
                    <p className="text-sm font-bold text-slate-900 tabular-nums">
                      {Math.round(Number(req.amount) || 0).toLocaleString()} FRS
                    </p>
                    <p className="text-xs text-slate-600 truncate mt-0.5 tabular-nums">
                      {provider} · {number}
                      {accountName ? ` (${accountName})` : ''}
                    </p>
                    <p className="text-[11px] text-slate-400 mt-0.5 tabular-nums">
                      {new Date(req.created_at).toLocaleString()}
                      {req.processed_at
                        ? ` · Settled ${new Date(req.processed_at).toLocaleDateString()}`
                        : ''}
                    </p>
                  </div>
                  <span
                    className={`shrink-0 inline-flex items-center gap-1 text-xs font-semibold ${statusMeta.textClass}`}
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
                </div>
              );
            })}
          </div>
        ) : (
          <div className="text-center py-8 bg-white rounded-2xl border border-slate-200 px-4">
            <p className="text-xs font-medium text-slate-500">No withdrawal requests submitted yet.</p>
          </div>
        )}
      </section>

      {/* Completed Deliveries History */}
      <section className="space-y-3">
        <div className="flex items-center justify-between px-1">
          <h4 className="text-sm font-bold text-slate-900 flex items-center gap-2">
            <History size={15} className="text-slate-500" /> Completed Deliveries
          </h4>
          <span className="text-xs text-slate-500 tabular-nums">{history.length} total</span>
        </div>

        {history.length > 0 ? (
          <div className="bg-white border border-slate-200 rounded-2xl divide-y divide-slate-100 overflow-hidden">
            {history.map((order) => (
              <div key={order.id} className="p-4 flex justify-between items-center gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-9 h-9 bg-emerald-50 border border-emerald-200 rounded-xl flex items-center justify-center text-emerald-700 shrink-0">
                    <CheckCircle2 size={16} />
                  </div>
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-slate-900 truncate max-w-[190px]">
                      {typeof order.restaurant === 'string'
                        ? order.restaurant
                        : order.restaurant?.restaurant_name || order.restaurant_name || 'Delivery'}
                    </p>
                    <p className="text-xs text-slate-500 tabular-nums">
                      #{order.ticket_number || order.ticket || order.id?.slice(0, 8)}
                    </p>
                  </div>
                </div>
                <div className="text-right shrink-0 tabular-nums">
                  <p className="text-sm font-bold text-emerald-700">
                    + {Math.round(Number(order.rider_profit ?? order.delivery_fee ?? 0)).toLocaleString()} FRS
                  </p>
                  <p className="text-[11px] text-slate-400">
                    {new Date(order.updated_at || order.created_at || Date.now()).toLocaleDateString()}
                  </p>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="text-center py-10 bg-white rounded-2xl border border-slate-200 px-4">
            <p className="text-xs font-medium text-slate-500">No completed deliveries yet.</p>
          </div>
        )}
      </section>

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
  const inFlightRef = useRef(false);
  const balance = Math.max(0, Math.floor(Number(maxEarnings) || 0));
  const hasMoMoDetails = Boolean(
    rider?.momo_provider && rider?.momo_number && rider?.momo_account_name
  );

  const withdrawSchema = useMemo(
    () =>
      z.object({
        amount: z.coerce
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
    if (inFlightRef.current || submittingLock) return;
    if (balance < 1000) {
      toast.warning('Minimum withdrawal is 1,000 FRS.', 'Insufficient Balance');
      return;
    }

    inFlightRef.current = true;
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
            <h3 className="text-base font-bold leading-tight">Request Withdrawal</h3>
            <p className="text-xs font-medium text-emerald-400 mt-0.5 tabular-nums">
              Available: {balance.toLocaleString()} FRS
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
                <h4 className="text-sm font-semibold text-rose-900">Missing MoMo Payout Info</h4>
                <p className="text-xs text-rose-700 mt-1">
                  Configure your Mobile Money provider, number, and registered account holder name
                  before requesting a withdrawal.
                </p>
              </div>
              <button
                type="button"
                onClick={onOpenMomoSettings}
                className="w-full py-2.5 rounded-xl bg-slate-900 text-white text-xs font-semibold hover:bg-indigo-700 transition-colors min-h-[42px] cursor-pointer"
              >
                Configure MoMo Details
              </button>
            </div>
          ) : balance < 1000 ? (
            <div className="bg-amber-50 border border-amber-200 rounded-xl p-5 text-center space-y-1.5">
              <AlertCircle className="mx-auto text-amber-600 mb-1" size={28} />
              <h4 className="text-sm font-semibold text-amber-900">Minimum 1,000 FRS Required</h4>
              <p className="text-xs text-amber-800">
                Your available balance is{' '}
                <strong className="tabular-nums">{balance.toLocaleString()} FRS</strong>. Complete
                more deliveries to reach 1,000 FRS.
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
              <div className="bg-slate-50 p-4 rounded-xl border border-slate-200 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-[11px] font-medium text-slate-500">Verified MoMo Destination</p>
                  <p className="text-sm font-semibold text-slate-900 truncate mt-0.5">
                    {rider.momo_account_name}
                  </p>
                  <p className="text-xs font-medium text-indigo-700 mt-0.5 tabular-nums">
                    {rider.momo_provider} · {rider.momo_number}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={onOpenMomoSettings}
                  className="px-3 py-1.5 rounded-lg bg-white border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-100 shrink-0 cursor-pointer"
                >
                  Edit
                </button>
              </div>

              <div>
                <FormLabel
                  required
                  htmlFor="rider-withdraw-amount"
                  hint={`Max: ${balance.toLocaleString()} FRS`}
                >
                  Withdrawal Amount (FRS)
                </FormLabel>
                <div className="relative">
                  <Banknote
                    className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none"
                    size={16}
                  />
                  <input
                    id="rider-withdraw-amount"
                    type="number"
                    step="1"
                    min="1000"
                    max={balance}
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
                className="w-full py-2.5 rounded-xl font-semibold text-xs bg-emerald-600 hover:bg-emerald-700 text-white flex items-center justify-center gap-2 min-h-[44px] disabled:opacity-50 cursor-pointer transition-colors"
              >
                {isSubmitting || submittingLock ? (
                  <Loader2 size={15} className="animate-spin" />
                ) : (
                  <Banknote size={15} />
                )}
                Submit Withdrawal Request
              </button>
              <p className="text-center text-xs text-slate-500">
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
      momo_provider: String(rider?.momo_provider || '').toUpperCase().includes('ORANGE')
        ? 'ORANGE'
        : 'MTN',
      momo_number: rider?.momo_number || '',
      momo_account_name: rider?.momo_account_name || '',
    },
    mode: 'onTouched',
  });

  useEffect(() => {
    if (isOpen) {
      reset({
        momo_provider: String(rider?.momo_provider || '').toUpperCase().includes('ORANGE')
          ? 'ORANGE'
          : 'MTN',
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
          body.message || body.error || 'Failed to update Mobile Money details.',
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
            <h3 className="text-base font-bold leading-tight">Payout MoMo Account</h3>
            <p className="text-xs text-slate-300 mt-0.5">
              Used for rider withdrawals &amp; fleet payroll
            </p>
          </div>
          <button
            type="button"
            disabled={isSubmitting}
            onClick={() => !isSubmitting && onClose()}
            aria-label="Close modal"
            className="w-8 h-8 bg-white/15 hover:bg-white/25 rounded-lg flex items-center justify-center text-white cursor-pointer disabled:opacity-50"
          >
            <X size={16} />
          </button>
        </div>

        <form onSubmit={handleSubmit(onSubmit)} className="p-6 space-y-4 overflow-y-auto flex-1">
          <div>
            <FormLabel required htmlFor="rider-momo-provider">
              Provider
            </FormLabel>
            <select
              id="rider-momo-provider"
              className="w-full bg-white border border-slate-200 rounded-xl py-2.5 px-3.5 text-sm font-medium text-slate-900 outline-none focus:border-indigo-600 focus:ring-2 focus:ring-indigo-600/15 min-h-[42px]"
              {...register('momo_provider')}
            >
              <option value="MTN">MTN MoMo</option>
              <option value="ORANGE">Orange Money</option>
            </select>
            <FormError message={errors.momo_provider?.message} />
          </div>

          <div>
            <FormLabel required htmlFor="rider-momo-number">
              MoMo Phone Number
            </FormLabel>
            <input
              id="rider-momo-number"
              type="tel"
              placeholder="670 123 456"
              className={`w-full bg-white border rounded-xl py-2.5 px-3.5 text-sm font-medium text-slate-900 tabular-nums outline-none min-h-[42px] ${
                errors.momo_number
                  ? 'border-rose-400 bg-rose-50/30'
                  : 'border-slate-200 focus:border-indigo-600 focus:ring-2 focus:ring-indigo-600/15'
              }`}
              {...register('momo_number')}
            />
            <FormError message={errors.momo_number?.message} />
          </div>

          <div>
            <FormLabel required htmlFor="rider-momo-name">
              Registered Account Holder Name
            </FormLabel>
            <input
              id="rider-momo-name"
              type="text"
              placeholder="Full name on SIM registration"
              className={`w-full bg-white border rounded-xl py-2.5 px-3.5 text-sm font-medium text-slate-900 outline-none min-h-[42px] ${
                errors.momo_account_name
                  ? 'border-rose-400 bg-rose-50/30'
                  : 'border-slate-200 focus:border-indigo-600 focus:ring-2 focus:ring-indigo-600/15'
              }`}
              {...register('momo_account_name')}
            />
            <FormError message={errors.momo_account_name?.message} />
          </div>

          <div className="pt-2 grid grid-cols-2 gap-3">
            <button
              type="button"
              disabled={isSubmitting}
              onClick={onClose}
              className="py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold text-xs min-h-[42px] cursor-pointer disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="py-2.5 rounded-xl bg-slate-900 hover:bg-indigo-700 text-white font-semibold text-xs flex items-center justify-center gap-1.5 min-h-[42px] cursor-pointer disabled:opacity-50 transition-colors"
            >
              {isSubmitting ? (
                <Loader2 size={15} className="animate-spin" />
              ) : (
                <ShieldCheck size={15} />
              )}
              Save Details
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}