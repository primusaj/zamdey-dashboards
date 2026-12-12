import React, { useState, useEffect, useCallback } from 'react';
import { 
  Search, MapPin, Phone, Mail,
  Store, Power, Edit2, Check, X, Loader2, ShieldAlert, Trash2, PowerOff, Plus
} from 'lucide-react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useToast } from '../context/ToastContext';
import { restaurantPartnerSchema, commissionRateSchema } from '../schemas';
import { FormError, FormLabel } from '../components/FormField';

import { API_URL } from '../config';

export default function Restaurants({ locations = [] }) {
  const toast = useToast();
  const [restaurants, setRestaurants] = useState([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState('ALL');
  const [search, setSearch] = useState('');

  // 🛠️ EDIT COMMISSION STATE
  const [editingId, setEditingId] = useState(null);
  const [editValue, setEditValue] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [isOnboardModalOpen, setIsOnboardModalOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState(null);

  // 🔄 FETCH
  const fetchRestaurants = useCallback(async () => {
    try {
      const token = localStorage.getItem('token');
      const headers = { 'Authorization': `Bearer ${token}` };
      const [res, usersRes] = await Promise.all([
        fetch(`${API_URL}/admin/restaurants`, { headers }),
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

      if (res.ok) {
        const data = await res.json();
        const list = Array.isArray(data) ? data : data?.restaurants || [];
        setRestaurants(
          list.map((r) => ({
            ...r,
            email:
              r.email ||
              r.owner_email ||
              r.user?.email ||
              (r.user_id ? userEmailById.get(String(r.user_id)) : '') ||
              '',
            account_status: String(r.account_status || r.status || 'ACTIVE').toUpperCase(),
          }))
        );
      } else {
        toast.error('Could not load restaurant partners.', 'Sync Failed');
      }
    } catch (error) {
      console.error("Fetch Error:", error);
      toast.error('Network error loading restaurant partners.', 'Connection Error');
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    fetchRestaurants();
  }, [fetchRestaurants]);

  // ✏️ COMMISSION EDIT
  const handleStartEdit = (r) => {
    setEditingId(r.id);
    setEditValue((r.food_commission_rate ?? r.commission_rate ?? 20).toString());
  };

  const handleSaveEdit = async (id) => {
    const parsed = commissionRateSchema.safeParse({ commission_rate: editValue });
    if (!parsed.success) {
      toast.warning(parsed.error.issues[0]?.message || "Commission rate must be between 0 and 100%.", "Invalid Rate");
      return;
    }

    const rate = parsed.data.commission_rate;
    setIsSaving(true);
    try {
      const token = localStorage.getItem('token');
      const res = await fetch(`${API_URL}/admin/restaurants/${id}/commission`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
        body: JSON.stringify({ rate })
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(data.message || "Failed to update commission rate.", "Update Failed");
        return;
      }

      setRestaurants(prev => prev.map(r => r.id === id ? { ...r, commission_rate: rate, food_commission_rate: rate } : r));
      setEditingId(null);
      toast.success(`Commission rate updated to ${rate}%.`, "Commission Saved");
    } catch {
      toast.error("Network error updating commission rate. Please retry.", "Connection Error");
    } finally {
      setIsSaving(false);
    }
  };

  // 🛑 SUSPEND / ACTIVATE
  const handleToggleSuspend = async (restaurant) => {
    const prevRestaurants = [...restaurants];
    const currentStatus = String(restaurant.account_status || 'ACTIVE').toUpperCase();
    const isSuspending = currentStatus === 'ACTIVE';
    const nextStatus = isSuspending ? 'SUSPENDED' : 'ACTIVE';

    setRestaurants(prev => prev.map(r => r.id === restaurant.id ? { ...r, account_status: nextStatus } : r));

    try {
      const token = localStorage.getItem('token');
      const endpoint = isSuspending ? '/admin/approvals/suspend' : '/admin/approvals/approve';

      const payload = isSuspending
        ? { profile_id: restaurant.id, type: 'RESTAURANT' }
        : {
            profile_id: restaurant.id,
            type: 'RESTAURANT',
            commission_rate: restaurant.food_commission_rate ?? restaurant.commission_rate ?? 20,
            zone_id: restaurant.zone_id,
          };

      const res = await fetch(`${API_URL}${endpoint}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
        body: JSON.stringify(payload)
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setRestaurants(prevRestaurants);
        toast.error(data.message || "Failed to update restaurant account status.", "Status Error");
        return;
      }

      toast.info(
        `Storefront "${restaurant.name || restaurant.restaurant_name}" is now ${isSuspending ? 'Suspended' : 'Active'}.`,
        "Partner Status"
      );
    } catch {
      setRestaurants(prevRestaurants);
      toast.error("Network error updating partner status.", "Connection Error");
    }
  };

  // 🗑️ DELETE
  const handleDelete = async (id, name) => {
    if (!id) {
      toast.error(`Missing vendor ID for "${name}". Refresh the page and retry.`, 'Delete Failed');
      return;
    }
    const prevRestaurants = [...restaurants];
    setRestaurants(prev => prev.filter(r => r.id !== id));

    try {
      const token = localStorage.getItem('token');
      const res = await fetch(`${API_URL}/admin/restaurants/${id}`, {
        method: 'DELETE',
        headers: { 'Authorization': `Bearer ${token}` }
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setRestaurants(prevRestaurants);
        const serverMsg = data.message || data.error;
        const hint =
          res.status === 500 || serverMsg === 'Delete failed'
            ? `Backend rejected deletion for "${name}" (this vendor likely has linked menu items, orders, or transactions). Deploy the backend deleteRestaurant fix or use Suspend instead.`
            : serverMsg || `Could not delete "${name}".`;
        toast.error(hint, "Delete Failed");
        return;
      }
      toast.success(`"${name}" deleted from platform database.`, "Restaurant Removed");
    } catch {
      setRestaurants(prevRestaurants);
      toast.error(`Network error deleting "${name}". Please retry.`, "Connection Error");
    }
  };

  // 🔍 FILTER LOGIC
  const filtered = restaurants.filter(r => {
    const q = search.trim().toLowerCase();
    const matchesSearch =
      !q ||
      (r.name || r.restaurant_name || "").toLowerCase().includes(q) ||
      (r.email || "").toLowerCase().includes(q) ||
      (r.phone || "").toLowerCase().includes(q);
    const statusNorm = String(r.account_status || 'ACTIVE').toUpperCase();
    const matchesFilter =
      filter === 'ALL' ? true :
      filter === 'OPEN' ? r.is_open :
      filter === 'CLOSED' ? !r.is_open :
      filter === 'PENDING' ? statusNorm === 'PENDING' :
      filter === 'SUSPENDED' ? statusNorm === 'SUSPENDED' : true;
    return matchesSearch && matchesFilter;
  });

  const activeCount = restaurants.filter(r => r.is_open).length;

  if (loading) return (
    <div className="flex h-96 items-center justify-center flex-col">
       <Loader2 className="animate-spin text-slate-300 mb-4" size={40} />
       <p className="text-xs font-bold text-slate-400 uppercase tracking-widest">Loading Vendors...</p>
    </div>
  );

  return (
    <div className="max-w-7xl mx-auto space-y-8 animate-in fade-in duration-500 pb-20 font-sans">
      
      {/* 🔝 HEADER & STATS */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 border-b-2 border-slate-900 pb-6">
        <div>
           <h1 className="text-2xl sm:text-3xl font-black text-slate-900 uppercase tracking-tighter italic leading-none">
              Partner Network
           </h1>
           <p className="text-[10px] text-slate-400 font-bold uppercase tracking-widest mt-2">
              Managing {restaurants.length} Locations • <span className="text-emerald-500">{activeCount} Online Now</span>
           </p>
        </div>

        {/* CONTROLS */}
        <div className="flex flex-col sm:flex-row gap-3 w-full sm:w-auto items-stretch sm:items-center">
           <button 
             type="button"
             onClick={() => setIsOnboardModalOpen(true)}
             className="px-4 py-2.5 rounded-xl font-bold text-white bg-indigo-600 hover:bg-indigo-700 flex items-center justify-center gap-1.5 shadow-md text-xs uppercase tracking-wider min-h-[44px] cursor-pointer"
           >
             <Plus size={16} /> Add Partner
           </button>

           <div className="relative w-full sm:w-64">
             <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" size={16} />
             <input 
               type="text" 
               placeholder="Search partners..." 
               value={search} 
               onChange={(e) => setSearch(e.target.value)} 
               className="w-full pl-10 pr-4 py-2 bg-white border border-slate-200 rounded-xl text-sm font-bold text-slate-700 outline-none focus:border-indigo-500 min-h-[44px]" 
             />
           </div>
           
           <div className="flex bg-slate-100 p-1 rounded-xl w-full sm:w-auto overflow-x-auto">
              {['ALL', 'OPEN', 'CLOSED', 'PENDING', 'SUSPENDED'].map(f => (
                <button 
                  key={f} 
                  type="button"
                  onClick={() => setFilter(f)} 
                  className={`flex-1 sm:flex-none px-3.5 py-2 rounded-lg text-[10px] font-black uppercase transition-all min-h-[40px] whitespace-nowrap cursor-pointer ${
                    filter === f ? 'bg-white shadow-sm text-indigo-600 font-bold' : 'text-slate-400 hover:text-slate-600'
                  }`}
                >
                  {f}
                </button>
              ))}
           </div>
        </div>
      </div>

      {/* 🏬 GRID VIEW */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
         {filtered.map(restaurant => {
            const accountStatus = String(restaurant.account_status || 'ACTIVE').toUpperCase();
            const isInactive = accountStatus !== 'ACTIVE';
            return (
            <div key={restaurant.id} className={`bg-white border rounded-2xl sm:rounded-[24px] p-4 sm:p-6 shadow-sm hover:shadow-xl transition-all group relative overflow-hidden ${accountStatus === 'SUSPENDED' ? 'border-rose-200 bg-rose-50/30' : accountStatus === 'PENDING' ? 'border-amber-200 bg-amber-50/20' : 'border-slate-200'}`}>
               
               {/* STATUS BADGES */}
               <div className="absolute top-4 right-4 flex gap-2">
                   {accountStatus === 'SUSPENDED' && (
                       <div className="px-2.5 py-1 rounded-md text-[9px] font-black uppercase tracking-widest border bg-rose-100 text-rose-600 border-rose-200 flex items-center gap-1">
                          <ShieldAlert size={10}/> Suspended
                       </div>
                   )}
                   {accountStatus === 'PENDING' && (
                       <div className="px-2.5 py-1 rounded-md text-[9px] font-black uppercase tracking-widest border bg-amber-100 text-amber-700 border-amber-200 flex items-center gap-1">
                          <ShieldAlert size={10}/> Pending
                       </div>
                   )}
                   <div className={`px-2.5 py-1 rounded-md text-[9px] font-black uppercase tracking-widest border ${
                      restaurant.is_open ? 'bg-emerald-50 text-emerald-600 border-emerald-100' : 'bg-slate-50 text-slate-500 border-slate-100'
                   }`}>
                      {restaurant.is_open ? 'Open' : 'Closed'}
                   </div>
               </div>

               {/* MAIN INFO */}
               <div className="flex items-start gap-4 mb-6">
                  <div className={`w-16 h-16 rounded-2xl flex items-center justify-center font-black text-2xl uppercase shrink-0 ${accountStatus === 'SUSPENDED' ? 'bg-rose-100 text-rose-400' : accountStatus === 'PENDING' ? 'bg-amber-100 text-amber-600' : 'bg-slate-100 text-slate-400'}`}>
                      {(restaurant.name || restaurant.restaurant_name || "R").charAt(0)}
                  </div>
                  <div className="min-w-0 pr-16">
                     <h3 className={`font-black text-lg leading-tight mb-1 truncate ${accountStatus === 'SUSPENDED' ? 'text-rose-900 line-through decoration-rose-300' : 'text-slate-900'}`}>
                       {restaurant.name || restaurant.restaurant_name}
                     </h3>
                     <p className="text-xs text-slate-400 font-bold flex items-center gap-1 truncate">
                        <MapPin size={12} className="shrink-0" /> {restaurant.address || "Douala Central"}
                     </p>
                     {restaurant.phone && (
                       <p className="text-[10px] text-slate-400 font-bold flex items-center gap-1 mt-0.5 tabular-nums">
                         <Phone size={10} className="shrink-0" /> {restaurant.phone}
                       </p>
                     )}
                     {restaurant.email && (
                       <p className="text-[10px] text-indigo-600 font-bold flex items-center gap-1 mt-0.5 truncate">
                         <Mail size={10} className="shrink-0" /> {restaurant.email}
                       </p>
                     )}
                  </div>
               </div>

               {/* METRICS GRID */}
               <div className="grid grid-cols-2 gap-3 mb-6">
                  {/* 🛡️ DYNAMIC COMMISSION BOX */}
                  <div className={`p-3 rounded-xl border transition-colors ${editingId === restaurant.id ? 'bg-indigo-50 border-indigo-200' : 'bg-slate-50 border-slate-100'}`}>
                     <div className="text-[9px] font-black text-slate-400 uppercase mb-1 flex justify-between items-center">
                        <span>Commission</span>
                        {editingId !== restaurant.id && (
                           <button type="button" onClick={() => handleStartEdit(restaurant)} className="text-slate-400 hover:text-indigo-600 cursor-pointer">
                             <Edit2 size={12} />
                           </button>
                        )}
                     </div>
                     {editingId === restaurant.id ? (
                        <div className="flex items-center gap-2 mt-1">
                           <input 
                             type="number" 
                             value={editValue} 
                             onChange={(e) => setEditValue(e.target.value)} 
                             className="w-16 text-sm font-black text-indigo-700 bg-white rounded border border-indigo-200 px-1 outline-none" 
                             autoFocus 
                           />
                           <span className="text-[10px] font-bold text-indigo-400">%</span>
                           <button type="button" onClick={() => handleSaveEdit(restaurant.id)} disabled={isSaving} className="text-emerald-600 hover:scale-110 transition-transform cursor-pointer">
                              {isSaving ? <Loader2 size={16} className="animate-spin"/> : <Check size={16} />}
                           </button>
                           <button type="button" onClick={() => setEditingId(null)} className="text-rose-500 hover:scale-110 transition-transform cursor-pointer">
                             <X size={16} />
                           </button>
                        </div>
                     ) : (
                        <p className="text-lg font-black text-indigo-700">{restaurant.food_commission_rate ?? restaurant.commission_rate ?? 20}%</p>
                     )}
                  </div>

                  <div className="p-3 bg-slate-50 rounded-xl border border-slate-100">
                     <p className="text-[9px] font-black text-slate-400 uppercase mb-1">Total Sales</p>
                     <p className="text-lg font-black text-slate-900">{(restaurant.total_revenue || 0).toLocaleString()} <span className="text-[10px] text-slate-400">XAF</span></p>
                  </div>
               </div>

               {/* ACTIONS */}
               <div className="flex items-center justify-between pt-4 border-t border-slate-100">
                  <div className="flex gap-2">
                     <button 
                       type="button"
                       onClick={() => handleToggleSuspend(restaurant)} 
                       className={`p-2.5 rounded-xl border text-xs font-bold transition-colors cursor-pointer flex items-center gap-1.5 ${
                         isInactive 
                           ? 'bg-emerald-50 text-emerald-600 border-emerald-200 hover:bg-emerald-100' 
                           : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-rose-50 hover:text-rose-600'
                       }`}
                       title={isInactive ? 'Activate Store' : 'Suspend Store'}
                     >
                        {isInactive ? <Power size={14}/> : <PowerOff size={14}/>}
                        <span className="text-[10px] uppercase font-black">{isInactive ? 'Activate' : 'Suspend'}</span>
                     </button>
                  </div>

                  <button 
                    type="button"
                    onClick={() => setDeleteTarget({ id: restaurant.id, name: restaurant.name || restaurant.restaurant_name || 'Vendor' })} 
                    className="p-2.5 text-slate-400 hover:text-rose-500 hover:bg-rose-50 rounded-xl transition-colors cursor-pointer"
                    title="Delete Vendor"
                  >
                     <Trash2 size={16} />
                  </button>
               </div>
            </div>
            );
         })}
      </div>

      {/* ONBOARD MODAL */}
      {isOnboardModalOpen && (
        <OnboardPartnerModal 
          isOpen={isOnboardModalOpen}
          zones={locations}
          onClose={() => setIsOnboardModalOpen(false)}
          onSuccess={async (newPartner) => {
            if (newPartner?.id) {
              setRestaurants(prev => [newPartner, ...prev]);
            }
            setIsOnboardModalOpen(false);
            await fetchRestaurants();
          }}
        />
      )}

      {/* DELETE CONFIRMATION MODAL */}
      {deleteTarget && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm">
          <div className="bg-white w-full max-w-sm rounded-3xl p-6 shadow-2xl border border-slate-100 space-y-5">
            <div>
              <h3 className="text-lg font-black text-slate-900 uppercase">Delete Vendor?</h3>
              <p className="text-xs text-slate-500 mt-1">
                Remove <span className="font-bold text-slate-800">{deleteTarget.name}</span> from the platform database? This cannot be undone.
              </p>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                className="py-3 rounded-xl bg-slate-100 text-slate-700 text-xs font-black uppercase cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  const target = deleteTarget;
                  setDeleteTarget(null);
                  handleDelete(target.id, target.name);
                }}
                className="py-3 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-black uppercase cursor-pointer"
              >
                Delete
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function OnboardPartnerModal({ isOpen, zones = [], onClose, onSuccess }) {
  const toast = useToast();

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: zodResolver(restaurantPartnerSchema),
    defaultValues: {
      name: '',
      owner_name: '',
      email: '',
      password: '',
      phone: '',
      address: '',
      zone_id: zones[0]?.id || '',
      commission_rate: 20,
    },
    mode: 'onTouched',
  });

  const onSubmit = async (values) => {
    try {
      const token = localStorage.getItem('token');
      const payload = {
        restaurant_name: values.name,
        full_name: values.owner_name || values.name,
        email: values.email,
        password: values.password,
        phone: values.phone,
        address: values.address,
        zone_id: values.zone_id,
        commission_rate: values.commission_rate,
      };
      const res = await fetch(`${API_URL}/admin/restaurants`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
        body: JSON.stringify(payload),
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(
          data.message ||
            (res.status === 404
              ? 'Direct restaurant creation is not enabled on the server. Partners must apply via the signup portal and be approved in Approvals.'
              : 'Failed to register partner storefront.'),
          'Onboarding Error'
        );
        return;
      }

      const raw = data.restaurant || data;
      const partner = raw?.id
        ? {
            id: raw.id,
            name: raw.restaurant_name || values.name,
            restaurant_name: raw.restaurant_name || values.name,
            phone: raw.phone || values.phone,
            address: raw.address || values.address,
            commission_rate: Number(raw.food_commission_rate ?? values.commission_rate),
            is_open: raw.is_open ?? true,
            account_status: raw.account_status || 'ACTIVE',
            total_revenue: 0,
          }
        : null;

      toast.success(`Partner "${values.name}" successfully onboarded!`, 'Partner Created');
      onSuccess(partner);
    } catch {
      toast.error('Network error registering partner storefront. Please retry.', 'Connection Error');
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center z-[100] p-4 animate-in zoom-in-95">
      <div className="bg-white rounded-3xl p-6 sm:p-8 w-full max-w-lg shadow-2xl relative max-h-[90vh] overflow-y-auto">
        <div className="flex justify-between items-center mb-6">
          <div>
            <h3 className="text-xl font-black text-slate-900 uppercase italic">Onboard Food Merchant</h3>
            <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest mt-0.5">Register new restaurant partner storefront</p>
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
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <FormLabel required htmlFor="name">Business / Brand Name</FormLabel>
              <input 
                id="name"
                type="text"
                placeholder="e.g. Saveurs du Terroir"
                className={`w-full px-4 py-3 rounded-xl border text-sm font-bold text-slate-900 outline-none ${
                  errors.name ? 'border-rose-400 bg-rose-50/20' : 'border-slate-200 focus:border-indigo-600'
                }`}
                {...register('name')}
              />
              <FormError message={errors.name?.message} />
            </div>

            <div>
              <FormLabel htmlFor="owner_name">Owner Full Name</FormLabel>
              <input 
                id="owner_name"
                type="text"
                placeholder="Optional"
                className={`w-full px-4 py-3 rounded-xl border text-sm font-bold text-slate-900 outline-none ${
                  errors.owner_name ? 'border-rose-400 bg-rose-50/20' : 'border-slate-200 focus:border-indigo-600'
                }`}
                {...register('owner_name')}
              />
              <FormError message={errors.owner_name?.message} />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <FormLabel required htmlFor="vendor_email">Login Email</FormLabel>
              <input 
                id="vendor_email"
                type="email"
                placeholder="vendor@zamdey.com"
                className={`w-full px-4 py-3 rounded-xl border text-sm font-bold text-slate-900 outline-none ${
                  errors.email ? 'border-rose-400 bg-rose-50/20' : 'border-slate-200 focus:border-indigo-600'
                }`}
                {...register('email')}
              />
              <FormError message={errors.email?.message} />
            </div>

            <div>
              <FormLabel required htmlFor="vendor_password">Temporary Password</FormLabel>
              <input 
                id="vendor_password"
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
            <FormLabel required htmlFor="phone">Contact Phone Line</FormLabel>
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

          <div>
            <FormLabel required htmlFor="address">Physical Street Address</FormLabel>
            <input 
              id="address"
              type="text"
              placeholder="e.g. Rue des Palmiers, Akwa, Douala"
              className={`w-full px-4 py-3 rounded-xl border text-sm font-bold text-slate-900 outline-none ${
                errors.address ? 'border-rose-400 bg-rose-50/20' : 'border-slate-200 focus:border-indigo-600'
              }`}
              {...register('address')}
            />
            <FormError message={errors.address?.message} />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <FormLabel required htmlFor="zone_id">Operating Zone</FormLabel>
              <select 
                id="zone_id"
                className="w-full px-4 py-3 rounded-xl border border-slate-200 text-sm font-bold text-slate-900 outline-none focus:border-indigo-600"
                {...register('zone_id')}
              >
                <option value="">Select Zone...</option>
                {zones.map((z) => (
                  <option key={z.id} value={z.id}>{z.name}</option>
                ))}
              </select>
              <FormError message={errors.zone_id?.message} />
            </div>

            <div>
              <FormLabel required htmlFor="commission_rate" hint="% on food sales">
                Commission (%)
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
          </div>

          <div className="pt-3">
            <button 
              type="submit" 
              disabled={isSubmitting}
              className="w-full py-4 bg-indigo-600 text-white font-black text-xs uppercase tracking-widest rounded-2xl hover:bg-indigo-700 shadow-lg shadow-indigo-200 cursor-pointer flex items-center justify-center gap-2"
            >
              {isSubmitting ? <Loader2 size={16} className="animate-spin" /> : 'Register Storefront'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}