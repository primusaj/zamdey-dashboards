import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import {
  Phone,
  Search,
  Loader2,
  Bike,
  Mail,
  Wallet,
  Pencil,
  Banknote,
  Download,
  Trash2,
  X,
  PauseCircle,
  MapPin,
  ChevronRight,
  ChevronLeft,
  AlertOctagon,
  Plus,
  Car,
  AlertTriangle,
  RefreshCw,
  Percent,
  CheckCircle2,
} from 'lucide-react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useToast } from '../context/ToastContext';
import { riderFormSchema, riderContractSchema } from '../schemas';
import { FormError, FormLabel } from '../components/FormField';
import SingleRiderPayoutModal from '../components/SingleRiderPayoutModal';
import { API_URL, DEFAULT_ZONES } from '../config';

function RiderDetailDrawer({
  rider,
  processingBatch,
  onClose,
  onOpenContract,
  onPayout,
  onSuspend,
  onEmergencyReset,
  onRequestDelete,
  onPrev,
  onNext,
  hasPrev,
  hasNext,
  positionLabel,
}) {
  useEffect(() => {
    const onKeyDown = (e) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  if (!rider) return null;

  const isPendingOrSuspended =
    rider.account_status === 'PENDING' || rider.account_status === 'SUSPENDED';
  const walletDue = Math.round(Number(rider.wallet_balance) || 0);

  return (
    <div
      className="fixed inset-0 z-[90] flex justify-end bg-slate-950/40 backdrop-blur-[1px]"
      onClick={onClose}
    >
      <aside
        role="dialog"
        aria-modal="true"
        aria-label={`Details for ${rider.name}`}
        className="w-full max-w-xl bg-white h-full border-l border-slate-200 flex flex-col shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Bar */}
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-indigo-50 text-indigo-700 border border-indigo-200 flex items-center justify-center shrink-0">
              {rider.vehicle_type === 'CAR' ? <Car size={18} /> : <Bike size={18} />}
            </div>
            <div className="min-w-0">
              <h2 className="text-base font-bold text-slate-900 truncate leading-tight">
                {rider.name}
              </h2>
              <p className="text-xs text-slate-500 mt-0.5 truncate">
                <span>{rider.vehicle_type === 'CAR' ? 'Car / Van' : 'Motorcycle'}</span>
                <span aria-hidden="true"> · </span>
                <span
                  className={
                    rider.account_status === 'ACTIVE'
                      ? 'text-emerald-700 font-medium'
                      : rider.account_status === 'PENDING'
                        ? 'text-amber-700 font-medium'
                        : 'text-rose-700 font-medium'
                  }
                >
                  {rider.account_status === 'ACTIVE'
                    ? 'Active Courier'
                    : rider.account_status === 'PENDING'
                      ? 'Pending Approval'
                      : 'Suspended'}
                </span>
                {rider.is_busy && (
                  <>
                    <span aria-hidden="true"> · </span>
                    <span className="text-rose-700 font-medium">Locked on mission</span>
                  </>
                )}
                {positionLabel && (
                  <>
                    <span aria-hidden="true"> · </span>
                    <span className="tabular-nums">{positionLabel}</span>
                  </>
                )}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={onPrev}
              disabled={!hasPrev}
              aria-label="Previous rider"
              className="p-2 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 disabled:opacity-35 disabled:cursor-not-allowed transition-colors cursor-pointer"
            >
              <ChevronLeft size={16} />
            </button>
            <button
              type="button"
              onClick={onNext}
              disabled={!hasNext}
              aria-label="Next rider"
              className="p-2 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 disabled:opacity-35 disabled:cursor-not-allowed transition-colors cursor-pointer"
            >
              <ChevronRight size={16} />
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close rider details"
              className="p-2 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100 transition-colors cursor-pointer ml-1"
            >
              <X size={18} />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto divide-y divide-slate-100">
          <section className="px-6 py-5 space-y-4">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              Courier Profile
            </h3>
            <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-4 text-sm">
              <div>
                <dt className="text-xs text-slate-500 flex items-center gap-1.5">
                  <Phone size={13} className="text-slate-400" />
                  Phone Number
                </dt>
                <dd className="font-semibold text-slate-900 mt-1 tabular-nums">
                  {rider.phone || 'Not provided'}
                </dd>
              </div>

              <div>
                <dt className="text-xs text-slate-500 flex items-center gap-1.5">
                  <Mail size={13} className="text-slate-400" />
                  Email Address
                </dt>
                <dd className="font-medium text-slate-800 mt-1 break-all">
                  {rider.email || 'Not provided'}
                </dd>
              </div>

              <div>
                <dt className="text-xs text-slate-500 flex items-center gap-1.5">
                  <MapPin size={13} className="text-slate-400" />
                  Operating Zone
                </dt>
                <dd className="font-semibold text-slate-900 mt-1">{rider.zone}</dd>
              </div>

              <div>
                <dt className="text-xs text-slate-500 flex items-center gap-1.5">
                  <Percent size={13} className="text-slate-400" />
                  Commission Rate
                </dt>
                <dd className="font-semibold text-indigo-700 mt-1 tabular-nums">
                  {rider.commission_rate}%
                </dd>
              </div>
            </dl>
          </section>

          <section className="px-6 py-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
                <Wallet size={13} className="text-slate-400" />
                Wallet &amp; Payout Details
              </h3>
              {walletDue > 0 && (
                <button
                  type="button"
                  disabled={processingBatch}
                  onClick={() => onPayout(rider)}
                  className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  <Banknote size={13} /> Disburse Payout
                </button>
              )}
            </div>

            <dl className="grid grid-cols-1 sm:grid-cols-2 gap-4 bg-slate-50 border border-slate-200/80 rounded-xl p-4 text-sm">
              <div>
                <dt className="text-xs text-slate-500">Wallet Due</dt>
                <dd className="text-xl font-bold text-slate-900 tabular-nums mt-0.5">
                  {walletDue.toLocaleString()} XAF
                </dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500">MoMo Account</dt>
                <dd className="font-semibold text-slate-900 mt-1 tabular-nums">
                  {rider.momo_number ? (
                    <span>
                      {rider.momo_provider || 'MoMo'} · {rider.momo_number}
                    </span>
                  ) : (
                    <span className="text-amber-700 inline-flex items-center gap-1">
                      <AlertTriangle size={13} /> Not configured
                    </span>
                  )}
                </dd>
              </div>
            </dl>
          </section>

          {rider.account_status === 'ACTIVE' && rider.is_busy && (
            <section className="px-6 py-5 space-y-3">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-rose-700">
                Assignment Lock Override
              </h3>
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-rose-50 border border-rose-200 rounded-xl p-4">
                <p className="text-xs text-rose-800">
                  This courier currently has an active assignment lock. Reset only if an order
                  got stuck.
                </p>
                <button
                  type="button"
                  onClick={() => onEmergencyReset(rider)}
                  className="px-3.5 py-2 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <AlertOctagon size={14} /> Emergency Unlock
                </button>
              </div>
            </section>
          )}
        </div>

        {/* Footer Actions */}
        <div className="px-6 py-4 border-t border-slate-200 bg-slate-50/90 flex flex-wrap items-center justify-between gap-2.5 shrink-0">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => onRequestDelete(rider)}
              className="px-3.5 py-2.5 rounded-xl bg-white border border-rose-200 text-rose-600 hover:bg-rose-50 text-xs font-semibold flex items-center gap-1.5 min-h-[42px] whitespace-nowrap cursor-pointer transition-colors"
            >
              <Trash2 size={14} /> Remove
            </button>

            {rider.account_status === 'ACTIVE' && (
              <button
                type="button"
                onClick={() => onSuspend(rider)}
                className="px-3.5 py-2.5 rounded-xl bg-white border border-slate-200 text-slate-700 hover:bg-amber-50 hover:text-amber-700 hover:border-amber-200 text-xs font-semibold flex items-center gap-1.5 min-h-[42px] whitespace-nowrap cursor-pointer transition-colors"
              >
                <PauseCircle size={14} /> Suspend
              </button>
            )}
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => onOpenContract(rider, 'EDIT')}
              className="px-4 py-2.5 rounded-xl bg-white border border-slate-200 text-slate-800 hover:border-indigo-500 hover:text-indigo-600 text-xs font-semibold flex items-center gap-1.5 min-h-[42px] whitespace-nowrap cursor-pointer transition-colors"
            >
              <Pencil size={14} /> Edit Contract
            </button>

            {isPendingOrSuspended && (
              <button
                type="button"
                onClick={() => onOpenContract(rider, 'APPROVE')}
                className="px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold flex items-center gap-1.5 min-h-[42px] whitespace-nowrap cursor-pointer transition-colors"
              >
                <CheckCircle2 size={14} /> Activate
              </button>
            )}
          </div>
        </div>
      </aside>
    </div>
  );
}

