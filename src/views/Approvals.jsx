import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  Shield,
  CheckCircle2,
  FileText,
  User,
  MapPin,
  Phone,
  ChefHat,
  Bike,
  Wallet,
  Maximize2,
  X,
  Search,
  RefreshCw,
  ChevronRight,
  ChevronLeft,
  Loader2,
  AlertCircle,
  Mail,
  Calendar,
  ExternalLink,
} from 'lucide-react';
import { useToast } from '../context/ToastContext';
import { API_URL, BASE_URL, DEFAULT_ZONES, fetchSafeZones, notifySessionExpired, getFriendlyErrorMessage } from '../config';

const getFileUrl = (path) => {
  if (!path) return null;
  if (path.startsWith('http') || path.startsWith('data:')) return path;
  const cleanPath = path.replace(/\\/g, '/').replace(/^\/+/, '');
  return `${BASE_URL}/${cleanPath}`;
};

const isPdfUrl = (url) => Boolean(url && url.toLowerCase().split('?')[0].endsWith('.pdf'));

const formatAppliedDate = (value) => {
  if (!value) return 'Pending review';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return 'Pending review';
  return date.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
};

const getRequiredDocs = (app, type) => {
  const docs = [
    { key: 'id_front', label: 'ID Card Front', url: app?.id_card_front_url },
    { key: 'id_back', label: 'ID Card Back', url: app?.id_card_back_url },
  ];
  if (type === 'RIDER') {
    docs.push({ key: 'license', label: 'Driver License', url: app?.license_url });
  }
  return docs;
};

const ImageLightbox = ({ url, label, onClose }) => {
  if (!url) return null;

  return (
    <div
      className="fixed inset-0 z-[120] flex items-center justify-center p-4 bg-slate-950/90 backdrop-blur-sm"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={label || 'Document preview'}
    >
      <div className="absolute top-5 right-5 flex items-center gap-2">
        <a
          href={url}
          target="_blank"
          rel="noreferrer"
          onClick={(e) => e.stopPropagation()}
          className="px-3.5 py-2 rounded-lg bg-slate-800 text-slate-100 hover:bg-slate-700 text-xs font-medium flex items-center gap-1.5 transition-colors whitespace-nowrap"
        >
          <ExternalLink size={14} /> Open Original
        </a>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close document preview"
          className="p-2 bg-slate-800 text-white hover:bg-slate-700 rounded-lg transition-colors cursor-pointer"
        >
          <X size={20} />
        </button>
      </div>

      {isPdfUrl(url) ? (
        <div
          className="bg-white p-8 rounded-2xl flex flex-col items-center max-w-sm text-center border border-slate-200"
          onClick={(e) => e.stopPropagation()}
        >
          <FileText size={48} className="text-rose-600 mb-3" />
          <h3 className="text-base font-semibold text-slate-900">PDF Verification Document</h3>
          <p className="text-xs text-slate-500 mt-1.5 mb-5">
            Open this document in a new browser tab to inspect all pages clearly.
          </p>
          <a
            href={url}
            target="_blank"
            rel="noreferrer"
            className="px-5 py-2.5 bg-slate-900 hover:bg-indigo-600 text-white text-xs font-semibold rounded-xl w-full transition-colors"
          >
            Open PDF Document
          </a>
        </div>
      ) : (
        <div className="max-w-4xl max-h-[88vh] flex flex-col items-center gap-3" onClick={(e) => e.stopPropagation()}>
          <img
            src={url}
            alt={label || 'Document Verification'}
            referrerPolicy="no-referrer"
            className="max-w-full max-h-[82vh] object-contain rounded-xl border border-white/15 bg-slate-900"
          />
          {label && (
            <p className="text-xs font-medium text-slate-300">{label}</p>
          )}
        </div>
      )}
    </div>
  );
};

