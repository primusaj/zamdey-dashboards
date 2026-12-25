import React, { useState, useEffect, useRef, useCallback } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { 
  Store, MapPin, Phone, Save, Power, 
  ShieldCheck, Loader2, Clock, 
  Tag, AlignLeft, Camera, UploadCloud, Wallet, AlertCircle, RefreshCw 
} from 'lucide-react';
import { useToast } from '../../context/ToastContext';
import { momoNumberRegex, phoneRegex } from '../../schemas';
import { FormError, FormLabel } from '../../components/FormField';

import { API_URL, BASE_URL, notifySessionExpired, getFriendlyErrorMessage } from '../../config';

const restaurantStoreSchema = z.object({
  slogan: z.string().trim().max(100, 'Slogan cannot exceed 100 characters').optional().or(z.literal('')),
  description: z.string().trim().max(500, 'Description cannot exceed 500 characters').optional().or(z.literal('')),
  tags: z.string().trim().max(150, 'Tags list cannot exceed 150 characters').optional().or(z.literal('')),
  operating_hours: z
    .string()
    .trim()
    .min(3, 'Specify operating hours (e.g., 08:00 AM - 10:00 PM)'),
  prep_time: z
    .string()
    .trim()
    .min(2, 'Specify estimated preparation time (e.g. 15-25 min)'),
  phone: z
    .string()
    .trim()
    .min(1, 'Store dispatch phone line is required')
    .refine((val) => phoneRegex.test(val.replace(/\s+/g, '')), {
      message: 'Please enter a valid phone number (e.g., 670 123 456)',
    }),
  zone_id: z.string().min(1, 'Please designate a delivery operating zone'),
  minimum_order_value: z
    .coerce
    .number({ error: 'Minimum order must be a valid number' })
    .min(0, 'Minimum order cannot be negative'),
  momo_provider: z.enum(['MTN', 'ORANGE', '']).optional().default(''),
  momo_number: z
    .string()
    .trim()
    .optional()
    .or(z.literal(''))
    .refine((val) => !val || momoNumberRegex.test(val.replace(/\s+/g, '')), {
      message: 'Enter a valid 9-digit Mobile Money number (e.g. 670 123 456)',
    }),
  momo_account_name: z
    .string()
    .trim()
    .max(80, 'Account holder name cannot exceed 80 characters')
    .optional()
    .or(z.literal('')),
}).superRefine((val, ctx) => {
  const hasAnyMoMo = Boolean(val.momo_number || val.momo_account_name);
  if (!hasAnyMoMo) return;
  if (!val.momo_provider) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message: 'Select MTN or Orange Money as your payout provider',
      path: ['momo_provider'],
    });
  }
  if (!val.momo_number) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message: 'Enter your 9-digit Mobile Money payout number',
      path: ['momo_number'],
    });
  }
  if (!val.momo_account_name || val.momo_account_name.trim().length < 3) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message: 'Enter the registered MoMo account holder full name',
      path: ['momo_account_name'],
    });
  }
});

