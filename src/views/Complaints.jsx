import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import {
  Search,
  AlertCircle,
  CheckCircle2,
  Loader2,
  X,
  RefreshCw,
  Phone,
  Mail,
  MessageCircle,
  Clock,
  Store,
  Bike,
  User,
  Inbox,
  Archive,
  Play,
  RotateCcw,
} from 'lucide-react';
import { io } from 'socket.io-client';
import { useToast } from '../context/ToastContext';
import { API_URL, BASE_URL, getWhatsAppHref, notifySessionExpired, getFriendlyErrorMessage } from '../config';

const TICKET_STATUSES = ['OPEN', 'IN_PROGRESS', 'RESOLVED', 'CLOSED'];

const STATUS_META = {
  OPEN: {
    label: 'Open',
    badgeClass: 'bg-rose-50 text-rose-700 border-rose-200',
    iconBgClass: 'bg-rose-50 text-rose-600',
  },
  IN_PROGRESS: {
    label: 'In Progress',
    badgeClass: 'bg-amber-50 text-amber-700 border-amber-200',
    iconBgClass: 'bg-amber-50 text-amber-600',
  },
  RESOLVED: {
    label: 'Resolved',
    badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    iconBgClass: 'bg-emerald-50 text-emerald-600',
  },
  CLOSED: {
    label: 'Closed',
    badgeClass: 'bg-slate-100 text-slate-600 border-slate-200',
    iconBgClass: 'bg-slate-100 text-slate-500',
  },
};

const REVIEWED_INCIDENTS_KEY = 'zamdey_reviewed_order_incidents';

function normalizeTicketStatus(rawStatus) {
  const s = String(rawStatus || 'OPEN').trim().toUpperCase();
  if (TICKET_STATUSES.includes(s)) return s;
  if (s === 'PENDING') return 'OPEN';
  return 'OPEN';
}

function normalizeTicketRecord(raw) {
  return {
    id: raw.id,
    user_id: raw.user_id || raw.user?.id || null,
    subject: raw.subject || 'General Help',
    message: raw.message || 'No description provided.',
    name: raw.name || raw.user?.full_name || 'Anonymous User',
    email: raw.email || raw.user?.email || '',
    phone: raw.phone || raw.user?.phone || '',
    user_role: raw.user?.role || '',
    status: normalizeTicketStatus(raw.status),
    created_at: raw.created_at || null,
    updated_at: raw.updated_at || null,
  };
}

function getWaitMinutes(dateStr) {
  if (!dateStr) return 0;
  return Math.max(0, Math.floor((Date.now() - new Date(dateStr).getTime()) / 60000));
}