const DocumentPreviewTile = ({ label, url, onOpen }) => {
  const [imgFailed, setImgFailed] = useState(false);
  const fullUrl = getFileUrl(url);

  if (!fullUrl) {
    return (
      <div className="h-28 rounded-xl border border-dashed border-slate-200 bg-slate-50 flex flex-col items-center justify-center p-3 text-center">
        <AlertCircle size={16} className="text-slate-300 mb-1.5" />
        <span className="text-xs font-medium text-slate-400">Missing</span>
        <span className="text-[11px] text-slate-400 truncate max-w-full">{label}</span>
      </div>
    );
  }

  return (
    <button
      type="button"
      onClick={() => onOpen(fullUrl, label)}
      className="group relative h-28 rounded-xl border border-slate-200 bg-slate-100 overflow-hidden text-left hover:border-indigo-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 transition-colors cursor-pointer"
    >
      {isPdfUrl(fullUrl) || imgFailed ? (
        <div className="w-full h-full flex flex-col items-center justify-center bg-slate-50 text-slate-600 p-2">
          <FileText size={22} className={isPdfUrl(fullUrl) ? 'text-rose-600 mb-1' : 'text-slate-400 mb-1'} />
          <span className="text-[11px] font-semibold">
            {isPdfUrl(fullUrl) ? 'PDF Document' : 'Preview Unavailable'}
          </span>
        </div>
      ) : (
        <img
          src={fullUrl}
          alt={label}
          referrerPolicy="no-referrer"
          onError={() => setImgFailed(true)}
          className="w-full h-full object-cover"
        />
      )}
      <div className="absolute inset-0 bg-slate-950/50 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
        <span className="px-2.5 py-1 rounded-md bg-white/95 text-slate-900 text-[11px] font-semibold flex items-center gap-1">
          <Maximize2 size={12} /> View
        </span>
      </div>
      <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-slate-950/85 via-slate-950/45 to-transparent px-2.5 py-1.5">
        <span className="text-[11px] font-medium text-white block truncate">{label}</span>
      </div>
    </button>
  );
};

