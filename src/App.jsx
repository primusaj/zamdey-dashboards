import React, { useState, useEffect } from 'react';
import { 
  LayoutDashboard, ChefHat, 
  ShoppingBag, Settings as SettingsIcon, Bike, Wallet 
} from 'lucide-react';

// --- CORE COMPONENTS ---
import Login from './views/Login'; 
import PolicyPage from './views/PolicyPage';
import Sidebar from './components/Sidebar';
import Header from './components/Header';

// --- VENDOR COMPONENTS ---
import VendorSidebar from './views/restaurant/VendorSidebar'; 

// --- ADMIN VIEWS ---
import Analytics from './views/Analytics';
import Operations from './views/Operations';
import Zones from './views/Zones'; 
import Finances from './views/Finances';
import Riders from './views/Riders'; 
import Restaurants from './views/Restaurants';
import Customers from './views/Customers';
import Complaints from './views/Complaints';
import Approvals from './views/Approvals'; 
import AdminSettings from "./views/AdminSettingsScreen";

// 🚀 NEW: CONTENT MANAGER IMPORT
import ContentManager from './views/Content';

// --- RESTAURANT (VENDOR) VIEWS ---
import RestaurantDashboard from './views/restaurant/Dashboard';
import Inventory from './views/restaurant/Inventory';
import RestaurantSettings from './views/restaurant/Settings'; 
import Sales from './views/restaurant/Sales';

// --- RIDER VIEWS ---
import RiderDashboard from './views/rider/RiderDashboard';
import RiderEarnings from './views/rider/RiderEarnings'; 

// 🔗 CONFIG
import {
  API_URL,
  DEFAULT_ZONES,
  PLATFORM_SETTINGS_CHANNEL,
  PLATFORM_SETTINGS_EVENT,
  PLATFORM_SETTINGS_STORAGE_KEY,
  ROLE_MISMATCH_EVENT,
  SESSION_EXPIRED_EVENT,
  extractRoleFromToken,
  fetchLiveZones,
  fetchPlatformSettings,
  getCachedPlatformSettings,
  normalizeAppRole,
  normalizePlatformSettings,
} from './config';

