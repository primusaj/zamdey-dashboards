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
        amount: z.coerce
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
  const selectedProvider =
    selectedMethod === 'ORANGE_MONEY'
      ? 'ORANGE'
      : selectedMethod === 'MTN_MOMO'
        ? 'MTN'
        : null;
  const savedProvider = rider?.momo_provider
    ? String(rider.momo_provider).toUpperCase().includes('ORANGE')
      ? 'ORANGE'
      : 'MTN'
    : null;
  const providerMismatch = Boolean(
    selectedProvider && savedProvider && selectedProvider !== savedProvider
  );
  const missingMoMoForGateway = selectedMethod !== 'CASH' && !rider?.momo_number;

  const onSubmit = async (values) => {
    if (inFlightRef.current) return;
    if (maxPayable < 500) {
      toast.warning('Wallet balance is under 500 XAF minimum.', 'Cannot Disburse');
      return;
    }
    if (missingMoMoForGateway) {
      toast.error(
        'Rider has no Mobile Money number registered. Use Cash or ask the rider to add MoMo first.',
        'Missing MoMo'
      );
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
          ...(selectedProvider ? { momo_provider: selectedProvider } : {}),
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

      const isProcessing = res.status === 202 || data.status === 'PROCESSING';
      if (isProcessing) {
        toast.info(
          data.message ||
            `Payout of ${requestedAmount.toLocaleString()} XAF to ${rider.name} is processing with PawaPay.`,
          res.status === 202 ? 'Awaiting Confirmation' : 'Payout Processing'
        );
      } else {
        toast.success(
          data.message ||
            `Disbursed ${requestedAmount.toLocaleString()} XAF to ${rider.name} via ${values.paymentMethod}.`,
          'Payout Completed'
        );
      }
      onSuccess?.(rider.id, requestedAmount);
    } catch {
      toast.error('Network error processing individual rider payout.', 'Connection Error');
    } finally {
      inFlightRef.current = false;
    }
  };

  if (!isOpen || !rider) return null;

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center p-4">
      <div
        className="absolute inset-0 bg-slate-950/50 backdrop-blur-[1px]"
        onClick={() => !isSubmitting && onClose()}
      />
      <div
        role="dialog"
        aria-modal="true"
        className="bg-white w-full max-w-md rounded-2xl overflow-hidden shadow-2xl border border-slate-200 max-h-[90vh] flex flex-col relative z-10"
      >
        <div className="px-6 py-5 bg-slate-900 text-white flex justify-between items-center shrink-0">
          <div>
            <h3 className="text-base font-bold leading-tight">Direct Rider Payout</h3>
            <p className="text-xs text-slate-300 mt-0.5 tabular-nums">
              {rider.name} · Due: {maxPayable.toLocaleString()} XAF
            </p>
          </div>
          <button
            type="button"
            disabled={isSubmitting}
            onClick={() => !isSubmitting && onClose()}
            aria-label="Close modal"
            className="w-8 h-8 rounded-lg bg-white/15 flex items-center justify-center text-white hover:bg-white/25 transition-colors cursor-pointer disabled:opacity-50"
          >
            <X size={16} />
          </button>
        </div>

        <form
          onSubmit={(e) => {
            if (inFlightRef.current) {
              e.preventDefault();
              return;
            }
            handleSubmit(onSubmit)(e);
          }}
          className="p-6 space-y-4 overflow-y-auto flex-1"
        >
          <dl className="p-4 rounded-xl bg-slate-50 border border-slate-200 text-xs space-y-1">
            <dt className="text-slate-500 font-medium">Registered Destination</dt>
            {rider.momo_number ? (
              <dd>
                <p className="font-semibold text-slate-900 tabular-nums">
                  {rider.momo_provider || 'MoMo'} · {rider.momo_number}
                </p>
                <p className="text-slate-500 mt-0.5">
                  {rider.momo_account_name || 'Account name not set'}
                </p>
              </dd>
            ) : (
              <dd className="font-medium text-amber-800 flex items-center gap-1.5 pt-0.5">
                <AlertTriangle size={14} className="shrink-0" />
                No MoMo number saved — cash settlement selected by default.
              </dd>
            )}
          </dl>

          {maxPayable < 500 && (
            <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900 flex items-start gap-2">
              <AlertTriangle size={15} className="text-amber-600 shrink-0 mt-0.5" />
              <span>
                Minimum direct settlement is <strong className="tabular-nums">500 XAF</strong>{' '}
                (current balance: <strong className="tabular-nums">{maxPayable.toLocaleString()} XAF</strong>).
                Use <strong>Pay Fleet</strong> batch payroll when MoMo is configured, or wait until
                earnings reach 500 XAF.
              </span>
            </div>
          )}

          {missingMoMoForGateway && (
            <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-800 flex items-start gap-2">
              <AlertTriangle size={15} className="text-rose-600 shrink-0 mt-0.5" />
              <span>
                Mobile Money payout requires a registered MoMo number on the rider&apos;s profile.
                Switch to <strong>Cash Over-The-Counter</strong> or ask the rider to add MoMo details.
              </span>
            </div>
          )}

          {providerMismatch && !missingMoMoForGateway && (
            <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900 flex items-start gap-2">
              <AlertTriangle size={15} className="text-amber-600 shrink-0 mt-0.5" />
              <span>
                Selected network (<strong>{selectedProvider}</strong>) differs from the rider&apos;s
                saved network (<strong>{savedProvider}</strong>). Confirm this matches the recipient
                SIM before sending.
              </span>
            </div>
          )}

          {selectedMethod === 'CASH' && (
            <div className="p-3.5 rounded-xl bg-slate-100 border border-slate-200 text-xs text-slate-700">
              Cash settlement deducts the rider&apos;s wallet balance and records a receipt without
              calling PawaPay.
            </div>
          )}

          <div>
            <FormLabel required htmlFor="amount" hint={`Max: ${maxPayable.toLocaleString()} XAF`}>
              Disbursement Amount (XAF)
            </FormLabel>
            <input
              id="amount"
              type="number"
              step="1"
              min="500"
              max={maxPayable}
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
            <FormLabel required htmlFor="paymentMethod">
              Disbursement Method
            </FormLabel>
            <select
              id="paymentMethod"
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm font-medium text-slate-900 outline-none focus:border-indigo-600 focus:ring-2 focus:ring-indigo-600/15 min-h-[42px]"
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
              className={`w-full px-3.5 py-2.5 rounded-xl border text-sm font-medium text-slate-900 outline-none min-h-[42px] ${
                errors.referenceNote
                  ? 'border-rose-400 bg-rose-50/30'
                  : 'border-slate-200 focus:border-indigo-600 focus:ring-2 focus:ring-indigo-600/15'
              }`}
              {...register('referenceNote')}
            />
            <FormError message={errors.referenceNote?.message} />
          </div>

          <div className="pt-2 grid grid-cols-2 gap-3">
            <button
              type="button"
              disabled={isSubmitting}
              onClick={onClose}
              className="py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl font-semibold text-xs min-h-[42px] cursor-pointer disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSubmitting || maxPayable < 500 || missingMoMoForGateway}
              className="py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl font-semibold text-xs flex items-center justify-center gap-1.5 min-h-[42px] cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
            >
              {isSubmitting ? (
                <Loader2 size={15} className="animate-spin" />
              ) : (
                <Banknote size={15} />
              )}
              Confirm Settlement
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
