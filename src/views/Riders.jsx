import React, { useState, useEffect, useRef, useCallback } from 'react';
import { 
  Phone, Search, DollarSign, Loader2, Bike, Mail,
  Wallet, Pencil, Banknote, Download, Trash2, X, Check, PauseCircle,
  MapPin, Shield, ChevronRight, Filter, AlertOctagon, Plus, Car, AlertTriangle
} from 'lucide-react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useToast } from '../context/ToastContext';
import { riderFormSchema, riderContractSchema } from '../schemas';
import { FormError, FormLabel } from '../components/FormField';
import SingleRiderPayoutModal from '../components/SingleRiderPayoutModal';

import { API_URL, DEFAULT_ZONES } from '../config';

const StatWidget = ({ label, value, sub, color }) => (
  <div className="bg-white p-4 rounded-2xl border border-slate-100 shadow-sm flex flex-col min-w-[160px]">
    <span className="text-[10px] font-black uppercase text-slate-400 tracking-widest mb-1">{label}</span>
    <span className={`text-2xl font-black ${color}`}>{value}</span>
    {sub && <span className="text-xs font-bold text-slate-400 mt-1">{sub}</span>}
  </div>
);

export default function Riders({ locations = [] }) {
  const toast = useToast();
  const [riders, setRiders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [filterStatus, setFilterStatus] = useState('ALL'); 
  
  const [selectedRider, setSelectedRider] = useState(null);
  const [isContractModalOpen, setIsContractModalOpen] = useState(false);
  const [contractModalType, setContractModalType] = useState('APPROVE');
  const [isAddRiderOpen, setIsAddRiderOpen] = useState(false);
  const [payoutTargetRider, setPayoutTargetRider] = useState(null);
  const [confirmBatchOpen, setConfirmBatchOpen] = useState(false);
  const [processingBatch, setProcessingBatch] = useState(false);
  const [deleteTargetRider, setDeleteTargetRider] = useState(null);
  const batchInFlightRef = useRef(false);

  const defaultZoneName = locations[0]?.name || "Douala - Akwa";

  const fetchRiders = useCallback(async () => {
    try {
      const token = localStorage.getItem('token');
      const headers = { 'Authorization': `Bearer ${token}` };
      const [res, usersRes] = await Promise.all([
        fetch(`${API_URL}/admin/riders`, { headers }),
        fetch(`${API_URL}/admin/users`, { headers }).catch(() => null),
      ]);

      const userEmailById = new Map();
      if (usersRes && usersRes.ok) {
        const usersPayload = await usersRes.json().catch(() => []);
        const usersArr = Array.isArray(usersPayload)
          ? usersPayload
          : usersPayload?.users || usersPayload?.data || [];
        usersArr.forEach((u) => {
          if (u?.id && u?.email) userEmailById.set(String(u.id), u.email);
        });
      }

      if (!res.ok) {
        toast.error('Could not load rider fleet roster.', 'Sync Failed');
        return;
      }
      const data = await res.json();
      const rawList = Array.isArray(data) ? data : data?.riders || [];

      const cleanData = rawList.map(r => ({
          ...r,
          email:
            r.email ||
            r.user?.email ||
            (r.user_id ? userEmailById.get(String(r.user_id)) : '') ||
            '',
          account_status: String(r.account_status || 'PENDING').toUpperCase(),
          wallet_balance: Number(r.wallet_balance) || 0,
          commission_rate: Number(r.commission_rate ?? 20),
          zone: r.current_zone || r.zone || defaultZoneName,
          vehicle_type: r.vehicle_type || 'BIKE'
      }));

      setRiders(cleanData); 
    } catch (error) { 
      console.error("Failed to load riders", error);
      toast.error('Network error loading rider fleet.', 'Connection Error');
    } finally { 
      setLoading(false); 
    }
  }, [defaultZoneName, toast]);

  useEffect(() => { fetchRiders(); }, [fetchRiders]);

  const exportToCSV = () => {
    if (riders.length === 0) {
      toast.info("No rider fleet data to export.", "Empty Fleet");
      return;
    }
    const headers = ["Name", "Phone", "Zone", "Vehicle", "Status", "Wallet Balance", "Commission %"];
    const rows = riders.map(r => [ r.name, r.phone || "N/A", r.zone, r.vehicle_type || "BIKE", r.account_status, r.wallet_balance, r.commission_rate ]);
    let csvContent = "data:text/csv;charset=utf-8," + headers.join(",") + "\n" + rows.map(e => e.join(",")).join("\n");
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement("a");
    link.setAttribute("href", encodedUri);
    link.setAttribute("download", "zamdey_riders_list.csv");
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    toast.success("Rider list exported to CSV.", "Export Done");
  };

  const handleDelete = async (rider) => {
    if (!rider?.id) {
      toast.error('Missing rider ID. Please refresh and try again.', 'Delete Failed');
      return;
    }
    const prevRiders = [...riders];
    setRiders(prev => prev.filter(r => r.id !== rider.id));
    try {
      const token = localStorage.getItem('token');
      const res = await fetch(`${API_URL}/admin/riders/${rider.id}`, { 
        method: 'DELETE', 
        headers: { 'Authorization': `Bearer ${token}` } 
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setRiders(prevRiders);
        const serverMsg = data.message || data.error;
        const hint =
          res.status === 500 || serverMsg === 'Delete failed'
            ? 'Backend rejected deletion (this rider likely has linked orders or transactions). Deploy the backend deleteRider fix or use Suspend instead.'
            : serverMsg || 'Failed to delete rider.';
        toast.error(hint, 'Delete Failed');
        return;
      }
      toast.success(`Rider ${rider.name} deleted from fleet roster.`, "Rider Removed");
    } catch {
      setRiders(prevRiders);
      toast.error(`Network error removing ${rider.name}. Please retry.`, "Delete Failed");
    }
  };

  const handleSuspend = async (rider) => {
    const prevRiders = [...riders];
    const nextStatus = rider.account_status === 'SUSPENDED' ? 'ACTIVE' : 'SUSPENDED';
    setRiders(prev => prev.map(r => r.id === rider.id ? { ...r, account_status: nextStatus } : r));

    try {
      const token = localStorage.getItem('token');
      const res = await fetch(`${API_URL}/admin/approvals/suspend`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
        body: JSON.stringify({ profile_id: rider.id, type: 'RIDER' })
      });
      if (!res.ok) throw new Error('Suspend failed');
      toast.info(`Rider ${rider.name} status updated to ${nextStatus}.`, "Status Updated");
    } catch {
      setRiders(prevRiders);
      toast.error(`Could not update status for ${rider.name}.`, "Action Failed");
    }
  };

  const handlePayout = (rider) => {
    if ((Number(rider.wallet_balance) || 0) <= 0) {
      toast.info(`Rider ${rider.name} has zero pending wallet balance.`, "No Balance Due");
      return;
    }
    setPayoutTargetRider(rider);
  };

  const handleBatchPayout = () => {
    const totalDue = riders.reduce((acc, r) => acc + (Number(r.wallet_balance) || 0), 0);
    if (totalDue <= 0) {
      toast.info("All rider balances are currently settled. No payouts due.", "Fleet Settled");
      return;
    }
    setConfirmBatchOpen(true);
  };

  const executeBatchPayout = async () => {
    if (batchInFlightRef.current) return;
    batchInFlightRef.current = true;
    setProcessingBatch(true);

    try {
      const token = localStorage.getItem('token');
      const res = await fetch(`${API_URL}/admin/payouts/riders/process`, {
        method: 'POST',
        headers: { 'Authorization': `Bearer ${token}` }
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.message || data.error || 'Batch payout failed');
      toast.success(data.message || `Fleet batch payroll processed.`, "Batch Payout Completed");
      setConfirmBatchOpen(false);
      await fetchRiders();
    } catch (error) {
      toast.error(error.message || "Failed to process fleet batch payouts.", "Payout Error");
    } finally {
      setProcessingBatch(false);
      batchInFlightRef.current = false;
    }
  };

  const handleEmergencyReset = async (rider) => {
    try {
      const token = localStorage.getItem('token');
      const res = await fetch(`${API_URL}/admin/riders/${rider.id}/reset-lock`, { 
        method: 'POST',
        headers: { 'Authorization': `Bearer ${token}` }
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(data.message || data.error || `Could not clear lock for ${rider.name}.`, "Reset Failed");
        return;
      }
      toast.success(`Active assignment lock cleared for ${rider.name}. Status reset to Available.`, "Lock Overridden");
      fetchRiders();
    } catch {
      toast.error(`Network error resetting lock for ${rider.name}.`, "Connection Error");
    }
  };

  const openContractModal = (rider, type) => {
    setSelectedRider(rider);
    setContractModalType(type);
    setIsContractModalOpen(true);
  };

  const filteredRiders = riders.filter(r => {
    const q = searchTerm.trim().toLowerCase();
    const matchesSearch =
      !q ||
      r.name?.toLowerCase().includes(q) ||
      r.phone?.toLowerCase().includes(q) ||
      r.email?.toLowerCase().includes(q);
    const matchesStatus =
      filterStatus === 'ALL'
        ? true
        : filterStatus === 'DUE'
          ? (Number(r.wallet_balance) || 0) > 0
          : r.account_status === filterStatus;
    return matchesSearch && matchesStatus;
  });
  
  const totalFleetBalance = riders.reduce((acc, r) => acc + (Number(r.wallet_balance) || 0), 0);
  const duePayoutCount = riders.filter(r => (Number(r.wallet_balance) || 0) > 0).length;
  const activeCount = riders.filter(r => r.account_status === 'ACTIVE').length;

  if (loading) return (
    <div className="h-96 flex flex-col items-center justify-center space-y-4">
      <Loader2 className="animate-spin text-slate-300" size={40} />
      <p className="text-xs font-bold text-slate-400 uppercase tracking-widest">Locating Fleet...</p>
    </div>
  );

  return (
    <div className="max-w-7xl mx-auto pb-20 font-sans space-y-8 animate-in fade-in duration-500">
      <div className="flex flex-col xl:flex-row justify-between items-start xl:items-end border-b-2 border-slate-900 pb-6 gap-6">
        <div>
          <h1 className="text-2xl sm:text-3xl font-black text-slate-900 tracking-tight italic uppercase">Fleet Command</h1>
          <p className="text-[10px] text-slate-400 font-bold uppercase tracking-widest mt-2">Managing {riders.length} Active Personnel</p>
        </div>
        
        <div className="flex flex-wrap sm:flex-nowrap gap-3 sm:gap-4 w-full xl:w-auto items-stretch sm:items-end">
          <StatWidget label="Active Riders" value={activeCount} color="text-indigo-600" />
          <StatWidget label="Pending Payouts" value={`${totalFleetBalance.toLocaleString()}`} sub="XAF" color="text-emerald-500" />
          <div className="flex flex-col justify-end gap-2 w-full sm:w-auto">
            <div className="flex gap-2">
              <button 
                type="button"
                onClick={() => setIsAddRiderOpen(true)}
                className="px-4 py-3 rounded-xl font-bold text-white bg-indigo-600 hover:bg-indigo-700 flex items-center justify-center gap-1.5 shadow-lg transition-all text-xs uppercase tracking-wider min-h-[44px] cursor-pointer"
              >
                <Plus size={16} /> Add Rider
              </button>
              <button 
                type="button"
                onClick={handleBatchPayout} 
                disabled={totalFleetBalance <= 0 || processingBatch} 
                className={`px-4 py-3 rounded-xl font-bold text-white flex items-center justify-center gap-2 shadow-lg transition-all active:scale-95 text-xs uppercase tracking-wider min-h-[44px] ${
                  totalFleetBalance > 0 && !processingBatch ? 'bg-slate-900 hover:bg-slate-800 cursor-pointer' : 'bg-slate-200 cursor-not-allowed text-slate-400'
                }`}
              >
                <Banknote size={16} /> Pay Fleet
              </button>
            </div>
            <button 
              type="button"
              onClick={exportToCSV} 
              className="text-[10px] font-bold text-slate-400 hover:text-slate-600 flex items-center justify-end gap-1 uppercase tracking-wider cursor-pointer"
            >
              <Download size={12} /> Export CSV
            </button>
          </div>
        </div>
      </div>

      <div className="flex flex-col md:flex-row gap-4 justify-between">
        <div className="relative group w-full md:w-96">
          <Search className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-300 group-focus-within:text-indigo-600 transition-colors" size={18} />
          <input 
            type="text" 
            placeholder="Find rider by name, email, or phone..." 
            className="pl-12 pr-4 py-3 bg-white border border-slate-200 rounded-xl w-full outline-none focus:border-indigo-500 font-bold text-slate-700 text-sm transition-all shadow-sm min-h-[44px]" 
            value={searchTerm} 
            onChange={(e) => setSearchTerm(e.target.value)} 
          />
        </div>
        <div className="flex bg-white p-1 rounded-xl border border-slate-100 shadow-sm overflow-x-auto max-w-full">
          {[
            { key: 'ALL', label: 'ALL' },
            { key: 'DUE', label: `DUE PAYOUTS (${duePayoutCount})` },
            { key: 'ACTIVE', label: 'ACTIVE' },
            { key: 'PENDING', label: 'PENDING' },
            { key: 'SUSPENDED', label: 'SUSPENDED' },
          ].map(tab => (
            <button 
              key={tab.key} 
              type="button"
              onClick={() => setFilterStatus(tab.key)} 
              className={`px-3.5 sm:px-4 py-2 rounded-lg text-[10px] font-black uppercase transition-all whitespace-nowrap min-h-[40px] cursor-pointer ${
                filterStatus === tab.key ? 'bg-slate-900 text-white shadow-md' : 'text-slate-400 hover:bg-slate-50'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* RIDERS LIST */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {filteredRiders.map((rider) => (
          <div key={rider.id} className="bg-white p-5 rounded-2xl border border-slate-100 shadow-sm hover:shadow-md transition-shadow flex flex-col justify-between">
            <div>
              <div className="flex justify-between items-start mb-3">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center font-black">
                    {rider.vehicle_type === 'CAR' ? <Car size={20} /> : <Bike size={20} />}
                  </div>
                  <div className="min-w-0">
                    <h3 className="font-black text-slate-900 text-sm truncate">{rider.name}</h3>
                    <p className="text-[10px] font-bold text-slate-400 flex items-center gap-1 tabular-nums">
                      <Phone size={10} className="shrink-0" /> {rider.phone || "No phone"}
                    </p>
                    {rider.email && (
                      <p className="text-[10px] font-bold text-indigo-600 flex items-center gap-1 mt-0.5 truncate">
                        <Mail size={10} className="shrink-0" /> {rider.email}
                      </p>
                    )}
                  </div>
                </div>
                <span className={`text-[9px] font-black px-2 py-0.5 rounded-full uppercase tracking-wider ${
                  rider.account_status === 'ACTIVE' 
                    ? 'bg-emerald-50 text-emerald-700 border border-emerald-200' 
                    : rider.account_status === 'PENDING'
                    ? 'bg-amber-50 text-amber-700 border border-amber-200'
                    : 'bg-rose-50 text-rose-700 border border-rose-200'
                }`}>
                  {rider.account_status}
                </span>
              </div>

              <div className="space-y-1.5 text-xs text-slate-600 py-3 border-y border-slate-50">
                <div className="flex justify-between">
                  <span className="text-slate-400 font-bold uppercase text-[10px]">Zone</span>
                  <span className="font-bold text-slate-900">{rider.zone}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400 font-bold uppercase text-[10px]">Commission</span>
                  <span className="font-bold text-indigo-600">{rider.commission_rate}%</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400 font-bold uppercase text-[10px]">Wallet Due</span>
                  <span className="font-black text-emerald-600">{Math.round(rider.wallet_balance || 0).toLocaleString()} XAF</span>
                </div>
                <div className="flex justify-between items-center">
                  <span className="text-slate-400 font-bold uppercase text-[10px]">MoMo Account</span>
                  {rider.momo_number ? (
                    <span className="font-bold text-slate-700 text-[11px]">
                      {rider.momo_provider || 'MoMo'} · {rider.momo_number}
                    </span>
                  ) : (
                    <span className="text-[11px] font-bold text-amber-600 flex items-center gap-1">
                      <AlertTriangle size={11} /> Not Set
                    </span>
                  )}
                </div>
              </div>
            </div>

            <div className="pt-4 flex items-center justify-between gap-2">
              <button 
                type="button"
                onClick={() => openContractModal(rider, 'EDIT')}
                className="px-3 py-2 bg-slate-50 hover:bg-slate-100 text-slate-700 rounded-lg text-[10px] font-bold uppercase tracking-wider flex items-center gap-1.5 cursor-pointer"
              >
                <Pencil size={12} /> Contract
              </button>

              <div className="flex items-center gap-1.5">
                {(rider.account_status === 'PENDING' || rider.account_status === 'SUSPENDED') && (
                  <button 
                    type="button"
                    onClick={() => openContractModal(rider, 'APPROVE')} 
                    className="px-3 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-[10px] font-black uppercase tracking-wider cursor-pointer"
                  >
                    Activate
                  </button>
                )}
                {(Number(rider.wallet_balance) || 0) > 0 && (
                  <button 
                    type="button"
                    disabled={processingBatch}
                    onClick={() => handlePayout(rider)} 
                    className="p-2 bg-emerald-50 text-emerald-600 rounded-lg hover:bg-emerald-600 hover:text-white transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed" 
                    title="Disburse Payout"
                  >
                    <Banknote size={16} />
                  </button>
                )}
                {rider.account_status === 'ACTIVE' && (
                  <>
                    {rider.is_busy && (
                      <button 
                        type="button"
                        onClick={() => handleEmergencyReset(rider)} 
                        className="p-2 bg-rose-50 text-rose-600 rounded-lg hover:bg-rose-600 hover:text-white transition-colors cursor-pointer" 
                        title="Emergency Unlock"
                      >
                        <AlertOctagon size={16} />
                      </button>
                    )}
                    <button 
                      type="button"
                      onClick={() => handleSuspend(rider)} 
                      className="p-2 bg-slate-50 text-slate-400 rounded-lg hover:bg-amber-500 hover:text-white transition-colors cursor-pointer" 
                      title="Suspend"
                    >
                      <PauseCircle size={16} />
                    </button>
                  </>
                )}
                <button 
                  type="button"
                  onClick={() => setDeleteTargetRider(rider)} 
                  className="p-2 bg-rose-50 text-rose-500 rounded-lg hover:bg-rose-600 hover:text-white transition-colors cursor-pointer" 
                  title="Remove"
                >
                  <Trash2 size={16} />
                </button>
              </div>
            </div>
          </div>
        ))}
      </div>

      {filteredRiders.length === 0 && (
        <div className="text-center py-20 bg-slate-50 rounded-[32px] border-2 border-dashed border-slate-200">
          <Shield size={48} className="mx-auto text-slate-300 mb-4" />
          <p className="text-slate-400 font-bold uppercase tracking-widest text-xs">No active personnel found</p>
        </div>
      )}

      {/* CONTRACT COMMISSION MODAL */}
      {isContractModalOpen && selectedRider && (
        <RiderContractModal 
          isOpen={isContractModalOpen}
          rider={selectedRider}
          zones={locations.length > 0 ? locations : DEFAULT_ZONES}
          modalType={contractModalType}
          onClose={() => setIsContractModalOpen(false)}
          onSuccess={({ commission_rate, zone }) => {
            setRiders(prev => prev.map(r => r.id === selectedRider.id ? { ...r, commission_rate, zone: zone || r.zone, current_zone: zone || r.current_zone, account_status: 'ACTIVE' } : r));
            setIsContractModalOpen(false);
          }}
        />
      )}

      {/* ADD NEW RIDER MODAL */}
      {isAddRiderOpen && (
        <AddRiderModal 
          isOpen={isAddRiderOpen}
          zones={locations.length > 0 ? locations : DEFAULT_ZONES}
          onClose={() => setIsAddRiderOpen(false)}
          onSuccess={async (newRider) => {
            if (newRider?.id) {
              setRiders(prev => [newRider, ...prev]);
            }
            setIsAddRiderOpen(false);
            await fetchRiders();
          }}
        />
      )}

      {/* SINGLE RIDER PAYOUT MODAL */}
      {payoutTargetRider && (
        <SingleRiderPayoutModal
          isOpen={Boolean(payoutTargetRider)}
          rider={payoutTargetRider}
          onClose={() => setPayoutTargetRider(null)}
          onSuccess={async () => {
            setPayoutTargetRider(null);
            await fetchRiders();
          }}
        />
      )}

      {/* BATCH PAYOUT CONFIRMATION MODAL */}
      {confirmBatchOpen && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm">
          <div className="bg-white w-full max-w-md rounded-3xl overflow-hidden shadow-2xl border border-slate-100">
            <div className="p-6 bg-slate-900 text-white flex justify-between items-center">
              <div>
                <h3 className="text-lg font-black uppercase tracking-tight">Confirm Fleet Batch Payroll</h3>
                <p className="text-[11px] text-slate-400 font-semibold mt-0.5">
                  Review eligible balances before PawaPay transfer
                </p>
              </div>
              <button
                type="button"
                disabled={processingBatch}
                onClick={() => setConfirmBatchOpen(false)}
                className="w-8 h-8 rounded-lg bg-slate-800 text-slate-300 flex items-center justify-center cursor-pointer"
              >
                <X size={16} />
              </button>
            </div>
            <div className="p-6 space-y-5 text-xs">
              <div className="bg-slate-50 border border-slate-200 rounded-2xl p-4 space-y-2">
                <div className="flex justify-between">
                  <span className="text-slate-500 font-bold uppercase">Riders with MoMo &amp; Balance</span>
                  <span className="font-black text-slate-900">
                    {riders.filter(r => (Number(r.wallet_balance) || 0) > 0 && r.momo_number).length}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500 font-bold uppercase">Total Payable</span>
                  <span className="font-black text-emerald-600 text-base">
                    {Math.round(riders.filter(r => (Number(r.wallet_balance) || 0) > 0 && r.momo_number).reduce((s, r) => s + (Number(r.wallet_balance) || 0), 0)).toLocaleString()} XAF
                  </span>
                </div>
                {riders.some(r => (Number(r.wallet_balance) || 0) > 0 && !r.momo_number) && (
                  <div className="flex justify-between text-amber-700">
                    <span className="font-bold uppercase">Skipped (No MoMo)</span>
                    <span className="font-black">
                      {riders.filter(r => (Number(r.wallet_balance) || 0) > 0 && !r.momo_number).length} riders
                    </span>
                  </div>
                )}
              </div>

              <div className="grid grid-cols-2 gap-3">
                <button
                  type="button"
                  disabled={processingBatch}
                  onClick={() => setConfirmBatchOpen(false)}
                  className="py-3 rounded-xl bg-slate-100 text-slate-700 text-xs font-black uppercase cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={processingBatch || riders.filter(r => (Number(r.wallet_balance) || 0) > 0 && r.momo_number).length === 0}
                  onClick={executeBatchPayout}
                  className="py-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black uppercase flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
                >
                  {processingBatch && <Loader2 size={14} className="animate-spin" />}
                  Confirm &amp; Pay
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* DELETE RIDER CONFIRMATION MODAL */}
      {deleteTargetRider && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm">
          <div className="bg-white w-full max-w-sm rounded-3xl p-6 shadow-2xl border border-slate-100 space-y-5">
            <div>
              <h3 className="text-lg font-black text-slate-900 uppercase">Remove Rider?</h3>
              <p className="text-xs text-slate-500 mt-1">
                Delete <span className="font-bold text-slate-800">{deleteTargetRider.name}</span> from the fleet roster? This cannot be undone.
              </p>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => setDeleteTargetRider(null)}
                className="py-3 rounded-xl bg-slate-100 text-slate-700 text-xs font-black uppercase cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  const target = deleteTargetRider;
                  setDeleteTargetRider(null);
                  handleDelete(target);
                }}
                className="py-3 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-black uppercase cursor-pointer"
              >
                Remove
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function RiderContractModal({ isOpen, rider, zones = [], modalType, onClose, onSuccess }) {
  const toast = useToast();
  const availableZones = zones.length > 0 ? zones : DEFAULT_ZONES;
  const matchedInitialZone = availableZones.find(
    (z) =>
      String(z.id) === String(rider?.current_zone || rider?.zone || '') ||
      String(z.name || '').trim().toLowerCase() ===
        String(rider?.current_zone || rider?.zone || '').trim().toLowerCase()
  );

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: zodResolver(riderContractSchema),
    defaultValues: {
      commission_rate: rider?.commission_rate ?? 20,
      zone: matchedInitialZone?.name || (rider?.zone && rider.zone !== 'Unassigned' ? rider.zone : availableZones[0]?.name || ''),
    },
    mode: 'onTouched',
  });

  const onSubmit = async (values) => {
    try {
      const token = localStorage.getItem('token');
      const isApprove = modalType === 'APPROVE';
      const selectedZoneObj = availableZones.find(
        (z) => z.name === values.zone || String(z.id) === String(values.zone)
      );

      if (isApprove) {
        const res = await fetch(`${API_URL}/admin/approvals/approve`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
          body: JSON.stringify({
            profile_id: rider.id,
            type: 'RIDER',
            commission_rate: values.commission_rate,
            zone_id: selectedZoneObj?.id,
            current_zone: values.zone,
          }),
        });
        if (!res.ok) {
          const errData = await res.json().catch(() => ({}));
          throw new Error(errData.message || 'Server rejected rider activation');
        }
        toast.success(`Rider ${rider.name} activated in ${values.zone} at ${values.commission_rate}%.`, 'Rider Activated');
        onSuccess({ commission_rate: values.commission_rate, zone: values.zone });
        return;
      }

      const commRes = await fetch(`${API_URL}/admin/riders/${rider.id}/commission`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
        body: JSON.stringify({ rate: values.commission_rate }),
      });

      if (!commRes.ok) {
        const errData = await commRes.json().catch(() => ({}));
        throw new Error(errData.message || 'Server rejected contract update');
      }

      let savedZone = rider.zone;
      const zoneChanged = values.zone && values.zone !== rider.zone;
      if (zoneChanged) {
        const zoneRes = await fetch(`${API_URL}/admin/riders/${rider.id}/zone`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
          body: JSON.stringify({
            current_zone: values.zone,
            zone_id: selectedZoneObj?.id,
          }),
        });
        if (zoneRes.ok) {
          savedZone = values.zone;
        } else {
          const zErr = await zoneRes.json().catch(() => ({}));
          toast.warning(
            zErr.message || 'Commission saved, but the backend /admin/riders/:id/zone route is missing to save the zone change.',
            'Zone Endpoint Needed'
          );
        }
      }

      toast.success(`Terms for ${rider.name} saved (${values.commission_rate}%, ${savedZone}).`, "Contract Updated");
      onSuccess({ commission_rate: values.commission_rate, zone: savedZone });
    } catch (error) {
      toast.error(error.message || `Failed to save contract for ${rider.name}.`, "Update Failed");
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center z-[100] p-4 animate-in zoom-in-95">
      <div className="bg-white rounded-3xl p-6 sm:p-8 w-full max-w-md shadow-2xl relative">
        <div className="text-center mb-6">
          <div className="w-14 h-14 bg-indigo-50 text-indigo-600 rounded-full flex items-center justify-center mx-auto mb-3">
            <Bike size={28} />
          </div>
          <h3 className="text-xl font-black text-slate-900 uppercase italic">
            {modalType === 'APPROVE' ? 'Activate Courier Account' : 'Update Contract & Zone'}
          </h3>
          <p className="text-slate-500 font-bold text-xs mt-1">{rider.name}</p>
        </div>

        <form onSubmit={handleSubmit(onSubmit)} className="space-y-5">
          <div>
            <FormLabel required htmlFor="commission_rate" hint="Standard is 20%">
              Commission Rate (%)
            </FormLabel>
            <div className="relative">
              <input 
                id="commission_rate"
                type="number"
                step="1"
                min="0"
                max="100"
                className={`w-full pl-6 pr-12 py-4 border-2 rounded-2xl font-black text-3xl text-slate-900 text-center outline-none ${
                  errors.commission_rate ? 'border-rose-400 bg-rose-50/20' : 'border-slate-100 focus:border-indigo-600'
                }`}
                {...register('commission_rate')}
              />
              <span className="absolute right-6 top-1/2 -translate-y-1/2 font-black text-slate-300 text-xl">%</span>
            </div>
            <FormError message={errors.commission_rate?.message} />
          </div>

          <div>
            <FormLabel required htmlFor="contract_zone">
              Operating Zone
            </FormLabel>
            <select
              id="contract_zone"
              className="w-full px-4 py-3 rounded-xl border border-slate-200 text-sm font-bold text-slate-900 outline-none focus:border-indigo-600"
              {...register('zone')}
            >
              {availableZones.map((z) => (
                <option key={z.id || z.name} value={z.name}>
                  {z.name}
                </option>
              ))}
            </select>
            <FormError message={errors.zone?.message} />
          </div>

          <div className="grid grid-cols-2 gap-3 pt-2">
            <button 
              type="button"
              onClick={onClose} 
              disabled={isSubmitting}
              className="py-3.5 bg-slate-50 text-slate-400 font-black text-xs uppercase tracking-widest rounded-2xl hover:bg-slate-100 cursor-pointer"
            >
              Cancel
            </button>
            <button 
              type="submit" 
              disabled={isSubmitting}
              className="py-3.5 bg-indigo-600 text-white font-black text-xs uppercase tracking-widest rounded-2xl hover:bg-indigo-700 shadow-lg shadow-indigo-200 cursor-pointer flex items-center justify-center gap-2"
            >
              {isSubmitting ? <Loader2 size={16} className="animate-spin" /> : 'Confirm'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

function AddRiderModal({ isOpen, zones = [], onClose, onSuccess }) {
  const toast = useToast();
  const availableZones = zones.length > 0 ? zones : DEFAULT_ZONES;

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: zodResolver(riderFormSchema),
    defaultValues: {
      name: '',
      email: '',
      password: '',
      phone: '',
      vehicle_type: 'BIKE',
      zone: availableZones[0]?.name || 'Douala - Akwa',
      commission_rate: 20,
    },
    mode: 'onTouched',
  });

  const onSubmit = async (values) => {
    try {
      const token = localStorage.getItem('token');
      const matchedZone = availableZones.find((z) => z.name === values.zone);
      const payload = {
        full_name: values.name,
        email: values.email,
        password: values.password,
        phone: values.phone,
        vehicle_type: values.vehicle_type,
        current_zone: values.zone,
        zone_id: matchedZone?.id,
        commission_rate: values.commission_rate,
      };
      const res = await fetch(`${API_URL}/admin/riders`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
        body: JSON.stringify(payload),
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(
          data.message ||
            (res.status === 404
              ? 'Direct rider creation is not enabled on the server. Couriers must apply via the signup portal and be approved in Approvals.'
              : 'Failed to register courier.'),
          'Onboarding Error'
        );
        return;
      }

      const raw = data.rider || data;
      const newRider = raw?.id
        ? {
            id: raw.id,
            name: values.name,
            email: values.email,
            phone: values.phone,
            vehicle_type: values.vehicle_type,
            zone: raw.current_zone || values.zone,
            commission_rate: Number(raw.delivery_commission_rate ?? values.commission_rate),
            account_status: raw.account_status || 'ACTIVE',
            wallet_balance: Number(raw.wallet_balance || 0),
          }
        : null;

      toast.success(`Rider ${values.name} onboarded into fleet.`, 'Courier Registered');
      onSuccess(newRider);
    } catch {
      toast.error('Network error onboarding courier. Please retry.', 'Connection Error');
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center z-[100] p-4 animate-in zoom-in-95">
      <div className="bg-white rounded-3xl p-6 sm:p-8 w-full max-w-lg shadow-2xl relative max-h-[90vh] overflow-y-auto">
        <div className="flex justify-between items-center mb-6">
          <div>
            <h3 className="text-xl font-black text-slate-900 uppercase italic">Onboard New Courier</h3>
            <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest mt-0.5">Register driver or delivery rider</p>
          </div>
          <button 
            type="button" 
            onClick={onClose}
            className="w-8 h-8 rounded-full bg-slate-100 text-slate-400 hover:text-slate-600 flex items-center justify-center cursor-pointer"
          >
            <X size={16} />
          </button>
        </div>

        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
          <div>
            <FormLabel required htmlFor="name">Full Legal Name</FormLabel>
            <input 
              id="name"
              type="text"
              placeholder="e.g. Jean-Pierre Ndi"
              className={`w-full px-4 py-3 rounded-xl border text-sm font-bold text-slate-900 outline-none ${
                errors.name ? 'border-rose-400 bg-rose-50/20' : 'border-slate-200 focus:border-indigo-600'
              }`}
              {...register('name')}
            />
            <FormError message={errors.name?.message} />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <FormLabel required htmlFor="email">Login Email</FormLabel>
              <input 
                id="email"
                type="email"
                placeholder="rider@zamdey.com"
                className={`w-full px-4 py-3 rounded-xl border text-sm font-bold text-slate-900 outline-none ${
                  errors.email ? 'border-rose-400 bg-rose-50/20' : 'border-slate-200 focus:border-indigo-600'
                }`}
                {...register('email')}
              />
              <FormError message={errors.email?.message} />
            </div>

            <div>
              <FormLabel required htmlFor="password">Temporary Password</FormLabel>
              <input 
                id="password"
                type="password"
                placeholder="Min 6 chars"
                className={`w-full px-4 py-3 rounded-xl border text-sm font-bold text-slate-900 outline-none ${
                  errors.password ? 'border-rose-400 bg-rose-50/20' : 'border-slate-200 focus:border-indigo-600'
                }`}
                {...register('password')}
              />
              <FormError message={errors.password?.message} />
            </div>
          </div>

          <div>
            <FormLabel required htmlFor="phone">Phone Number</FormLabel>
            <input 
              id="phone"
              type="tel"
              placeholder="e.g. 670 123 456"
              className={`w-full px-4 py-3 rounded-xl border text-sm font-bold text-slate-900 outline-none ${
                errors.phone ? 'border-rose-400 bg-rose-50/20' : 'border-slate-200 focus:border-indigo-600'
              }`}
              {...register('phone')}
            />
            <FormError message={errors.phone?.message} />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <FormLabel required htmlFor="vehicle_type">Vehicle Type</FormLabel>
              <select 
                id="vehicle_type"
                className="w-full px-4 py-3 rounded-xl border border-slate-200 text-sm font-bold text-slate-900 outline-none focus:border-indigo-600"
                {...register('vehicle_type')}
              >
                <option value="BIKE">Motorcycle (Bike)</option>
                <option value="CAR">Car / Van</option>
              </select>
              <FormError message={errors.vehicle_type?.message} />
            </div>

            <div>
              <FormLabel required htmlFor="zone">Operating Hub</FormLabel>
              <select 
                id="zone"
                className="w-full px-4 py-3 rounded-xl border border-slate-200 text-sm font-bold text-slate-900 outline-none focus:border-indigo-600"
                {...register('zone')}
              >
                {availableZones.map((z) => (
                  <option key={z.id || z.name} value={z.name}>
                    {z.name}
                  </option>
                ))}
              </select>
              <FormError message={errors.zone?.message} />
            </div>
          </div>

          <div>
            <FormLabel required htmlFor="commission_rate" hint="% earned by platform">
              Commission Rate (%)
            </FormLabel>
            <input 
              id="commission_rate"
              type="number"
              step="1"
              className={`w-full px-4 py-3 rounded-xl border text-sm font-bold text-slate-900 outline-none ${
                errors.commission_rate ? 'border-rose-400 bg-rose-50/20' : 'border-slate-200 focus:border-indigo-600'
              }`}
              {...register('commission_rate')}
            />
            <FormError message={errors.commission_rate?.message} />
          </div>

          <div className="pt-3">
            <button 
              type="submit" 
              disabled={isSubmitting}
              className="w-full py-4 bg-indigo-600 text-white font-black text-xs uppercase tracking-widest rounded-2xl hover:bg-indigo-700 shadow-lg shadow-indigo-200 cursor-pointer flex items-center justify-center gap-2"
            >
              {isSubmitting ? <Loader2 size={16} className="animate-spin" /> : 'Register Courier'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}