export default function RestaurantSettings({ zones = [] }) {
  const toast = useToast();
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [saving, setSaving] = useState(false);
  const [isOpen, setIsOpen] = useState(false);
  const [restaurantName, setRestaurantName] = useState('Mama Put Kitchen');
  const [commissionRate, setCommissionRate] = useState(20);
  
  // File References for UI Preview
  const [logoPreview, setLogoPreview] = useState(null);
  const [coverPreview, setCoverPreview] = useState(null);
  const [logoFile, setLogoFile] = useState(null);
  const [coverFile, setCoverFile] = useState(null);
  const logoInputRef = useRef(null);
  const coverInputRef = useRef(null);
  const fetchAbortRef = useRef(null);
  const createdUrlsRef = useRef([]);

  useEffect(() => {
    const urls = createdUrlsRef.current;
    return () => {
      fetchAbortRef.current?.abort();
      urls.forEach((url) => URL.revokeObjectURL(url));
    };
  }, []);

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm({
    resolver: zodResolver(restaurantStoreSchema),
    defaultValues: {
      slogan: '',
      description: '',
      tags: '',
      operating_hours: '08:00 AM - 10:00 PM',
      prep_time: '20-30 min',
      phone: '',
      zone_id: '',
      minimum_order_value: 0,
      momo_provider: 'MTN',
      momo_number: '',
      momo_account_name: '',
    },
    mode: 'onTouched',
  });

  const [logoImgError, setLogoImgError] = useState(false);
  const [coverImgError, setCoverImgError] = useState(false);

  const formatImageUrl = useCallback((url) => {
    if (!url || typeof url !== 'string') return null;
    if (url.startsWith('http') || url.startsWith('data:') || url.startsWith('blob:')) return url;
    const cleanUrl = url.replace(/\\/g, '/').replace(/^\/+/, '');
    return `${BASE_URL}/${cleanUrl}`;
  }, []);

  const applyProfileToState = useCallback(
    (rawData, preserveFiles = false, fallbackZoneId = '') => {
      const data = rawData?.profile || rawData?.restaurant || rawData;
      if (!data || typeof data !== 'object') return;

      setRestaurantName(data.restaurant_name || data.name || 'Mama Put Kitchen');
      setCommissionRate(data.food_commission_rate ?? data.commission_rate ?? 20);
      setIsOpen(Boolean(data.is_open));

      reset({
        slogan: data.slogan || '',
        description: data.description || '',
        tags: Array.isArray(data.tags) ? data.tags.join(', ') : (data.tags || ''),
        operating_hours: data.operating_hours || '08:00 AM - 10:00 PM',
        prep_time: data.prep_time || '20-30 min',
        phone: data.phone || '',
        zone_id: data.zone_id || fallbackZoneId || '',
        minimum_order_value: data.minimum_order_value ?? 0,
        momo_provider: String(data.momo_provider || '').toUpperCase().includes('ORANGE') ? 'ORANGE' : 'MTN',
        momo_number: data.momo_number || '',
        momo_account_name: data.momo_account_name || '',
      });

      const logoPath = data.logo_url || data.logo || data.avatar_url;
      const coverPath = data.cover_image || data.cover_url || data.cover || data.banner_url;

      if (!preserveFiles) {
        if (logoPath) {
          setLogoPreview(formatImageUrl(logoPath));
          setLogoImgError(false);
        }
        if (coverPath) {
          setCoverPreview(formatImageUrl(coverPath));
          setCoverImgError(false);
        }
      }
    },
    [formatImageUrl, reset]
  );

  const fetchProfile = useCallback(async ({ silentOnError = false } = {}) => {
    fetchAbortRef.current?.abort();
    const controller = new AbortController();
    fetchAbortRef.current = controller;
    let timedOut = false;
    const timeoutId = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, 15000);
    try {
      const token = localStorage.getItem('token');
      if (!token) {
        setLoading(false);
        notifySessionExpired();
        return;
      }

      const res = await fetch(`${API_URL}/restaurant/profile`, {
        headers: { Authorization: `Bearer ${token}` },
        cache: 'no-store',
        signal: controller.signal,
      });

      if (res.ok) {
        const data = await res.json().catch(() => ({}));
        const firstRealZoneId =
          zones.find((z) => z?.id && !z._isFallback && !String(z.id).startsWith('zone-'))?.id || '';
        applyProfileToState(data, false, firstRealZoneId);
        setLoadError('');
      } else if (res.status === 401) {
        notifySessionExpired();
        setLoadError('HTTP 401: Session expired. Please sign in again.');
      } else if (!silentOnError) {
        const errBody = await res.json().catch(() => ({}));
        const safe = getFriendlyErrorMessage(
          errBody?.message || errBody?.error,
          'Could not load storefront profile settings.',
          res.status
        );
        const msg = `HTTP ${res.status}: ${safe}`;
        setLoadError(msg);
        toast.error(msg, 'Load Error');
      }
    } catch (error) {
      if ((error?.name === 'AbortError' && !timedOut) || silentOnError) return;
      console.error('Settings sync failed:', error);
      const msg = timedOut
        ? 'Request timed out loading storefront settings.'
        : 'Network error loading storefront settings.';
      setLoadError(msg);
      toast.error(msg, 'Connection Error');
    } finally {
      clearTimeout(timeoutId);
      if (fetchAbortRef.current === controller) {
        fetchAbortRef.current = null;
        setLoading(false);
      }
    }
  }, [applyProfileToState, toast, zones]);

  useEffect(() => {
    fetchProfile();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Handle Local File Selection & Preview Generation
  const handleImageChange = (e, type) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!file.type.startsWith('image/')) {
      toast.warning('Please select an image file (PNG, JPG, WEBP).', 'Invalid File');
      return;
    }

    if (file.size > 5 * 1024 * 1024) {
      toast.warning('Image must be under 5MB in size.', 'File Too Large');
      return;
    }

    const previewUrl = URL.createObjectURL(file);
    createdUrlsRef.current.push(previewUrl);
    
    if (type === 'logo') {
      setLogoPreview(previewUrl);
      setLogoImgError(false);
      setLogoFile(file);
      toast.info('Logo updated in preview. Click "Publish Storefront" to save.', 'New Logo Selected');
    } else {
      setCoverPreview(previewUrl);
      setCoverImgError(false);
      setCoverFile(file);
      toast.info('Cover banner updated in preview. Click "Publish Storefront" to save.', 'New Cover Selected');
    }
  };

  const onSubmit = async (values) => {
    setSaving(true);

    try {
      const token = localStorage.getItem('token');
      
      const formattedTags = values.tags
        ? values.tags.split(',').map(tag => tag.trim()).filter(Boolean)
        : [];

      const payload = new FormData();
      payload.append('phone', values.phone);
      payload.append('zone_id', values.zone_id);
      payload.append('slogan', values.slogan || '');
      payload.append('description', values.description || '');
      payload.append('operating_hours', values.operating_hours);
      payload.append('prep_time', values.prep_time);
      payload.append('tags', JSON.stringify(formattedTags));
      payload.append('minimum_order_value', parseFloat(values.minimum_order_value) || 0);
      const trimmedMomoNum = (values.momo_number || '').replace(/\s+/g, '');
      const trimmedMomoName = (values.momo_account_name || '').trim();
      if (values.momo_provider && (trimmedMomoNum || trimmedMomoName)) {
        payload.append('momo_provider', values.momo_provider);
      }
      payload.append('momo_number', trimmedMomoNum);
      payload.append('momo_account_name', trimmedMomoName);

      if (logoFile) payload.append('logo', logoFile);
      if (coverFile) payload.append('cover', coverFile);

      const res = await fetch(`${API_URL}/restaurant/profile`, {
        method: 'PUT',
        headers: { 
          'Authorization': `Bearer ${token}`
        },
        body: payload
      });

      const resData = await res.json().catch(() => ({}));
      if (res.ok) {
        setLogoFile(null);
        setCoverFile(null);
        applyProfileToState(resData, false, values.zone_id);
        await fetchProfile({ silentOnError: true });
        toast.success("Storefront settings and profile branding updated successfully!", "Settings Published");
      } else if (res.status === 401) {
        notifySessionExpired();
      } else {
        const safe = getFriendlyErrorMessage(
          resData.message || resData.error,
          "Failed to save storefront settings.",
          res.status
        );
        toast.error(`HTTP ${res.status}: ${safe}`, "Save Failed");
      }
    } catch {
      toast.error("Network error saving storefront settings. Please retry.", "Connection Error");
    } finally {
      setSaving(false);
    }
  };

  const toggleStatus = async () => {
    const prevStatus = isOpen;
    const nextStatus = !prevStatus;
    setIsOpen(nextStatus);

    try {
      const token = localStorage.getItem('token');
      const res = await fetch(`${API_URL}/restaurant/status`, {
        method: 'PATCH',
        headers: { 
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        }
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setIsOpen(prevStatus);
        if (res.status === 401) {
          notifySessionExpired();
          return;
        }
        const safe = getFriendlyErrorMessage(
          data.message || data.error,
          "Unable to update kitchen availability.",
          res.status
        );
        toast.error(`HTTP ${res.status}: ${safe}`, "Status Error");
        return;
      }

      const confirmedOpen = typeof data.is_open === 'boolean' ? data.is_open : nextStatus;
      setIsOpen(confirmedOpen);
      toast.info(
        confirmedOpen
          ? "Kitchen is now ONLINE. New customer orders will be accepted."
          : "Kitchen is now OFFLINE. New incoming orders paused.",
        confirmedOpen ? "Storefront Online" : "Storefront Paused"
      );
    } catch {
      setIsOpen(prevStatus);
      toast.error("Network error updating kitchen availability.", "Connection Error");
    }
  };

  if (loading) {
    return (
      <div className="h-96 flex flex-col items-center justify-center gap-3">
        <Loader2 className="animate-spin text-indigo-600" size={36} />
        <p className="text-xs font-bold text-slate-400 uppercase tracking-widest">Loading Storefront Config...</p>
      </div>
    );
  }

  return (
    <div className="max-w-4xl mx-auto animate-in fade-in duration-500 font-sans pb-24">
      
      {/* 🖼️ LIVE PREVIEW HERO BANNER */}
      <div className="relative w-full h-48 sm:h-64 md:h-80 bg-slate-100 rounded-b-2xl sm:rounded-b-[40px] shadow-sm mb-12 sm:mb-16 overflow-visible group">
        {coverPreview && !coverImgError ? (
          <img
            src={coverPreview}
            alt="Cover"
            onError={() => setCoverImgError(true)}
            className="w-full h-full object-cover rounded-b-2xl sm:rounded-b-[40px]"
          />
        ) : (
          <div className="w-full h-full flex flex-col items-center justify-center text-slate-400 bg-gradient-to-br from-slate-100 to-slate-200 rounded-b-2xl sm:rounded-b-[40px]">
            <UploadCloud size={40} className="mb-2 opacity-50 sm:w-12 sm:h-12" />
            <span className="font-bold tracking-widest uppercase text-xs">No Cover Image</span>
          </div>
        )}
        
        {/* Cover Image Upload Button */}
        <div className="absolute top-3 sm:top-4 right-3 sm:right-4 z-10">
          <button 
            type="button"
            onClick={() => coverInputRef.current?.click()}
            className="bg-black/60 backdrop-blur-md text-white px-3.5 sm:px-4 py-2 rounded-xl font-bold text-xs flex items-center gap-2 hover:bg-black/80 transition shadow-lg cursor-pointer"
          >
            <Camera size={14} /> Change Cover
          </button>
          <input type="file" hidden accept="image/*" ref={coverInputRef} onChange={(e) => handleImageChange(e, 'cover')} />
        </div>

        {/* Floating Logo Profile Picture */}
        <div className="absolute -bottom-10 sm:-bottom-12 left-4 sm:left-8 md:left-12">
          <div className="relative group/logo">
            <div className="w-24 h-24 sm:w-32 sm:h-32 md:w-40 md:h-40 rounded-full border-4 border-white bg-slate-200 shadow-xl overflow-hidden flex items-center justify-center">
              {logoPreview && !logoImgError ? (
                <img
                  src={logoPreview}
                  alt="Logo"
                  onError={() => setLogoImgError(true)}
                  className="w-full h-full object-cover"
                />
              ) : (
                <Store size={32} className="text-slate-400 sm:w-10 sm:h-10" />
              )}
            </div>
            
            {/* Logo Upload Overlay */}
            <button 
              type="button"
              onClick={() => logoInputRef.current?.click()}
              className="absolute inset-0 bg-black/40 rounded-full flex items-center justify-center opacity-0 group-hover/logo:opacity-100 transition-opacity backdrop-blur-sm cursor-pointer"
            >
              <Camera className="text-white" size={24} />
            </button>
            <input type="file" hidden accept="image/*" ref={logoInputRef} onChange={(e) => handleImageChange(e, 'logo')} />
          </div>
        </div>
      </div>

      <div className="space-y-6 sm:space-y-8 px-2 sm:px-4 md:px-0">
        {loadError && (
          <div className="bg-amber-50 border border-amber-200 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 text-xs font-semibold text-amber-800">
              <AlertCircle size={16} className="shrink-0 text-amber-600" />
              <span>{loadError}</span>
            </div>
            <button
              type="button"
              onClick={() => fetchProfile()}
              className="px-4 py-2 rounded-lg bg-amber-600 text-white text-xs font-semibold hover:bg-amber-700 inline-flex items-center justify-center gap-1.5 cursor-pointer shrink-0"
            >
              <RefreshCw size={13} /> Retry
            </button>
          </div>
        )}
        
        {/* 🟢 OPERATIONAL CONTROL CARD */}
        <div className={`p-4 sm:p-8 rounded-2xl sm:rounded-[32px] border-2 transition-all flex flex-col md:flex-row md:items-center justify-between gap-4 sm:gap-6 shadow-sm ${isOpen ? 'bg-emerald-50/70 border-emerald-500/40' : 'bg-white border-slate-200'}`}>
          <div>
            <h2 className={`text-xl sm:text-2xl font-black uppercase ${isOpen ? 'text-emerald-700' : 'text-slate-500'}`}>
              {isOpen ? 'Kitchen is Open & Accepting Orders' : 'Kitchen is Paused / Closed'}
            </h2>
            <p className={`text-xs sm:text-sm font-medium mt-1 ${isOpen ? 'text-emerald-700/80' : 'text-slate-500'}`}>
              {isOpen 
                ? "Your storefront is visible on consumer apps. New order tickets will alert the kitchen." 
                : "Customers cannot see your menu or place orders right now."}
            </p>
          </div>
          <button 
            type="button"
            onClick={toggleStatus}
            className={`w-14 h-14 sm:w-16 sm:h-16 shrink-0 rounded-2xl flex items-center justify-center transition-all shadow-md active:scale-95 cursor-pointer ${isOpen ? 'bg-emerald-500 text-white shadow-emerald-200 hover:bg-emerald-600' : 'bg-slate-100 text-slate-400 hover:bg-slate-200'}`}
            title={isOpen ? "Click to close kitchen" : "Click to open kitchen"}
          >
            <Power size={24} strokeWidth={3} className="sm:w-7 sm:h-7" />
          </button>
        </div>

        {/* 📝 VALIDATED SETTINGS FORM */}
        <form onSubmit={(e) => handleSubmit(onSubmit)(e)} noValidate className="space-y-6 sm:space-y-8">
          
          {/* SECTION 1: SYSTEM IDENTITY (Read Only) */}
          <div className="bg-white rounded-2xl sm:rounded-[32px] p-4 sm:p-8 shadow-sm border border-slate-100">
            <h3 className="text-xs sm:text-sm font-black text-slate-400 uppercase tracking-widest mb-4 sm:mb-6 flex items-center gap-2">
              <ShieldCheck size={16} className="text-indigo-600"/> Verified System Identity
            </h3>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 sm:gap-6">
              <div className="space-y-2 sm:space-y-3">
                <label className="text-xs font-bold text-slate-500 uppercase">Registered Storefront</label>
                <input 
                  disabled 
                  value={restaurantName} 
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl sm:rounded-2xl py-3.5 sm:py-4 px-4 sm:px-5 font-bold text-slate-500 cursor-not-allowed text-sm" 
                />
              </div>
              <div className="space-y-2 sm:space-y-3">
                <label className="text-xs font-bold text-slate-500 uppercase">Platform Commission Rate</label>
                <div className="w-full bg-indigo-50/50 border border-indigo-100 rounded-xl sm:rounded-2xl py-3.5 sm:py-4 px-4 sm:px-5 font-black text-indigo-700 flex items-center justify-between text-sm">
                  <span className="text-base sm:text-lg">{commissionRate}%</span>
                  <span className="text-[10px] uppercase font-bold tracking-widest opacity-60">Admin Locked</span>
                </div>
              </div>
            </div>
          </div>

          {/* SECTION 2: BRAND DETAILS */}
          <div className="bg-white rounded-2xl sm:rounded-[32px] p-4 sm:p-8 shadow-sm border border-slate-100 space-y-4 sm:space-y-6">
            <h3 className="text-xs sm:text-sm font-black text-slate-400 uppercase tracking-widest mb-4 sm:mb-6 flex items-center gap-2">
              <AlignLeft size={16} className="text-indigo-600"/> Brand & Customer Presentation
            </h3>
            
            <div>
              <FormLabel htmlFor="slogan" hint="Max 100 characters">
                Catchy Tagline / Slogan
              </FormLabel>
              <input 
                id="slogan"
                type="text" 
                placeholder="e.g. Authentic Cameroon Grills & Traditional Delicacies"
                className={`w-full bg-slate-50 border rounded-xl sm:rounded-2xl py-3.5 sm:py-4 px-4 sm:px-5 font-medium text-slate-900 outline-none transition-all text-sm ${
                  errors.slogan ? 'border-rose-400 bg-rose-50/30' : 'border-slate-200 focus:border-indigo-500 focus:bg-white'
                }`}
                {...register('slogan')}
              />
              <FormError message={errors.slogan?.message} />
            </div>

            <div>
              <FormLabel htmlFor="description" hint="Max 500 characters">
                Storefront Story & Specialties
              </FormLabel>
              <textarea 
                id="description"
                rows="4" 
                placeholder="Tell customers about your kitchen heritage, fresh ingredients, and signature recipes..."
                className={`w-full bg-slate-50 border rounded-xl sm:rounded-2xl py-3.5 sm:py-4 px-4 sm:px-5 font-medium text-slate-900 outline-none transition-all resize-none text-sm ${
                  errors.description ? 'border-rose-400 bg-rose-50/30' : 'border-slate-200 focus:border-indigo-500 focus:bg-white'
                }`}
                {...register('description')}
              />
              <FormError message={errors.description?.message} />
            </div>

            <div>
              <FormLabel htmlFor="tags" hint="Comma-separated keywords">
                Discovery Search Tags
              </FormLabel>
              <div className="relative">
                <Tag className="absolute left-4 sm:left-5 top-1/2 -translate-y-1/2 text-slate-400" size={18} />
                <input 
                  id="tags"
                  type="text" 
                  placeholder="Grills, Traditional, Fish, Poulet DG, Healthy"
                  className={`w-full bg-slate-50 border rounded-xl sm:rounded-2xl py-3.5 sm:py-4 pl-11 sm:pl-12 pr-4 sm:pr-5 font-medium text-slate-900 outline-none transition-all text-sm ${
                    errors.tags ? 'border-rose-400 bg-rose-50/30' : 'border-slate-200 focus:border-indigo-500 focus:bg-white'
                  }`}
                  {...register('tags')}
                />
              </div>
              <FormError message={errors.tags?.message} />
            </div>
          </div>

          {/* SECTION 3: OPERATIONS & LOGISTICS */}
          <div className="bg-white rounded-2xl sm:rounded-[32px] p-4 sm:p-8 shadow-sm border border-slate-100">
            <h3 className="text-xs sm:text-sm font-black text-slate-400 uppercase tracking-widest mb-4 sm:mb-6 flex items-center gap-2">
              <Clock size={16} className="text-indigo-600"/> Operations & Fulfillment Logistics
            </h3>
            
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 sm:gap-6 mb-4 sm:mb-6">
              <div>
                <FormLabel required htmlFor="operating_hours">
                  Operating Hours
                </FormLabel>
                <input 
                  id="operating_hours"
                  type="text" 
                  placeholder="e.g. 08:00 AM - 10:30 PM"
                  className={`w-full bg-slate-50 border rounded-xl sm:rounded-2xl py-3.5 sm:py-4 px-4 sm:px-5 font-medium text-slate-900 outline-none transition-all text-sm ${
                    errors.operating_hours ? 'border-rose-400 bg-rose-50/30' : 'border-slate-200 focus:border-indigo-500 focus:bg-white'
                  }`}
                  {...register('operating_hours')}
                />
                <FormError message={errors.operating_hours?.message} />
              </div>

              <div>
                <FormLabel required htmlFor="prep_time">
                  Average Prep Time
                </FormLabel>
                <input 
                  id="prep_time"
                  type="text" 
                  placeholder="e.g. 15-25 min"
                  className={`w-full bg-slate-50 border rounded-xl sm:rounded-2xl py-3.5 sm:py-4 px-4 sm:px-5 font-medium text-slate-900 outline-none transition-all text-sm ${
                    errors.prep_time ? 'border-rose-400 bg-rose-50/30' : 'border-slate-200 focus:border-indigo-500 focus:bg-white'
                  }`}
                  {...register('prep_time')}
                />
                <FormError message={errors.prep_time?.message} />
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 sm:gap-6">
              <div>
                <FormLabel required htmlFor="phone">
                  Kitchen Dispatch Phone
                </FormLabel>
                <div className="relative">
                  <Phone className="absolute left-4 sm:left-5 top-1/2 -translate-y-1/2 text-slate-400" size={18} />
                  <input 
                    id="phone"
                    type="tel" 
                    placeholder="e.g. 670 123 456"
                    className={`w-full bg-slate-50 border rounded-xl sm:rounded-2xl py-3.5 sm:py-4 pl-11 sm:pl-12 pr-4 sm:pr-5 font-medium text-slate-900 outline-none transition-all text-sm ${
                      errors.phone ? 'border-rose-400 bg-rose-50/30' : 'border-slate-200 focus:border-indigo-500 focus:bg-white'
                    }`}
                    {...register('phone')}
                  />
                </div>
                <FormError message={errors.phone?.message} />
              </div>

              <div>
                <FormLabel required htmlFor="zone_id">
                  Operating Hub Zone
                </FormLabel>
                <div className="relative">
                  <MapPin className="absolute left-4 sm:left-5 top-1/2 -translate-y-1/2 text-slate-400" size={18} />
                  <select 
                    id="zone_id"
                    className={`w-full bg-slate-50 border rounded-xl sm:rounded-2xl py-3.5 sm:py-4 pl-11 sm:pl-12 pr-4 sm:pr-5 font-medium text-slate-900 outline-none appearance-none transition-all text-sm ${
                      errors.zone_id ? 'border-rose-400 bg-rose-50/30' : 'border-slate-200 focus:border-indigo-500 focus:bg-white'
                    }`}
                    {...register('zone_id')}
                  >
                    <option value="">Select Zone...</option>
                    {zones.map(z => (
                      <option key={z.id} value={z.id}>{z.name}</option>
                    ))}
                  </select>
                </div>
                <FormError message={errors.zone_id?.message} />
              </div>

              <div>
                <FormLabel required htmlFor="minimum_order_value">
                  Min. Order (XAF)
                </FormLabel>
                <input 
                  id="minimum_order_value"
                  type="number" 
                  placeholder="1500"
                  className={`w-full bg-slate-50 border rounded-xl sm:rounded-2xl py-3.5 sm:py-4 px-4 sm:px-5 font-medium text-slate-900 outline-none transition-all text-sm ${
                    errors.minimum_order_value ? 'border-rose-400 bg-rose-50/30' : 'border-slate-200 focus:border-indigo-500 focus:bg-white'
                  }`}
                  {...register('minimum_order_value')}
                />
                <FormError message={errors.minimum_order_value?.message} />
              </div>
            </div>
          </div>

          {/* SECTION 4: PAYOUT DESTINATION (MOBILE MONEY) */}
          <div className="bg-white rounded-2xl sm:rounded-[32px] p-4 sm:p-8 shadow-sm border border-slate-100">
            <h3 className="text-xs sm:text-sm font-black text-slate-400 uppercase tracking-widest mb-4 sm:mb-6 flex items-center gap-2">
              <Wallet size={16} className="text-emerald-600"/> Mobile Money Payout Destination
            </h3>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 sm:gap-6">
              <div>
                <FormLabel htmlFor="momo_provider">
                  Provider
                </FormLabel>
                <select
                  id="momo_provider"
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl sm:rounded-2xl py-3.5 sm:py-4 px-4 sm:px-5 font-medium text-slate-900 outline-none focus:border-indigo-500 focus:bg-white text-sm"
                  {...register('momo_provider')}
                >
                  <option value="MTN">MTN MoMo</option>
                  <option value="ORANGE">Orange Money</option>
                </select>
                <FormError message={errors.momo_provider?.message} />
              </div>

              <div>
                <FormLabel htmlFor="momo_number">
                  MoMo Number
                </FormLabel>
                <input
                  id="momo_number"
                  type="tel"
                  placeholder="670 000 000"
                  className={`w-full bg-slate-50 border rounded-xl sm:rounded-2xl py-3.5 sm:py-4 px-4 sm:px-5 font-medium text-slate-900 outline-none transition-all text-sm ${
                    errors.momo_number ? 'border-rose-400 bg-rose-50/30' : 'border-slate-200 focus:border-indigo-500 focus:bg-white'
                  }`}
                  {...register('momo_number')}
                />
                <FormError message={errors.momo_number?.message} />
              </div>

              <div>
                <FormLabel htmlFor="momo_account_name">
                  Registered Account Name
                </FormLabel>
                <input
                  id="momo_account_name"
                  type="text"
                  placeholder="Account holder full name"
                  className={`w-full bg-slate-50 border rounded-xl sm:rounded-2xl py-3.5 sm:py-4 px-4 sm:px-5 font-medium text-slate-900 outline-none transition-all text-sm ${
                    errors.momo_account_name ? 'border-rose-400 bg-rose-50/30' : 'border-slate-200 focus:border-indigo-500 focus:bg-white'
                  }`}
                  {...register('momo_account_name')}
                />
                <FormError message={errors.momo_account_name?.message} />
              </div>
            </div>
          </div>

          {/* SUBMIT BUTTON */}
          <div className="pt-4 sm:pt-6 flex justify-end">
            <button 
              type="submit" 
              disabled={saving}
              className="w-full sm:w-auto bg-indigo-600 text-white px-8 sm:px-10 py-4 sm:py-5 rounded-xl sm:rounded-[24px] font-black text-sm uppercase tracking-widest hover:bg-indigo-700 transition-all shadow-xl hover:shadow-indigo-500/30 disabled:opacity-50 flex items-center justify-center gap-3 active:scale-95 cursor-pointer min-h-[48px]"
            >
              {saving ? <Loader2 className="animate-spin" size={20}/> : <Save size={20}/>}
              Publish Storefront
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}