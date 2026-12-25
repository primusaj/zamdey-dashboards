import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import {
  Plus,
  Edit3,
  Trash2,
  X,
  Save,
  UploadCloud,
  PackageOpen,
  Flame,
  Sparkles,
  Loader2,
  Star,
  Search,
  UtensilsCrossed,
  AlertCircle,
  RefreshCw,
} from 'lucide-react';
import { useToast } from '../../context/ToastContext';
import { menuItemSchema } from '../../schemas';
import { FormError, FormLabel } from '../../components/FormField';

import { API_URL, BASE_URL, notifySessionExpired, getFriendlyErrorMessage } from '../../config';

const getItemImagePath = (item) =>
  item?.image_url || item?.image || item?.photo_url || item?.thumbnail || '';

const getFullImageUrl = (path) => {
  if (!path || typeof path !== 'string') return '';
  if (path.startsWith('http') || path.startsWith('data:') || path.startsWith('blob:')) {
    return path;
  }
  return `${BASE_URL}/${path.replace(/\\/g, '/').replace(/^\/+/, '')}`;
};

const compressImageFile = (file, maxDimension = 720, quality = 0.78) =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Failed to read image file'));
    reader.onload = (event) => {
      const img = new Image();
      img.onerror = () => reject(new Error('Invalid image format'));
      img.onload = () => {
        const canvas = document.createElement('canvas');
        const ctx = canvas.getContext('2d');
        let { width, height } = img;

        if (width > height) {
          if (width > maxDimension) {
            height = Math.round((height * maxDimension) / width);
            width = maxDimension;
          }
        } else if (height > maxDimension) {
          width = Math.round((width * maxDimension) / height);
          height = maxDimension;
        }

        canvas.width = width;
        canvas.height = height;
        ctx.drawImage(img, 0, 0, width, height);

        const dataUrl = canvas.toDataURL('image/jpeg', quality);
        canvas.toBlob(
          (blob) => {
            if (!blob) {
              resolve({ dataUrl, file });
              return;
            }
            const cleanName = (file.name || 'dish').replace(/\.[^.]+$/, '') + '.jpg';
            const compressedFile = new File([blob], cleanName, { type: 'image/jpeg' });
            resolve({ dataUrl, file: compressedFile });
          },
          'image/jpeg',
          quality
        );
      };
      img.src = event.target.result;
    };
    reader.readAsDataURL(file);
  });

function DishPhoto({ src, alt, isAvailable }) {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [src]);

  if (!src || failed) {
    return (
      <div className="w-full h-full bg-gradient-to-br from-slate-100 to-slate-200 flex flex-col items-center justify-center text-slate-400">
        <UtensilsCrossed size={24} className="opacity-60" />
        <span className="text-[9px] font-bold uppercase tracking-widest mt-1 opacity-60">
          No Photo
        </span>
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt || 'Menu dish'}
      onError={() => setFailed(true)}
      className={`w-full h-full object-cover transition-transform duration-500 group-hover:scale-105 ${
        !isAvailable ? 'grayscale opacity-75' : ''
      }`}
    />
  );
}