export default function Riders({ locations = [] }) {
  const toast = useToast();
  const [riders, setRiders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [filterStatus, setFilterStatus] = useState('ALL');

  const [inspectedRiderId, setInspectedRiderId] = useState(null);
  const [selectedRider, setSelectedRider] = useState(null);
  const [isContractModalOpen, setIsContractModalOpen] = useState(false);
  const [contractModalType, setContractModalType] = useState('APPROVE');
  const [isAddRiderOpen, setIsAddRiderOpen] = useState(false);
  const [payoutTargetRider, setPayoutTargetRider] = useState(null);
  const [confirmBatchOpen, setConfirmBatchOpen] = useState(false);
  const [processingBatch, setProcessingBatch] = useState(false);
  const [deleteTargetRider, setDeleteTargetRider] = useState(null);
  const batchInFlightRef = useRef(false);

  const defaultZoneName = locations[0]?.name || 'Douala - Akwa';

  const fetchRiders = useCallback(
    async (manual = false) => {
      if (manual) setRefreshing(true);
      try {
        const token = localStorage.getItem('token');
        const headers = { Authorization: `Bearer ${token}` };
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

        const cleanData = rawList.map((r) => ({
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
          vehicle_type: r.vehicle_type || 'BIKE',
        }));

        setRiders(cleanData);
      } catch (error) {
        console.error('Failed to load riders', error);
        toast.error('Network error loading rider fleet.', 'Connection Error');
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [defaultZoneName, toast]
  );

  useEffect(() => {
    fetchRiders(false);
  }, [fetchRiders]);

  const exportToCSV = () => {
    if (riders.length === 0) {
      toast.info('No rider fleet data to export.', 'Empty Fleet');
      return;
    }
    const headers = ['Name', 'Phone', 'Zone', 'Vehicle', 'Status', 'Wallet Balance', 'Commission %'];
    const rows = riders.map((r) => [
      r.name,
      r.phone || 'N/A',
      r.zone,
      r.vehicle_type || 'BIKE',
      r.account_status,
      r.wallet_balance,
      r.commission_rate,
    ]);
    const csvContent =
      'data:text/csv;charset=utf-8,' +
      headers.join(',') +
      '\n' +
      rows.map((e) => e.join(',')).join('\n');
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement('a');
    link.setAttribute('href', encodedUri);
    link.setAttribute('download', 'zamdey_riders_list.csv');
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    toast.success('Rider list exported to CSV.', 'Export Done');
  };

  const handleDelete = async (rider) => {
    if (!rider?.id) {
      toast.error('Missing rider ID. Please refresh and try again.', 'Delete Failed');
      return;
    }
    const prevRiders = [...riders];
    setRiders((prev) => prev.filter((r) => r.id !== rider.id));
    if (inspectedRiderId === rider.id) setInspectedRiderId(null);

    try {
      const token = localStorage.getItem('token');
      const res = await fetch(`${API_URL}/admin/riders/${rider.id}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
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
      toast.success(`Rider ${rider.name} deleted from fleet roster.`, 'Rider Removed');
    } catch {
      setRiders(prevRiders);
      toast.error(`Network error removing ${rider.name}. Please retry.`, 'Delete Failed');
    }
  };

  const handleSuspend = async (rider) => {
    const prevRiders = [...riders];
    const nextStatus = rider.account_status === 'SUSPENDED' ? 'ACTIVE' : 'SUSPENDED';
    setRiders((prev) =>
      prev.map((r) => (r.id === rider.id ? { ...r, account_status: nextStatus } : r))
    );

    try {
      const token = localStorage.getItem('token');
      const res = await fetch(`${API_URL}/admin/approvals/suspend`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ profile_id: rider.id, type: 'RIDER' }),
      });
      if (!res.ok) throw new Error('Suspend failed');
      toast.info(`Rider ${rider.name} status updated to ${nextStatus}.`, 'Status Updated');
    } catch {
      setRiders(prevRiders);
      toast.error(`Could not update status for ${rider.name}.`, 'Action Failed');
    }
  };

  const handlePayout = (rider) => {
    if ((Number(rider.wallet_balance) || 0) <= 0) {
      toast.info(`Rider ${rider.name} has zero pending wallet balance.`, 'No Balance Due');
      return;
    }
    setPayoutTargetRider(rider);
  };

  const handleBatchPayout = () => {
    const totalDue = riders.reduce((acc, r) => acc + (Number(r.wallet_balance) || 0), 0);
    if (totalDue <= 0) {
      toast.info('All rider balances are currently settled. No payouts due.', 'Fleet Settled');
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
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.message || data.error || 'Batch payout failed');
      const msg = String(data.message || '');
      const isProcessing = res.status === 202 || msg.toLowerCase().includes('processing');
      if (isProcessing) {
        toast.info(msg || 'Fleet batch payroll submitted and is processing.', 'Payroll Processing');
      } else {
        toast.success(msg || 'Fleet batch payroll completed.', 'Batch Payout Completed');
      }
      setConfirmBatchOpen(false);
      await fetchRiders(false);
    } catch (error) {
      toast.error(error.message || 'Failed to process fleet batch payouts.', 'Payout Error');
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
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(
          data.message || data.error || `Could not clear lock for ${rider.name}.`,
          'Reset Failed'
        );
        return;
      }
      toast.success(
        `Active assignment lock cleared for ${rider.name}. Status reset to Available.`,
        'Lock Overridden'
      );
      fetchRiders(false);
    } catch {
      toast.error(`Network error resetting lock for ${rider.name}.`, 'Connection Error');
    }
  };

  const openContractModal = (rider, type) => {
    setSelectedRider(rider);
    setContractModalType(type);
    setIsContractModalOpen(true);
  };

  const filteredRiders = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return riders.filter((r) => {
      const matchesSearch =
        !q ||
        r.name?.toLowerCase().includes(q) ||
        r.phone?.toLowerCase().includes(q) ||
        r.email?.toLowerCase().includes(q) ||
        r.zone?.toLowerCase().includes(q) ||
        r.momo_number?.toLowerCase().includes(q);
      const matchesStatus =
        filterStatus === 'ALL'
          ? true
          : filterStatus === 'DUE'
            ? (Number(r.wallet_balance) || 0) > 0
            : r.account_status === filterStatus;
      return matchesSearch && matchesStatus;
    });
  }, [riders, searchTerm, filterStatus]);

  const inspectedIndex = useMemo(
    () => filteredRiders.findIndex((r) => r.id === inspectedRiderId),
    [filteredRiders, inspectedRiderId]
  );
  const inspectedRider = inspectedIndex >= 0 ? filteredRiders[inspectedIndex] : null;

  const totalFleetBalance = riders.reduce(
    (acc, r) => acc + (Number(r.wallet_balance) || 0),
    0
  );
  const duePayoutCount = riders.filter((r) => (Number(r.wallet_balance) || 0) > 0).length;
  const activeCount = riders.filter((r) => r.account_status === 'ACTIVE').length;

  return (
    <div className="max-w-7xl mx-auto pb-20 font-sans space-y-6">
      {/* Header */}
      <div className="flex flex-col xl:flex-row justify-between items-start xl:items-end border-b border-slate-200 pb-5 gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 tracking-tight normal-case">
            Fleet Command
          </h1>
          <p className="text-sm text-slate-500 mt-1 tabular-nums">
            <span>{riders.length} personnel</span>
            <span aria-hidden="true"> · </span>
            <span className="text-indigo-700 font-medium">{activeCount} active</span>
            <span aria-hidden="true"> · </span>
            <span className="text-emerald-700 font-medium">
              {Math.round(totalFleetBalance).toLocaleString()} XAF pending payouts
            </span>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => setIsAddRiderOpen(true)}
            className="px-4 py-2.5 rounded-xl font-semibold text-white bg-indigo-600 hover:bg-indigo-700 flex items-center justify-center gap-1.5 text-xs min-h-[42px] whitespace-nowrap cursor-pointer transition-colors"
          >
            <Plus size={15} /> Add Rider
          </button>

          <button
            type="button"
            onClick={handleBatchPayout}
            disabled={totalFleetBalance <= 0 || processingBatch}
            className={`px-4 py-2.5 rounded-xl font-semibold flex items-center justify-center gap-1.5 text-xs min-h-[42px] whitespace-nowrap transition-colors ${
              totalFleetBalance > 0 && !processingBatch
                ? 'bg-slate-900 hover:bg-slate-800 text-white cursor-pointer'
                : 'bg-slate-100 text-slate-400 border border-slate-200 cursor-not-allowed'
            }`}
          >
            <Banknote size={15} /> Pay Fleet
          </button>

          <button
            type="button"
            onClick={exportToCSV}
            className="px-3.5 py-2.5 rounded-xl bg-white border border-slate-200 text-slate-700 hover:bg-slate-50 text-xs font-semibold flex items-center justify-center gap-1.5 min-h-[42px] whitespace-nowrap cursor-pointer transition-colors"
          >
            <Download size={14} /> Export CSV
          </button>

          <button
            type="button"
            onClick={() => fetchRiders(true)}
            disabled={refreshing || loading}
            aria-label="Refresh riders"
            className="px-3 py-2.5 rounded-xl bg-white border border-slate-200 text-slate-700 hover:bg-slate-50 text-xs font-semibold flex items-center justify-center min-h-[42px] cursor-pointer transition-colors disabled:opacity-50"
          >
            <RefreshCw size={14} className={refreshing ? 'animate-spin' : ''} />
          </button>
        </div>
      </div>

      {/* Search & Filter Controls */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-md">
          <Search
            className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none"
            size={16}
          />
          <input
            type="text"
            placeholder="Find rider by name, phone, email, or zone..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="pl-10 pr-9 py-2.5 bg-white border border-slate-200 rounded-xl w-full outline-none focus:border-indigo-600 focus:ring-2 focus:ring-indigo-600/15 text-sm text-slate-900 placeholder:text-slate-400 min-h-[42px]"
          />
          {searchTerm && (
            <button
              type="button"
              onClick={() => setSearchTerm('')}
              aria-label="Clear search"
              className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
            >
              <X size={15} />
            </button>
          )}
        </div>

        <div
          role="tablist"
          aria-label="Filter riders by status"
          className="flex items-center p-1 bg-slate-100 rounded-xl border border-slate-200/70 overflow-x-auto"
        >
          {[
            { key: 'ALL', label: 'All' },
            { key: 'DUE', label: `Due Payouts (${duePayoutCount})` },
            { key: 'ACTIVE', label: 'Active' },
            { key: 'PENDING', label: 'Pending' },
            { key: 'SUSPENDED', label: 'Suspended' },
          ].map((tab) => {
            const isActive = filterStatus === tab.key;
            return (
              <button
                key={tab.key}
                type="button"
                role="tab"
                aria-selected={isActive}
                onClick={() => setFilterStatus(tab.key)}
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

      {/* Table / List */}
      <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
        {loading ? (
          <div className="divide-y divide-slate-100">
            {Array.from({ length: 6 }).map((_, idx) => (
              <div
                key={idx}
                className="px-6 py-4 flex items-center justify-between gap-4 animate-pulse"
              >
                <div className="flex items-center gap-3 flex-1 min-w-0">
                  <div className="w-9 h-9 rounded-lg bg-slate-100 shrink-0" />
                  <div className="space-y-1.5 flex-1 max-w-xs">
                    <div className="h-3.5 bg-slate-100 rounded w-2/3" />
                    <div className="h-3 bg-slate-100 rounded w-1/2" />
                  </div>
                </div>
                <div className="hidden md:block h-3.5 bg-slate-100 rounded w-24" />
                <div className="hidden md:block h-3.5 bg-slate-100 rounded w-20" />
                <div className="h-8 bg-slate-100 rounded-lg w-20" />
              </div>
            ))}
          </div>
        ) : filteredRiders.length === 0 ? (
          <div className="text-center py-16 px-6">
            <Bike size={40} className="mx-auto text-slate-300 mb-3" />
            <h2 className="text-base font-semibold text-slate-900">No matching riders found</h2>
            <p className="text-sm text-slate-500 mt-1 max-w-md mx-auto">
              {searchTerm || filterStatus !== 'ALL'
                ? 'Try clearing your search or switching the status tab.'
                : 'Add a courier or approve pending rider applications to populate your fleet.'}
            </p>
            {(searchTerm || filterStatus !== 'ALL') && (
              <button
                type="button"
                onClick={() => {
                  setSearchTerm('');
                  setFilterStatus('ALL');
                }}
                className="mt-4 px-4 py-2 rounded-xl bg-slate-900 text-white text-xs font-semibold hover:bg-indigo-600 transition-colors cursor-pointer"
              >
                Reset filters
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
                      Rider
                    </th>
                    <th className="px-4 py-3.5 font-semibold text-[11px] uppercase tracking-wider text-slate-500">
                      Zone
                    </th>
                    <th className="px-4 py-3.5 font-semibold text-[11px] uppercase tracking-wider text-slate-500">
                      MoMo Account
                    </th>
                    <th className="px-4 py-3.5 text-right font-semibold text-[11px] uppercase tracking-wider text-slate-500">
                      Split
                    </th>
                    <th className="px-4 py-3.5 text-right font-semibold text-[11px] uppercase tracking-wider text-slate-500">
                      Wallet Due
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
                  {filteredRiders.map((rider) => {
                    const isSelected = inspectedRiderId === rider.id;
                    const walletDue = Math.round(Number(rider.wallet_balance) || 0);

                    return (
                      <tr
                        key={rider.id}
                        onClick={() => setInspectedRiderId(rider.id)}
                        tabIndex={0}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            setInspectedRiderId(rider.id);
                          }
                        }}
                        className={`transition-colors cursor-pointer focus-visible:outline-none focus-visible:bg-indigo-50/70 ${
                          isSelected ? 'bg-indigo-50/60' : 'hover:bg-slate-50/90'
                        }`}
                      >
                        <td className="px-6 py-3.5">
                          <div className="flex items-center gap-3 min-w-0">
                            <div className="w-9 h-9 rounded-lg bg-indigo-50 text-indigo-700 border border-indigo-200 flex items-center justify-center shrink-0">
                              {rider.vehicle_type === 'CAR' ? (
                                <Car size={16} />
                              ) : (
                                <Bike size={16} />
                              )}
                            </div>
                            <div className="min-w-0">
                              <div className="font-semibold text-slate-900 truncate max-w-[200px]">
                                {rider.name}
                              </div>
                              <div className="text-xs text-slate-500 truncate max-w-[200px] tabular-nums">
                                {rider.phone || 'No phone'}
                                {rider.email ? ` · ${rider.email}` : ''}
                              </div>
                            </div>
                          </div>
                        </td>

                        <td className="px-4 py-3.5">
                          <span className="text-xs font-medium text-slate-700 line-clamp-1 max-w-[160px]">
                            {rider.zone}
                          </span>
                        </td>

                        <td className="px-4 py-3.5 whitespace-nowrap">
                          {rider.momo_number ? (
                            <div>
                              <div className="text-sm font-medium text-slate-900 tabular-nums">
                                {rider.momo_number}
                              </div>
                              <div className="text-xs text-slate-500">
                                {rider.momo_provider || 'MoMo'}
                              </div>
                            </div>
                          ) : (
                            <span className="text-xs font-medium text-amber-700 inline-flex items-center gap-1">
                              <AlertTriangle size={12} /> Not set
                            </span>
                          )}
                        </td>

                        <td className="px-4 py-3.5 text-right whitespace-nowrap font-semibold text-indigo-700 tabular-nums">
                          {rider.commission_rate}%
                        </td>

                        <td className="px-4 py-3.5 text-right whitespace-nowrap font-semibold tabular-nums">
                          <span className={walletDue > 0 ? 'text-emerald-700' : 'text-slate-600'}>
                            {walletDue.toLocaleString()} XAF
                          </span>
                        </td>

                        <td className="px-4 py-3.5 whitespace-nowrap">
                          <div className="text-xs font-semibold">
                            <span
                              className={
                                rider.account_status === 'ACTIVE'
                                  ? 'text-emerald-700'
                                  : rider.account_status === 'PENDING'
                                    ? 'text-amber-700'
                                    : 'text-rose-700'
                              }
                            >
                              {rider.account_status === 'ACTIVE'
                                ? 'Active'
                                : rider.account_status === 'PENDING'
                                  ? 'Pending'
                                  : 'Suspended'}
                            </span>
                            {rider.is_busy && (
                              <>
                                <span className="text-slate-300 mx-1.5" aria-hidden="true">
                                  ·
                                </span>
                                <span className="text-rose-700">Busy</span>
                              </>
                            )}
                          </div>
                        </td>

                        <td className="px-6 py-3.5 text-right whitespace-nowrap">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setInspectedRiderId(rider.id);
                            }}
                            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-800 hover:border-indigo-500 hover:text-indigo-600 transition-colors cursor-pointer"
                          >
                            Manage <ChevronRight size={14} />
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Mobile List */}
            <div className="md:hidden divide-y divide-slate-100">
              {filteredRiders.map((rider) => {
                const walletDue = Math.round(Number(rider.wallet_balance) || 0);
                return (
                  <button
                    key={rider.id}
                    type="button"
                    onClick={() => setInspectedRiderId(rider.id)}
                    className="w-full text-left px-4 py-4 flex items-center justify-between gap-3 hover:bg-slate-50 active:bg-slate-100 transition-colors cursor-pointer min-h-[68px]"
                  >
                    <div className="flex items-center gap-3 min-w-0 flex-1">
                      <div className="w-10 h-10 rounded-xl bg-indigo-50 text-indigo-700 border border-indigo-200 flex items-center justify-center shrink-0">
                        {rider.vehicle_type === 'CAR' ? <Car size={17} /> : <Bike size={17} />}
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="font-semibold text-sm text-slate-900 truncate">
                          {rider.name}
                        </p>
                        <p className="text-xs text-slate-500 mt-0.5 truncate tabular-nums">
                          <span>{rider.account_status}</span>
                          <span aria-hidden="true"> · </span>
                          <span>{rider.zone}</span>
                          <span aria-hidden="true"> · </span>
                          <span>{walletDue.toLocaleString()} XAF</span>
                        </p>
                      </div>
                    </div>
                    <ChevronRight size={18} className="text-slate-400 shrink-0" />
                  </button>
                );
              })}
            </div>
          </>
        )}
      </div>

      {/* Rider Detail Drawer */}
      {inspectedRider && (
        <RiderDetailDrawer
          rider={inspectedRider}
          processingBatch={processingBatch}
          onClose={() => setInspectedRiderId(null)}
          onOpenContract={openContractModal}
          onPayout={handlePayout}
          onSuspend={handleSuspend}
          onEmergencyReset={handleEmergencyReset}
          onRequestDelete={(r) => setDeleteTargetRider(r)}
          onPrev={() => {
            if (inspectedIndex > 0) setInspectedRiderId(filteredRiders[inspectedIndex - 1].id);
          }}
          onNext={() => {
            if (inspectedIndex < filteredRiders.length - 1) {
              setInspectedRiderId(filteredRiders[inspectedIndex + 1].id);
            }
          }}
          hasPrev={inspectedIndex > 0}
          hasNext={inspectedIndex >= 0 && inspectedIndex < filteredRiders.length - 1}
          positionLabel={
            inspectedIndex >= 0 ? `${inspectedIndex + 1} of ${filteredRiders.length}` : ''
          }
        />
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
            setRiders((prev) =>
              prev.map((r) =>
                r.id === selectedRider.id
                  ? {
                      ...r,
                      commission_rate,
                      zone: zone || r.zone,
                      current_zone: zone || r.current_zone,
                      account_status: 'ACTIVE',
                    }
                  : r
              )
            );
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
              setRiders((prev) => [newRider, ...prev]);
            }
            setIsAddRiderOpen(false);
            await fetchRiders(false);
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
            await fetchRiders(false);
          }}
        />
      )}

      {/* BATCH PAYOUT CONFIRMATION MODAL */}
      {confirmBatchOpen && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm">
          <div className="bg-white w-full max-w-md rounded-2xl overflow-hidden shadow-2xl border border-slate-200">
            <div className="p-6 bg-slate-900 text-white flex justify-between items-center">
              <div>
                <h3 className="text-base font-bold">Confirm Fleet Batch Payroll</h3>
                <p className="text-xs text-slate-300 mt-0.5">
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
              <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-2">
                <div className="flex justify-between">
                  <span className="text-slate-500 font-semibold">
                    Riders with MoMo &amp; Balance
                  </span>
                  <span className="font-bold text-slate-900 tabular-nums">
                    {riders.filter((r) => (Number(r.wallet_balance) || 0) > 0 && r.momo_number).length}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500 font-semibold">Total Payable</span>
                  <span className="font-bold text-emerald-700 text-sm tabular-nums">
                    {Math.round(
                      riders
                        .filter((r) => (Number(r.wallet_balance) || 0) > 0 && r.momo_number)
                        .reduce((s, r) => s + (Number(r.wallet_balance) || 0), 0)
                    ).toLocaleString()}{' '}
                    XAF
                  </span>
                </div>
                {riders.some((r) => (Number(r.wallet_balance) || 0) > 0 && !r.momo_number) && (
                  <div className="flex justify-between text-amber-700">
                    <span className="font-semibold">Skipped (No MoMo)</span>
                    <span className="font-bold tabular-nums">
                      {riders.filter((r) => (Number(r.wallet_balance) || 0) > 0 && !r.momo_number).length}{' '}
                      riders
                    </span>
                  </div>
                )}
              </div>

              <div className="grid grid-cols-2 gap-3">
                <button
                  type="button"
                  disabled={processingBatch}
                  onClick={() => setConfirmBatchOpen(false)}
                  className="py-2.5 rounded-xl bg-slate-100 text-slate-700 text-xs font-semibold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={
                    processingBatch ||
                    riders.filter((r) => (Number(r.wallet_balance) || 0) > 0 && r.momo_number)
                      .length === 0
                  }
                  onClick={executeBatchPayout}
                  className="py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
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
          <div className="bg-white w-full max-w-sm rounded-2xl p-6 shadow-2xl border border-slate-200 space-y-5">
            <div>
              <h3 className="text-base font-bold text-slate-900">Remove Rider?</h3>
              <p className="text-xs text-slate-500 mt-1">
                Delete <span className="font-semibold text-slate-800">{deleteTargetRider.name}</span>{' '}
                from the fleet roster? This cannot be undone.
              </p>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => setDeleteTargetRider(null)}
                className="py-2.5 rounded-xl bg-slate-100 text-slate-700 text-xs font-semibold cursor-pointer"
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
                className="py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold cursor-pointer"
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
      zone:
        matchedInitialZone?.name ||
        (rider?.zone && rider.zone !== 'Unassigned' ? rider.zone : availableZones[0]?.name || ''),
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
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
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
        toast.success(
          `Rider ${rider.name} activated in ${values.zone} at ${values.commission_rate}%.`,
          'Rider Activated'
        );
        onSuccess({ commission_rate: values.commission_rate, zone: values.zone });
        return;
      }

      const commRes = await fetch(`${API_URL}/admin/riders/${rider.id}/commission`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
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
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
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
            zErr.message ||
              'Commission saved, but the backend /admin/riders/:id/zone route is missing to save the zone change.',
            'Zone Endpoint Needed'
          );
        }
      }

      toast.success(
        `Terms for ${rider.name} saved (${values.commission_rate}%, ${savedZone}).`,
        'Contract Updated'
      );
      onSuccess({ commission_rate: values.commission_rate, zone: savedZone });
    } catch (error) {
      toast.error(error.message || `Failed to save contract for ${rider.name}.`, 'Update Failed');
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center z-[100] p-4">
      <div className="bg-white rounded-2xl p-6 sm:p-8 w-full max-w-md shadow-2xl relative border border-slate-200">
        <div className="text-center mb-6">
          <div className="w-12 h-12 bg-indigo-50 text-indigo-600 rounded-xl flex items-center justify-center mx-auto mb-3 border border-indigo-200">
            <Bike size={24} />
          </div>
          <h3 className="text-lg font-bold text-slate-900">
            {modalType === 'APPROVE' ? 'Activate Courier Account' : 'Update Contract & Zone'}
          </h3>
          <p className="text-slate-500 text-xs mt-1">{rider.name}</p>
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
                className={`w-full pl-6 pr-12 py-3.5 border rounded-xl font-bold text-2xl text-slate-900 text-center tabular-nums outline-none ${
                  errors.commission_rate
                    ? 'border-rose-400 bg-rose-50/20'
                    : 'border-slate-200 focus:border-indigo-600'
                }`}
                {...register('commission_rate')}
              />
              <span className="absolute right-5 top-1/2 -translate-y-1/2 font-bold text-slate-400 text-lg">
                %
              </span>
            </div>
            <FormError message={errors.commission_rate?.message} />
          </div>

          <div>
            <FormLabel required htmlFor="contract_zone">
              Operating Zone
            </FormLabel>
            <select
              id="contract_zone"
              className="w-full px-4 py-2.5 rounded-xl border border-slate-200 text-sm font-medium text-slate-900 outline-none focus:border-indigo-600"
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
              className="py-2.5 bg-slate-100 text-slate-700 font-semibold text-xs rounded-xl hover:bg-slate-200 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="py-2.5 bg-indigo-600 text-white font-semibold text-xs rounded-xl hover:bg-indigo-700 cursor-pointer flex items-center justify-center gap-2"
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
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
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
    <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center z-[100] p-4">
      <div className="bg-white rounded-2xl p-6 sm:p-8 w-full max-w-lg shadow-2xl relative max-h-[90vh] overflow-y-auto border border-slate-200">
        <div className="flex justify-between items-center mb-6">
          <div>
            <h3 className="text-lg font-bold text-slate-900">Onboard New Courier</h3>
            <p className="text-xs text-slate-500 mt-0.5">Register driver or delivery rider</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-lg bg-slate-100 text-slate-500 hover:text-slate-900 flex items-center justify-center cursor-pointer"
          >
            <X size={16} />
          </button>
        </div>

        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
          <div>
            <FormLabel required htmlFor="name">
              Full Legal Name
            </FormLabel>
            <input
              id="name"
              type="text"
              placeholder="e.g. Jean-Pierre Ndi"
              className={`w-full px-4 py-2.5 rounded-xl border text-sm font-medium text-slate-900 outline-none ${
                errors.name
                  ? 'border-rose-400 bg-rose-50/20'
                  : 'border-slate-200 focus:border-indigo-600'
              }`}
              {...register('name')}
            />
            <FormError message={errors.name?.message} />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <FormLabel required htmlFor="email">
                Login Email
              </FormLabel>
              <input
                id="email"
                type="email"
                placeholder="rider@zamdey.com"
                className={`w-full px-4 py-2.5 rounded-xl border text-sm font-medium text-slate-900 outline-none ${
                  errors.email
                    ? 'border-rose-400 bg-rose-50/20'
                    : 'border-slate-200 focus:border-indigo-600'
                }`}
                {...register('email')}
              />
              <FormError message={errors.email?.message} />
            </div>

            <div>
              <FormLabel required htmlFor="password">
                Temporary Password
              </FormLabel>
              <input
                id="password"
                type="password"
                placeholder="Min 6 chars"
                className={`w-full px-4 py-2.5 rounded-xl border text-sm font-medium text-slate-900 outline-none ${
                  errors.password
                    ? 'border-rose-400 bg-rose-50/20'
                    : 'border-slate-200 focus:border-indigo-600'
                }`}
                {...register('password')}
              />
              <FormError message={errors.password?.message} />
            </div>
          </div>

          <div>
            <FormLabel required htmlFor="phone">
              Phone Number
            </FormLabel>
            <input
              id="phone"
              type="tel"
              placeholder="e.g. 670 123 456"
              className={`w-full px-4 py-2.5 rounded-xl border text-sm font-medium text-slate-900 outline-none ${
                errors.phone
                  ? 'border-rose-400 bg-rose-50/20'
                  : 'border-slate-200 focus:border-indigo-600'
              }`}
              {...register('phone')}
            />
            <FormError message={errors.phone?.message} />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <FormLabel required htmlFor="vehicle_type">
                Vehicle Type
              </FormLabel>
              <select
                id="vehicle_type"
                className="w-full px-4 py-2.5 rounded-xl border border-slate-200 text-sm font-medium text-slate-900 outline-none focus:border-indigo-600"
                {...register('vehicle_type')}
              >
                <option value="BIKE">Motorcycle (Bike)</option>
                <option value="CAR">Car / Van</option>
              </select>
              <FormError message={errors.vehicle_type?.message} />
            </div>

            <div>
              <FormLabel required htmlFor="zone">
                Operating Hub
              </FormLabel>
              <select
                id="zone"
                className="w-full px-4 py-2.5 rounded-xl border border-slate-200 text-sm font-medium text-slate-900 outline-none focus:border-indigo-600"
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
              className={`w-full px-4 py-2.5 rounded-xl border text-sm font-medium text-slate-900 outline-none tabular-nums ${
                errors.commission_rate
                  ? 'border-rose-400 bg-rose-50/20'
                  : 'border-slate-200 focus:border-indigo-600'
              }`}
              {...register('commission_rate')}
            />
            <FormError message={errors.commission_rate?.message} />
          </div>

          <div className="pt-3">
            <button
              type="submit"
              disabled={isSubmitting}
              className="w-full py-3 bg-indigo-600 text-white font-semibold text-xs rounded-xl hover:bg-indigo-700 cursor-pointer flex items-center justify-center gap-2"
            >
              {isSubmitting ? <Loader2 size={16} className="animate-spin" /> : 'Register Courier'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}