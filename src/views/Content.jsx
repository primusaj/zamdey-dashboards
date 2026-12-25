import React, { useState, useEffect, useCallback } from 'react';
import {
  LayoutGrid,
  Plus,
  Trash2,
  Loader2,
  Megaphone,
  X,
  RefreshCw,
  Edit3,
  Store,
  Image as ImageIcon,
  AlertCircle,
} from 'lucide-react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useToast } from '../context/ToastContext';
import { contentBannerSchema, categorySchema } from '../schemas';
import { FormError, FormLabel } from '../components/FormField';

import { API_URL, BASE_URL, notifySessionExpired, getFriendlyErrorMessage } from '../config';

const formatImageUrl = (url) => {
  if (!url || typeof url !== 'string') return '';
  if (url.startsWith('http') || url.startsWith('data:') || url.startsWith('blob:')) return url;
  return `${BASE_URL}/${url.replace(/\\/g, '/').replace(/^\/+/, '')}`;
};

const getPromoImagePath = (promo) =>
  promo?.image_url || promo?.image || promo?.banner_url || promo?.photo_url || '';

const isLightHex = (hex) => {
  if (!hex || typeof hex !== 'string') return false;
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return false;
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  if ([r, g, b].some(Number.isNaN)) return false;
  const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return luminance > 0.68;
};

const extractList = (json, keys = []) => {
  if (Array.isArray(json)) return json;
  if (!json || typeof json !== 'object') return [];
  for (const key of keys) {
    if (Array.isArray(json[key])) return json[key];
  }
  return [];
};

function PromoBannerImage({ src, alt }) {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [src]);

  if (!src || failed) {
    return (
      <div className="w-full h-full rounded-2xl bg-black/15 flex items-center justify-center">
        <ImageIcon size={28} className="opacity-60" />
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt || 'Promotion graphic'}
      onError={() => setFailed(true)}
      className="w-full h-full object-contain drop-shadow-md"
    />
  );
}