export default function Inventory() {
  const toast = useToast();
  const [menu, setMenu] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('All');

  // UI States
  const [isPanelOpen, setIsPanelOpen] = useState(false);
  const [activeItem, setActiveItem] = useState(null); // Null = Create Mode
  const [previewImage, setPreviewImage] = useState('');
  const [selectedFile, setSelectedFile] = useState(null);
  const [isPopular, setIsPopular] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const fileInputRef = useRef(null);

  const {
    register,
    handleSubmit,
    reset,
    setValue,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: zodResolver(menuItemSchema),
    defaultValues: {
      name: '',
      price: 2500,
      category: 'Main Dish',
      description: '',
      image: '',
      is_available: true,
    },
    mode: 'onTouched',
  });

  const fetchAbortRef = useRef(null);

  useEffect(() => {
    return () => {
      fetchAbortRef.current?.abort();
    };
  }, []);

  // 1. SYNC: Fetch Vendor's Own Menu
  const fetchMenu = useCallback(async () => {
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

      const res = await fetch(`${API_URL}/restaurant/menu`, {
        headers: { Authorization: `Bearer ${token}` },
        cache: 'no-store',
        signal: controller.signal,
      });

      if (res.ok) {
        const data = await res.json().catch(() => []);
        const items = Array.isArray(data)
          ? data
          : data?.items || data?.menu || data?.data || [];
        setMenu(Array.isArray(items) ? items : []);
        setLoadError('');
      } else if (res.status === 401) {
        notifySessionExpired();
        setLoadError('HTTP 401: Session expired. Please sign in again.');
      } else {
        const errBody = await res.json().catch(() => ({}));
        const safe = getFriendlyErrorMessage(
          errBody?.message || errBody?.error,
          'Could not load restaurant menu.',
          res.status
        );
        const msg = `HTTP ${res.status}: ${safe}`;
        setLoadError(msg);
        toast.error(msg, 'Load Error');
      }
    } catch (error) {
      if (error?.name === 'AbortError' && !timedOut) return;
      console.error('Menu fetch error:', error);
      const msg = timedOut
        ? 'Request timed out loading restaurant menu.'
        : 'Network error loading restaurant menu.';
      setLoadError(msg);
      toast.error(msg, 'Connection Error');
    } finally {
      clearTimeout(timeoutId);
      if (fetchAbortRef.current === controller) {
        fetchAbortRef.current = null;
        setLoading(false);
      }
    }
  }, [toast]);

  useEffect(() => {
    fetchMenu();
  }, [fetchMenu]);

  const openForCreate = () => {
    setActiveItem(null);
    setPreviewImage('');
    setSelectedFile(null);
    setIsPopular(false);
    reset({
      name: '',
      price: 2500,
      category: 'Main Dish',
      description: '',
      image: '',
      is_available: true,
    });
    setIsPanelOpen(true);
  };

  const openForEdit = (item) => {
    const rawPath = getItemImagePath(item);
    setActiveItem(item);
    setPreviewImage(getFullImageUrl(rawPath));
    setSelectedFile(null);
    setIsPopular(Boolean(item.is_popular));
    reset({
      name: item.name || '',
      price: Number(item.price) || 1000,
      category: item.category || 'Main Dish',
      description: item.description || '',
      image: rawPath || '',
      is_available: item.is_available ?? true,
    });
    setIsPanelOpen(true);
  };

  const closePanel = () => {
    setIsPanelOpen(false);
    setActiveItem(null);
    setPreviewImage('');
    setSelectedFile(null);
    setIsPopular(false);
  };

  // HANDLE IMAGE UPLOAD & COMPRESSION
  const handleImageChange = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!file.type.startsWith('image/')) {
      toast.warning('Please select a valid image file (PNG, JPG, WEBP).', 'Invalid File');
      return;
    }

    if (file.size > 5 * 1024 * 1024) {
      toast.warning('Image must be under 5MB in size.', 'File Too Large');
      return;
    }

    try {
      const { dataUrl, file: compressedFile } = await compressImageFile(file);
      setSelectedFile(compressedFile);
      setPreviewImage(dataUrl);
      setValue('image', dataUrl, { shouldDirty: true });
    } catch {
      toast.error('Could not process selected image file.', 'Image Error');
    }
  };

  // SAVE ITEM WITH MULTIPART + JSON PERSISTENCE SUPPORT
  const onSaveItem = async (data) => {
    const token = localStorage.getItem('token');
    if (!token) {
      notifySessionExpired();
      return;
    }
    const prevMenu = [...menu];
    const isEdit = Boolean(activeItem?.id && !String(activeItem.id).startsWith('item-'));
    const existingRawPath = getItemImagePath(activeItem);

    const baseFields = {
      name: data.name.trim(),
      price: Number(data.price),
      category: data.category.trim(),
      description: data.description ? data.description.trim() : '',
      is_popular: isPopular,
      is_available: activeItem ? Boolean(activeItem.is_available) : true,
      ...(activeItem?.promo_price != null ? { promo_price: Number(activeItem.promo_price) } : {}),
    };

    const tempId = activeItem?.id || `item-${Date.now()}`;
    const optimisticItem = {
      id: tempId,
      ...baseFields,
      image_url: previewImage || existingRawPath || '',
    };

    if (!activeItem) {
      setMenu((prev) => [optimisticItem, ...prev]);
    } else {
      setMenu((prev) => prev.map((i) => (i.id === activeItem.id ? optimisticItem : i)));
    }

    const endpoint = isEdit
      ? `${API_URL}/restaurant/menu/${activeItem.id}`
      : `${API_URL}/restaurant/menu`;
    const method = isEdit ? 'PUT' : 'POST';

    try {
      let response = null;
      let resJson = {};

      if (selectedFile) {
        const formData = new FormData();
        formData.append('name', baseFields.name);
        formData.append('price', String(baseFields.price));
        if (baseFields.promo_price != null) {
          formData.append('promo_price', String(baseFields.promo_price));
        }
        formData.append('category', baseFields.category);
        formData.append('description', baseFields.description);
        formData.append('is_popular', String(baseFields.is_popular));
        formData.append('image', selectedFile);

        response = await fetch(endpoint, {
          method,
          headers: { Authorization: `Bearer ${token}` },
          body: formData,
        });
        resJson = await response.json().catch(() => ({}));

        // Fallback if backend route uses express.json() without multer
        if (!response.ok && [400, 415, 422, 500].includes(response.status)) {
          response = await fetch(endpoint, {
            method,
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${token}`,
            },
            body: JSON.stringify({
              ...baseFields,
              image_url: previewImage,
              image: previewImage,
            }),
          });
          resJson = await response.json().catch(() => ({}));
        } else if (response.ok) {
          const returnedItem = resJson?.item || resJson?.menuItem || resJson?.data || resJson;
          const returnedImage = getItemImagePath(returnedItem);
          const returnedId = returnedItem?.id || resJson?.id || activeItem?.id;

          // If multipart succeeded for text fields but server didn't store req.file, persist via JSON image_url
          if (!returnedImage && returnedId && previewImage) {
            const jsonSyncRes = await fetch(`${API_URL}/restaurant/menu/${returnedId}`, {
              method: 'PUT',
              headers: {
                'Content-Type': 'application/json',
                Authorization: `Bearer ${token}`,
              },
              body: JSON.stringify({
                ...baseFields,
                image_url: previewImage,
                image: previewImage,
              }),
            });
            if (jsonSyncRes.ok) {
              resJson = await jsonSyncRes.json().catch(() => resJson);
            }
          }
        }
      } else {
        const preservedImage =
          previewImage === '' ? '' : existingRawPath || previewImage || '';

        response = await fetch(endpoint, {
          method,
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            ...baseFields,
            image_url: preservedImage,
            image: preservedImage,
          }),
        });
        resJson = await response.json().catch(() => ({}));
      }

      if (response && response.ok) {
        const savedItem = resJson?.item || resJson?.menuItem || resJson?.data || resJson;
        const normalizedItem = {
          ...optimisticItem,
          ...(savedItem && typeof savedItem === 'object' ? savedItem : {}),
        };
        if (!getItemImagePath(normalizedItem) && previewImage) {
          normalizedItem.image_url = previewImage;
        }

        setMenu((currentMenu) =>
          currentMenu.map((item) =>
            item.id === tempId || item.id === activeItem?.id ? normalizedItem : item
          )
        );
        closePanel();
        toast.success(`"${baseFields.name}" saved to your live menu.`, 'Menu Updated');
        await fetchMenu();
      } else if (response && response.status === 401) {
        setMenu(prevMenu);
        notifySessionExpired();
      } else {
        setMenu(prevMenu);
        const statusPrefix = response?.status ? `HTTP ${response.status}: ` : '';
        const safe = getFriendlyErrorMessage(
          resJson?.message || resJson?.error,
          `Failed to save "${baseFields.name}".`,
          response?.status || null
        );
        toast.error(`${statusPrefix}${safe}`, 'Save Failed');
      }
    } catch {
      setMenu(prevMenu);
      toast.error(`Network error saving "${baseFields.name}". Please retry.`, 'Connection Error');
    }
  };

  const handleDelete = async (id, name) => {
    const prevMenu = [...menu];
    setMenu((prev) => prev.filter((i) => i.id !== id));

    try {
      const token = localStorage.getItem('token');
      const res = await fetch(`${API_URL}/restaurant/menu/${id}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setMenu(prevMenu);
        if (res.status === 401) {
          notifySessionExpired();
          return;
        }
        toast.error(`HTTP ${res.status}: ${getFriendlyErrorMessage(data.message || data.error, `Failed to delete "${name}".`, res.status)}`, 'Delete Failed');
        return;
      }
      toast.success(`"${name}" removed from menu.`, 'Item Deleted');
    } catch {
      setMenu(prevMenu);
      toast.error(`Network error deleting "${name}".`, 'Connection Error');
    }
  };

  const toggleItemStatus = async (item) => {
    const prevMenu = [...menu];
    const nextStatus = !item.is_available;
    setMenu((prev) => prev.map((i) => (i.id === item.id ? { ...i, is_available: nextStatus } : i)));

    try {
      const token = localStorage.getItem('token');
      const res = await fetch(`${API_URL}/restaurant/menu/${item.id}/status`, {
        method: 'PATCH',
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setMenu(prevMenu);
        if (res.status === 401) {
          notifySessionExpired();
          return;
        }
        toast.error(
          `HTTP ${res.status}: ${getFriendlyErrorMessage(data.message || data.error, `Could not update stock status for "${item.name}".`, res.status)}`,
          'Update Failed'
        );
        return;
      }
      toast.info(
        `"${item.name}" is now ${nextStatus ? 'marked In Stock' : 'marked Sold Out'}.`,
        nextStatus ? 'Item In Stock' : 'Item Out of Stock'
      );
    } catch {
      setMenu(prevMenu);
      toast.error(`Network error updating "${item.name}".`, 'Connection Error');
    }
  };

  const categories = useMemo(() => {
    const unique = new Set(menu.map((i) => (i.category || 'Uncategorized').trim()));
    return ['All', ...Array.from(unique)];
  }, [menu]);

  const filteredMenu = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return menu.filter((item) => {
      const catMatch =
        selectedCategory === 'All' ||
        (item.category || 'Uncategorized').trim() === selectedCategory;
      if (!catMatch) return false;
      if (!q) return true;
      return (
        String(item.name || '').toLowerCase().includes(q) ||
        String(item.category || '').toLowerCase().includes(q)
      );
    });
  }, [menu, searchQuery, selectedCategory]);

  return (
    <div className="flex flex-col min-h-[calc(100vh-140px)] bg-white rounded-2xl border border-slate-200 overflow-hidden font-sans shadow-sm">
      {/* HEADER */}
      <div className="p-4 sm:p-6 border-b border-slate-200 flex flex-col md:flex-row md:items-center md:justify-between gap-4 bg-white">
        <div>
          <h1 className="text-xl sm:text-2xl font-black text-slate-900 uppercase tracking-tight flex items-center gap-2.5">
            <Flame className="text-orange-500" fill="currentColor" size={22} /> Meal Listing & Menu
          </h1>
          <p className="text-[11px] font-bold text-slate-400 uppercase tracking-widest mt-1">
            {menu.length} items in catalog · Real-time stock control
          </p>
        </div>

        <button
          type="button"
          onClick={openForCreate}
          className="w-full md:w-auto bg-indigo-600 text-white px-5 py-3 rounded-xl font-black text-xs uppercase tracking-widest hover:bg-slate-900 transition-colors shadow-sm flex items-center justify-center gap-2 min-h-[44px] cursor-pointer"
        >
          <Plus size={16} strokeWidth={3} /> Add New Meal
        </button>
      </div>

      {/* FILTER BAR */}
      <div className="px-4 sm:px-6 py-3 border-b border-slate-100 bg-slate-50/70 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="relative w-full sm:w-64">
          <Search
            size={14}
            className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
          />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search dishes or category..."
            className="w-full bg-white border border-slate-200 rounded-lg pl-8 pr-3 py-2 text-xs font-semibold text-slate-800 outline-none focus:border-indigo-500"
          />
        </div>

        <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
          {categories.map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setSelectedCategory(cat)}
              className={`px-3 py-1.5 rounded-lg text-[10px] font-bold uppercase tracking-wider whitespace-nowrap transition-colors cursor-pointer ${
                selectedCategory === cat
                  ? 'bg-slate-900 text-white'
                  : 'bg-white border border-slate-200 text-slate-600 hover:border-slate-300'
              }`}
            >
              {cat}
            </button>
          ))}
        </div>
      </div>

      {loadError && (
        <div className="mx-4 sm:mx-6 mt-4 bg-amber-50 border border-amber-200 rounded-xl p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 text-xs font-semibold text-amber-800">
            <AlertCircle size={16} className="shrink-0 text-amber-600" />
            <span>{loadError}</span>
          </div>
          <button
            type="button"
            onClick={fetchMenu}
            className="px-3.5 py-2 rounded-lg bg-amber-600 text-white text-xs font-semibold hover:bg-amber-700 inline-flex items-center justify-center gap-1.5 cursor-pointer shrink-0"
          >
            <RefreshCw size={13} /> Retry
          </button>
        </div>
      )}

      {/* SQUARED COMPACT FOOD CARD GRID */}
      <div className="flex-1 overflow-y-auto p-4 sm:p-6 bg-slate-50/50">
        {loading ? (
          <div className="flex flex-col items-center justify-center h-64 space-y-3">
            <Loader2 className="animate-spin text-slate-900" size={36} />
            <p className="text-[10px] font-black uppercase tracking-widest text-slate-400">
              Syncing Inventory...
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-5 gap-3 sm:gap-4">
            {filteredMenu.map((item) => {
              const imgUrl = getFullImageUrl(getItemImagePath(item));
              return (
                <div
                  key={item.id}
                  className="group aspect-square bg-white border border-slate-200 rounded-xl overflow-hidden hover:border-slate-400 hover:-translate-y-0.5 hover:shadow-md transition-all duration-200 flex flex-col relative"
                >
                  {/* Top Square Image Section (~62%) */}
                  <div
                    onClick={() => openForEdit(item)}
                    className="flex-1 min-h-0 relative bg-slate-100 overflow-hidden cursor-pointer"
                  >
                    <DishPhoto
                      src={imgUrl}
                      alt={item.name}
                      isAvailable={item.is_available}
                    />

                    {/* Popular indicator */}
                    {item.is_popular && (
                      <span className="absolute top-2 left-2 z-10 bg-amber-500 text-white px-1.5 py-0.5 rounded text-[9px] font-black uppercase tracking-wider flex items-center gap-1 shadow-sm">
                        <Star size={10} fill="currentColor" /> Featured
                      </span>
                    )}

                    {/* Availability Toggle */}
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        toggleItemStatus(item);
                      }}
                      className={`absolute top-2 right-2 z-10 px-2 py-1 rounded-md text-[9px] font-black uppercase tracking-wider flex items-center gap-1 shadow-sm transition-transform hover:scale-105 cursor-pointer ${
                        item.is_available
                          ? 'bg-emerald-600 text-white'
                          : 'bg-rose-600 text-white'
                      }`}
                    >
                      <span className="w-1.5 h-1.5 rounded-full bg-white" />
                      {item.is_available ? 'In Stock' : 'Sold Out'}
                    </button>
                  </div>

                  {/* Compact Bottom Metadata & Actions */}
                  <div className="shrink-0 p-2.5 sm:p-3 bg-white border-t border-slate-100 flex flex-col justify-between gap-1.5">
                    <div className="min-w-0">
                      <h3
                        onClick={() => openForEdit(item)}
                        className="text-xs sm:text-[13px] font-bold text-slate-900 truncate leading-tight cursor-pointer hover:text-indigo-600"
                        title={item.name}
                      >
                        {item.name}
                      </h3>
                      <p className="text-[10px] font-medium text-slate-400 uppercase tracking-wider truncate mt-0.5">
                        {item.category}
                      </p>
                    </div>

                    <div className="flex items-center justify-between gap-1.5 pt-0.5">
                      <div className="min-w-0">
                        {item.promo_price ? (
                          <div className="flex items-baseline gap-1 truncate">
                            <span className="text-xs sm:text-sm font-extrabold text-rose-600 tabular-nums">
                              {Number(item.promo_price).toLocaleString()}
                            </span>
                            <span className="text-[10px] text-slate-400 line-through tabular-nums">
                              {Number(item.price).toLocaleString()}
                            </span>
                          </div>
                        ) : (
                          <span className="text-xs sm:text-sm font-extrabold text-indigo-600 tabular-nums truncate block">
                            {Number(item.price).toLocaleString()} XAF
                          </span>
                        )}
                      </div>

                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => openForEdit(item)}
                          title="Edit meal"
                          aria-label={`Edit ${item.name}`}
                          className="w-7 h-7 rounded-lg bg-slate-100 hover:bg-indigo-50 text-slate-600 hover:text-indigo-600 flex items-center justify-center transition-colors cursor-pointer"
                        >
                          <Edit3 size={13} />
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(item)}
                          title="Delete meal"
                          aria-label={`Delete ${item.name}`}
                          className="w-7 h-7 rounded-lg bg-slate-100 hover:bg-rose-50 text-slate-500 hover:text-rose-600 flex items-center justify-center transition-colors cursor-pointer"
                        >
                          <Trash2 size={13} />
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}

            {filteredMenu.length === 0 && (
              <div className="col-span-full py-20 text-center">
                <PackageOpen className="mx-auto mb-3 text-slate-300" size={44} />
                <p className="text-xs font-black text-slate-500 uppercase tracking-widest">
                  {menu.length === 0 ? 'No items in menu yet' : 'No matching dishes found'}
                </p>
                {menu.length === 0 && (
                  <button
                    type="button"
                    onClick={openForCreate}
                    className="mt-4 px-5 py-2.5 rounded-xl bg-indigo-600 text-white text-xs font-black uppercase tracking-wider hover:bg-indigo-700 transition-colors cursor-pointer"
                  >
                    Add First Dish
                  </button>
                )}
              </div>
            )}
          </div>
        )}
      </div>

      {/* DELETE CONFIRMATION MODAL */}
      {deleteTarget && (
        <div className="fixed inset-0 z-[110] flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm">
          <div className="bg-white w-full max-w-sm rounded-2xl p-6 shadow-2xl border border-slate-200 space-y-4">
            <div>
              <h3 className="text-lg font-black text-slate-900 uppercase">Delete Meal?</h3>
              <p className="text-xs text-slate-500 mt-1">
                Remove <span className="font-bold text-slate-800">{deleteTarget.name}</span> from
                your active menu catalog?
              </p>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                className="py-2.5 rounded-xl bg-slate-100 text-slate-700 text-xs font-black uppercase cursor-pointer"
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
                className="py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-black uppercase cursor-pointer"
              >
                Delete
              </button>
            </div>
          </div>
        </div>
      )}

      {/* SLIDE-OVER DRAWER WITH REACT HOOK FORM + ZOD */}
      {isPanelOpen && (
        <>
          <div
            className="fixed inset-0 bg-slate-900/40 backdrop-blur-sm z-[99] animate-in fade-in"
            onClick={closePanel}
          />
          <div className="fixed inset-x-0 bottom-0 top-12 sm:inset-y-4 sm:left-auto sm:right-4 w-full sm:w-[480px] max-w-full bg-white z-[100] rounded-t-3xl sm:rounded-3xl border border-slate-200 flex flex-col animate-in slide-in-from-bottom sm:slide-in-from-right duration-300 shadow-2xl">
            <form onSubmit={(e) => handleSubmit(onSaveItem)(e)} noValidate className="h-full flex flex-col">
              <div className="p-4 sm:p-6 border-b border-slate-100 flex justify-between items-center shrink-0">
                <h2 className="text-lg sm:text-xl font-black text-slate-900 uppercase flex items-center gap-2">
                  <Sparkles className="text-indigo-600" size={20} />{' '}
                  {activeItem ? 'Edit Meal Listing' : 'New Meal Listing'}
                </h2>
                <button
                  type="button"
                  onClick={closePanel}
                  className="p-2 hover:bg-slate-100 rounded-full transition-colors cursor-pointer"
                >
                  <X size={20} />
                </button>
              </div>

              <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-5 custom-scrollbar">
                {/* SQUARED IMAGE UPLOAD ZONE */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <FormLabel hint="Saved to catalog">Dish Photo</FormLabel>
                    {previewImage && (
                      <button
                        type="button"
                        onClick={() => {
                          setPreviewImage('');
                          setSelectedFile(null);
                          setValue('image', '');
                        }}
                        className="text-[10px] font-bold text-rose-600 hover:underline uppercase cursor-pointer"
                      >
                        Remove photo
                      </button>
                    )}
                  </div>
                  <div
                    onClick={() => fileInputRef.current?.click()}
                    className="w-40 h-40 mx-auto bg-slate-50 border-2 border-dashed border-slate-300 rounded-2xl flex flex-col items-center justify-center relative overflow-hidden cursor-pointer hover:border-indigo-600 group transition-all"
                  >
                    {previewImage ? (
                      <img
                        src={previewImage}
                        className="w-full h-full object-cover"
                        alt="Preview"
                      />
                    ) : (
                      <div className="text-center group-hover:scale-105 transition-transform p-4">
                        <UploadCloud className="mx-auto text-slate-400 mb-2" size={28} />
                        <p className="text-[10px] font-black text-slate-500 uppercase tracking-wider">
                          Upload Square Photo
                        </p>
                      </div>
                    )}
                    <input
                      type="file"
                      ref={fileInputRef}
                      onChange={handleImageChange}
                      className="hidden"
                      accept="image/*"
                    />
                  </div>
                </div>

                <div className="space-y-4">
                  <div>
                    <FormLabel required htmlFor="item-name">
                      Meal Title
                    </FormLabel>
                    <input
                      id="item-name"
                      placeholder="e.g. Ndole Royal & Fried Plantains"
                      className={`w-full bg-slate-50 border rounded-xl py-3 px-4 font-bold text-slate-900 outline-none transition-all text-sm ${
                        errors.name
                          ? 'border-rose-400 bg-rose-50/20'
                          : 'border-slate-200 focus:border-slate-900'
                      }`}
                      {...register('name')}
                    />
                    <FormError message={errors.name?.message} />
                  </div>

                  <div>
                    <FormLabel htmlFor="item-desc" hint="Max 250 chars">
                      Recipe & Description
                    </FormLabel>
                    <textarea
                      id="item-desc"
                      placeholder="Describe ingredients, cooking style, portion size..."
                      className={`w-full bg-slate-50 border rounded-xl py-3 px-4 font-medium text-slate-700 outline-none h-20 transition-all resize-none text-sm ${
                        errors.description
                          ? 'border-rose-400 bg-rose-50/20'
                          : 'border-slate-200 focus:border-slate-900'
                      }`}
                      {...register('description')}
                    />
                    <FormError message={errors.description?.message} />
                  </div>

                  <div className="grid grid-cols-2 gap-4">
                    <div>
                      <FormLabel required htmlFor="item-price">
                        Base Price (XAF)
                      </FormLabel>
                      <input
                        id="item-price"
                        type="number"
                        step="any"
                        min="100"
                        placeholder="2500"
                        className={`w-full bg-slate-50 border rounded-xl py-3 px-4 font-bold text-slate-900 outline-none transition-all text-sm tabular-nums ${
                          errors.price
                            ? 'border-rose-400 bg-rose-50/20'
                            : 'border-slate-200 focus:border-slate-900'
                        }`}
                        {...register('price')}
                      />
                      <FormError message={errors.price?.message} />
                    </div>

                    <div>
                      <FormLabel required htmlFor="item-cat">
                        Category
                      </FormLabel>
                      <input
                        id="item-cat"
                        placeholder="e.g. Traditional, Grills"
                        className={`w-full bg-slate-50 border rounded-xl py-3 px-4 font-bold text-slate-900 outline-none transition-all text-sm ${
                          errors.category
                            ? 'border-rose-400 bg-rose-50/20'
                            : 'border-slate-200 focus:border-slate-900'
                        }`}
                        {...register('category')}
                      />
                      <FormError message={errors.category?.message} />
                    </div>
                  </div>

                  {/* FEATURED TOGGLE */}
                  <div
                    onClick={() => setIsPopular(!isPopular)}
                    className={`p-3.5 rounded-xl border cursor-pointer transition-all flex items-center justify-between ${
                      isPopular
                        ? 'border-orange-500 bg-orange-50'
                        : 'border-slate-200 bg-white hover:border-slate-300'
                    }`}
                  >
                    <div>
                      <p
                        className={`text-xs font-black uppercase tracking-wider ${
                          isPopular ? 'text-orange-600' : 'text-slate-600'
                        }`}
                      >
                        Chef's Featured Recommendation
                      </p>
                      <p className="text-[10px] font-medium text-slate-400 mt-0.5">
                        Highlight this dish on customer feed
                      </p>
                    </div>
                    <div
                      className={`w-11 h-6 rounded-full relative transition-colors ${
                        isPopular ? 'bg-orange-500' : 'bg-slate-200'
                      }`}
                    >
                      <div
                        className={`absolute top-1 w-4 h-4 rounded-full bg-white transition-all ${
                          isPopular ? 'left-6' : 'left-1'
                        }`}
                      />
                    </div>
                  </div>
                </div>
              </div>

              <div className="p-4 sm:p-6 bg-slate-50 border-t border-slate-100">
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="w-full bg-slate-900 text-white py-3.5 rounded-xl font-black text-xs uppercase tracking-[0.2em] shadow-lg hover:bg-indigo-600 transition-all flex items-center justify-center gap-2.5 cursor-pointer disabled:opacity-60"
                >
                  {isSubmitting ? <Loader2 size={16} className="animate-spin" /> : <Save size={16} />}
                  {activeItem ? 'Update Listing' : 'Sync Meal to Menu'}
                </button>
              </div>
            </form>
          </div>
        </>
      )}
    </div>
  );
}