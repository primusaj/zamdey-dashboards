import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  Search,
  MessageSquare,
  AlertCircle,
  CheckCircle2,
  Loader2,
  X,
  Send,
  RefreshCw,
  Phone,
  MessageCircle,
  Clock,
  Store,
  Bike,
  User,
} from 'lucide-react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useToast } from '../context/ToastContext';
import { supportTicketReplySchema } from '../schemas';
import { FormError, FormLabel } from '../components/FormField';
import { API_URL, getWhatsAppHref } from '../config';

const TICKET_CANDIDATE_ENDPOINTS = [
  'admin/complaints',
  'admin/support/tickets',
  'admin/support',
  'admin/tickets',
  'admin/disputes',
];

const REVIEWED_INCIDENTS_KEY = 'zamdey_reviewed_order_incidents';

function normalizeTicketStatus(rawStatus) {
  const s = String(rawStatus || 'Pending').trim().toUpperCase();
  if (['RESOLVED', 'CLOSED', 'SETTLED', 'DONE', 'COMPLETED'].includes(s)) return 'Resolved';
  if (['IN_PROGRESS', 'IN PROGRESS', 'INVESTIGATING', 'PROCESSING'].includes(s)) return 'In Progress';
  return 'Pending';
}

function extractTicketsArray(data) {
  if (Array.isArray(data)) return data;
  if (!data || typeof data !== 'object') return null;
  for (const key of ['complaints', 'tickets', 'disputes', 'items', 'data']) {
    if (Array.isArray(data[key])) return data[key];
  }
  return null;
}