const ApplicationDetailDrawer = ({
  item,
  zones,
  processingId,
  onClose,
  onApprove,
  onReject,
  onOpenLightbox,
  onPrev,
  onNext,
  hasPrev,
  hasNext,
  positionLabel,
}) => {
  const app = item?.app;
  const type = item?.type;

  const initialZoneMatch = useMemo(() => {
    if (!app) return null;
    return (zones || []).find(
      (z) =>
        String(z.id) === String(app.zone_id || app.current_zone || app.zone || '') ||
        String(z.name || '').trim().toLowerCase() ===
          String(app.current_zone || app.zone || '').trim().toLowerCase()
    );
  }, [app, zones]);

  const [rate, setRate] = useState(type === 'RIDER' ? 20 : 15);
  const [selectedZone, setSelectedZone] = useState(initialZoneMatch?.id || app?.zone_id || '');
  const [confirmReject, setConfirmReject] = useState(false);

  useEffect(() => {
    if (!app) return;
    setRate(type === 'RIDER' ? 20 : 15);
    setSelectedZone(initialZoneMatch?.id || app.zone_id || '');
    setConfirmReject(false);
  }, [app, type, initialZoneMatch]);

  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  if (!app) return null;

  const isProcessing = processingId === app.id;
  const docs = getRequiredDocs(app, type);
  const uploadedDocsCount = docs.filter((d) => Boolean(d.url)).length;
  const zoneRequiredAndMissing = zones.length > 0 && !selectedZone;

  return (
    <div className="fixed inset-0 z-[90] flex justify-end bg-slate-950/40 backdrop-blur-[1px]" onClick={onClose}>
      <aside
        role="dialog"
        aria-modal="true"
        aria-label={`Review ${app.name || 'partner'} application`}
        className="w-full max-w-xl bg-white h-full border-l border-slate-200 flex flex-col shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Drawer Bar */}
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div
              className={`w-10 h-10 rounded-xl flex items-center justify-center font-bold text-sm shrink-0 ${
                type === 'RESTAURANT'
                  ? 'bg-amber-50 text-amber-700 border border-amber-200'
                  : 'bg-indigo-50 text-indigo-700 border border-indigo-200'
              }`}
            >
              {(app.name || 'P').charAt(0).toUpperCase()}
            </div>
            <div className="min-w-0">
              <h2 className="text-base font-bold text-slate-900 truncate leading-tight">
                {app.name || 'Unnamed Applicant'}
              </h2>
              <p className="text-xs text-slate-500 mt-0.5 truncate">
                {type === 'RESTAURANT' ? 'Vendor Application' : 'Rider Application'}
                <span aria-hidden="true"> · </span>
                <span>Pending Review</span>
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
              aria-label="Previous application"
              className="p-2 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 disabled:opacity-35 disabled:cursor-not-allowed transition-colors cursor-pointer"
            >
              <ChevronLeft size={16} />
            </button>
            <button
              type="button"
              onClick={onNext}
              disabled={!hasNext}
              aria-label="Next application"
              className="p-2 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 disabled:opacity-35 disabled:cursor-not-allowed transition-colors cursor-pointer"
            >
              <ChevronRight size={16} />
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close application details"
              className="p-2 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100 transition-colors cursor-pointer ml-1"
            >
              <X size={18} />
            </button>
          </div>
        </div>

        {/* Scrollable Detail Content */}
        <div className="flex-1 overflow-y-auto divide-y divide-slate-100">
          {/* Contact & Business Details */}
          <section className="px-6 py-5 space-y-4">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              Applicant Details
            </h3>
            <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-4 text-sm">
              <div>
                <dt className="text-xs text-slate-500 flex items-center gap-1.5">
                  <User size={13} className="text-slate-400" />
                  {type === 'RESTAURANT' ? 'Owner / Manager' : 'Full Name'}
                </dt>
                <dd className="font-semibold text-slate-900 mt-1 break-words">
                  {app.owner || app.name || 'Not provided'}
                </dd>
              </div>

              <div>
                <dt className="text-xs text-slate-500 flex items-center gap-1.5">
                  <Phone size={13} className="text-slate-400" />
                  Phone Number
                </dt>
                <dd className="font-semibold text-slate-900 mt-1 tabular-nums">
                  {app.phone || 'Not provided'}
                </dd>
              </div>

              {app.email && (
                <div>
                  <dt className="text-xs text-slate-500 flex items-center gap-1.5">
                    <Mail size={13} className="text-slate-400" />
                    Email Address
                  </dt>
                  <dd className="font-medium text-slate-800 mt-1 break-all">
                    {app.email}
                  </dd>
                </div>
              )}

              <div>
                <dt className="text-xs text-slate-500 flex items-center gap-1.5">
                  <Calendar size={13} className="text-slate-400" />
                  Submitted
                </dt>
                <dd className="font-medium text-slate-800 mt-1 tabular-nums">
                  {formatAppliedDate(app.created_at)}
                </dd>
              </div>

              {type === 'RESTAURANT' && (
                <div className="sm:col-span-2">
                  <dt className="text-xs text-slate-500 flex items-center gap-1.5">
                    <MapPin size={13} className="text-slate-400" />
                    Storefront Address
                  </dt>
                  <dd className="font-medium text-slate-800 mt-1">
                    {app.address || 'No street address provided'}
                  </dd>
                </div>
              )}

              {type === 'RIDER' && (app.vehicle_type || app.plate_number) && (
                <div className="sm:col-span-2">
                  <dt className="text-xs text-slate-500 flex items-center gap-1.5">
                    <Bike size={13} className="text-slate-400" />
                    Vehicle Information
                  </dt>
                  <dd className="font-medium text-slate-800 mt-1">
                    {[app.vehicle_type, app.plate_number].filter(Boolean).join(' · ')}
                  </dd>
                </div>
              )}
            </dl>
          </section>

          {/* Payout / MoMo Section */}
          <section className="px-6 py-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
                <Wallet size={13} className="text-slate-400" />
                Payout Account
              </h3>
              <span className="text-xs font-semibold text-emerald-700">
                {app.momo_provider || 'Provider Unspecified'}
              </span>
            </div>
            <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-3 text-sm bg-slate-50 border border-slate-200/80 rounded-xl p-4">
              <div>
                <dt className="text-xs text-slate-500">MoMo Number</dt>
                <dd className="font-bold text-slate-900 mt-0.5 tabular-nums">
                  {app.momo_number || 'No number provided'}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500">Registered Name</dt>
                <dd className="font-semibold text-slate-900 mt-0.5 truncate">
                  {app.momo_account_name || 'N/A'}
                </dd>
              </div>
            </dl>
          </section>

          {/* Verification Documents */}
          <section className="px-6 py-5 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                Verification Documents
              </h3>
              <span
                className={`text-xs font-medium tabular-nums ${
                  uploadedDocsCount === docs.length ? 'text-emerald-700' : 'text-amber-700'
                }`}
              >
                {uploadedDocsCount} of {docs.length} uploaded
              </span>
            </div>
            <div className={`grid gap-3 ${docs.length === 3 ? 'grid-cols-3' : 'grid-cols-2'}`}>
              {docs.map((doc) => (
                <DocumentPreviewTile
                  key={doc.key}
                  label={doc.label}
                  url={doc.url}
                  onOpen={onOpenLightbox}
                />
              ))}
            </div>
          </section>
        </div>

        {/* Sticky Decision Footer */}
        <div className="px-6 py-4 border-t border-slate-200 bg-slate-50/90 space-y-3.5 shrink-0">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label
                htmlFor="approval-split-rate"
                className="text-xs font-medium text-slate-600 block mb-1"
              >
                Commission (%)
              </label>
              <input
                id="approval-split-rate"
                type="number"
                min="0"
                max="100"
                value={rate}
                onChange={(e) => setRate(e.target.value)}
                className="w-full bg-white border border-slate-300 rounded-xl px-3 py-2 text-sm font-semibold text-slate-900 tabular-nums outline-none focus:border-indigo-600 focus:ring-2 focus:ring-indigo-600/15 min-h-[42px]"
              />
            </div>

            <div className="sm:col-span-2">
              <label
                htmlFor="approval-zone-select"
                className="text-xs font-medium text-slate-600 block mb-1"
              >
                {type === 'RIDER' ? 'Assigned Rider Zone' : 'Assigned Operating Zone'}
              </label>
              <select
                id="approval-zone-select"
                value={selectedZone}
                onChange={(e) => setSelectedZone(e.target.value)}
                className="w-full bg-white border border-slate-300 rounded-xl px-3 py-2 text-sm font-medium text-slate-900 outline-none focus:border-indigo-600 focus:ring-2 focus:ring-indigo-600/15 min-h-[42px]"
              >
                <option value="" disabled>
                  Select an operating zone
                </option>
                {zones.map((z) => (
                  <option key={z.id} value={z.id}>
                    {z.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {confirmReject ? (
            <div className="flex items-center justify-between gap-3 bg-rose-50 border border-rose-200 rounded-xl px-3.5 py-2.5">
              <span className="text-xs font-medium text-rose-800">
                Reject and mark this application inactive?
              </span>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => setConfirmReject(false)}
                  disabled={isProcessing}
                  className="px-3 py-1.5 rounded-lg text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() => onReject(app.id, type)}
                  disabled={isProcessing}
                  className="px-3.5 py-1.5 rounded-lg text-xs font-semibold text-white bg-rose-600 hover:bg-rose-700 flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  {isProcessing && <Loader2 size={13} className="animate-spin" />}
                  Confirm Reject
                </button>
              </div>
            </div>
          ) : (
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => setConfirmReject(true)}
                disabled={isProcessing}
                className="px-4 py-2.5 rounded-xl bg-white border border-rose-200 text-rose-600 hover:bg-rose-50 text-xs font-semibold transition-colors min-h-[44px] whitespace-nowrap cursor-pointer disabled:opacity-50"
              >
                Reject
              </button>
              <button
                type="button"
                onClick={() => onApprove(app.id, type, rate, selectedZone)}
                disabled={isProcessing || zoneRequiredAndMissing}
                className="flex-1 px-4 py-2.5 rounded-xl bg-slate-900 text-white hover:bg-indigo-600 text-xs font-semibold transition-colors flex items-center justify-center gap-2 min-h-[44px] whitespace-nowrap cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {isProcessing ? (
                  <Loader2 size={15} className="animate-spin" />
                ) : (
                  <CheckCircle2 size={15} />
                )}
                Approve Partner
              </button>
            </div>
          )}
        </div>
      </aside>
    </div>
  );
};

