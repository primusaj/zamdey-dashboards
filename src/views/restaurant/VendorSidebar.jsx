import React, { useState, useEffect } from 'react';
import { 
  LayoutDashboard, ShoppingBag, Settings, 
  ChefHat, UtensilsCrossed, LogOut, AlertCircle, X, Phone, MessageCircle 
} from 'lucide-react';

import { fetchPlatformSettings, getWhatsAppHref } from '../../config';

export default function VendorSidebar({ activeView, setActiveView, platformSettings, mobileOpen, onClose }) {
  const [isLogoutModalOpen, setIsLogoutModalOpen] = useState(false);
  const [fallbackSettings, setFallbackSettings] = useState(null);

  const menuItems = [
    { name: 'Dashboard', icon: <LayoutDashboard size={20} /> },
    { name: 'Kitchen', icon: <UtensilsCrossed size={20} /> },
    { name: 'Inventory', icon: <ChefHat size={20} /> },
    { name: 'Sales', icon: <ShoppingBag size={20} /> },
    { name: 'Settings', icon: <Settings size={20} /> },
  ];

  // 🔄 FETCH PLATFORM SETTINGS IF PROP NOT YET LOADED
  useEffect(() => {
    if (platformSettings?.support_phone || platformSettings?.support_whatsapp) return;
    let mounted = true;
    const loadSupport = async () => {
      const data = await fetchPlatformSettings(localStorage.getItem('token'), false);
      if (mounted && data) setFallbackSettings(data);
    };
    loadSupport();
    return () => {
      mounted = false;
    };
  }, [platformSettings]);

  const activeSupport = platformSettings || fallbackSettings;
  const supportPhone = activeSupport?.support_phone || '';
  const supportWhatsapp = activeSupport?.support_whatsapp || '';

  // 🚪 EXECUTE LOGOUT
  const confirmLogout = () => {
    localStorage.removeItem('zamdey_user');
    localStorage.removeItem('zamdey_last_view');
    localStorage.removeItem('token');
    window.location.reload();
  };

  const handleNavClick = (viewName) => {
    setActiveView(viewName);
    if (onClose) onClose();
  };

  return (
    <>
      {/* MOBILE BACKDROP OVERLAY */}
      {mobileOpen && (
        <div 
          onClick={onClose}
          className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-40 lg:hidden animate-in fade-in duration-200"
          aria-hidden="true"
        />
      )}

      {/* SIDEBAR ASIDE */}
      <aside 
        className={`w-64 bg-white border-r border-slate-200 h-screen fixed left-0 top-0 p-6 flex flex-col z-50 transition-transform duration-300 ease-in-out font-sans ${
          mobileOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'
        }`}
      >
        
        {/* HEADER */}
        <div className="flex items-center justify-between mb-8 sm:mb-12 px-2">
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 bg-indigo-600 rounded-lg flex items-center justify-center">
              <ChefHat className="text-white" size={18} />
            </div>
            <span className="font-black text-lg text-slate-900 tracking-tight italic">ZAMDEY VENDOR</span>
          </div>
          {/* Mobile Close Button */}
          <button 
            onClick={onClose}
            className="lg:hidden p-2 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors min-h-[40px] min-w-[40px] flex items-center justify-center"
            aria-label="Close menu"
          >
            <X size={20} />
          </button>
        </div>

        {/* NAV LINKS */}
        <nav className="space-y-2 flex-1">
          {menuItems.map((item) => (
            <button
              key={item.name}
              onClick={() => handleNavClick(item.name)}
              className={`w-full flex items-center gap-3 px-4 py-3.5 rounded-xl transition-all duration-300 group min-h-[44px] ${
                activeView === item.name 
                  ? 'bg-slate-900 text-white shadow-lg shadow-slate-200' 
                  : 'text-slate-400 hover:bg-slate-50 hover:text-slate-900'
              }`}
            >
              {item.icon}
              <span className="text-xs font-black uppercase tracking-widest">{item.name}</span>
            </button>
          ))}
        </nav>
        
        {/* 🔴 LOGOUT BUTTON */}
        <div className="mb-4 sm:mb-6 border-t border-slate-100 pt-4 sm:pt-6">
          <button
              onClick={() => setIsLogoutModalOpen(true)}
              className="w-full flex items-center gap-3 px-4 py-3.5 rounded-xl text-rose-500 hover:bg-rose-50 transition-all duration-300 min-h-[44px]"
          >
              <LogOut size={20} />
              <span className="text-xs font-black uppercase tracking-widest">Sign Out</span>
          </button>
        </div>

        {/* SUPPORT BOX */}
        <div className="p-4 bg-slate-50 rounded-xl border border-slate-100 space-y-2">
          <p className="text-[9px] font-black text-slate-400 uppercase tracking-widest">Platform Support</p>
          {supportPhone ? (
            <a
              href={`tel:${supportPhone.replace(/\s+/g, '')}`}
              className="flex items-center gap-2 text-xs font-bold text-slate-900 hover:text-indigo-600 transition-colors"
            >
              <Phone size={13} className="text-indigo-600 shrink-0" />
              <span className="truncate">{supportPhone}</span>
            </a>
          ) : (
            <p className="text-xs font-medium text-slate-400">Syncing support contact...</p>
          )}
          {supportWhatsapp && (
            <a
              href={getWhatsAppHref(supportWhatsapp)}
              target="_blank"
              rel="noreferrer"
              className="flex items-center gap-2 text-[11px] font-bold text-emerald-700 hover:text-emerald-800 transition-colors"
            >
              <MessageCircle size={13} className="shrink-0" />
              <span>WhatsApp Support</span>
            </a>
          )}
        </div>
      </aside>

      {/* 🛑 CUSTOM LOGOUT MODAL */}
      {isLogoutModalOpen && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-4">
          <div 
            className="absolute inset-0 bg-slate-900/60 backdrop-blur-sm animate-in fade-in duration-200"
            onClick={() => setIsLogoutModalOpen(false)}
          />
          
          <div className="bg-white rounded-[32px] p-6 sm:p-8 w-full max-w-sm relative z-10 shadow-2xl animate-in zoom-in-95 duration-200 border-2 border-slate-100">
            <div className="flex flex-col items-center text-center space-y-4">
              <div className="w-16 h-16 bg-rose-50 rounded-full flex items-center justify-center mb-2">
                <AlertCircle className="text-rose-500" size={32} strokeWidth={2.5} />
              </div>
              
              <div>
                <h3 className="text-xl font-black text-slate-900 uppercase italic">Signing Out?</h3>
                <p className="text-xs font-bold text-slate-400 mt-2 px-2 sm:px-4">
                  You are about to end your session. Any unsaved changes might be lost.
                </p>
              </div>

              <div className="grid grid-cols-2 gap-3 w-full pt-4">
                <button 
                  onClick={() => setIsLogoutModalOpen(false)}
                  className="w-full py-3.5 sm:py-4 rounded-2xl font-black text-[10px] uppercase tracking-widest bg-slate-50 text-slate-400 hover:bg-slate-100 transition-colors min-h-[44px]"
                >
                  Cancel
                </button>
                <button 
                  onClick={confirmLogout}
                  className="w-full py-3.5 sm:py-4 rounded-2xl font-black text-[10px] uppercase tracking-widest bg-rose-500 text-white shadow-lg shadow-rose-200 hover:bg-rose-600 transition-all hover:scale-[1.02] min-h-[44px]"
                >
                  Confirm
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
