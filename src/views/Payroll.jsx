import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import {
  Users, Banknote, ShieldCheck, CheckCircle2,
  Loader2, RefreshCw, Send, AlertTriangle, Search, Smartphone, X
} from 'lucide-react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { useToast } from '../context/ToastContext';
import { FormError, FormLabel } from '../components/FormField';
import { API_URL } from '../config';

export default function Payroll() {
  const toast = useToast();
  const [riders, setRiders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [processing, setProcessing] = useState(false);
  const [confirmBatchOpen, setConfirmBatchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [payoutTargetRider, setPayoutTargetRider] = useState(null);
  const batchInFlightRef = useRef(false);

  const fetchRiders = useCallback(async (manual = false) => {
    if (manual) setRefreshing(true);
    try {
      const token = localStorage.getItem('token');
      const res = await fetch(`${API_URL}/admin/riders`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        const data = await res.json();
        setRiders(Array.isArray(data) ? data : []);
      } else if (manual) {
        toast.error('Failed to sync rider wallets.', 'Sync Error');
      }
    } catch (error) {
      console.error('Payroll Sync Error:', error);
      if (manual) {
        toast.error('Network error syncing rider wallets.', 'Connection Error');
      }
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [toast]);

  useEffect(() => {
    fetchRiders(false);
  }, [fetchRiders]);

  const executeBatchPayroll = async () => {
    if (batchInFlightRef.current) return;
    batchInFlightRef.current = true;
    setProcessing(true);
    try {
      const token = localStorage.getItem('token');
      const res = await fetch(`${API_URL}/admin/payouts/riders/process`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      });

      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        toast.success(
          data.message || 'Rider fleet balances settled. MoMo payroll processed successfully.',
          'Payroll Complete'
        );
        setConfirmBatchOpen(false);
        await fetchRiders(false);
      } else {
        toast.error(data.message || data.error || 'Failed to execute rider batch payroll.', 'Payroll Error');
      }
    } catch {
      toast.error('Network error executing fleet payroll. Please retry.', 'Connection Error');
    } finally {
      setProcessing(false);
      batchInFlightRef.current = false;
    }
  };

  // Filter riders who are owed money
  const pendingPayroll = useMemo(
    () => riders.filter((r) => (Number(r.wallet_balance) || 0) > 0),
    [riders]
  );

  const eligiblePayroll = useMemo(
    () => pendingPayroll.filter((r) => Boolean(r.momo_number)),
    [pendingPayroll]
  );

  const skippedMissingMomo = useMemo(
    () => pendingPayroll.filter((r) => !r.momo_number),
    [pendingPayroll]
  );

  const filteredPayroll = pendingPayroll.filter(
    (r) =>
      r.name?.toLowerCase().includes(searchQuery.toLowerCase()) ||
      r.phone?.includes(searchQuery) ||
      r.momo_number?.includes(searchQuery)
  );

  const totalOwed = pendingPayroll.reduce((sum, r) => sum + Math.round(Number(r.wallet_balance) || 0), 0);
  const totalEligible = eligiblePayroll.reduce((sum, r) => sum + Math.round(Number(r.wallet_balance) || 0), 0);

  if (loading) {
    return (
      <div className="flex h-96 items-center justify-center flex-col">
        <Loader2 className="animate-spin text-slate-300 mb-4" size={40} />
        <p className="text-xs font-bold text-slate-400 uppercase tracking-widest">Compiling Fleet Payroll...</p>
      </div>
    );
  }

  return (
    <div className="space-y-8 animate-in fade-in duration-500 pb-20 max-w-7xl mx-auto font-sans">
      {/* HEADER */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-end border-b-2 border-slate-900 pb-6 gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-black text-slate-900 uppercase tracking-tighter leading-none">
            Fleet Payroll
          </h1>
          <p className="text-[10px] text-slate-400 font-bold uppercase tracking-widest mt-2">
            Logistics Batch &amp; Individual Disbursement
          </p>
        </div>
        <div className="bg-indigo-50 text-indigo-700 px-5 sm:px-6 py-3 rounded-2xl border border-indigo-100 flex items-center gap-3">
          <ShieldCheck size={20} />
          <div>
            <p className="text-[9px] font-black uppercase tracking-widest text-indigo-400">Payroll System</p>
            <p className="text-xs font-black uppercase flex items-center gap-1">
              Online &amp; Verified <CheckCircle2 size={12} />
            </p>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        {/* TOTAL OWED CARD */}
        <div className="bg-slate-900 text-white p-5 sm:p-8 rounded-2xl sm:rounded-[32px] shadow-2xl relative overflow-hidden group md:col-span-2 flex flex-col justify-center">
          <div className="absolute top-0 right-0 p-6 opacity-10 group-hover:opacity-20 transition-opacity">
            <Banknote size={100} />
          </div>
          <p className="text-[10px] font-black uppercase tracking-[0.2em] text-slate-400 mb-2">Total Fleet Liability</p>
          <h3 className="text-3xl sm:text-5xl font-black tracking-tighter">
            {totalOwed.toLocaleString()} <span className="text-lg text-slate-500">XAF</span>
          </h3>
          {skippedMissingMomo.length > 0 && (
            <p className="text-xs text-amber-300 font-semibold mt-2">
              {eligiblePayroll.length} ready ({totalEligible.toLocaleString()} XAF) · {skippedMissingMomo.length} missing MoMo
            </p>
          )}

          <div className="mt-6 sm:mt-8 flex gap-4">
            <button
              type="button"
              onClick={() => setConfirmBatchOpen(true)}
              disabled={processing || eligiblePayroll.length === 0}
              className="w-full sm:w-auto bg-emerald-500 text-white px-6 sm:px-8 py-3.5 sm:py-4 rounded-2xl font-black text-xs uppercase tracking-widest hover:bg-emerald-400 transition-colors shadow-lg shadow-emerald-500/20 flex items-center justify-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed min-h-[44px] cursor-pointer"
            >
              {processing ? <Loader2 size={18} className="animate-spin" /> : <Send size={18} />}
              Execute Batch Payroll ({eligiblePayroll.length} Riders)
            </button>
          </div>
        </div>

        {/* STATS CARD */}
        <div className="bg-white border-2 border-slate-100 p-5 sm:p-8 rounded-2xl sm:rounded-[32px] shadow-lg flex flex-col justify-center">
          <div className="flex items-center gap-4 mb-6">
            <div className="w-12 h-12 rounded-2xl bg-blue-50 text-blue-600 flex items-center justify-center">
              <Users size={24} />
            </div>
            <div>
              <h4 className="text-2xl font-black text-slate-900">{pendingPayroll.length}</h4>
              <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">Riders with Due Balances</p>
            </div>
          </div>
          <div className="p-4 bg-amber-50 rounded-2xl border border-amber-100">
            <div className="flex gap-3">
              <AlertTriangle className="text-amber-500 shrink-0" size={16} />
              <p className="text-[9px] font-bold text-amber-700 uppercase leading-relaxed">
                Riders without a configured MoMo number are automatically held safely in their virtual wallet until verified.
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* PAYROLL QUEUE */}
      <div className="bg-white rounded-2xl sm:rounded-[40px] border border-slate-100 shadow-xl overflow-hidden mt-4">
        <div className="p-4 sm:p-8 border-b border-slate-100 flex flex-col md:flex-row md:items-center justify-between gap-4 bg-slate-50/50">
          <div>
            <h3 className="text-lg sm:text-xl font-black text-slate-900 uppercase flex items-center gap-2">
              <Users className="text-blue-500" /> Pending Disbursements
            </h3>
            <button
              type="button"
              onClick={() => fetchRiders(true)}
              disabled={refreshing}
              className="mt-2 px-3 py-1.5 bg-white border border-slate-200 rounded-lg text-[9px] font-black uppercase text-slate-500 hover:bg-slate-50 transition-colors flex items-center gap-1 shadow-sm min-h-[36px] cursor-pointer"
            >
              <RefreshCw size={10} className={refreshing ? 'animate-spin' : ''} /> Sync Rider Wallets
            </button>
          </div>

          <div className="relative w-full md:w-72">
            <Search className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400" size={18} />
            <input
              type="text"
              placeholder="Search rider or MoMo..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full bg-white border-2 border-slate-200 rounded-2xl py-3 pl-12 pr-4 text-xs font-bold text-slate-900 outline-none focus:border-blue-500 transition-colors min-h-[44px]"
            />
          </div>
        </div>

        <div className="overflow-x-auto w-full">
          <table className="w-full text-left border-collapse min-w-[700px]">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-100">
                <th className="py-3.5 sm:py-4 px-4 sm:px-8 whitespace-nowrap">Rider Identity</th>
                <th className="py-3.5 sm:py-4 px-4 sm:px-8 whitespace-nowrap">Registered MoMo</th>
                <th className="py-3.5 sm:py-4 px-4 sm:px-8 whitespace-nowrap">Zone</th>
                <th className="py-3.5 sm:py-4 px-4 sm:px-8 text-right whitespace-nowrap">Owed Amount (XAF)</th>
                <th className="py-3.5 sm:py-4 px-4 sm:px-8 text-right whitespace-nowrap">Action</th>
              </tr>
            </thead>
            <tbody>
              {filteredPayroll.length > 0 ? (
                filteredPayroll.map((rider) => (
                  <tr key={rider.id} className="border-b border-slate-50 hover:bg-slate-50/50 transition-colors group">
                    <td className="py-4 sm:py-5 px-4 sm:px-8">
                      <p className="text-sm font-black text-slate-900 uppercase">{rider.name}</p>
                      <p className="text-[10px] font-bold text-slate-400 mt-1">
                        {rider.phone || 'No Phone'} · {rider.account_status}
                      </p>
                    </td>
                    <td className="py-4 sm:py-5 px-4 sm:px-8">
                      {rider.momo_number ? (
                        <div className="flex items-center gap-3">
                          <div
                            className={`p-2 rounded-xl ${
                              String(rider.momo_provider || '').toUpperCase().includes('ORANGE')
                                ? 'bg-orange-100 text-orange-700'
                                : 'bg-yellow-100 text-yellow-700'
                            }`}
                          >
                            <Smartphone size={16} />
                          </div>
                          <div>
                            <p className="text-xs font-black text-slate-900">
                              {rider.momo_provider || 'MoMo'} · {rider.momo_number}
                            </p>
                            <p className="text-[10px] font-bold text-slate-500 uppercase">
                              {rider.momo_account_name || 'Unverified Name'}
                            </p>
                          </div>
                        </div>
                      ) : (
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-amber-50 border border-amber-200 text-amber-800 text-[10px] font-bold">
                          <AlertTriangle size={12} /> Missing MoMo
                        </span>
                      )}
                    </td>
                    <td className="py-4 sm:py-5 px-4 sm:px-8">
                      <span className="bg-blue-50 text-blue-700 px-3 py-1.5 rounded-lg text-[9px] font-black uppercase tracking-widest">
                        {rider.current_zone || rider.zone || 'Global'}
                      </span>
                    </td>
                    <td className="py-4 sm:py-5 px-4 sm:px-8 text-right">
                      <span className="text-base sm:text-lg font-black text-slate-900 tabular-nums">
                        {Math.round(Number(rider.wallet_balance) || 0).toLocaleString()}
                      </span>
                    </td>
                    <td className="py-4 sm:py-5 px-4 sm:px-8 text-right">
                      <button
                        type="button"
                        disabled={processing}
                        onClick={() => setPayoutTargetRider(rider)}
                        className="px-3.5 py-2 bg-emerald-50 hover:bg-emerald-100 text-emerald-700 rounded-xl text-[10px] font-black uppercase tracking-wider transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                      >
                        Single Settle
                      </button>
                    </td>
                  </tr>
                ))
              ) : (
                <tr>
                  <td colSpan="5" className="py-16 text-center">
                    <CheckCircle2 size={32} className="mx-auto text-slate-300 mb-3" />
                    <p className="text-xs font-black text-slate-400 uppercase tracking-widest">
                      All rider fleet liabilities are fully settled.
                    </p>
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* BATCH PAYROLL CONFIRMATION MODAL */}
      {confirmBatchOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm">
          <div className="bg-white w-full max-w-md rounded-3xl overflow-hidden shadow-2xl border border-slate-100">
            <div className="p-6 bg-slate-900 text-white flex justify-between items-center">
              <div>
                <h3 className="text-lg font-black uppercase tracking-tight">Confirm Batch Payroll</h3>
                <p className="text-[11px] text-slate-400 font-semibold mt-0.5">
                  Review eligible riders before PawaPay disbursement
                </p>
              </div>
              <button
                type="button"
                disabled={processing}
                onClick={() => setConfirmBatchOpen(false)}
                className="w-8 h-8 rounded-lg bg-slate-800 text-slate-300 flex items-center justify-center cursor-pointer"
              >
                <X size={16} />
              </button>
            </div>
            <div className="p-6 space-y-5">
              <div className="bg-slate-50 rounded-2xl border border-slate-200 p-4 space-y-2 text-xs">
                <div className="flex justify-between">
                  <span className="text-slate-500 font-bold uppercase">Eligible Riders</span>
                  <span className="font-black text-slate-900">{eligiblePayroll.length}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500 font-bold uppercase">Total Disbursement</span>
                  <span className="font-black text-emerald-600 text-base">{totalEligible.toLocaleString()} XAF</span>
                </div>
                {skippedMissingMomo.length > 0 && (
                  <div className="flex justify-between text-amber-700">
                    <span className="font-bold uppercase">Skipped (No MoMo)</span>
                    <span className="font-black">{skippedMissingMomo.length} riders</span>
                  </div>
                )}
              </div>

              <div className="grid grid-cols-2 gap-3">
                <button
                  type="button"
                  disabled={processing}
                  onClick={() => setConfirmBatchOpen(false)}
                  className="py-3 rounded-xl bg-slate-100 text-slate-700 text-xs font-black uppercase cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={processing || eligiblePayroll.length === 0}
                  onClick={executeBatchPayroll}
                  className="py-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black uppercase flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
                >
                  {processing && <Loader2 size={14} className="animate-spin" />}
                  Confirm &amp; Pay
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* SINGLE RIDER PAYOUT MODAL */}
      {payoutTargetRider && (
        <SingleRiderPayoutModal
          isOpen={Boolean(payoutTargetRider)}
          rider={payoutTargetRider}
          onClose={() => setPayoutTargetRider(null)}
          onSuccess={async () => {
            setPayoutTargetRider(null);
            await fetchRiders(false);
          }}
        />
      )}
    </div>
  );
}

function getDefaultRiderPaymentMethod(rider) {
  if (!rider?.momo_number) return 'CASH';
  return String(rider?.momo_provider || '').toUpperCase().includes('ORANGE')
    ? 'ORANGE_MONEY'
    : 'MTN_MOMO';
}

function generatePayoutReference() {
  return `TXN-${Math.floor(100000 + Math.random() * 900000)}`;
}

export function SingleRiderPayoutModal({ isOpen, rider, onClose, onSuccess }) {
  const toast = useToast();
  const inFlightRef = useRef(false);
  const maxPayable = Math.max(0, Math.floor(Number(rider?.wallet_balance) || 0));

  const schema = useMemo(
    () =>
      z.object({
        amount: z
          .coerce
          .number({ invalid_type_error: 'Amount must be a numeric value' })
          .int('Disbursement amount must be a whole XAF amount')
          .min(500, 'Minimum disbursement is 500 XAF')
          .max(
            Math.max(500, maxPayable),
            `Amount cannot exceed owed wallet balance (${maxPayable.toLocaleString()} XAF)`
          ),
        paymentMethod: z.enum(['MTN_MOMO', 'ORANGE_MONEY', 'CASH']).default('MTN_MOMO'),
        referenceNote: z
          .string()
          .trim()
          .min(3, 'Payment reference / transaction ID is required (min 3 chars)')
          .max(80, 'Reference cannot exceed 80 characters'),
      }),
    [maxPayable]
  );

  const {
    register,
    handleSubmit,
    watch,
    reset,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: zodResolver(schema),
    defaultValues: {
      amount: maxPayable >= 500 ? maxPayable : 500,
      paymentMethod: getDefaultRiderPaymentMethod(rider),
      referenceNote: 'TXN-100000',
    },
    mode: 'onTouched',
  });

  useEffect(() => {
    if (isOpen && rider) {
      reset({
        amount: maxPayable >= 500 ? maxPayable : 500,
        paymentMethod: getDefaultRiderPaymentMethod(rider),
        referenceNote: generatePayoutReference(),
      });
    }
  }, [isOpen, rider, maxPayable, reset]);

  const selectedMethod = watch('paymentMethod');
  const missingMoMoForGateway = selectedMethod !== 'CASH' && !rider?.momo_number;

  const onSubmit = async (values) => {
    if (inFlightRef.current) return;
    if (maxPayable < 500) {
      toast.warning('Wallet balance is under 500 XAF minimum.', 'Cannot Disburse');
      return;
    }
    if (missingMoMoForGateway) {
      toast.error('Rider has no Mobile Money number registered. Use Cash or ask rider to add MoMo first.', 'Missing MoMo');
      return;
    }

    inFlightRef.current = true;
    try {
      const token = localStorage.getItem('token');
      const requestedAmount = Math.round(values.amount);
      const res = await fetch(`${API_URL}/admin/payout/${rider.id}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          amount: requestedAmount,
          paymentMethod: values.paymentMethod,
          referenceNote: values.referenceNote.trim(),
          rider_id: rider.id,
        }),
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(
          data.message ||
            data.error ||
            (res.status === 404
              ? 'Individual rider payout endpoint (POST /api/admin/payout/:id) is not configured on the backend yet. Use Execute Batch Payroll instead.'
              : 'Failed to disburse rider payout.'),
          'Payout Failed'
        );
        return;
      }

      toast.success(
        data.message ||
          `Disbursed ${requestedAmount.toLocaleString()} XAF to ${rider.name} via ${values.paymentMethod}. Ref: ${values.referenceNote}`,
        'Payout Recorded'
      );
      onSuccess?.(rider.id, requestedAmount);
    } catch {
      toast.error('Network error processing individual rider payout.', 'Connection Error');
    } finally {
      inFlightRef.current = false;
    }
  };

  if (!isOpen || !rider) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 animate-in fade-in">
      <div
        className="absolute inset-0 bg-slate-900/60 backdrop-blur-sm"
        onClick={() => !isSubmitting && onClose()}
      />
      <div className="bg-white w-full max-w-md rounded-3xl overflow-hidden shadow-2xl animate-in zoom-in-95 max-h-[90vh] flex flex-col relative z-10">
        <div className="p-6 bg-slate-50 border-b border-slate-100 flex justify-between items-center shrink-0">
          <div>
            <h3 className="text-xl font-black uppercase text-slate-900">Direct Rider Payout</h3>
            <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest mt-0.5">
              {rider.name} · Due: {maxPayable.toLocaleString()} XAF
            </p>
          </div>
          <button
            type="button"
            disabled={isSubmitting}
            onClick={() => !isSubmitting && onClose()}
            className="w-8 h-8 flex items-center justify-center bg-slate-200 text-slate-500 hover:bg-rose-100 hover:text-rose-500 rounded-full transition-colors cursor-pointer disabled:opacity-50"
          >
            <X size={16} />
          </button>
        </div>

        <form onSubmit={handleSubmit(onSubmit)} className="p-6 space-y-4 overflow-y-auto flex-1">
          <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 text-xs">
            <p className="text-[10px] font-black uppercase text-slate-400 mb-1">Registered Destination</p>
            {rider.momo_number ? (
              <>
                <p className="font-black text-slate-900">
                  {rider.momo_provider || 'MoMo'} · {rider.momo_number}
                </p>
                <p className="text-[11px] font-semibold text-slate-500">
                  {rider.momo_account_name || 'Account name not set'}
                </p>
              </>
            ) : (
              <p className="font-bold text-amber-700 flex items-center gap-1.5">
                <AlertTriangle size={14} /> No MoMo number saved — Cash settlement selected by default
              </p>
            )}
          </div>

          {maxPayable < 500 && (
            <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900 font-medium flex items-start gap-2">
              <AlertTriangle size={15} className="text-amber-600 shrink-0 mt-0.5" />
              <span>
                Minimum direct settlement is <b>500 XAF</b> (current balance: <b>{maxPayable.toLocaleString()} XAF</b>). Use <b>Execute Batch Payroll</b> if eligible, or wait until earnings reach 500 XAF.
              </span>
            </div>
          )}

          {missingMoMoForGateway && (
            <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-800 font-medium flex items-start gap-2">
              <AlertTriangle size={15} className="text-rose-600 shrink-0 mt-0.5" />
              <span>
                Mobile Money payout requires a registered MoMo number on the rider&apos;s profile. Switch to <b>Cash Over-The-Counter</b> or ask the rider to set MoMo details in their Wallet.
              </span>
            </div>
          )}

          <div>
            <FormLabel required htmlFor="amount" hint={`Max: ${maxPayable.toLocaleString()} XAF`}>
              Disbursement Amount (XAF)
            </FormLabel>
            <input
              id="amount"
              type="number"
              min="500"
              max={maxPayable}
              className={`w-full px-4 py-3 rounded-xl border text-sm font-black text-slate-900 outline-none ${
                errors.amount ? 'border-rose-400 bg-rose-50/20' : 'border-slate-200 focus:border-indigo-600'
              }`}
              {...register('amount')}
            />
            <FormError message={errors.amount?.message} />
          </div>

          <div>
            <FormLabel required htmlFor="paymentMethod">Disbursement Method</FormLabel>
            <select
              id="paymentMethod"
              className="w-full px-4 py-3 rounded-xl border border-slate-200 text-sm font-bold text-slate-900 outline-none focus:border-indigo-600"
              {...register('paymentMethod')}
            >
              <option value="MTN_MOMO">MTN Mobile Money (PawaPay)</option>
              <option value="ORANGE_MONEY">Orange Money (PawaPay)</option>
              <option value="CASH">Cash Over-The-Counter</option>
            </select>
          </div>

          <div>
            <FormLabel required htmlFor="referenceNote" hint="Transaction ID / Receipt #">
              Payment Reference Note
            </FormLabel>
            <input
              id="referenceNote"
              type="text"
              placeholder="e.g. TXN-9281923"
              className={`w-full px-4 py-3 rounded-xl border text-sm font-medium text-slate-900 outline-none ${
                errors.referenceNote ? 'border-rose-400 bg-rose-50/20' : 'border-slate-200 focus:border-indigo-600'
              }`}
              {...register('referenceNote')}
            />
            <FormError message={errors.referenceNote?.message} />
          </div>

          <div className="pt-2 grid grid-cols-3 gap-3">
            <button
              type="button"
              disabled={isSubmitting}
              onClick={onClose}
              className="py-3.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl font-black uppercase tracking-wider text-xs cursor-pointer disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSubmitting || maxPayable < 500 || missingMoMoForGateway}
              className="col-span-2 py-3.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl font-black uppercase tracking-widest text-xs flex items-center justify-center gap-2 cursor-pointer shadow-lg shadow-emerald-600/20 disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {isSubmitting ? <Loader2 size={16} className="animate-spin" /> : <Banknote size={16} />}
              Confirm Settlement
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}