export default function Approvals() {
  const toast = useToast();
  const [data, setData] = useState({ restaurants: [], riders: [] });
  const [zones, setZones] = useState(DEFAULT_ZONES);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [activeTab, setActiveTab] = useState('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [processingId, setProcessingId] = useState(null);
  const [selectedKey, setSelectedKey] = useState(null);
  const [lightbox, setLightbox] = useState(null);

  const fetchData = useCallback(
    async (isManualRefresh = false) => {
      if (isManualRefresh) setRefreshing(true);
      try {
        const token = localStorage.getItem('token');
        const [resApps, safeZones] = await Promise.all([
          fetch(`${API_URL}/admin/approvals/pending`, {
            headers: { Authorization: `Bearer ${token}` },
          }).catch(() => null),
          fetchSafeZones().catch(() => DEFAULT_ZONES),
        ]);

        if (resApps?.status === 401) {
          notifySessionExpired();
          return;
        }
        if (resApps && resApps.ok) {
          const json = await resApps.json();
          setData({
            restaurants: Array.isArray(json?.restaurants) ? json.restaurants : [],
            riders: Array.isArray(json?.riders) ? json.riders : [],
          });
        } else {
          const errBody = resApps ? await resApps.json().catch(() => ({})) : {};
          const msg = getFriendlyErrorMessage(
            errBody?.message || errBody?.error,
            'Could not load pending partner applications.',
            resApps?.status
          );
          toast.error(resApps ? `HTTP ${resApps.status}: ${msg}` : msg, 'Sync Failed');
        }
        if (safeZones && safeZones.length > 0) setZones(safeZones);
      } catch {
        toast.error('Network error loading partner applications.', 'Connection Error');
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [toast]
  );

  useEffect(() => {
    fetchData(false);
  }, [fetchData]);

  const combinedRows = useMemo(() => {
    const vendorRows = (data.restaurants || []).map((app) => ({
      key: `RESTAURANT:${app.id}`,
      type: 'RESTAURANT',
      app,
    }));
    const riderRows = (data.riders || []).map((app) => ({
      key: `RIDER:${app.id}`,
      type: 'RIDER',
      app,
    }));

    if (activeTab === 'RESTAURANTS') return vendorRows;
    if (activeTab === 'RIDERS') return riderRows;
    return [...vendorRows, ...riderRows];
  }, [data.restaurants, data.riders, activeTab]);

  const filteredRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return combinedRows;
    return combinedRows.filter(({ app, type }) => {
      const hay = [
        app.name,
        app.owner,
        app.phone,
        app.email,
        app.address,
        app.momo_number,
        app.momo_provider,
        app.current_zone,
        app.zone,
        type === 'RESTAURANT' ? 'vendor restaurant' : 'rider driver',
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return hay.includes(q);
    });
  }, [combinedRows, searchQuery]);

  const selectedIndex = useMemo(
    () => filteredRows.findIndex((row) => row.key === selectedKey),
    [filteredRows, selectedKey]
  );
  const selectedItem = selectedIndex >= 0 ? filteredRows[selectedIndex] : null;

  const zoneNameById = useMemo(() => {
    const map = new Map();
    (zones || []).forEach((z) => {
      if (z?.id) map.set(String(z.id), z.name);
    });
    return map;
  }, [zones]);

  const resolveZoneLabel = (app) => {
    if (app.current_zone) return app.current_zone;
    if (app.zone) return app.zone;
    if (app.zone_id && zoneNameById.has(String(app.zone_id))) {
      return zoneNameById.get(String(app.zone_id));
    }
    return 'Unassigned';
  };

  const performAction = async (id, type, decision, rate = 0, zoneId = null) => {
    setProcessingId(id);
    const endpoint =
      decision === 'APPROVE' ? '/admin/approvals/approve' : '/admin/approvals/suspend';
    const matchedZone = zones.find(
      (z) => String(z.id) === String(zoneId) || String(z.name || '') === String(zoneId || '')
    );
    const body = {
      profile_id: id,
      type,
      commission_rate: rate,
      zone_id: matchedZone?.id || zoneId,
      current_zone: matchedZone?.name || undefined,
    };

    try {
      const token = localStorage.getItem('token');
      const res = await fetch(`${API_URL}${endpoint}`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(body),
      });

      const resData = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(resData.message || 'Server rejected approval decision.', 'Action Failed');
        return;
      }

      const currentIdx = filteredRows.findIndex(
        (r) => r.app.id === id && r.type === type
      );
      const nextRow =
        filteredRows[currentIdx + 1] || filteredRows[currentIdx - 1] || null;

      if (type === 'RESTAURANT') {
        setData((prev) => ({
          ...prev,
          restaurants: prev.restaurants.filter((r) => r.id !== id),
        }));
      } else {
        setData((prev) => ({
          ...prev,
          riders: prev.riders.filter((r) => r.id !== id),
        }));
      }

      setSelectedKey(nextRow ? nextRow.key : null);

      if (decision === 'APPROVE') {
        toast.success(
          `Partner application approved at ${rate}% commission. Credentials activated.`,
          'Partner Approved'
        );
      } else {
        toast.info(
          'Partner application rejected and marked inactive.',
          'Application Rejected'
        );
      }
    } catch {
      toast.error(
        'Network error processing partner decision. Please retry.',
        'Connection Error'
      );
    } finally {
      setProcessingId(null);
    }
  };

  const vendorCount = data.restaurants?.length || 0;
  const riderCount = data.riders?.length || 0;
  const totalCount = vendorCount + riderCount;

  return (
    <div className="max-w-7xl mx-auto space-y-6 pb-20 font-sans">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 border-b border-slate-200 pb-5">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 tracking-tight normal-case">
            Partner Applications
          </h1>
          <p className="text-sm text-slate-500 mt-1 tabular-nums">
            <span>{totalCount} pending</span>
            <span aria-hidden="true"> · </span>
            <span>{vendorCount} vendors</span>
            <span aria-hidden="true"> · </span>
            <span>{riderCount} riders</span>
          </p>
        </div>

        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
          {/* Segmented Filter */}
          <div
            role="tablist"
            aria-label="Filter applications by partner type"
            className="flex items-center p-1 bg-slate-100 rounded-xl border border-slate-200/70"
          >
            {[
              { id: 'ALL', label: `All (${totalCount})` },
              { id: 'RESTAURANTS', label: `Vendors (${vendorCount})`, icon: ChefHat },
              { id: 'RIDERS', label: `Riders (${riderCount})`, icon: Bike },
            ].map((tab) => {
              const Icon = tab.icon;
              const isActive = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={isActive}
                  onClick={() => setActiveTab(tab.id)}
                  className={`flex-1 sm:flex-initial px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 min-h-[38px] cursor-pointer tabular-nums ${
                    isActive
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {Icon && <Icon size={14} />}
                  {tab.label}
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={() => fetchData(true)}
            disabled={refreshing || loading}
            className="px-3.5 py-2 rounded-xl bg-white border border-slate-200 text-slate-700 hover:bg-slate-50 text-xs font-semibold flex items-center justify-center gap-2 min-h-[42px] whitespace-nowrap shrink-0 transition-colors cursor-pointer disabled:opacity-50"
          >
            <RefreshCw size={14} className={refreshing ? 'animate-spin' : ''} />
            Refresh
          </button>
        </div>
      </div>

      {/* Search Bar */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-md">
          <Search
            size={16}
            className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none"
          />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search applicant name, phone, MoMo, or zone..."
            className="w-full pl-10 pr-9 py-2.5 bg-white border border-slate-200 rounded-xl text-sm text-slate-900 placeholder:text-slate-400 outline-none focus:border-indigo-600 focus:ring-2 focus:ring-indigo-600/15 min-h-[42px]"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              aria-label="Clear search"
              className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
            >
              <X size={15} />
            </button>
          )}
        </div>
        <p className="text-xs text-slate-500">
          Select any row to inspect verification documents and approve or reject.
        </p>
      </div>

      {/* Table / List Surface */}
      <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
        {loading ? (
          <div className="divide-y divide-slate-100">
            {Array.from({ length: 6 }).map((_, idx) => (
              <div key={idx} className="px-6 py-4 flex items-center justify-between gap-4 animate-pulse">
                <div className="flex items-center gap-3 min-w-0 flex-1">
                  <div className="w-9 h-9 rounded-lg bg-slate-100 shrink-0" />
                  <div className="space-y-1.5 flex-1 max-w-xs">
                    <div className="h-3.5 bg-slate-100 rounded w-3/4" />
                    <div className="h-3 bg-slate-100 rounded w-1/2" />
                  </div>
                </div>
                <div className="hidden md:block h-3.5 bg-slate-100 rounded w-24" />
                <div className="hidden md:block h-3.5 bg-slate-100 rounded w-28" />
                <div className="h-8 bg-slate-100 rounded-lg w-20" />
              </div>
            ))}
          </div>
        ) : filteredRows.length === 0 ? (
          <div className="text-center py-16 px-6">
            <Shield size={40} className="mx-auto text-slate-300 mb-3" />
            <h2 className="text-base font-semibold text-slate-900">
              {searchQuery ? 'No matching applications' : 'All caught up'}
            </h2>
            <p className="text-sm text-slate-500 mt-1 max-w-md mx-auto">
              {searchQuery
                ? 'Try clearing or adjusting your search query to view pending applications.'
                : 'There are no pending vendor or rider onboarding applications right now.'}
            </p>
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="mt-4 px-4 py-2 rounded-xl bg-slate-900 text-white text-xs font-semibold hover:bg-indigo-600 transition-colors cursor-pointer"
              >
                Clear search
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
                      Applicant
                    </th>
                    <th className="px-4 py-3.5 font-semibold text-[11px] uppercase tracking-wider text-slate-500">
                      Type
                    </th>
                    <th className="px-4 py-3.5 font-semibold text-[11px] uppercase tracking-wider text-slate-500">
                      Contact
                    </th>
                    <th className="px-4 py-3.5 font-semibold text-[11px] uppercase tracking-wider text-slate-500">
                      Payout MoMo
                    </th>
                    <th className="px-4 py-3.5 font-semibold text-[11px] uppercase tracking-wider text-slate-500">
                      Zone
                    </th>
                    <th className="px-4 py-3.5 font-semibold text-[11px] uppercase tracking-wider text-slate-500">
                      Docs
                    </th>
                    <th className="px-6 py-3.5 text-right font-semibold text-[11px] uppercase tracking-wider text-slate-500">
                      Action
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {filteredRows.map(({ key, type, app }) => {
                    const isSelected = selectedKey === key;
                    const docs = getRequiredDocs(app, type);
                    const uploadedCount = docs.filter((d) => Boolean(d.url)).length;
                    const allDocsPresent = uploadedCount === docs.length;
                    const isVendor = type === 'RESTAURANT';

                    return (
                      <tr
                        key={key}
                        onClick={() => setSelectedKey(key)}
                        tabIndex={0}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            setSelectedKey(key);
                          }
                        }}
                        className={`transition-colors cursor-pointer focus-visible:outline-none focus-visible:bg-indigo-50/70 ${
                          isSelected ? 'bg-indigo-50/60' : 'hover:bg-slate-50/90'
                        }`}
                      >
                        <td className="px-6 py-3.5">
                          <div className="flex items-center gap-3 min-w-0">
                            <div
                              className={`w-9 h-9 rounded-lg flex items-center justify-center font-bold text-sm shrink-0 border ${
                                isVendor
                                  ? 'bg-amber-50 text-amber-700 border-amber-200'
                                  : 'bg-indigo-50 text-indigo-700 border-indigo-200'
                              }`}
                            >
                              {(app.name || 'P').charAt(0).toUpperCase()}
                            </div>
                            <div className="min-w-0">
                              <div className="font-semibold text-slate-900 truncate max-w-[220px]">
                                {app.name || 'Unnamed Applicant'}
                              </div>
                              <div className="text-xs text-slate-500 truncate max-w-[220px]">
                                {isVendor
                                  ? app.owner || app.address || 'Restaurant Partner'
                                  : formatAppliedDate(app.created_at)}
                              </div>
                            </div>
                          </div>
                        </td>

                        <td className="px-4 py-3.5 whitespace-nowrap">
                          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-700">
                            {isVendor ? (
                              <ChefHat size={14} className="text-amber-600" />
                            ) : (
                              <Bike size={14} className="text-indigo-600" />
                            )}
                            {isVendor ? 'Vendor' : 'Rider'}
                          </span>
                        </td>

                        <td className="px-4 py-3.5 whitespace-nowrap">
                          <div className="text-sm font-medium text-slate-900 tabular-nums">
                            {app.phone || 'No phone'}
                          </div>
                          {app.email && (
                            <div className="text-xs text-slate-500 truncate max-w-[170px]">
                              {app.email}
                            </div>
                          )}
                        </td>

                        <td className="px-4 py-3.5 whitespace-nowrap">
                          <div className="text-sm font-medium text-slate-900 tabular-nums">
                            {app.momo_number || 'Not provided'}
                          </div>
                          <div className="text-xs text-slate-500">
                            {app.momo_provider || 'Unspecified'}
                          </div>
                        </td>

                        <td className="px-4 py-3.5">
                          <span className="text-xs font-medium text-slate-700 line-clamp-1 max-w-[160px]">
                            {resolveZoneLabel(app)}
                          </span>
                        </td>

                        <td className="px-4 py-3.5 whitespace-nowrap">
                          <span
                            className={`text-xs font-semibold tabular-nums ${
                              allDocsPresent ? 'text-emerald-700' : 'text-amber-700'
                            }`}
                          >
                            {uploadedCount}/{docs.length} ready
                          </span>
                        </td>

                        <td className="px-6 py-3.5 text-right whitespace-nowrap">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setSelectedKey(key);
                            }}
                            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-800 hover:border-indigo-500 hover:text-indigo-600 transition-colors cursor-pointer"
                          >
                            Review <ChevronRight size={14} />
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
              {filteredRows.map(({ key, type, app }) => {
                const isVendor = type === 'RESTAURANT';
                const docs = getRequiredDocs(app, type);
                const uploadedCount = docs.filter((d) => Boolean(d.url)).length;

                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setSelectedKey(key)}
                    className="w-full text-left px-4 py-4 flex items-center justify-between gap-3 hover:bg-slate-50 active:bg-slate-100 transition-colors cursor-pointer min-h-[68px]"
                  >
                    <div className="flex items-center gap-3 min-w-0 flex-1">
                      <div
                        className={`w-10 h-10 rounded-xl flex items-center justify-center font-bold text-sm shrink-0 border ${
                          isVendor
                            ? 'bg-amber-50 text-amber-700 border-amber-200'
                            : 'bg-indigo-50 text-indigo-700 border-indigo-200'
                        }`}
                      >
                        {(app.name || 'P').charAt(0).toUpperCase()}
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="font-semibold text-sm text-slate-900 truncate">
                          {app.name || 'Unnamed Applicant'}
                        </p>
                        <p className="text-xs text-slate-500 mt-0.5 truncate tabular-nums">
                          <span>{isVendor ? 'Vendor' : 'Rider'}</span>
                          <span aria-hidden="true"> · </span>
                          <span>{app.phone || 'No phone'}</span>
                          <span aria-hidden="true"> · </span>
                          <span>
                            {uploadedCount}/{docs.length} docs
                          </span>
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

      {/* Application Detail Drawer */}
      {selectedItem && (
        <ApplicationDetailDrawer
          item={selectedItem}
          zones={zones}
          processingId={processingId}
          onClose={() => setSelectedKey(null)}
          onApprove={(id, type, rate, zoneId) =>
            performAction(id, type, 'APPROVE', rate, zoneId)
          }
          onReject={(id, type) => performAction(id, type, 'REJECT')}
          onOpenLightbox={(url, label) => setLightbox({ url, label })}
          onPrev={() => {
            if (selectedIndex > 0) setSelectedKey(filteredRows[selectedIndex - 1].key);
          }}
          onNext={() => {
            if (selectedIndex < filteredRows.length - 1) {
              setSelectedKey(filteredRows[selectedIndex + 1].key);
            }
          }}
          hasPrev={selectedIndex > 0}
          hasNext={selectedIndex >= 0 && selectedIndex < filteredRows.length - 1}
          positionLabel={
            selectedIndex >= 0 ? `${selectedIndex + 1} of ${filteredRows.length}` : ''
          }
        />
      )}

      {/* Fullscreen Document Lightbox */}
      {lightbox && (
        <ImageLightbox
          url={lightbox.url}
          label={lightbox.label}
          onClose={() => setLightbox(null)}
        />
      )}
    </div>
  );
}