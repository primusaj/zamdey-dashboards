import React, { useState, useEffect } from 'react';
import {
  Wallet,
  History,
  CheckCircle2,
  Loader2,
  ShieldCheck,
  Smartphone,
} from 'lucide-react';
import { useToast } from '../../context/ToastContext';
import { API_URL } from '../../config';

export default function RiderEarnings() {
  const toast = useToast();
  const [rider, setRider] = useState(null);
  const [history, setHistory] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const fetchEarnings = async () => {
      try {
        const token = localStorage.getItem('token');
        if (!token) {
          setLoading(false);
          return;
        }
        const headers = { Authorization: `Bearer ${token}` };

        const profileRes = await fetch(`${API_URL}/rider/profile`, { headers });
        if (profileRes.ok) {
          const profileData = await profileRes.json();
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
      } catch (error) {
        console.error('Earnings sync error:', error);
      } finally {
        setLoading(false);
      }
    };

    fetchEarnings();
  }, []);

  const walletBalance = rider?.wallet_balance || 0;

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
          <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
            Total Balance
          </p>
          <div className="bg-emerald-500/20 p-2 rounded-full">
            <Wallet size={20} className="text-emerald-400" />
          </div>
        </div>
        <h3 className="text-3xl sm:text-4xl font-extrabold tabular-nums tracking-tight mb-2">
          {walletBalance.toLocaleString()} FRS
        </h3>
        <p className="text-xs text-slate-400 mb-5">
          Disbursed by Zamdey Payroll to your registered Mobile Money account
        </p>

        {rider?.momo_number && (
          <div className="bg-white/10 border border-white/10 rounded-xl p-3.5 mb-5 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <Smartphone size={16} className="text-emerald-400 shrink-0" />
              <div className="min-w-0">
                <p className="text-xs font-bold text-white truncate">
                  {rider.momo_provider || 'MoMo'} · {rider.momo_number}
                </p>
                {rider.momo_account_name && (
                  <p className="text-[11px] text-slate-300 truncate">
                    {rider.momo_account_name}
                  </p>
                )}
              </div>
            </div>
            <span className="text-[11px] font-semibold text-emerald-300 shrink-0">
              Verified
            </span>
          </div>
        )}

        <button
          type="button"
          onClick={() => {
            if (walletBalance < 1000) {
              toast.info(
                'Minimum payout threshold is 1,000 FRS. Complete more deliveries to qualify.',
                'Balance Under 1,000 FRS'
              );
              return;
            }
            if (!rider?.momo_number) {
              toast.warning(
                'No Mobile Money number is linked to your rider profile. Contact Admin support to update it.',
                'MoMo Required'
              );
              return;
            }
            toast.info(
              `Your balance of ${walletBalance.toLocaleString()} FRS is queued for the next Payroll disbursement to ${rider.momo_provider || 'MoMo'} (${rider.momo_number}).`,
              'Payroll Schedule'
            );
          }}
          className="w-full bg-white text-slate-900 py-3.5 rounded-xl font-bold text-xs uppercase tracking-wider hover:bg-emerald-50 transition-colors min-h-[44px] cursor-pointer"
        >
          Check Payout Status
        </button>

        <div className="flex items-center gap-2 mt-5 justify-center opacity-70">
          <ShieldCheck size={12} className="text-emerald-400" />
          <span className="text-[11px] font-medium">
            Disbursed via MTN MoMo &amp; Orange Money
          </span>
        </div>
      </div>

      {/* HISTORY */}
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
                  + {Number(order.rider_profit || order.delivery_fee || 0).toLocaleString()} FRS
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
    </div>
  );
}