export default function ContentManager() {
  const toast = useToast();
  const [activeTab, setActiveTab] = useState('promotions');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadError, setLoadError] = useState('');

  const [promotions, setPromotions] = useState([]);
  const [categories, setCategories] = useState([]);
  const [restaurants, setRestaurants] = useState([]);

  // Modals
  const [editingPromo, setEditingPromo] = useState(null); // null = closed, {} = create, promo = edit
  const [isPromoModalOpen, setIsPromoModalOpen] = useState(false);
  const [editingCategory, setEditingCategory] = useState(null);
  const [isCatModalOpen, setIsCatModalOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState(null);

  const fetchData = useCallback(async (isBackground = false) => {
    if (isBackground) setRefreshing(true);
    try {
      const token = localStorage.getItem('token');
      const headers = token ? { Authorization: `Bearer ${token}` } : {};

      const [promoRes, catRes, restRes] = await Promise.all([
        fetch(`${API_URL}/content/promotions`, { headers }),
        fetch(`${API_URL}/content/categories`, { headers }),
        fetch(`${API_URL}/admin/restaurants`, { headers }),
      ]);

      if (promoRes.status === 401 || catRes.status === 401 || restRes.status === 401) {
        notifySessionExpired();
        setLoadError('HTTP 401: Session expired. Please sign in again.');
        setLoading(false);
        setRefreshing(false);
        return;
      }

      const describeError = async (res, label) => {
        const body = await res.json().catch(() => ({}));
        const safe = getFriendlyErrorMessage(
          body?.message || body?.error,
          `Could not load ${label}`,
          res.status
        );
        return `${label} (HTTP ${res.status}): ${safe}`;
      };

      const errors = [];

      if (promoRes.ok) {
        const promoJson = await promoRes.json().catch(() => ({}));
        const promoList = extractList(promoJson, ['promotions', 'banners', 'data', 'items']);
        setPromotions(promoList);
      } else {
        errors.push(await describeError(promoRes, 'Promotions'));
      }

      if (catRes.ok) {
        const catJson = await catRes.json().catch(() => ({}));
        const catList = extractList(catJson, ['categories', 'data', 'items']);
        setCategories(catList);
      } else {
        errors.push(await describeError(catRes, 'Categories'));
      }

      if (restRes.ok) {
        const restJson = await restRes.json().catch(() => ({}));
        setRestaurants(extractList(restJson, ['restaurants', 'data', 'items']));
      } else {
        errors.push(await describeError(restRes, 'Restaurants'));
      }

      if (errors.length > 0) {
        const msg = errors.join(' · ');
        setLoadError(msg);
        if (!isBackground) {
          toast.error(msg, 'Load Error');
        }
      } else {
        setLoadError('');
      }
    } catch (e) {
      console.error(e);
      setLoadError('Network error while connecting to marketing content service.');
      if (!isBackground) {
        toast.error('Network error loading marketing content.', 'Connection Error');
      }
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [toast]);

  useEffect(() => {
    fetchData(false);
  }, [fetchData]);

  const handleDelete = async (type, id) => {
    const prevPromos = promotions;
    const prevCats = categories;

    if (type === 'promotions') {
      setPromotions((prev) => prev.filter((p) => p.id !== id));
    } else {
      setCategories((prev) => prev.filter((c) => c.id !== id));
    }

    try {
      const token = localStorage.getItem('token');
      const res = await fetch(`${API_URL}/content/${type}/${id}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        if (type === 'promotions') setPromotions(prevPromos);
        else setCategories(prevCats);
        if (res.status === 401) {
          notifySessionExpired();
          return;
        }
        const safe = getFriendlyErrorMessage(
          data.message || data.error,
          `Failed to delete ${type === 'promotions' ? 'banner' : 'category'}.`,
          res.status
        );
        toast.error(`HTTP ${res.status}: ${safe}`, 'Delete Failed');
        return;
      }
      toast.success(
        type === 'promotions' ? 'Marketing banner removed.' : 'Food category removed.',
        type === 'promotions' ? 'Banner Deleted' : 'Category Deleted'
      );
      fetchData(true);
    } catch {
      if (type === 'promotions') setPromotions(prevPromos);
      else setCategories(prevCats);
      toast.error('Network error deleting item. Please retry.', 'Connection Error');
    }
  };

  const getPartnerName = (promo) => {
    const targetId = promo?.restaurant_id || promo?.link_restaurant_id;
    if (!targetId) return '';
    const match = restaurants.find((r) => String(r.id) === String(targetId));
    return match?.restaurant_name || match?.name || promo?.restaurant?.restaurant_name || '';
  };

  if (loading) {
    return (
      <div className="h-96 flex flex-col items-center justify-center space-y-4">
        <Loader2 className="animate-spin text-slate-300" size={40} />
        <p className="text-xs font-bold text-slate-400 uppercase tracking-widest">
          Loading Marketing Content...
        </p>
      </div>
    );
  }

  return (
    <div className="max-w-7xl mx-auto space-y-8 animate-in fade-in duration-500 pb-20 font-sans">
      {/* HEADER & TABS */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-end border-b-2 border-slate-900 pb-6 gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-black text-slate-900 uppercase tracking-tighter leading-none">
            Content & Campaigns
          </h1>
          <p className="text-[10px] text-slate-500 font-bold uppercase tracking-widest mt-2">
            Homepage Hero Banners & Food Categorization
          </p>
        </div>

        <div className="flex items-center gap-2 w-full sm:w-auto">
          <div className="flex bg-slate-100 p-1.5 rounded-2xl flex-1 sm:flex-initial">
            <button
              type="button"
              onClick={() => setActiveTab('promotions')}
              className={`flex-1 sm:flex-initial px-4 sm:px-5 py-2.5 rounded-xl font-black text-xs uppercase tracking-wider transition-all cursor-pointer flex items-center justify-center gap-2 ${
                activeTab === 'promotions'
                  ? 'bg-white text-indigo-600 shadow-sm'
                  : 'text-slate-500 hover:text-slate-700'
              }`}
            >
              <Megaphone size={16} /> Banners ({promotions.length})
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('categories')}
              className={`flex-1 sm:flex-initial px-4 sm:px-5 py-2.5 rounded-xl font-black text-xs uppercase tracking-wider transition-all cursor-pointer flex items-center justify-center gap-2 ${
                activeTab === 'categories'
                  ? 'bg-white text-emerald-600 shadow-sm'
                  : 'text-slate-500 hover:text-slate-700'
              }`}
            >
              <LayoutGrid size={16} /> Categories ({categories.length})
            </button>
          </div>

          <button
            type="button"
            onClick={() => fetchData(true)}
            disabled={refreshing}
            aria-label="Refresh marketing content"
            className="p-3 rounded-xl bg-white border border-slate-200 text-slate-600 hover:text-slate-900 hover:border-slate-300 transition-colors min-h-[44px] min-w-[44px] flex items-center justify-center cursor-pointer"
          >
            <RefreshCw size={16} className={refreshing ? 'animate-spin' : ''} />
          </button>
        </div>
      </div>

      {loadError && (
        <div className="bg-amber-50 border border-amber-200 rounded-2xl p-4 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3 text-amber-800 text-xs font-bold">
            <AlertCircle size={18} className="shrink-0 text-amber-600" />
            <span>{loadError}</span>
          </div>
          <button
            type="button"
            onClick={() => fetchData(true)}
            className="px-4 py-2 rounded-xl bg-amber-600 text-white text-[10px] font-black uppercase tracking-widest hover:bg-amber-700 transition-colors cursor-pointer"
          >
            Retry Sync
          </button>
        </div>
      )}

      {/* PROMOTIONS TAB */}
      {activeTab === 'promotions' && (
        <div className="space-y-6">
          <div className="flex flex-wrap justify-between items-center gap-3">
            <h3 className="text-lg sm:text-xl font-black text-slate-900 uppercase">
              Active Marketing Banners
            </h3>
            <button
              type="button"
              onClick={() => {
                setEditingPromo(null);
                setIsPromoModalOpen(true);
              }}
              className="bg-indigo-600 hover:bg-indigo-700 text-white px-5 py-3 rounded-xl text-xs font-black uppercase tracking-widest flex items-center gap-2 transition-colors shadow-lg shadow-indigo-600/20 cursor-pointer min-h-[44px]"
            >
              <Plus size={16} /> Create Banner
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {promotions.map((promo, index) => {
              const bgHex = promo.color || '#4338CA';
              const lightBg = isLightHex(bgHex);
              const imgSrc = formatImageUrl(getPromoImagePath(promo));
              const partnerName = getPartnerName(promo);

              return (
                <div
                  key={promo.id || `${promo.title}-${index}`}
                  className={`rounded-3xl p-6 shadow-sm relative overflow-hidden flex flex-col justify-between min-h-[210px] transition-transform hover:-translate-y-1 border border-black/5 ${
                    lightBg ? 'text-slate-900' : 'text-white'
                  }`}
                  style={{ backgroundColor: bgHex }}
                >
                  <div className="relative z-10 max-w-[68%]">
                    <div className="flex items-center gap-2 mb-2">
                      <span
                        className={`text-[10px] font-black uppercase tracking-widest ${
                          lightBg ? 'text-slate-700' : 'text-white/80'
                        }`}
                      >
                        Live Promo
                      </span>
                      {partnerName && (
                        <>
                          <span className="opacity-40">·</span>
                          <span
                            className={`text-[10px] font-bold truncate flex items-center gap-1 ${
                              lightBg ? 'text-slate-800' : 'text-white/90'
                            }`}
                          >
                            <Store size={11} className="shrink-0" />
                            {partnerName}
                          </span>
                        </>
                      )}
                    </div>

                    <h3 className="text-xl font-black uppercase tracking-tight leading-snug break-words">
                      {promo.title || 'Untitled Campaign'}
                    </h3>

                    {promo.subtitle && (
                      <p
                        className={`text-xs font-medium mt-1.5 line-clamp-2 ${
                          lightBg ? 'text-slate-700' : 'text-white/85'
                        }`}
                      >
                        {promo.subtitle}
                      </p>
                    )}
                  </div>

                  {/* Action Buttons */}
                  <div className="relative z-10 flex items-center gap-2 mt-5">
                    <button
                      type="button"
                      onClick={() => {
                        setEditingPromo(promo);
                        setIsPromoModalOpen(true);
                      }}
                      title="Edit banner"
                      className={`h-8 px-3 rounded-lg text-[10px] font-black uppercase tracking-wider flex items-center gap-1.5 transition-colors cursor-pointer ${
                        lightBg
                          ? 'bg-slate-900/10 hover:bg-slate-900/20 text-slate-900'
                          : 'bg-black/25 hover:bg-black/40 text-white'
                      }`}
                    >
                      <Edit3 size={12} /> Edit
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setDeleteTarget({
                          type: 'promotions',
                          id: promo.id,
                          label: promo.title || 'this banner',
                        })
                      }
                      title="Delete banner"
                      className={`w-8 h-8 rounded-lg flex items-center justify-center transition-colors cursor-pointer ${
                        lightBg
                          ? 'bg-slate-900/10 hover:bg-rose-600 hover:text-white text-slate-900'
                          : 'bg-black/25 hover:bg-rose-500 text-white'
                      }`}
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>

                  {/* Right Visual Asset */}
                  <div className="absolute right-3 bottom-3 w-28 h-28 pointer-events-none">
                    <PromoBannerImage src={imgSrc} alt={promo.title} />
                  </div>
                </div>
              );
            })}

            {promotions.length === 0 && (
              <div className="col-span-full text-center py-16 bg-white rounded-3xl border-2 border-dashed border-slate-200">
                <Megaphone size={40} className="mx-auto text-slate-300 mb-3" />
                <h4 className="text-base font-black text-slate-900 uppercase">No Banners Published</h4>
                <p className="text-xs text-slate-400 mt-1">
                  Create promotional slides for consumer app home feed.
                </p>
              </div>
            )}
          </div>
        </div>
      )}

      {/* CATEGORIES TAB */}
      {activeTab === 'categories' && (
        <div className="space-y-6">
          <div className="flex flex-wrap justify-between items-center gap-3">
            <h3 className="text-lg sm:text-xl font-black text-slate-900 uppercase">
              Food Categories & Taxonomies
            </h3>
            <button
              type="button"
              onClick={() => {
                setEditingCategory(null);
                setIsCatModalOpen(true);
              }}
              className="bg-emerald-600 hover:bg-emerald-700 text-white px-5 py-3 rounded-xl text-xs font-black uppercase tracking-widest flex items-center gap-2 transition-colors shadow-lg shadow-emerald-600/20 cursor-pointer min-h-[44px]"
            >
              <Plus size={16} /> Add Category
            </button>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-4">
            {categories.map((cat, idx) => (
              <div
                key={cat.id || `${cat.name}-${idx}`}
                className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm flex flex-col items-center relative group hover:shadow-md transition-all text-center"
              >
                <div className="absolute top-2 right-2 flex items-center gap-1 opacity-100 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity">
                  <button
                    type="button"
                    onClick={() => {
                      setEditingCategory(cat);
                      setIsCatModalOpen(true);
                    }}
                    title="Edit category"
                    className="p-1.5 text-slate-400 hover:text-indigo-600 cursor-pointer"
                  >
                    <Edit3 size={13} />
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setDeleteTarget({ type: 'categories', id: cat.id, label: cat.name })
                    }
                    title="Delete category"
                    className="p-1.5 text-slate-400 hover:text-rose-500 cursor-pointer"
                  >
                    <Trash2 size={13} />
                  </button>
                </div>

                <div
                  className="w-14 h-14 rounded-2xl flex items-center justify-center mb-3 shadow-inner"
                  style={{ backgroundColor: cat.color || '#E0F2F1' }}
                >
                  <LayoutGrid size={24} style={{ color: cat.icon_color || '#00695C' }} />
                </div>
                <h4 className="text-xs font-black text-slate-900 uppercase tracking-tight truncate w-full">
                  {cat.name}
                </h4>
                <p className="text-[10px] font-bold text-slate-400 mt-1 truncate w-full">
                  {cat.icon || 'silverware-fork-knife'}
                </p>
              </div>
            ))}

            {categories.length === 0 && (
              <div className="col-span-full text-center py-16 bg-white rounded-3xl border-2 border-dashed border-slate-200">
                <LayoutGrid size={40} className="mx-auto text-slate-300 mb-3" />
                <h4 className="text-base font-black text-slate-900 uppercase">No Categories Configured</h4>
                <p className="text-xs text-slate-400 mt-1">
                  Group menu items into discoverable food groups.
                </p>
              </div>
            )}
          </div>
        </div>
      )}

      {/* PROMO BANNER MODAL */}
      {isPromoModalOpen && (
        <PromoModal
          isOpen={isPromoModalOpen}
          initialPromo={editingPromo}
          restaurants={restaurants}
          onClose={() => {
            setIsPromoModalOpen(false);
            setEditingPromo(null);
          }}
          onSuccess={async (savedPromo, isEdit) => {
            setPromotions((prev) =>
              isEdit
                ? prev.map((p) => (p.id === savedPromo.id ? { ...p, ...savedPromo } : p))
                : [savedPromo, ...prev]
            );
            setIsPromoModalOpen(false);
            setEditingPromo(null);
            await fetchData(true);
          }}
        />
      )}

      {/* CATEGORY MODAL */}
      {isCatModalOpen && (
        <CategoryModal
          isOpen={isCatModalOpen}
          initialCategory={editingCategory}
          onClose={() => {
            setIsCatModalOpen(false);
            setEditingCategory(null);
          }}
          onSuccess={async (savedCat, isEdit) => {
            setCategories((prev) =>
              isEdit
                ? prev.map((c) => (c.id === savedCat.id ? { ...c, ...savedCat } : c))
                : [savedCat, ...prev]
            );
            setIsCatModalOpen(false);
            setEditingCategory(null);
            await fetchData(true);
          }}
        />
      )}

      {/* DELETE CONFIRMATION MODAL */}
      {deleteTarget && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm">
          <div className="bg-white w-full max-w-sm rounded-3xl p-6 shadow-2xl border border-slate-100 space-y-5">
            <div>
              <h3 className="text-lg font-black text-slate-900 uppercase">
                Delete {deleteTarget.type === 'promotions' ? 'Banner' : 'Category'}?
              </h3>
              <p className="text-xs text-slate-500 mt-1">
                Remove <span className="font-bold text-slate-800">{deleteTarget.label}</span> from live
                consumer feeds?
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
                  handleDelete(target.type, target.id);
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

function PromoModal({ isOpen, initialPromo, restaurants, onClose, onSuccess }) {
  const toast = useToast();
  const isEdit = Boolean(initialPromo?.id);
  const existingImage = formatImageUrl(getPromoImagePath(initialPromo));

  const [previewImage, setPreviewImage] = useState(existingImage || null);
  const [imageFile, setImageFile] = useState(null);
  const [imageError, setImageError] = useState('');

  const {
    register,
    handleSubmit,
    watch,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: zodResolver(contentBannerSchema),
    defaultValues: {
      title: initialPromo?.title || '',
      subtitle: initialPromo?.subtitle || '',
      color: initialPromo?.color || '#4338CA',
      restaurant_id: String(
        initialPromo?.restaurant_id || initialPromo?.link_restaurant_id || ''
      ),
    },
    mode: 'onTouched',
  });

  const selectedColor = watch('color');

  useEffect(() => {
    return () => {
      if (previewImage && previewImage.startsWith('blob:')) {
        URL.revokeObjectURL(previewImage);
      }
    };
  }, [previewImage]);

  const handleImageSelect = (e) => {
    setImageError('');
    const file = e.target.files?.[0];
    if (!file) return;

    if (!file.type.startsWith('image/')) {
      setImageError('Please select a valid image file (PNG, JPG, WEBP).');
      toast.warning('Please select a valid image file (PNG, JPG, WEBP).', 'Invalid File');
      return;
    }

    if (file.size > 5 * 1024 * 1024) {
      setImageError('Image file must be under 5MB in size.');
      toast.warning('Image file must be under 5MB in size.', 'File Too Large');
      return;
    }

    setImageFile(file);
    setPreviewImage(URL.createObjectURL(file));
  };

  const onSubmit = async (values) => {
    if (!imageFile && !previewImage) {
      setImageError('A banner illustration or food image is required.');
      toast.warning('Please upload an image for the banner.', 'Image Required');
      return;
    }

    const formData = new FormData();
    formData.append('title', values.title.trim());
    formData.append('subtitle', (values.subtitle || '').trim());
    formData.append('color', values.color);
    if (values.restaurant_id) {
      formData.append('restaurant_id', values.restaurant_id);
      formData.append('link_restaurant_id', values.restaurant_id);
    }
    if (imageFile) {
      formData.append('image', imageFile);
    }

    try {
      const token = localStorage.getItem('token');
      const headers = { Authorization: `Bearer ${token}` };

      let res;
      if (isEdit) {
        res = await fetch(`${API_URL}/content/promotions/${initialPromo.id}`, {
          method: 'PUT',
          headers,
          body: formData,
        });
        if (res.status === 404 || res.status === 405) {
          res = await fetch(`${API_URL}/content/promotions/${initialPromo.id}`, {
            method: 'PATCH',
            headers,
            body: formData,
          });
        }
      } else {
        res = await fetch(`${API_URL}/content/promotions`, {
          method: 'POST',
          headers,
          body: formData,
        });
      }

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(
          data.message || data.error || 'Failed to publish marketing banner.',
          'Publish Failed'
        );
        return;
      }

      const rawServerPromo =
        data.promotion ||
        data.banner ||
        data.data ||
        (data.title || data.image_url ? data : {});

      const normalizedPromo = {
        id: rawServerPromo.id || data.id || initialPromo?.id || `promo-${Date.now()}`,
        title: rawServerPromo.title || values.title.trim(),
        subtitle: rawServerPromo.subtitle ?? (values.subtitle || '').trim(),
        color: rawServerPromo.color || values.color,
        restaurant_id:
          rawServerPromo.restaurant_id ??
          rawServerPromo.link_restaurant_id ??
          (values.restaurant_id || null),
        image_url:
          rawServerPromo.image_url ||
          rawServerPromo.image ||
          rawServerPromo.banner_url ||
          existingImage ||
          previewImage,
      };

      toast.success(
        isEdit
          ? `Banner "${values.title}" updated!`
          : `Banner "${values.title}" created successfully!`,
        isEdit ? 'Banner Updated' : 'Banner Published'
      );
      await onSuccess(normalizedPromo, isEdit);
    } catch {
      toast.error('Network error publishing marketing banner. Please retry.', 'Connection Error');
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm animate-in fade-in">
      <div className="bg-white w-full max-w-lg rounded-3xl overflow-hidden shadow-2xl animate-in zoom-in-95 max-h-[90vh] flex flex-col">
        <div className="p-6 bg-slate-50 border-b border-slate-100 flex justify-between items-center shrink-0">
          <div>
            <h3 className="text-xl font-black uppercase text-slate-900">
              {isEdit ? 'Edit Marketing Banner' : 'Create Marketing Banner'}
            </h3>
            <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest mt-0.5">
              High impact homepage hero card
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
          <div>
            <FormLabel required htmlFor="title">
              Banner Headline
            </FormLabel>
            <input
              id="title"
              type="text"
              placeholder="e.g. Free Delivery Weekend in Douala"
              className={`w-full px-4 py-3 rounded-xl border text-sm font-bold text-slate-900 outline-none ${
                errors.title ? 'border-rose-400 bg-rose-50/20' : 'border-slate-200 focus:border-indigo-600'
              }`}
              {...register('title')}
            />
            <FormError message={errors.title?.message} />
          </div>

          <div>
            <FormLabel htmlFor="subtitle">Sub-headline / Offer Terms</FormLabel>
            <input
              id="subtitle"
              type="text"
              placeholder="e.g. On orders over 5,000 XAF with code DELIV5"
              className={`w-full px-4 py-3 rounded-xl border text-sm font-bold text-slate-900 outline-none ${
                errors.subtitle
                  ? 'border-rose-400 bg-rose-50/20'
                  : 'border-slate-200 focus:border-indigo-600'
              }`}
              {...register('subtitle')}
            />
            <FormError message={errors.subtitle?.message} />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <FormLabel required htmlFor="color">
                Theme Color
              </FormLabel>
              <div className="flex items-center gap-3 mt-1">
                <input
                  id="color"
                  type="color"
                  className="w-12 h-12 rounded-xl cursor-pointer border border-slate-200 p-0.5"
                  {...register('color')}
                />
                <span className="text-xs font-black uppercase text-slate-600 font-mono">
                  {selectedColor}
                </span>
              </div>
            </div>

            <div>
              <FormLabel htmlFor="restaurant_id">Link to Partner (Optional)</FormLabel>
              <select
                id="restaurant_id"
                className="w-full px-4 py-3 rounded-xl border border-slate-200 text-sm font-bold text-slate-900 outline-none focus:border-indigo-600 mt-1"
                {...register('restaurant_id')}
              >
                <option value="">None (General Campaign)</option>
                {restaurants.map((r) => (
                  <option key={r.id} value={String(r.id)}>
                    {r.restaurant_name || r.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <FormLabel required>Hero Graphic (PNG, JPG, WEBP)</FormLabel>
            {!previewImage ? (
              <input
                type="file"
                accept="image/*"
                onChange={handleImageSelect}
                className="w-full text-xs border border-slate-200 p-3 rounded-xl bg-slate-50 cursor-pointer mt-1"
              />
            ) : (
              <div className="relative inline-block mt-2">
                <img
                  src={previewImage}
                  alt="Preview"
                  className="w-28 h-28 object-contain bg-slate-100 rounded-xl p-2 border-2 border-dashed border-slate-200"
                />
                <button
                  type="button"
                  onClick={() => {
                    setPreviewImage(null);
                    setImageFile(null);
                  }}
                  className="absolute -top-2 -right-2 bg-rose-500 text-white rounded-full p-1.5 shadow-md hover:bg-rose-600 transition-colors cursor-pointer"
                  title="Remove Image"
                >
                  <X size={14} strokeWidth={3} />
                </button>
              </div>
            )}
            <FormError message={imageError} />
          </div>

          <div className="pt-2">
            <button
              type="submit"
              disabled={isSubmitting}
              className="w-full py-4 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl font-black uppercase tracking-widest text-xs flex items-center justify-center gap-2 cursor-pointer shadow-lg shadow-indigo-600/20 disabled:opacity-60"
            >
              {isSubmitting ? (
                <Loader2 size={16} className="animate-spin" />
              ) : isEdit ? (
                'Save Banner Changes'
              ) : (
                'Publish Banner Campaign'
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

function CategoryModal({ isOpen, initialCategory, onClose, onSuccess }) {
  const toast = useToast();
  const isEdit = Boolean(initialCategory?.id);

  const {
    register,
    handleSubmit,
    watch,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: zodResolver(categorySchema),
    defaultValues: {
      name: initialCategory?.name || '',
      icon: initialCategory?.icon || 'silverware-fork-knife',
      color: initialCategory?.color || '#E0F2F1',
      icon_color: initialCategory?.icon_color || '#00695C',
      sort_order: initialCategory?.sort_order ?? 0,
    },
    mode: 'onTouched',
  });

  const color = watch('color');
  const iconColor = watch('icon_color');

  const onSubmit = async (values) => {
    try {
      const token = localStorage.getItem('token');
      const headers = {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      };

      let res;
      if (isEdit) {
        res = await fetch(`${API_URL}/content/categories/${initialCategory.id}`, {
          method: 'PUT',
          headers,
          body: JSON.stringify(values),
        });
        if (res.status === 404 || res.status === 405) {
          res = await fetch(`${API_URL}/content/categories/${initialCategory.id}`, {
            method: 'PATCH',
            headers,
            body: JSON.stringify(values),
          });
        }
      } else {
        res = await fetch(`${API_URL}/content/categories`, {
          method: 'POST',
          headers,
          body: JSON.stringify(values),
        });
      }

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(
          data.message || data.error || 'Failed to save food category.',
          'Save Failed'
        );
        return;
      }

      const rawServerCat =
        data.category || data.data || (data.name ? data : {});

      const normalizedCat = {
        id: rawServerCat.id || data.id || initialCategory?.id || `cat-${Date.now()}`,
        name: rawServerCat.name || values.name,
        icon: rawServerCat.icon || values.icon,
        color: rawServerCat.color || values.color,
        icon_color: rawServerCat.icon_color || values.icon_color,
        sort_order: rawServerCat.sort_order ?? values.sort_order,
      };

      toast.success(
        isEdit ? `Category "${values.name}" updated!` : `Category "${values.name}" created!`,
        isEdit ? 'Category Updated' : 'Category Added'
      );
      await onSuccess(normalizedCat, isEdit);
    } catch {
      toast.error('Network error saving category. Please retry.', 'Connection Error');
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm animate-in fade-in">
      <div className="bg-white w-full max-w-sm rounded-3xl overflow-hidden shadow-2xl animate-in zoom-in-95 max-h-[90vh] flex flex-col">
        <div className="p-6 bg-slate-50 border-b border-slate-100 flex justify-between items-center shrink-0">
          <div>
            <h3 className="text-xl font-black uppercase text-slate-900">
              {isEdit ? 'Edit Category' : 'Add Category'}
            </h3>
            <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest mt-0.5">
              Food grouping tag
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
          <div>
            <FormLabel required htmlFor="cat_name">
              Category Title
            </FormLabel>
            <input
              id="cat_name"
              type="text"
              placeholder="e.g. Traditional Grills"
              className={`w-full px-4 py-3 rounded-xl border text-sm font-bold text-slate-900 outline-none ${
                errors.name
                  ? 'border-rose-400 bg-rose-50/20'
                  : 'border-slate-200 focus:border-emerald-600'
              }`}
              {...register('name')}
            />
            <FormError message={errors.name?.message} />
          </div>

          <div>
            <FormLabel required htmlFor="cat_icon" hint="Material Icon identifier">
              Icon Key
            </FormLabel>
            <input
              id="cat_icon"
              type="text"
              placeholder="e.g. food-fork-drink"
              className={`w-full px-4 py-3 rounded-xl border text-sm font-bold text-slate-900 outline-none ${
                errors.icon
                  ? 'border-rose-400 bg-rose-50/20'
                  : 'border-slate-200 focus:border-emerald-600'
              }`}
              {...register('icon')}
            />
            <FormError message={errors.icon?.message} />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <FormLabel required htmlFor="bubble_color">
                Bubble Color
              </FormLabel>
              <div className="flex items-center gap-2 mt-1">
                <input
                  id="bubble_color"
                  type="color"
                  className="w-10 h-10 rounded-xl cursor-pointer border border-slate-200 p-0.5"
                  {...register('color')}
                />
                <span className="text-[10px] font-black uppercase text-slate-500 font-mono">
                  {color}
                </span>
              </div>
            </div>
            <div>
              <FormLabel required htmlFor="icon_color">
                Icon Color
              </FormLabel>
              <div className="flex items-center gap-2 mt-1">
                <input
                  id="icon_color"
                  type="color"
                  className="w-10 h-10 rounded-xl cursor-pointer border border-slate-200 p-0.5"
                  {...register('icon_color')}
                />
                <span className="text-[10px] font-black uppercase text-slate-500 font-mono">
                  {iconColor}
                </span>
              </div>
            </div>
          </div>

          <div className="pt-2">
            <button
              type="submit"
              disabled={isSubmitting}
              className="w-full py-4 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl font-black uppercase tracking-widest text-xs flex items-center justify-center gap-2 cursor-pointer shadow-lg shadow-emerald-600/20 disabled:opacity-60"
            >
              {isSubmitting ? (
                <Loader2 size={16} className="animate-spin" />
              ) : isEdit ? (
                'Update Category'
              ) : (
                'Save Category'
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}