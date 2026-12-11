import React, { useState, useEffect } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Phone, MessageCircle, Save, Loader2 } from 'lucide-react';
import { useToast } from '../context/ToastContext';
import { phoneRegex } from '../schemas';
import { FormError, FormLabel } from '../components/FormField';

import {
  API_URL,
  broadcastPlatformSettings,
  fetchPlatformSettings,
  formatWhatsAppDigits,
  normalizePlatformSettings,
} from '../config';

const adminSettingsSchema = z.object({
  support_phone: z
    .string()
    .trim()
    .min(1, 'Support telephone line is required')
    .refine((val) => phoneRegex.test(val.replace(/\s+/g, '')), {
      message: 'Please enter a valid telephone number (e.g. +237 670 00 00 00)',
    }),
  support_whatsapp: z
    .string()
    .trim()
    .min(1, 'WhatsApp contact number is required')
    .refine((val) => /^[0-9]{9,15}$/.test(val.replace(/\D/g, '')), {
      message: 'Enter 9-15 digits (e.g., 237670000000 or 670000000)',
    }),
});

export default function AdminSettingsScreen({ platformSettings, onSettingsUpdated }) {
  const toast = useToast();
  const [loading, setLoading] = useState(!platformSettings);

  const {
    register,
    handleSubmit,
    reset,
    getFieldState,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: zodResolver(adminSettingsSchema),
    defaultValues: {
      support_phone: platformSettings?.support_phone || '',
      support_whatsapp: formatWhatsAppDigits(platformSettings?.support_whatsapp) || '',
    },
    mode: 'onTouched',
  });

  // Load latest settings once on mount; never overwrite if user has already started editing
  useEffect(() => {
    let mounted = true;
    const loadSettings = async () => {
      try {
        const token = localStorage.getItem('token');
        const loaded = await fetchPlatformSettings(token, true);
        if (mounted && loaded) {
          const phoneDirty = getFieldState('support_phone').isDirty;
          const whatsappDirty = getFieldState('support_whatsapp').isDirty;
          if (!phoneDirty && !whatsappDirty) {
            reset({
              support_phone: loaded.support_phone || '',
              support_whatsapp: formatWhatsAppDigits(loaded.support_whatsapp) || '',
            });
          }
        }
      } catch (error) {
        console.error('Failed to load settings:', error);
        if (mounted) toast.error('Could not load platform configuration from server.', 'Sync Error');
      } finally {
        if (mounted) setLoading(false);
      }
    };

    loadSettings();
    return () => {
      mounted = false;
    };
  }, [getFieldState, reset, toast]);

  const onSaveSettings = async (data) => {
    const cleanPhone = data.support_phone.trim();
    const cleanWhatsapp = formatWhatsAppDigits(data.support_whatsapp);

    try {
      const token = localStorage.getItem('token');
      const response = await fetch(`${API_URL}/admin/settings`, {
        method: 'PUT',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          support_phone: cleanPhone,
          support_whatsapp: cleanWhatsapp,
        }),
      });

      const json = await response.json().catch(() => ({}));
      if (!response.ok) {
        toast.error(json.message || 'Failed to save platform settings on the server.', 'Save Failed');
        return;
      }

      const normalized =
        normalizePlatformSettings(json) || {
          support_phone: cleanPhone,
          support_whatsapp: cleanWhatsapp,
          updated_at: new Date().toISOString(),
        };

      reset({
        support_phone: normalized.support_phone,
        support_whatsapp: normalized.support_whatsapp,
      });
      broadcastPlatformSettings(normalized);
      if (onSettingsUpdated) onSettingsUpdated(normalized);

      toast.success(
        'Platform support numbers updated and synced across dashboards and mobile apps.',
        'Settings Saved'
      );
    } catch {
      toast.error('Network error while saving settings. Please retry.', 'Connection Error');
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <Loader2 className="animate-spin text-slate-900" size={32} />
      </div>
    );
  }

  return (
    <div className="max-w-3xl mx-auto bg-white p-6 sm:p-10 rounded-3xl shadow-sm border border-slate-100 font-sans">
      <div className="mb-8 border-b border-slate-100 pb-6">
        <h2 className="text-2xl font-black text-slate-900 uppercase italic tracking-tight">Platform Configuration</h2>
        <p className="text-xs text-slate-500 mt-1.5 leading-relaxed">
          Central support contact endpoints. Mobile rider and vendor applications synchronize these parameters for live support routing.
        </p>
      </div>

      <form onSubmit={handleSubmit(onSaveSettings)} className="space-y-6">
        <div>
          <FormLabel required htmlFor="support_phone" hint="Voice Call Routing">
            Support Hotline Phone Number
          </FormLabel>
          <div className="relative">
            <Phone className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400" size={18} />
            <input
              id="support_phone"
              type="text"
              placeholder="e.g. +237 670 00 00 00"
              className={`w-full pl-12 pr-4 py-3.5 rounded-2xl border transition-all font-bold text-slate-900 outline-none ${
                errors.support_phone ? 'border-rose-400 bg-rose-50/20' : 'border-slate-200 focus:border-indigo-600'
              }`}
              {...register('support_phone')}
            />
          </div>
          <FormError message={errors.support_phone?.message} />
        </div>

        <div>
          <FormLabel required htmlFor="support_whatsapp" hint="Country code digits only">
            WhatsApp Business Gateway
          </FormLabel>
          <div className="relative">
            <MessageCircle className="absolute left-4 top-1/2 -translate-y-1/2 text-emerald-500" size={18} />
            <input
              id="support_whatsapp"
              type="text"
              placeholder="e.g. 237670000000"
              className={`w-full pl-12 pr-4 py-3.5 rounded-2xl border transition-all font-bold text-slate-900 outline-none ${
                errors.support_whatsapp ? 'border-rose-400 bg-rose-50/20' : 'border-slate-200 focus:border-indigo-600'
              }`}
              {...register('support_whatsapp')}
            />
          </div>
          <FormError message={errors.support_whatsapp?.message} />
        </div>

        <div className="pt-6 border-t border-slate-100">
          <button
            type="submit"
            disabled={isSubmitting}
            className="w-full bg-slate-900 text-white font-black py-4 rounded-2xl hover:bg-indigo-600 transition-colors disabled:opacity-60 flex justify-center items-center gap-2 uppercase tracking-widest text-xs cursor-pointer shadow-lg active:scale-95"
          >
            {isSubmitting ? (
              <Loader2 className="animate-spin" size={18} />
            ) : (
              <>
                <Save size={16} /> Save Configuration
              </>
            )}
          </button>
        </div>
      </form>
    </div>
  );
}