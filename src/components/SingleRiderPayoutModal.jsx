import React, { useEffect, useMemo, useRef } from 'react';
import { Banknote, Loader2, AlertTriangle, X } from 'lucide-react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { useToast } from '../context/ToastContext';
import { FormError, FormLabel } from './FormField';
import { API_URL } from '../config';

function getDefaultRiderPaymentMethod(rider) {
  if (!rider?.momo_number) return 'CASH';
  return String(rider?.momo_provider || '').toUpperCase().includes('ORANGE')
    ? 'ORANGE_MONEY'
    : 'MTN_MOMO';
}

function generatePayoutReference() {
  return `TXN-${Math.floor(100000 + Math.random() * 900000)}`;
}

export default function SingleRiderPayoutModal({ isOpen, rider, onClose, onSuccess }) {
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
              ? 'Individual rider payout endpoint (POST /api/admin/payout/:id) is not configured on the backend yet. Use Pay Fleet batch payroll instead.'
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
                Minimum direct settlement is <b>500 XAF</b> (current balance: <b>{maxPayable.toLocaleString()} XAF</b>). Use <b>Pay Fleet</b> batch payroll if eligible, or wait until earnings reach 500 XAF.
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