function getReviewedSet() {
  try {
    const raw = localStorage.getItem(REVIEWED_INCIDENTS_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return new Set(Array.isArray(parsed) ? parsed : []);
  } catch {
    return new Set();
  }
}

export default function Complaints({ user, platformSettings }) {
  const toast = useToast();
  const [activeTab, setActiveTab] = useState('tickets'); // 'tickets' | 'incidents'
  const [tickets, setTickets] = useState([]);
  const [incidents, setIncidents] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [ticketsError, setTicketsError] = useState(null);
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedTicket, setSelectedTicket] = useState(null);
  const [updatingId, setUpdatingId] = useState(null);
  const hasShownErrorRef = useRef(false);

  const fetchTicketsAndIncidents = useCallback(
    async (isRefresh = false) => {
      if (isRefresh) setRefreshing(true);
      const token = localStorage.getItem('token');
      const headers = token ? { Authorization: `Bearer ${token}` } : {};

      try {
        const [ticketsRes, ordersRes] = await Promise.all([
          fetch(`${API_URL}/admin/support/tickets`, { headers, cache: 'no-store' }).catch(() => null),
          fetch(`${API_URL}/admin/orders`, { headers, cache: 'no-store' }).catch(() => null),
        ]);

        if (ticketsRes?.status === 401 || ordersRes?.status === 401) {
          notifySessionExpired();
          setTicketsError('HTTP 401: Session expired. Please sign in again.');
          setLoading(false);
          setRefreshing(false);
          return;
        }

        if (ticketsRes && ticketsRes.ok) {
          const data = await ticketsRes.json().catch(() => ({}));
          const list = Array.isArray(data) ? data : data?.tickets || [];
          setTickets(list.map(normalizeTicketRecord));
          setTicketsError(null);
          hasShownErrorRef.current = false;
        } else {
          const errBody = ticketsRes ? await ticketsRes.json().catch(() => ({})) : {};
          const safe = getFriendlyErrorMessage(
            errBody?.message || errBody?.error,
            'Unable to load support tickets from the server.',
            ticketsRes?.status || null
          );
          const msg = ticketsRes?.status ? `HTTP ${ticketsRes.status}: ${safe}` : safe;
          setTicketsError(msg);
          if (isRefresh || !hasShownErrorRef.current) {
            hasShownErrorRef.current = true;
            toast.error(msg, 'Sync Error');
          }
        }

        if (ordersRes && ordersRes.ok) {
          const ordersData = await ordersRes.json().catch(() => []);
          const list = Array.isArray(ordersData) ? ordersData : ordersData?.orders || [];
          const reviewed = getReviewedSet();

          const delayed = list
            .filter((order) => {
              const st = String(order.status || '').toUpperCase();
              return (
                ['PENDING', 'CONFIRMED', 'PREPARING', 'READY_FOR_PICKUP', 'RIDER_ASSIGNED', 'ACCEPTED'].includes(st) &&
                getWaitMinutes(order.created_at) >= 30
              );
            })
            .map((order) => {
              const st = String(order.status || '').toUpperCase();
              const mins = getWaitMinutes(order.created_at);
              return {
                id: order.id,
                order_id: order.ticket_number || String(order.id).slice(-6).toUpperCase(),
                minutes: mins,
                raw_status: st,
                payment_status: String(order.payment_status || 'PENDING').toUpperCase(),
                subject: `SLA Delay (${mins}m): Order #${order.ticket_number || String(order.id).slice(-6).toUpperCase()}`,
                message: `Active order stalled at ${st.replace(/_/g, ' ')} for ${mins} mins (${order.restaurant?.restaurant_name || 'Vendor'} → ${order.delivery_address || 'Pickup'}).`,
                customer_name:
                  order.customer?.user?.full_name ||
                  order.customer?.full_name ||
                  order.guest_name ||
                  order.customer_name ||
                  'Customer',
                customer_phone:
                  order.customer?.user?.phone ||
                  order.customer?.phone ||
                  order.guest_phone ||
                  order.customer_phone ||
                  '',
                vendor_name: order.restaurant?.restaurant_name || '',
                vendor_phone: order.restaurant?.phone || '',
                rider_name: order.rider?.user?.full_name || '',
                rider_phone: order.rider?.user?.phone || '',
                reviewed: reviewed.has(String(order.id)),
                created_at: order.created_at,
              };
            })
            .sort((a, b) => b.minutes - a.minutes);

          setIncidents(delayed);
        } else if (ordersRes) {
          const errBody = await ordersRes.json().catch(() => ({}));
          const safe = getFriendlyErrorMessage(
            errBody?.message || errBody?.error,
            'Unable to load delayed order feed.',
            ordersRes.status
          );
          if (isRefresh) {
            toast.error(`HTTP ${ordersRes.status}: ${safe}`, 'Orders Sync Error');
          }
        }
      } catch {
        setTicketsError('Network error syncing support tickets.');
        if (isRefresh) {
          toast.error('Network error syncing support desk.', 'Connection Error');
        }
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [toast]
  );

  useEffect(() => {
    fetchTicketsAndIncidents(false);
  }, [fetchTicketsAndIncidents]);

  // Real-time Socket.IO subscription matching backend admin_${admin.id} room
  useEffect(() => {
    const token = localStorage.getItem('token');
    let adminId = user?.id || user?.userId || null;
    if (!adminId) {
      try {
        const stored = JSON.parse(localStorage.getItem('zamdey_user') || 'null');
        adminId = stored?.id || stored?.userId || null;
      } catch {
        adminId = null;
      }
    }
    if (!adminId) return undefined;

    const socket = io(BASE_URL, {
      auth: token ? { token } : undefined,
      reconnection: true,
      reconnectionAttempts: Infinity,
      reconnectionDelay: 2500,
      transports: ['websocket', 'polling'],
    });

    const joinAdminRoom = () => {
      socket.emit('join_profile_room', { role: 'ADMIN', profileId: adminId });
    };

    const handleCreated = (rawTicket) => {
      if (!rawTicket?.id) return;
      const incoming = normalizeTicketRecord(rawTicket);
      setTickets((prev) => {
        if (prev.some((t) => t.id === incoming.id)) {
          return prev.map((t) => (t.id === incoming.id ? incoming : t));
        }
        return [incoming, ...prev];
      });
      toast.info(`New support ticket: ${incoming.subject}`, 'New Complaint');
    };

    const handleUpdated = (rawTicket) => {
      if (!rawTicket?.id) return;
      const incoming = normalizeTicketRecord(rawTicket);
      setTickets((prev) => prev.map((t) => (t.id === incoming.id ? incoming : t)));
      setSelectedTicket((prev) => (prev?.id === incoming.id ? incoming : prev));
    };

    socket.on('connect', joinAdminRoom);
    if (socket.connected) joinAdminRoom();
    socket.on('support_ticket_created', handleCreated);
    socket.on('support_ticket_updated', handleUpdated);

    return () => {
      socket.off('connect', joinAdminRoom);
      socket.off('support_ticket_created', handleCreated);
      socket.off('support_ticket_updated', handleUpdated);
      socket.disconnect();
    };
  }, [toast, user?.id, user?.userId]);

  const handleUpdateTicketStatus = async (ticket, nextStatus) => {
    const normalizedNext = normalizeTicketStatus(nextStatus);
    if (ticket.status === normalizedNext) return true;

    const prevTickets = [...tickets];
    setUpdatingId(ticket.id);
    setTickets((prev) => prev.map((t) => (t.id === ticket.id ? { ...t, status: normalizedNext } : t)));
    if (selectedTicket?.id === ticket.id) {
      setSelectedTicket((prev) => (prev ? { ...prev, status: normalizedNext } : prev));
    }

    try {
      const token = localStorage.getItem('token');
      const res = await fetch(`${API_URL}/admin/support/tickets/${ticket.id}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ status: normalizedNext }),
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setTickets(prevTickets);
        if (selectedTicket?.id === ticket.id) setSelectedTicket(ticket);
        if (res.status === 401) {
          notifySessionExpired();
          return false;
        }
        const safe = getFriendlyErrorMessage(
          data.message || data.error,
          'Could not update ticket status on server.',
          res.status
        );
        toast.error(`HTTP ${res.status}: ${safe}`, 'Update Failed');
        return false;
      }

      const updated = data?.ticket ? normalizeTicketRecord(data.ticket) : { ...ticket, status: normalizedNext };
      setTickets((prev) => prev.map((t) => (t.id === updated.id ? updated : t)));
      if (selectedTicket?.id === updated.id) setSelectedTicket(updated);
      toast.success(
        `Ticket marked as ${STATUS_META[normalizedNext]?.label || normalizedNext}.`,
        'Status Updated'
      );
      return true;
    } catch {
      setTickets(prevTickets);
      if (selectedTicket?.id === ticket.id) setSelectedTicket(ticket);
      toast.error('Network error updating ticket status.', 'Connection Error');
      return false;
    } finally {
      setUpdatingId(null);
    }
  };

  const handleMarkIncidentReviewed = (incident) => {
    const reviewed = getReviewedSet();
    reviewed.add(String(incident.id));
    localStorage.setItem(REVIEWED_INCIDENTS_KEY, JSON.stringify([...reviewed]));
    setIncidents((prev) =>
      prev.map((i) => (i.id === incident.id ? { ...i, reviewed: true } : i))
    );
    toast.success(`Order #${incident.order_id} flagged as reviewed.`, 'Incident Reviewed');
  };

  const handleCancelStuckOrder = async (incident) => {
    setUpdatingId(incident.id);
    const prevIncidents = [...incidents];
    setIncidents((prev) => prev.filter((i) => i.id !== incident.id));

    try {
      const token = localStorage.getItem('token');
      const res = await fetch(`${API_URL}/orders/${incident.id}/status`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ status: 'CANCELLED' }),
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setIncidents(prevIncidents);
        if (res.status === 401) {
          notifySessionExpired();
          return;
        }
        const safe = getFriendlyErrorMessage(
          data.error || data.message,
          'Could not cancel order.',
          res.status
        );
        toast.error(`HTTP ${res.status}: ${safe}`, 'Action Failed');
        return;
      }

      const reviewed = getReviewedSet();
      reviewed.add(String(incident.id));
      localStorage.setItem(REVIEWED_INCIDENTS_KEY, JSON.stringify([...reviewed]));
      toast.info(`Order #${incident.order_id} cancelled.`, 'Order Cancelled');
    } catch {
      setIncidents(prevIncidents);
      toast.error('Network error cancelling order.', 'Connection Error');
    } finally {
      setUpdatingId(null);
    }
  };

  const counts = useMemo(
    () => ({
      ALL: tickets.length,
      OPEN: tickets.filter((t) => t.status === 'OPEN').length,
      IN_PROGRESS: tickets.filter((t) => t.status === 'IN_PROGRESS').length,
      RESOLVED: tickets.filter((t) => t.status === 'RESOLVED').length,
      CLOSED: tickets.filter((t) => t.status === 'CLOSED').length,
    }),
    [tickets]
  );

  const openIncidentsCount = useMemo(
    () => incidents.filter((i) => !i.reviewed).length,
    [incidents]
  );

  const filteredTickets = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return tickets.filter((t) => {
      if (statusFilter !== 'ALL' && t.status !== statusFilter) return false;
      if (!q) return true;
      return (
        String(t.subject || '').toLowerCase().includes(q) ||
        String(t.message || '').toLowerCase().includes(q) ||
        String(t.name || '').toLowerCase().includes(q) ||
        String(t.email || '').toLowerCase().includes(q) ||
        String(t.phone || '').toLowerCase().includes(q) ||
        String(t.id || '').toLowerCase().includes(q)
      );
    });
  }, [tickets, statusFilter, searchQuery]);

  const filteredIncidents = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return incidents.filter((i) => {
      if (!q) return true;
      return (
        String(i.subject || '').toLowerCase().includes(q) ||
        String(i.message || '').toLowerCase().includes(q) ||
        String(i.customer_name || '').toLowerCase().includes(q) ||
        String(i.vendor_name || '').toLowerCase().includes(q) ||
        String(i.order_id || '').toLowerCase().includes(q)
      );
    });
  }, [incidents, searchQuery]);

  if (loading) {
    return (
      <div className="p-20 text-center space-y-3">
        <Loader2 className="animate-spin mx-auto text-slate-400" size={32} />
        <p className="text-[10px] font-black uppercase tracking-widest text-slate-400">
          Syncing Support Tickets &amp; SLA Feed...
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-6 animate-in fade-in duration-500 font-sans pb-24 max-w-7xl mx-auto">
      {/* HEADER */}
      <div className="flex flex-col lg:flex-row lg:justify-between lg:items-end border-b border-slate-200 pb-5 gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 tracking-tight normal-case">
            Support &amp; Complaints
          </h1>
          <p className="text-sm text-slate-500 mt-1 tabular-nums">
            <span>{counts.OPEN} open</span>
            <span aria-hidden="true"> · </span>
            <span>{counts.IN_PROGRESS} in progress</span>
            <span aria-hidden="true"> · </span>
            <span>{openIncidentsCount} delayed orders</span>
          </p>
        </div>

        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
          {/* Source Tabs */}
          <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-xl border border-slate-200/70">
            <button
              type="button"
              onClick={() => setActiveTab('tickets')}
              className={`px-3.5 py-2 rounded-lg text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap min-h-[38px] cursor-pointer transition-colors ${
                activeTab === 'tickets'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Inbox size={14} /> Support Tickets ({tickets.length})
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('incidents')}
              className={`px-3.5 py-2 rounded-lg text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap min-h-[38px] cursor-pointer transition-colors ${
                activeTab === 'incidents'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <AlertCircle size={14} /> Delayed Orders ({incidents.length})
            </button>
          </div>

          <button
            type="button"
            onClick={() => fetchTicketsAndIncidents(true)}
            disabled={refreshing}
            aria-label="Refresh support queue"
            className="px-3.5 py-2 bg-white border border-slate-200 rounded-xl text-slate-700 hover:bg-slate-50 transition-colors min-h-[42px] flex items-center justify-center gap-2 text-xs font-semibold cursor-pointer disabled:opacity-50"
          >
            <RefreshCw size={14} className={refreshing ? 'animate-spin' : ''} />
            Refresh
          </button>
        </div>
      </div>

      {/* SEARCH + STATUS FILTER */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-md">
          <Search
            size={16}
            className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none"
          />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={
              activeTab === 'tickets'
                ? 'Search subject, name, email, or phone...'
                : 'Search order #, customer, or vendor...'
            }
            className="w-full bg-white border border-slate-200 rounded-xl pl-10 pr-9 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 outline-none focus:border-indigo-600 focus:ring-2 focus:ring-indigo-600/15 min-h-[42px]"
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

        {activeTab === 'tickets' && (
          <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-xl border border-slate-200/70 overflow-x-auto">
            {[
              { id: 'ALL', label: `All (${counts.ALL})` },
              { id: 'OPEN', label: `Open (${counts.OPEN})` },
              { id: 'IN_PROGRESS', label: `In Progress (${counts.IN_PROGRESS})` },
              { id: 'RESOLVED', label: `Resolved (${counts.RESOLVED})` },
              { id: 'CLOSED', label: `Closed (${counts.CLOSED})` },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setStatusFilter(tab.id)}
                className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors min-h-[36px] whitespace-nowrap cursor-pointer tabular-nums ${
                  statusFilter === tab.id
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* SUPPORT HELPLINE INFO */}
      {(platformSettings?.support_phone || platformSettings?.support_whatsapp) && (
        <div className="bg-slate-900 text-white rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <p className="text-xs text-slate-300">
            Status updates are saved directly to your support queue. Reach out to reporters directly using the call, WhatsApp, or email buttons on each ticket.
          </p>
          <div className="flex items-center gap-2 shrink-0">
            {platformSettings?.support_phone && (
              <a
                href={`tel:${platformSettings.support_phone.replace(/\s+/g, '')}`}
                className="px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap"
              >
                <Phone size={12} /> {platformSettings.support_phone}
              </a>
            )}
            {platformSettings?.support_whatsapp && (
              <a
                href={getWhatsAppHref(platformSettings.support_whatsapp)}
                target="_blank"
                rel="noreferrer"
                className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap"
              >
                <MessageCircle size={12} /> WhatsApp Desk
              </a>
            )}
          </div>
        </div>
      )}

      {/* TAB 1: REAL SUPPORT TICKETS */}
      {activeTab === 'tickets' && (
        <div className="space-y-4">
          {ticketsError && tickets.length === 0 ? (
            <div className="text-center py-16 bg-white border border-dashed border-amber-200 rounded-2xl px-6">
              <AlertCircle size={36} className="mx-auto text-amber-600 mb-3" />
              <h2 className="text-base font-bold text-slate-900">Unable to load support tickets</h2>
              <p className="text-sm text-slate-500 max-w-md mx-auto mt-1">{ticketsError}</p>
              <button
                type="button"
                onClick={() => fetchTicketsAndIncidents(true)}
                className="mt-4 px-5 py-2.5 rounded-xl bg-slate-900 text-white text-xs font-semibold hover:bg-indigo-600 transition-colors cursor-pointer"
              >
                Retry Sync
              </button>
            </div>
          ) : filteredTickets.length > 0 ? (
            filteredTickets.map((ticket) => {
              const meta = STATUS_META[ticket.status] || STATUS_META.OPEN;
              const isBusy = updatingId === ticket.id;

              return (
                <div
                  key={ticket.id}
                  className="bg-white border border-slate-200 p-4 sm:p-6 rounded-2xl hover:border-slate-300 transition-colors"
                >
                  <div className="flex justify-between items-start gap-3 mb-3">
                    <div className="flex items-start gap-3 min-w-0">
                      <div
                        className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${meta.iconBgClass}`}
                      >
                        {ticket.status === 'OPEN' ? (
                          <AlertCircle size={19} />
                        ) : ticket.status === 'IN_PROGRESS' ? (
                          <Clock size={19} />
                        ) : ticket.status === 'RESOLVED' ? (
                          <CheckCircle2 size={19} />
                        ) : (
                          <Archive size={19} />
                        )}
                      </div>
                      <div className="min-w-0">
                        <h3 className="font-bold text-slate-900 text-sm sm:text-base truncate">
                          {ticket.subject}
                        </h3>
                        <p className="text-xs text-slate-500 mt-0.5 truncate">
                          <span className="font-semibold text-slate-700">{ticket.name}</span>
                          {ticket.user_role ? ` · ${ticket.user_role}` : ''}
                          {ticket.created_at
                            ? ` · ${new Date(ticket.created_at).toLocaleString([], {
                                month: 'short',
                                day: 'numeric',
                                hour: '2-digit',
                                minute: '2-digit',
                              })}`
                            : ''}
                        </p>
                      </div>
                    </div>

                    <span
                      className={`text-[11px] font-semibold px-2.5 py-1 rounded-lg border shrink-0 whitespace-nowrap ${meta.badgeClass}`}
                    >
                      {meta.label}
                    </span>
                  </div>

                  <p className="text-slate-700 text-sm leading-relaxed mb-4 bg-slate-50 border border-slate-100 p-4 rounded-xl break-words whitespace-pre-wrap">
                    {ticket.message}
                  </p>

                  {/* Contact & Status Actions */}
                  <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-slate-100">
                    <div className="flex flex-wrap items-center gap-2 text-xs font-medium">
                      {ticket.phone && (
                        <>
                          <a
                            href={`tel:${ticket.phone.replace(/\s+/g, '')}`}
                            className="px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 inline-flex items-center gap-1.5 transition-colors tabular-nums"
                          >
                            <Phone size={12} /> {ticket.phone}
                          </a>
                          <a
                            href={getWhatsAppHref(ticket.phone)}
                            target="_blank"
                            rel="noreferrer"
                            className="px-3 py-1.5 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-700 inline-flex items-center gap-1.5 transition-colors"
                          >
                            <MessageCircle size={12} /> WhatsApp
                          </a>
                        </>
                      )}
                      {ticket.email && (
                        <a
                          href={`mailto:${ticket.email}?subject=${encodeURIComponent(`Re: ${ticket.subject}`)}`}
                          className="px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 inline-flex items-center gap-1.5 transition-colors"
                        >
                          <Mail size={12} /> {ticket.email}
                        </a>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2 ml-auto">
                      {ticket.status === 'OPEN' && (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleUpdateTicketStatus(ticket, 'IN_PROGRESS')}
                          className="px-3.5 py-2 rounded-xl border border-amber-200 bg-amber-50 hover:bg-amber-100 text-amber-800 text-xs font-semibold inline-flex items-center gap-1.5 min-h-[38px] cursor-pointer disabled:opacity-50"
                        >
                          <Play size={13} /> Start Working
                        </button>
                      )}

                      {(ticket.status === 'OPEN' || ticket.status === 'IN_PROGRESS') && (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleUpdateTicketStatus(ticket, 'RESOLVED')}
                          className="px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-emerald-600 text-white text-xs font-semibold inline-flex items-center gap-1.5 min-h-[38px] cursor-pointer disabled:opacity-50 transition-colors"
                        >
                          {isBusy ? (
                            <Loader2 size={13} className="animate-spin" />
                          ) : (
                            <CheckCircle2 size={13} />
                          )}
                          Mark Resolved
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => setSelectedTicket(ticket)}
                        className="px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold min-h-[38px] cursor-pointer"
                      >
                        Manage
                      </button>
                    </div>
                  </div>
                </div>
              );
            })
          ) : (
            <div className="text-center py-20 bg-white border border-dashed border-slate-200 rounded-2xl px-6">
              <div className="w-14 h-14 bg-emerald-50 rounded-full flex items-center justify-center mx-auto mb-3 text-emerald-600">
                <CheckCircle2 size={28} />
              </div>
              <h3 className="text-base font-bold text-slate-900">No matching tickets</h3>
              <p className="text-xs text-slate-500 mt-1">
                {searchQuery || statusFilter !== 'ALL'
                  ? 'Try clearing your search or switching the status filter.'
                  : 'All submitted customer, vendor, and rider complaints will appear here live.'}
              </p>
            </div>
          )}
        </div>
      )}

      {/* TAB 2: DELAYED ORDERS (30m+ SLA MONITOR) */}
      {activeTab === 'incidents' && (
        <div className="space-y-4">
          {filteredIncidents.length > 0 ? (
            filteredIncidents.map((incident) => {
              const isBusy = updatingId === incident.id;
              return (
                <div
                  key={incident.id}
                  className="bg-white border border-slate-200 p-4 sm:p-6 rounded-2xl hover:border-slate-300 transition-colors"
                >
                  <div className="flex justify-between items-start gap-3 mb-3">
                    <div className="flex items-start gap-3 min-w-0">
                      <div
                        className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                          incident.reviewed
                            ? 'bg-emerald-50 text-emerald-600'
                            : 'bg-rose-50 text-rose-600'
                        }`}
                      >
                        {incident.reviewed ? <CheckCircle2 size={19} /> : <Clock size={19} />}
                      </div>
                      <div className="min-w-0">
                        <h3 className="font-bold text-slate-900 text-sm sm:text-base truncate">
                          {incident.subject}
                        </h3>
                        <p className="text-xs text-slate-500 mt-0.5 truncate">
                          {incident.customer_name} · Payment: {incident.payment_status} · Order #{incident.order_id}
                        </p>
                      </div>
                    </div>

                    <span
                      className={`text-[11px] font-semibold px-2.5 py-1 rounded-lg border shrink-0 ${
                        incident.reviewed
                          ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                          : 'bg-rose-50 text-rose-700 border-rose-200'
                      }`}
                    >
                      {incident.reviewed ? 'Reviewed' : 'Needs Action'}
                    </span>
                  </div>

                  <p className="text-slate-700 text-sm leading-relaxed mb-4 bg-slate-50 border border-slate-100 p-4 rounded-xl">
                    {incident.message}
                  </p>

                  <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-slate-100">
                    <div className="flex flex-wrap items-center gap-2 text-xs font-medium">
                      {incident.customer_phone && (
                        <a
                          href={`tel:${incident.customer_phone.replace(/\s+/g, '')}`}
                          className="px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 inline-flex items-center gap-1.5"
                        >
                          <User size={12} /> {incident.customer_phone}
                        </a>
                      )}
                      {incident.vendor_phone && (
                        <a
                          href={`tel:${incident.vendor_phone.replace(/\s+/g, '')}`}
                          className="px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 inline-flex items-center gap-1.5"
                        >
                          <Store size={12} /> {incident.vendor_name || 'Vendor'}
                        </a>
                      )}
                      {incident.rider_phone && (
                        <a
                          href={`tel:${incident.rider_phone.replace(/\s+/g, '')}`}
                          className="px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 inline-flex items-center gap-1.5"
                        >
                          <Bike size={12} /> {incident.rider_name || 'Rider'}
                        </a>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2 ml-auto">
                      {!['CANCELLED', 'DELIVERED'].includes(incident.raw_status) && (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleCancelStuckOrder(incident)}
                          className="px-3.5 py-2 rounded-xl border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs font-semibold min-h-[38px] cursor-pointer disabled:opacity-50"
                        >
                          Cancel Order
                        </button>
                      )}
                      {!incident.reviewed && (
                        <button
                          type="button"
                          onClick={() => handleMarkIncidentReviewed(incident)}
                          className="px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-emerald-600 text-white text-xs font-semibold inline-flex items-center gap-1.5 min-h-[38px] cursor-pointer transition-colors"
                        >
                          <CheckCircle2 size={13} /> Mark Reviewed
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              );
            })
          ) : (
            <div className="text-center py-20 bg-white border border-dashed border-slate-200 rounded-2xl px-6">
              <div className="w-14 h-14 bg-emerald-50 rounded-full flex items-center justify-center mx-auto mb-3 text-emerald-600">
                <CheckCircle2 size={28} />
              </div>
              <h3 className="text-base font-bold text-slate-900">No delayed orders</h3>
              <p className="text-xs text-slate-500 mt-1">
                Active orders stalled over 30 minutes will appear here for proactive follow-up.
              </p>
            </div>
          )}
        </div>
      )}

      {/* MANAGE TICKET DRAWER / MODAL */}
      {selectedTicket && (
        <ManageTicketModal
          ticket={selectedTicket}
          isUpdating={updatingId === selectedTicket.id}
          onClose={() => setSelectedTicket(null)}
          onUpdateStatus={handleUpdateTicketStatus}
        />
      )}
    </div>
  );
}

function ManageTicketModal({ ticket, isUpdating, onClose, onUpdateStatus }) {
  const [selectedStatus, setSelectedStatus] = useState(ticket.status);

  useEffect(() => {
    setSelectedStatus(ticket.status);
  }, [ticket]);

  const meta = STATUS_META[ticket.status] || STATUS_META.OPEN;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={`Manage ticket ${ticket.subject}`}
        onClick={(e) => e.stopPropagation()}
        className="bg-white w-full max-w-lg rounded-2xl overflow-hidden shadow-2xl border border-slate-200 max-h-[90vh] flex flex-col"
      >
        <div className="px-6 py-4 bg-slate-50 border-b border-slate-200 flex justify-between items-start gap-3 shrink-0">
          <div className="min-w-0">
            <h3 className="text-base font-bold text-slate-900 truncate">{ticket.subject}</h3>
            <p className="text-xs text-slate-500 mt-0.5 truncate">
              {ticket.name}
              {ticket.user_role ? ` · ${ticket.user_role}` : ''} · Current:{' '}
              <span className="font-semibold text-slate-700">{meta.label}</span>
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close ticket modal"
            className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-200 cursor-pointer"
          >
            <X size={16} />
          </button>
        </div>

        <div className="p-6 space-y-5 overflow-y-auto flex-1">
          <div className="p-4 bg-slate-50 rounded-xl border border-slate-100 text-sm text-slate-700 whitespace-pre-wrap break-words">
            {ticket.message}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <div className="p-3 rounded-xl border border-slate-200 bg-white">
              <span className="text-slate-500 block">Reporter Name</span>
              <span className="font-semibold text-slate-900 mt-0.5 block">{ticket.name}</span>
            </div>
            <div className="p-3 rounded-xl border border-slate-200 bg-white">
              <span className="text-slate-500 block">Submitted</span>
              <span className="font-semibold text-slate-900 mt-0.5 block tabular-nums">
                {ticket.created_at ? new Date(ticket.created_at).toLocaleString() : 'N/A'}
              </span>
            </div>
          </div>

          {(ticket.phone || ticket.email) && (
            <div className="flex flex-wrap gap-2">
              {ticket.phone && (
                <>
                  <a
                    href={`tel:${ticket.phone.replace(/\s+/g, '')}`}
                    className="px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-semibold inline-flex items-center gap-1.5"
                  >
                    <Phone size={13} /> Call {ticket.phone}
                  </a>
                  <a
                    href={getWhatsAppHref(ticket.phone)}
                    target="_blank"
                    rel="noreferrer"
                    className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold inline-flex items-center gap-1.5"
                  >
                    <MessageCircle size={13} /> WhatsApp
                  </a>
                </>
              )}
              {ticket.email && (
                <a
                  href={`mailto:${ticket.email}?subject=${encodeURIComponent(`Re: ${ticket.subject}`)}`}
                  className="px-3.5 py-2 rounded-xl bg-indigo-50 hover:bg-indigo-100 text-indigo-700 text-xs font-semibold inline-flex items-center gap-1.5"
                >
                  <Mail size={13} /> Email {ticket.email}
                </a>
              )}
            </div>
          )}

          <div>
            <label
              htmlFor="ticket-status-select"
              className="text-xs font-semibold text-slate-700 block mb-1.5"
            >
              Ticket Status
            </label>
            <select
              id="ticket-status-select"
              value={selectedStatus}
              onChange={(e) => setSelectedStatus(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white text-sm font-semibold text-slate-900 outline-none focus:border-indigo-600 focus:ring-2 focus:ring-indigo-600/15 min-h-[42px]"
            >
              <option value="OPEN">Open</option>
              <option value="IN_PROGRESS">In Progress</option>
              <option value="RESOLVED">Resolved</option>
              <option value="CLOSED">Closed</option>
            </select>
          </div>
        </div>

        <div className="px-6 py-4 bg-slate-50 border-t border-slate-200 flex items-center justify-between gap-3 shrink-0">
          {ticket.status !== 'OPEN' ? (
            <button
              type="button"
              disabled={isUpdating}
              onClick={async () => {
                const ok = await onUpdateStatus(ticket, 'OPEN');
                if (ok) onClose();
              }}
              className="px-4 py-2.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-100 text-slate-700 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <RotateCcw size={13} /> Reopen
            </button>
          ) : (
            <div />
          )}

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2.5 rounded-xl bg-white border border-slate-200 text-slate-700 text-xs font-semibold hover:bg-slate-100 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={isUpdating || selectedStatus === ticket.status}
              onClick={async () => {
                const ok = await onUpdateStatus(ticket, selectedStatus);
                if (ok) onClose();
              }}
              className="px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              {isUpdating && <Loader2 size={13} className="animate-spin" />}
              Save Status
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}