function normalizeTicketRecord(raw, idx) {
  return {
    id: raw.id || raw.ticket_id || `TKT-${idx + 1}`,
    subject: raw.subject || raw.title || raw.category || raw.reason || 'Customer / Partner Dispute',
    message: raw.message || raw.description || raw.details || raw.body || 'No description provided.',
    user_name:
      raw.user_name ||
      raw.customer_name ||
      raw.reporter_name ||
      raw.user?.full_name ||
      raw.customer?.full_name ||
      raw.email ||
      'Platform User',
    user_phone: raw.user_phone || raw.phone || raw.user?.phone || raw.customer?.phone || '',
    user_role: raw.user_role || raw.role || raw.user?.role || '',
    order_id: raw.order_id || raw.ticket_number || raw.order?.ticket_number || '',
    status: normalizeTicketStatus(raw.status),
    created_at: raw.created_at || raw.updated_at || null,
    reply_message: raw.reply_message || raw.resolution_note || raw.admin_reply || '',
    _source: 'ticket',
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

export default function Complaints({ platformSettings }) {
  const toast = useToast();
  const [complaints, setComplaints] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [activeEndpoint, setActiveEndpoint] = useState(null);
  const [sourceMode, setSourceMode] = useState('tickets'); // 'tickets' | 'orders_fallback' | 'unavailable'
  const [filter, setFilter] = useState('All');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedTicket, setSelectedTicket] = useState(null);

  const fetchComplaints = useCallback(async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true);
    const token = localStorage.getItem('token');
    const headers = token ? { Authorization: `Bearer ${token}` } : {};

    try {
      // 1. Probe real mounted admin complaint/ticket endpoints
      for (const endpoint of TICKET_CANDIDATE_ENDPOINTS) {
        try {
          const res = await fetch(`${API_URL}/${endpoint}`, { headers });
          if (!res.ok) continue;
          const data = await res.json().catch(() => null);
          const list = extractTicketsArray(data);
          if (list !== null) {
            setActiveEndpoint(endpoint);
            setSourceMode('tickets');
            setComplaints(list.map(normalizeTicketRecord));
            return;
          }
        } catch {
          // Try next endpoint
        }
      }

      // 2. Fallback if dedicated support-ticket backend routes are not mounted:
      // surface real cancelled & SLA-delayed order incidents from /admin/orders
      const ordersRes = await fetch(`${API_URL}/admin/orders`, { headers });
      if (ordersRes.ok) {
        const ordersData = await ordersRes.json().catch(() => []);
        const list = Array.isArray(ordersData) ? ordersData : ordersData?.orders || [];
        const reviewed = getReviewedSet();

        const incidentRecords = list
          .filter((order) => {
            const st = String(order.status || '').toUpperCase();
            const isCancelledOrFailed = ['CANCELLED', 'REJECTED', 'FAILED'].includes(st);
            const isActiveStuck =
              ['PENDING', 'CONFIRMED', 'PREPARING', 'READY_FOR_PICKUP', 'ACCEPTED'].includes(st) &&
              getWaitMinutes(order.created_at) >= 30;
            return isCancelledOrFailed || isActiveStuck;
          })
          .map((order) => {
            const st = String(order.status || '').toUpperCase();
            const mins = getWaitMinutes(order.created_at);
            const isCancelled = ['CANCELLED', 'REJECTED', 'FAILED'].includes(st);
            const isReviewed = reviewed.has(String(order.id));
            return {
              id: order.id,
              order_id: order.ticket_number || order.id,
              subject: isCancelled
                ? `Order #${order.ticket_number || String(order.id).slice(-6)} ${st}`
                : `SLA Delay Alert (${mins}m): Order #${order.ticket_number || String(order.id).slice(-6)}`,
              message: isCancelled
                ? `${order.restaurant?.restaurant_name || 'Vendor'} · ${Number(order.total_amount || 0).toLocaleString()} XAF · ${order.delivery_address || 'Delivery order'} (${st.toLowerCase()})`
                : `Active order stalled at ${st.replace(/_/g, ' ')} for ${mins} mins (${order.restaurant?.restaurant_name || 'Vendor'} → ${order.delivery_address || 'Customer'}).`,
              user_name: order.customer?.full_name || order.user?.full_name || 'Customer',
              user_phone: order.customer?.phone || order.user?.phone || '',
              vendor_name: order.restaurant?.restaurant_name || '',
              vendor_phone: order.restaurant?.phone || '',
              rider_name: order.rider?.user?.full_name || '',
              rider_phone: order.rider?.user?.phone || '',
              amount: Number(order.total_amount || 0),
              raw_status: st,
              status: isReviewed ? 'Resolved' : 'Pending',
              created_at: order.created_at,
              _source: 'order_incident',
            };
          });

        setActiveEndpoint(null);
        setSourceMode('orders_fallback');
        setComplaints(incidentRecords);
        return;
      }

      setActiveEndpoint(null);
      setSourceMode('unavailable');
      setComplaints([]);
    } catch {
      setSourceMode('unavailable');
      setComplaints([]);
      if (isRefresh) {
        toast.error('Network error syncing complaints desk.', 'Connection Error');
      }
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [toast]);

  useEffect(() => {
    fetchComplaints(false);
  }, [fetchComplaints]);

  const handleResolveDirect = async (ticket) => {
    const id = ticket.id;

    if (ticket._source === 'order_incident') {
      const reviewed = getReviewedSet();
      reviewed.add(String(id));
      localStorage.setItem(REVIEWED_INCIDENTS_KEY, JSON.stringify([...reviewed]));
      setComplaints((prev) => prev.map((c) => (c.id === id ? { ...c, status: 'Resolved' } : c)));
      toast.success(`Order incident #${ticket.order_id} marked as reviewed.`, 'Incident Reviewed');
      return;
    }

    const prevComplaints = [...complaints];
    setComplaints((prev) => prev.map((c) => (c.id === id ? { ...c, status: 'Resolved' } : c)));

    try {
      const token = localStorage.getItem('token');
      const headers = {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      };
      const base = activeEndpoint || 'admin/complaints';

      let res = await fetch(`${API_URL}/${base}/${id}`, {
        method: 'PATCH',
        headers,
        body: JSON.stringify({ status: 'RESOLVED' }),
      });

      if (!res.ok && (res.status === 404 || res.status === 405)) {
        res = await fetch(`${API_URL}/${base}/${id}/resolve`, {
          method: 'POST',
          headers,
          body: JSON.stringify({ status: 'RESOLVED' }),
        });
      }

      if (!res.ok && (res.status === 404 || res.status === 405)) {
        res = await fetch(`${API_URL}/${base}/${id}`, {
          method: 'PUT',
          headers,
          body: JSON.stringify({ status: 'RESOLVED' }),
        });
      }

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setComplaints(prevComplaints);
        toast.error(
          data.message || data.error || 'Could not update dispute status on server.',
          'Resolve Failed'
        );
        return;
      }
      toast.success(`Dispute ticket #${id} marked as resolved.`, 'Ticket Resolved');
    } catch {
      setComplaints(prevComplaints);
      toast.error('Network error resolving ticket.', 'Connection Error');
    }
  };

  const handleCancelStuckOrder = async (ticket) => {
    const prevComplaints = [...complaints];
    setComplaints((prev) => prev.map((c) => (c.id === ticket.id ? { ...c, status: 'Resolved', raw_status: 'CANCELLED' } : c)));

    try {
      const token = localStorage.getItem('token');
      const res = await fetch(`${API_URL}/orders/${ticket.id}/status`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ status: 'CANCELLED' }),
      });

      if (!res.ok) {
        setComplaints(prevComplaints);
        toast.error('Could not cancel stuck order.', 'Action Failed');
        return;
      }

      const reviewed = getReviewedSet();
      reviewed.add(String(ticket.id));
      localStorage.setItem(REVIEWED_INCIDENTS_KEY, JSON.stringify([...reviewed]));
      toast.info(`Order #${ticket.order_id} cancelled and resolved.`, 'Order Cancelled');
    } catch {
      setComplaints(prevComplaints);
      toast.error('Network error cancelling order.', 'Connection Error');
    }
  };

  const filteredList = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return complaints.filter((c) => {
      const statusMatch = filter === 'All' ? true : c.status === filter;
      if (!statusMatch) return false;
      if (!q) return true;
      return (
        String(c.subject || '').toLowerCase().includes(q) ||
        String(c.message || '').toLowerCase().includes(q) ||
        String(c.user_name || '').toLowerCase().includes(q) ||
        String(c.order_id || '').toLowerCase().includes(q) ||
        String(c.id || '').toLowerCase().includes(q)
      );
    });
  }, [complaints, filter, searchQuery]);

  const counts = useMemo(
    () => ({
      All: complaints.length,
      Pending: complaints.filter((c) => c.status === 'Pending').length,
      'In Progress': complaints.filter((c) => c.status === 'In Progress').length,
      Resolved: complaints.filter((c) => c.status === 'Resolved').length,
    }),
    [complaints]
  );

  if (loading) {
    return (
      <div className="p-20 text-center space-y-3">
        <Loader2 className="animate-spin mx-auto text-slate-400" size={32} />
        <p className="text-[10px] font-black uppercase tracking-widest text-slate-400">
          Syncing Disputes & Incidents...
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-6 animate-in fade-in duration-500 font-sans pb-24 max-w-7xl mx-auto">
      {/* HEADER */}
      <div className="flex flex-col lg:flex-row lg:justify-between lg:items-end border-b-2 border-slate-900 pb-6 gap-4">
        <div>
          <h2 className="text-slate-900 font-black text-xl sm:text-2xl uppercase tracking-tighter">
            Support & Disputes Desk
          </h2>
          <p className="text-[10px] text-slate-500 font-bold uppercase tracking-widest mt-1">
            {sourceMode === 'tickets'
              ? 'Customer escalations, partner disputes & resolution queue'
              : 'Live cancelled orders, SLA delay alerts & direct escalation handling'}
          </p>
        </div>

        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
          <div className="relative flex-1 sm:w-56">
            <Search
              size={14}
              className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400"
            />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search order #, user, issue..."
              className="w-full bg-white border border-slate-200 rounded-xl pl-9 pr-3 py-2 text-xs font-bold text-slate-800 outline-none focus:border-slate-900 min-h-[40px]"
            />
          </div>

          <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-xl overflow-x-auto">
            {['All', 'Pending', 'In Progress', 'Resolved'].map((status) => (
              <button
                key={status}
                type="button"
                onClick={() => setFilter(status)}
                className={`px-3 py-1.5 text-[10px] font-black uppercase tracking-wider rounded-lg transition-all min-h-[36px] whitespace-nowrap cursor-pointer ${
                  filter === status
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-500 hover:text-slate-700'
                }`}
              >
                {status} ({counts[status]})
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => fetchComplaints(true)}
            disabled={refreshing}
            aria-label="Refresh disputes"
            className="p-2.5 bg-white border border-slate-200 rounded-xl text-slate-600 hover:text-slate-900 hover:border-slate-300 transition-colors min-h-[40px] min-w-[40px] flex items-center justify-center cursor-pointer"
          >
            <RefreshCw size={15} className={refreshing ? 'animate-spin' : ''} />
          </button>
        </div>
      </div>

      {/* MODE INFO BANNER WHEN OPERATING ON ORDER INCIDENTS FALLBACK */}
      {sourceMode === 'orders_fallback' && (
        <div className="bg-slate-900 text-white rounded-2xl p-4 sm:p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <AlertCircle size={18} className="text-amber-400 shrink-0 mt-0.5" />
            <div>
              <p className="text-xs font-black uppercase tracking-wider">
                Live Order Incident & Escalation Feed Active
              </p>
              <p className="text-[11px] text-slate-300 mt-0.5">
                Showing real cancelled orders and orders stalled over 30 minutes for proactive dispute resolution.
              </p>
            </div>
          </div>

          {(platformSettings?.support_phone || platformSettings?.support_whatsapp) && (
            <div className="flex items-center gap-2 shrink-0">
              {platformSettings?.support_phone && (
                <a
                  href={`tel:${platformSettings.support_phone.replace(/\s+/g, '')}`}
                  className="px-3.5 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-[10px] font-black uppercase tracking-wider flex items-center gap-1.5"
                >
                  <Phone size={12} /> {platformSettings.support_phone}
                </a>
              )}
              {platformSettings?.support_whatsapp && (
                <a
                  href={getWhatsAppHref(platformSettings.support_whatsapp)}
                  target="_blank"
                  rel="noreferrer"
                  className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-[10px] font-black uppercase tracking-wider flex items-center gap-1.5"
                >
                  <MessageCircle size={12} /> WhatsApp Desk
                </a>
              )}
            </div>
          )}
        </div>
      )}

      {/* COMPLAINTS / INCIDENTS FEED */}
      <div className="space-y-4">
        {filteredList.length > 0 ? (
          filteredList.map((ticket) => {
            const isPending = ticket.status === 'Pending';
            const isInProgress = ticket.status === 'In Progress';

            return (
              <div
                key={ticket.id}
                className="bg-white border border-slate-200 p-4 sm:p-6 rounded-2xl shadow-sm hover:border-slate-300 transition-all"
              >
                <div className="flex justify-between items-start mb-3 gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <div
                      className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                        isPending
                          ? 'bg-rose-50 text-rose-600'
                          : isInProgress
                          ? 'bg-amber-50 text-amber-600'
                          : 'bg-emerald-50 text-emerald-600'
                      }`}
                    >
                      {isPending ? (
                        <AlertCircle size={20} />
                      ) : isInProgress ? (
                        <Clock size={20} />
                      ) : (
                        <CheckCircle2 size={20} />
                      )}
                    </div>
                    <div className="min-w-0">
                      <h3 className="font-black text-slate-900 text-sm uppercase truncate">
                        {ticket.subject}
                      </h3>
                      <p className="text-[11px] font-bold text-slate-500 mt-0.5 truncate">
                        {ticket.user_name}
                        {ticket.user_role ? ` · ${ticket.user_role}` : ''}
                        {ticket.order_id ? ` · Order #${ticket.order_id}` : ` · ${ticket.id}`}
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
                    className={`text-[10px] font-black uppercase px-2.5 py-1 rounded-lg border shrink-0 ${
                      isPending
                        ? 'bg-rose-50 text-rose-700 border-rose-200'
                        : isInProgress
                        ? 'bg-amber-50 text-amber-700 border-amber-200'
                        : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                    }`}
                  >
                    {ticket.status}
                  </span>
                </div>

                <p className="text-slate-700 text-xs font-medium leading-relaxed mb-4 bg-slate-50 p-4 rounded-xl break-words">
                  {ticket.message}
                </p>

                {ticket.reply_message && (
                  <div className="mb-4 px-4 py-3 rounded-xl bg-indigo-50/70 border border-indigo-100 text-xs text-indigo-900">
                    <span className="font-black uppercase text-[10px] tracking-wider text-indigo-600 block mb-0.5">
                      Resolution Note
                    </span>
                    {ticket.reply_message}
                  </div>
                )}

                {/* Contact & Action Bar */}
                <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-slate-100">
                  <div className="flex flex-wrap items-center gap-2 text-[11px] font-bold text-slate-600">
                    {ticket.user_phone && (
                      <a
                        href={`tel:${ticket.user_phone.replace(/\s+/g, '')}`}
                        className="px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 flex items-center gap-1.5 transition-colors"
                      >
                        <User size={12} /> {ticket.user_phone}
                      </a>
                    )}
                    {ticket.vendor_phone && (
                      <a
                        href={`tel:${ticket.vendor_phone.replace(/\s+/g, '')}`}
                        className="px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 flex items-center gap-1.5 transition-colors"
                      >
                        <Store size={12} /> {ticket.vendor_name || 'Vendor'}
                      </a>
                    )}
                    {ticket.rider_phone && (
                      <a
                        href={`tel:${ticket.rider_phone.replace(/\s+/g, '')}`}
                        className="px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 flex items-center gap-1.5 transition-colors"
                      >
                        <Bike size={12} /> {ticket.rider_name || 'Rider'}
                      </a>
                    )}
                  </div>

                  <div className="flex flex-wrap justify-end gap-2 ml-auto">
                    {ticket._source === 'ticket' ? (
                      <button
                        type="button"
                        onClick={() => setSelectedTicket(ticket)}
                        className="px-4 py-2 text-[10px] font-black uppercase text-indigo-600 bg-indigo-50 hover:bg-indigo-100 rounded-xl flex items-center gap-1.5 min-h-[38px] cursor-pointer"
                      >
                        <MessageSquare size={14} /> Reply & Settle
                      </button>
                    ) : (
                      ticket.raw_status &&
                      !['CANCELLED', 'REJECTED', 'FAILED'].includes(ticket.raw_status) && (
                        <button
                          type="button"
                          onClick={() => handleCancelStuckOrder(ticket)}
                          className="px-4 py-2 text-[10px] font-black uppercase text-rose-600 bg-rose-50 hover:bg-rose-100 rounded-xl flex items-center gap-1.5 min-h-[38px] cursor-pointer"
                        >
                          Cancel Stuck Order
                        </button>
                      )
                    )}

                    {ticket.status !== 'Resolved' && (
                      <button
                        type="button"
                        onClick={() => handleResolveDirect(ticket)}
                        className="px-4 py-2 bg-slate-900 text-white rounded-xl text-[10px] font-black uppercase tracking-widest hover:bg-emerald-600 transition-colors flex items-center gap-1.5 min-h-[38px] cursor-pointer"
                      >
                        <CheckCircle2 size={14} />{' '}
                        {ticket._source === 'order_incident' ? 'Mark Reviewed' : 'Quick Resolve'}
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })
        ) : sourceMode === 'unavailable' ? (
          <div className="text-center py-20 bg-white border border-dashed border-amber-200 rounded-2xl px-6">
            <div className="w-16 h-16 bg-amber-50 rounded-full flex items-center justify-center mx-auto mb-4 text-amber-600">
              <AlertCircle size={32} />
            </div>
            <h3 className="text-lg font-black text-slate-900 uppercase">
              Unable to Sync Support Feed
            </h3>
            <p className="text-xs font-medium text-slate-500 max-w-md mx-auto mt-2">
              Please verify your network connection and click refresh to reload disputes and order incidents.
            </p>
            <button
              type="button"
              onClick={() => fetchComplaints(true)}
              className="mt-5 px-5 py-2.5 rounded-xl bg-slate-900 text-white text-xs font-black uppercase tracking-wider hover:bg-indigo-600 transition-colors cursor-pointer"
            >
              Retry Sync
            </button>
          </div>
        ) : (
          <div className="text-center py-24 bg-white border border-dashed border-slate-200 rounded-2xl">
            <div className="w-16 h-16 bg-emerald-50 rounded-full flex items-center justify-center mx-auto mb-4 text-emerald-500">
              <CheckCircle2 size={32} />
            </div>
            <h3 className="text-lg font-black text-slate-900 uppercase">Inbox Clear</h3>
            <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest mt-1">
              No matching disputes or order incidents found
            </p>
          </div>
        )}
      </div>

      {/* TICKET REPLY & RESOLUTION MODAL */}
      {selectedTicket && (
        <ReplyTicketModal
          isOpen={Boolean(selectedTicket)}
          ticket={selectedTicket}
          activeEndpoint={activeEndpoint}
          onClose={() => setSelectedTicket(null)}
          onSuccess={(updatedTicket) => {
            setComplaints((prev) =>
              prev.map((c) => (c.id === updatedTicket.id ? { ...c, ...updatedTicket } : c))
            );
            setSelectedTicket(null);
          }}
        />
      )}
    </div>
  );
}

function ReplyTicketModal({ isOpen, ticket, activeEndpoint, onClose, onSuccess }) {
  const toast = useToast();

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: zodResolver(supportTicketReplySchema),
    defaultValues: {
      replyMessage: '',
      status: 'Resolved',
      actionTaken: 'Contacted user via phone and resolved dispute.',
      refundAmount: '',
    },
    mode: 'onTouched',
  });

  const onSubmit = async (values) => {
    try {
      const token = localStorage.getItem('token');
      const headers = {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      };
      const base = activeEndpoint || 'admin/complaints';

      const payload = {
        replyMessage: values.replyMessage,
        reply_message: values.replyMessage,
        resolution_note: values.replyMessage,
        status: values.status.toUpperCase().replace(/\s+/g, '_'),
        actionTaken: values.actionTaken,
        refundAmount: values.refundAmount ? Number(values.refundAmount) : 0,
      };

      let res = await fetch(`${API_URL}/${base}/${ticket.id}/reply`, {
        method: 'POST',
        headers,
        body: JSON.stringify(payload),
      });

      if (!res.ok && (res.status === 404 || res.status === 405)) {
        res = await fetch(`${API_URL}/${base}/${ticket.id}`, {
          method: 'PATCH',
          headers,
          body: JSON.stringify(payload),
        });
      }

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(
          data.message || data.error || 'Could not dispatch dispute reply on server.',
          'Reply Failed'
        );
        return;
      }

      const refundNote = values.refundAmount
        ? ` (Compensation: ${Number(values.refundAmount).toLocaleString()} XAF credited)`
        : '';
      toast.success(
        `Support reply dispatched to ${ticket.user_name}${refundNote}.`,
        'Response Sent'
      );
      onSuccess({
        id: ticket.id,
        status: values.status,
        reply_message: values.replyMessage,
      });
    } catch {
      toast.error('Network error sending ticket reply. Please retry.', 'Connection Error');
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm animate-in fade-in">
      <div className="bg-white w-full max-w-lg rounded-3xl overflow-hidden shadow-2xl animate-in zoom-in-95 max-h-[90vh] flex flex-col">
        <div className="p-6 bg-slate-50 border-b border-slate-100 flex justify-between items-center shrink-0">
          <div>
            <h3 className="text-xl font-black uppercase text-slate-900">Resolve Dispute Ticket</h3>
            <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest mt-0.5">
              Ticket #{ticket.id} · {ticket.user_name}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 flex items-center justify-center bg-slate-200 text-slate-500 hover:bg-rose-100 hover:text-rose-500 rounded-full transition-colors cursor-pointer"
          >
            <X size={16} />
          </button>
        </div>

        <form onSubmit={handleSubmit(onSubmit)} className="p-6 space-y-4 overflow-y-auto flex-1">
          <div className="p-3 bg-slate-50 rounded-xl border border-slate-100 text-xs text-slate-600">
            <span className="font-bold block mb-1 uppercase text-[10px] text-slate-400 tracking-wider">
              Original Complaint:
            </span>
            {ticket.message}
          </div>

          <div>
            <FormLabel required htmlFor="replyMessage" hint="5 to 500 characters">
              Official Resolution Message
            </FormLabel>
            <textarea
              id="replyMessage"
              rows="4"
              placeholder="e.g. Hello, we apologize for the delivery delay. Our operations team contacted the kitchen and expedited priority delivery..."
              className={`w-full px-4 py-3 rounded-xl border text-sm font-medium text-slate-900 outline-none resize-none ${
                errors.replyMessage
                  ? 'border-rose-400 bg-rose-50/20'
                  : 'border-slate-200 focus:border-indigo-600'
              }`}
              {...register('replyMessage')}
            />
            <FormError message={errors.replyMessage?.message} />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <FormLabel required htmlFor="status">
                New Status
              </FormLabel>
              <select
                id="status"
                className="w-full px-4 py-3 rounded-xl border border-slate-200 text-sm font-bold text-slate-900 outline-none focus:border-indigo-600"
                {...register('status')}
              >
                <option value="Resolved">Resolved</option>
                <option value="In Progress">In Progress</option>
                <option value="Pending">Pending Customer Followup</option>
              </select>
              <FormError message={errors.status?.message} />
            </div>

            <div>
              <FormLabel htmlFor="refundAmount" hint="Optional Compensation">
                Refund (XAF)
              </FormLabel>
              <input
                id="refundAmount"
                type="number"
                placeholder="e.g. 2000"
                className={`w-full px-4 py-3 rounded-xl border text-sm font-bold text-slate-900 outline-none ${
                  errors.refundAmount
                    ? 'border-rose-400 bg-rose-50/20'
                    : 'border-slate-200 focus:border-indigo-600'
                }`}
                {...register('refundAmount')}
              />
              <FormError message={errors.refundAmount?.message} />
            </div>
          </div>

          <div>
            <FormLabel htmlFor="actionTaken">Internal Operational Notes</FormLabel>
            <input
              id="actionTaken"
              type="text"
              placeholder="e.g. Dispatched replacement rider, issued MoMo wallet credit"
              className="w-full px-4 py-3 rounded-xl border border-slate-200 text-sm font-medium text-slate-900 outline-none focus:border-indigo-600"
              {...register('actionTaken')}
            />
          </div>

          <div className="pt-2">
            <button
              type="submit"
              disabled={isSubmitting}
              className="w-full py-4 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl font-black uppercase tracking-widest text-xs flex items-center justify-center gap-2 cursor-pointer shadow-lg shadow-indigo-600/20"
            >
              {isSubmitting ? <Loader2 size={16} className="animate-spin" /> : <Send size={16} />}
              Send Official Response & Settle
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}