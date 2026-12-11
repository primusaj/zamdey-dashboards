import React from 'react';

const BAR_COLORS = {
  indigo: 'bg-indigo-500',
  emerald: 'bg-emerald-500',
  amber: 'bg-amber-500',
  rose: 'bg-rose-500',
  blue: 'bg-blue-500',
  slate: 'bg-slate-500',
};

export default function StatCard({ label, value, color = 'indigo' }) {
  const barClass = BAR_COLORS[color] || BAR_COLORS.indigo;
  return (
    <div className="bg-white p-4 sm:p-6 rounded-2xl sm:rounded-3xl border border-slate-200 shadow-sm transition-all hover:border-slate-300">
      <p className="text-[10px] font-extrabold text-slate-500 uppercase tracking-widest mb-1">{label}</p>
      <h4 className="text-xl sm:text-2xl font-extrabold text-slate-950 truncate">{value}</h4>
      <div className={`mt-3 sm:mt-4 h-1 w-12 rounded-full ${barClass}`} />
    </div>
  );
}