function resolvePublicPolicySection() {
  if (typeof window === 'undefined') return null;
  const rawPath = window.location.pathname.toLowerCase().replace(/\/+$/, '');
  const rawHash = window.location.hash.toLowerCase().replace(/^#/, '').replace(/\/+$/, '');
  const target = rawPath && rawPath !== '/' ? rawPath : rawHash;

  if (target === '/privacy-policy' || target === '/policy' || target === '/privacy') {
    return 'data-collected';
  }
  if (target === '/terms' || target === '/terms-of-service') {
    return 'terms';
  }
  if (target === '/account-deletion' || target === '/delete-account') {
    return 'account-deletion';
  }
  if (target === '/support' || target === '/contact') {
    return 'support';
  }
  return null;
}

export default function App() {
  
  // 🛠️ HELPER: Normalize Roles
  const normalizeUser = (userData, token) => {
    if (!userData) return null;
    const mapped = normalizeAppRole(userData.role);
    const r = mapped || userData.role;

    return { ...userData, role: r, token: token || userData.token };
  };

  // 🔐 AUTH STATE
  const [user, setUser] = useState(() => {
      try {
        const savedUser = localStorage.getItem('zamdey_user');
        const savedToken = localStorage.getItem('token');
        const hasValidToken =
          Boolean(savedToken) && savedToken !== 'null' && savedToken !== 'undefined';

        if (savedUser && hasValidToken) {
            const parsed = JSON.parse(savedUser);
            const tokenRawRole = extractRoleFromToken(savedToken);
            const tokenAppRole = tokenRawRole ? normalizeAppRole(tokenRawRole) : null;
            if (tokenRawRole && !tokenAppRole) {
              // Token belongs to a non-portal account (e.g. CUSTOMER)
              return null;
            }
            const normalized = normalizeUser(parsed, savedToken);
            if (tokenAppRole && normalized?.role !== tokenAppRole) {
              const corrected = { ...normalized, role: tokenAppRole };
              localStorage.setItem('zamdey_user', JSON.stringify(corrected));
              localStorage.removeItem('zamdey_last_view');
              return corrected;
            }
            if (normalized?.role && ['admin', 'vendor', 'rider'].includes(normalized.role)) {
              return normalized;
            }
        }
        return null;
      } catch {
        return null;
      }
  });

  // 📄 VIEW STATE
  const [activeView, setActiveView] = useState(() => {
      const saved = localStorage.getItem('zamdey_last_view');
      if (saved === 'Reassignment') return 'Operations';
      if (saved === 'Payroll') return 'Finances';
      if (saved === 'Kitchen') return 'Dashboard';
      return saved || 'Dashboard';
  });
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [policySection, setPolicySection] = useState(() => resolvePublicPolicySection());

  useEffect(() => {
    const syncPublicRoute = () => {
      setPolicySection(resolvePublicPolicySection());
    };
    window.addEventListener('popstate', syncPublicRoute);
    window.addEventListener('hashchange', syncPublicRoute);
    return () => {
      window.removeEventListener('popstate', syncPublicRoute);
      window.removeEventListener('hashchange', syncPublicRoute);
    };
  }, []);

  const openPolicyPage = (section = 'data-collected', path = '/privacy-policy') => {
    if (typeof window !== 'undefined') {
      window.history.pushState({}, '', path);
    }
    setPolicySection(section);
    window.scrollTo({ top: 0, behavior: 'auto' });
  };

  const closePolicyPage = () => {
    if (typeof window !== 'undefined') {
      window.history.pushState({}, '', '/');
    }
    setPolicySection(null);
    window.scrollTo({ top: 0, behavior: 'auto' });
  };

  // 🌍 GLOBAL STATE
  const [locations, setLocations] = useState(DEFAULT_ZONES);
  const [restaurantsList, setRestaurantsList] = useState([]); 
  const [platformSettings, setPlatformSettings] = useState(() => getCachedPlatformSettings());

  // 💾 SAVE VIEW
  useEffect(() => {
      if (activeView) {
          localStorage.setItem('zamdey_last_view', activeView);
          setMobileMenuOpen(false); // Close mobile drawer when view changes
      }
  }, [activeView]);

  // 🚪 LOGOUT
  const handleLogout = () => {
      console.warn("🔒 Logging out...");
      localStorage.removeItem('zamdey_user');
      localStorage.removeItem('zamdey_last_view');
      localStorage.removeItem('token'); 
      setUser(null);
      setActiveView('Dashboard');
  };

  // 🔄 SYNC DATA & VERIFY SESSION FOR ALL ROLES (non-blocking, parallel, with timeout)
  const activeToken = user?.token || null;
  const activeRole = user?.role || null;
  const activeUserId = user?.id || null;
  const activeProfileId = user?.profile_id || null;

  useEffect(() => {
    if (!activeToken) return undefined;
    let isMounted = true;
    const syncController = new AbortController();
    const syncTimeoutId = setTimeout(() => syncController.abort(), 15000);

    const clearSession = () => {
      localStorage.removeItem('zamdey_user');
      localStorage.removeItem('zamdey_last_view');
      localStorage.removeItem('token');
      setUser(null);
      setActiveView('Dashboard');
    };

    const syncFromLocalStorage = () => {
      try {
        const savedToken = localStorage.getItem('token');
        const savedUser = localStorage.getItem('zamdey_user');
        const hasValidToken =
          Boolean(savedToken) && savedToken !== 'null' && savedToken !== 'undefined';
        if (!hasValidToken || !savedUser) {
          clearSession();
          return;
        }
        const parsed = JSON.parse(savedUser);
        const tokenRawRole = extractRoleFromToken(savedToken);
        const tokenAppRole = tokenRawRole ? normalizeAppRole(tokenRawRole) : null;
        if (tokenRawRole && !tokenAppRole) {
          clearSession();
          return;
        }
        const nextRole = tokenAppRole || normalizeAppRole(parsed?.role);
        if (!nextRole) {
          clearSession();
          return;
        }
        const nextUser = { ...parsed, role: nextRole, token: savedToken };
        if (savedToken !== activeToken || nextRole !== activeRole || nextUser.id !== activeUserId) {
          setUser(nextUser);
          if (nextRole !== activeRole || savedToken !== activeToken) {
            setActiveView('Dashboard');
          }
        }
      } catch {
        clearSession();
      }
    };

    const handleSessionExpired = () => {
      if (!isMounted) return;
      console.warn('Session expired — signing out.');
      clearSession();
    };

    const handleStorageChange = (event) => {
      if (!isMounted) return;
      if (event.key === 'token' || event.key === 'zamdey_user' || event.key === null) {
        syncFromLocalStorage();
      }
    };

    const fetchGlobalData = async (tokenToCheck = activeToken) => {
      try {
        const latestToken = localStorage.getItem('token');
        const effectiveToken =
          latestToken && latestToken !== 'null' && latestToken !== 'undefined'
            ? latestToken
            : tokenToCheck;

        if (!effectiveToken) {
          clearSession();
          return;
        }

        const tokenRawRole = extractRoleFromToken(effectiveToken);
        const tokenAppRole = tokenRawRole ? normalizeAppRole(tokenRawRole) : null;
        if (tokenRawRole && !tokenAppRole) {
          clearSession();
          return;
        }

        const headers = { Authorization: `Bearer ${effectiveToken}` };
        const profilePromise = fetch(`${API_URL}/auth/profile`, {
          headers,
          signal: syncController.signal,
        }).catch(() => null);
        const zonesPromise = fetchLiveZones().catch(() => null);
        const settingsPromise = fetchPlatformSettings(effectiveToken, activeRole === 'admin').catch(() => null);
        const restPromise =
          activeRole === 'admin' && (!tokenAppRole || tokenAppRole === 'admin')
            ? fetch(`${API_URL}/admin/restaurants`, {
                headers,
                signal: syncController.signal,
              }).catch(() => null)
            : Promise.resolve(null);

        const [profileRes, zonesData, settingsData, restRes] = await Promise.all([
          profilePromise,
          zonesPromise,
          settingsPromise,
          restPromise,
        ]);

        if (!isMounted) return;

        if (profileRes && profileRes.status === 401) {
          console.warn('Session expired (401 on /auth/profile) — signing out.');
          clearSession();
          return;
        }

        if (profileRes && profileRes.ok) {
          const profilePayload = await profileRes.json().catch(() => null);
          const profileObj =
            profilePayload?.user && typeof profilePayload.user === 'object'
              ? profilePayload.user
              : profilePayload?.profile && typeof profilePayload.profile === 'object'
                ? profilePayload.profile
                : profilePayload;
          const serverRawRole = profileObj?.role || profilePayload?.role || tokenRawRole;
          const serverAppRole = normalizeAppRole(serverRawRole);

          if (serverRawRole && !serverAppRole) {
            console.warn('Account role does not have portal access — signing out.');
            clearSession();
            return;
          }

          if (serverAppRole) {
            const nextId = profileObj?.id || profileObj?._id || activeUserId;
            const nextProfileId = profileObj?.profile_id || profilePayload?.profile_id || activeProfileId || null;
            const roleChanged = serverAppRole !== activeRole;
            const tokenChanged = effectiveToken !== activeToken;
            const idChanged = nextId !== activeUserId || nextProfileId !== activeProfileId;

            if (roleChanged || tokenChanged || idChanged) {
              setUser((prev) => {
                if (!prev) return prev;
                const displayName =
                  profileObj?.full_name || profileObj?.name || prev.full_name || prev.name || 'User';
                const updated = {
                  ...prev,
                  id: nextId,
                  profile_id: nextProfileId,
                  full_name: displayName,
                  name: displayName,
                  email: profileObj?.email || prev.email,
                  phone: profileObj?.phone || prev.phone,
                  role: serverAppRole,
                  token: effectiveToken,
                };
                localStorage.setItem('zamdey_user', JSON.stringify(updated));
                return updated;
              });
              if (roleChanged || tokenChanged) {
                localStorage.removeItem('zamdey_last_view');
                setActiveView('Dashboard');
              }
            }
          }
        } else if (tokenAppRole && tokenAppRole !== activeRole) {
          setUser((prev) => {
            if (!prev) return prev;
            const updated = { ...prev, role: tokenAppRole, token: effectiveToken };
            localStorage.setItem('zamdey_user', JSON.stringify(updated));
            return updated;
          });
          localStorage.removeItem('zamdey_last_view');
          setActiveView('Dashboard');
        }

        if (zonesData && zonesData.length > 0) {
          setLocations(zonesData);
        }
        if (settingsData) {
          setPlatformSettings(settingsData);
        }
        if (restRes) {
          if (restRes.status === 401) {
            console.warn('Session expired (401 on /admin/restaurants) — signing out.');
            clearSession();
            return;
          }
          if (restRes.ok) {
            const restData = await restRes.json().catch(() => null);
            const list = Array.isArray(restData) ? restData : restData?.restaurants;
            if (Array.isArray(list)) setRestaurantsList(list);
          }
        }
      } catch (error) {
        console.error('⚠️ Sync Warning:', error);
      } finally {
        clearTimeout(syncTimeoutId);
      }
    };

    const handleRoleMismatch = (event) => {
      if (!isMounted) return;
      const actualAppRole = normalizeAppRole(event?.detail?.actualRole);
      if (actualAppRole && actualAppRole !== activeRole) {
        const latestToken = localStorage.getItem('token') || activeToken;
        setUser((prev) => {
          if (!prev) return prev;
          const updated = { ...prev, role: actualAppRole, token: latestToken };
          localStorage.setItem('zamdey_user', JSON.stringify(updated));
          return updated;
        });
        localStorage.removeItem('zamdey_last_view');
        setActiveView('Dashboard');
        return;
      }
      fetchGlobalData();
    };

    window.addEventListener(SESSION_EXPIRED_EVENT, handleSessionExpired);
    window.addEventListener(ROLE_MISMATCH_EVENT, handleRoleMismatch);
    window.addEventListener('storage', handleStorageChange);

    fetchGlobalData();
    return () => {
      isMounted = false;
      clearTimeout(syncTimeoutId);
      syncController.abort();
      window.removeEventListener(SESSION_EXPIRED_EVENT, handleSessionExpired);
      window.removeEventListener(ROLE_MISMATCH_EVENT, handleRoleMismatch);
      window.removeEventListener('storage', handleStorageChange);
    };
  }, [activeToken, activeRole, activeUserId, activeProfileId]);

  // 📡 KEEP PLATFORM SUPPORT SETTINGS IN SYNC ACROSS TABS & SESSIONS
  useEffect(() => {
    if (!user?.token) return undefined;

    const refreshSettings = async () => {
      const latest = await fetchPlatformSettings(user.token, user.role === 'admin');
      if (latest) setPlatformSettings(latest);
    };

    const handleStorage = (event) => {
      if (event.key === PLATFORM_SETTINGS_STORAGE_KEY && event.newValue) {
        try {
          const parsed = normalizePlatformSettings(JSON.parse(event.newValue));
          if (parsed) setPlatformSettings(parsed);
        } catch {
          // Ignore malformed payload
        }
      }
    };

    const handleVisibilityOrFocus = () => {
      if (document.visibilityState === 'visible') {
        refreshSettings();
      }
    };

    const handleCustomSettingsEvent = (event) => {
      const parsed = normalizePlatformSettings(event.detail);
      if (parsed) setPlatformSettings(parsed);
    };

    let channel = null;
    if (typeof BroadcastChannel !== 'undefined') {
      channel = new BroadcastChannel(PLATFORM_SETTINGS_CHANNEL);
      channel.onmessage = (event) => {
        const parsed = normalizePlatformSettings(event.data);
        if (parsed) setPlatformSettings(parsed);
      };
    }

    window.addEventListener('storage', handleStorage);
    window.addEventListener(PLATFORM_SETTINGS_EVENT, handleCustomSettingsEvent);
    window.addEventListener('focus', handleVisibilityOrFocus);
    document.addEventListener('visibilitychange', handleVisibilityOrFocus);
    const interval = setInterval(refreshSettings, 60000);

    return () => {
      window.removeEventListener('storage', handleStorage);
      window.removeEventListener(PLATFORM_SETTINGS_EVENT, handleCustomSettingsEvent);
      window.removeEventListener('focus', handleVisibilityOrFocus);
      document.removeEventListener('visibilitychange', handleVisibilityOrFocus);
      clearInterval(interval);
      if (channel) channel.close();
    };
  }, [user]);

  // 🔑 LOGIN
  const handleLogin = (loggedInUser, argToken) => {
      const token = argToken || loggedInUser.token || loggedInUser.access_token;

      if (!token) {
          console.error("Login Error: Server did not send a session token.");
          return;
      }

      const finalUser = normalizeUser(loggedInUser, token);

      setUser(finalUser);
      localStorage.setItem('zamdey_user', JSON.stringify(finalUser));
      localStorage.setItem('token', token); 
      setActiveView('Dashboard');
  };

  if (policySection) {
    return (
      <PolicyPage
        initialSection={policySection}
        isAuthenticated={Boolean(user)}
        onBackToPortal={closePolicyPage}
      />
    );
  }

  // 🛑 GUARD
  if (!user) {
    return <Login onLogin={handleLogin} onOpenPolicy={openPolicyPage} />;
  }

  const { role, full_name, name } = user;
  const identity = full_name || name || "User"; 

  // 🔀 ROUTER SWITCHBOARD
  const renderView = () => {
    
    // 🏍️ RIDER LOGIC
    if (role === 'rider') {
      switch (activeView) {
        case 'Dashboard': return <RiderDashboard riderName={identity} user={user} platformSettings={platformSettings} zones={locations} />;
        case 'Earnings':  return <RiderEarnings riderName={identity} user={user} />;
        default:          return <RiderDashboard riderName={identity} user={user} platformSettings={platformSettings} zones={locations} />;
      }
    }

    // 🍳 VENDOR LOGIC
    if (role === 'vendor') {
      switch (activeView) {
        case 'Dashboard': return <RestaurantDashboard restaurantName={identity} user={user} zones={locations} />;
        case 'Inventory': return <Inventory restaurantName={identity} user={user} />;
        case 'Sales':     return <Sales restaurantName={identity} restaurants={restaurantsList} user={user} onNavigateSettings={() => setActiveView('Settings')} />;
        case 'Settings':  return <RestaurantSettings restaurantName={identity} zones={locations} user={user} />;
        default:          return <RestaurantDashboard restaurantName={identity} user={user} zones={locations} />;
      }
    }

    // 👑 ADMIN LOGIC
    if (role === 'admin') {
      switch (activeView) {
        case 'Dashboard':    return <Analytics restaurants={restaurantsList} locations={locations} />;
        case 'Approvals':    return <Approvals />;
        case 'Operations':   return <Operations locations={locations} />;
        case 'Zones':        return <Zones locations={locations} setLocations={setLocations} />; 
        case 'Riders':       return <Riders locations={locations} />; 
        case 'Restaurants':  return <Restaurants locations={locations} restaurants={restaurantsList} />;
        case 'Finances':     return <Finances restaurants={restaurantsList} />;
        case 'Customers':    return <Customers />;
        case 'Complaints':   return <Complaints user={user} platformSettings={platformSettings} />;
        case 'Settings':     return (
                               <AdminSettings
                                 platformSettings={platformSettings}
                                 onSettingsUpdated={setPlatformSettings}
                               />
                             );
        case 'Content':      return <ContentManager />;
        default:             return <Analytics restaurants={restaurantsList} locations={locations} />;
      }
    }

    // ⛔ FALLBACK
    return (
        <div className="flex flex-col items-center justify-center h-full">
            <h2 className="text-xl font-bold text-red-600">Access Error</h2>
            <p className="text-slate-500">Unknown Role: {role}</p>
            <button onClick={handleLogout} className="mt-4 px-4 py-2 bg-slate-900 text-white rounded">Logout</button>
        </div>
    );
  };

  return (
    <div className="flex min-h-screen bg-[#F8FAFC]">
      {/* SIDEBARS */}
      <div className="z-50 relative">
        {role === 'admin' && (
          <Sidebar 
            activeView={activeView} 
            setActiveView={setActiveView} 
            mobileOpen={mobileMenuOpen}
            onClose={() => setMobileMenuOpen(false)}
          />
        )}
        {role === 'vendor' && (
          <VendorSidebar 
            activeView={activeView} 
            setActiveView={setActiveView} 
            platformSettings={platformSettings}
            mobileOpen={mobileMenuOpen}
            onClose={() => setMobileMenuOpen(false)}
          />
        )}
      </div>
      
      {/* MAIN CONTENT AREA */}
      <main className={`flex-1 p-3.5 sm:p-6 lg:p-8 relative z-0 transition-all ${role !== 'rider' ? 'lg:ml-64 ml-0' : 'ml-0'} ${role === 'vendor' || role === 'rider' ? 'pb-24 lg:pb-8' : 'pb-12 lg:pb-8'}`}>
        <Header 
          activeView={activeView} 
          userRole={role} 
          identity={identity} 
          onLogout={handleLogout} 
          platformSettings={platformSettings}
          onToggleMobileMenu={() => setMobileMenuOpen(prev => !prev)}
          mobileMenuOpen={mobileMenuOpen}
        />
        
        {/* VIEW CONTAINER */}
        <div className="mt-4 sm:mt-8">
          {renderView()}
        </div>
        
        {/* 🍳 VENDOR MOBILE QUICK-NAV */}
        {role === 'vendor' && (
          <nav 
            aria-label="Vendor mobile navigation"
            className="fixed bottom-0 left-0 right-0 bg-white/95 backdrop-blur-md border-t border-slate-200 z-40 flex justify-around items-center h-16 px-1 lg:hidden shadow-[0_-4px_20px_rgba(0,0,0,0.05)]"
          >
            {[
              { name: 'Dashboard', icon: <LayoutDashboard size={18} />, label: 'Kitchen' },
              { name: 'Inventory', icon: <ChefHat size={18} />, label: 'Menu' },
              { name: 'Sales', icon: <ShoppingBag size={18} />, label: 'Sales' },
              { name: 'Settings', icon: <SettingsIcon size={18} />, label: 'Settings' },
            ].map((tab) => {
              const isActive = activeView === tab.name;
              return (
                <button
                  key={tab.name}
                  onClick={() => setActiveView(tab.name)}
                  className={`flex flex-col items-center justify-center flex-1 h-full min-h-[44px] transition-colors ${
                    isActive ? 'text-indigo-600 font-bold' : 'text-slate-400 hover:text-slate-600 font-medium'
                  }`}
                >
                  <span className={`${isActive ? 'scale-110' : ''} transition-transform`}>
                    {tab.icon}
                  </span>
                  <span className="text-[9px] uppercase tracking-tight mt-1 leading-none">
                    {tab.label}
                  </span>
                </button>
              );
            })}
          </nav>
        )}

        {/* 🏍️ RIDER MOBILE BOTTOM NAV */}
        {role === 'rider' && (
          <nav 
            aria-label="Rider mobile navigation"
            className="fixed bottom-0 left-0 right-0 bg-white/95 backdrop-blur-md border-t border-slate-200 z-40 flex justify-around items-center h-16 px-4 md:hidden shadow-[0_-4px_20px_rgba(0,0,0,0.05)]"
          >
            <button 
              onClick={() => setActiveView('Dashboard')} 
              className={`flex flex-col items-center justify-center flex-1 h-full min-h-[44px] transition-colors ${
                activeView === 'Dashboard' ? 'text-emerald-600 font-bold' : 'text-slate-400 hover:text-slate-600 font-medium'
              }`}
            >
              <Bike size={20} className={activeView === 'Dashboard' ? 'scale-110' : ''} />
              <span className="text-[10px] font-black uppercase tracking-widest mt-1">Missions</span>
            </button>
            <button 
              onClick={() => setActiveView('Earnings')} 
              className={`flex flex-col items-center justify-center flex-1 h-full min-h-[44px] transition-colors ${
                activeView === 'Earnings' ? 'text-emerald-600 font-bold' : 'text-slate-400 hover:text-slate-600 font-medium'
              }`}
            >
              <Wallet size={20} className={activeView === 'Earnings' ? 'scale-110' : ''} />
              <span className="text-[10px] font-black uppercase tracking-widest mt-1">Wallet</span>
            </button>
          </nav>
        )}
      </main>
    </div>
  );
}