import React from 'react';
import { AlertTriangle, RefreshCw, LogOut } from 'lucide-react';

export default class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, errorMessage: '' };
  }

  static getDerivedStateFromError(error) {
    return {
      hasError: true,
      errorMessage: error?.message || 'An unexpected error occurred while rendering the dashboard.',
    };
  }

  componentDidCatch(error, info) {
    console.error('Dashboard ErrorBoundary caught:', error, info);
  }

  handleReload = () => {
    window.location.reload();
  };

  handleResetSession = () => {
    try {
      localStorage.removeItem('zamdey_user');
      localStorage.removeItem('zamdey_last_view');
      localStorage.removeItem('token');
    } catch {
      // Ignore storage access issues
    }
    window.location.reload();
  };

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#F1F5F9] flex items-center justify-center p-4 font-sans">
          <div className="bg-white border border-slate-200 rounded-2xl max-w-md w-full p-6 sm:p-8 shadow-sm text-center space-y-5">
            <div className="w-12 h-12 rounded-2xl bg-rose-50 border border-rose-200 text-rose-600 flex items-center justify-center mx-auto">
              <AlertTriangle size={24} />
            </div>
            <div>
              <h1 className="text-lg font-bold text-slate-900 normal-case tracking-tight">
                Dashboard failed to load
              </h1>
              <p className="text-xs text-slate-500 mt-1.5 leading-relaxed">
                {this.state.errorMessage}
              </p>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
              <button
                type="button"
                onClick={this.handleReload}
                className="py-2.5 px-4 rounded-xl bg-slate-900 hover:bg-indigo-600 text-white text-xs font-semibold flex items-center justify-center gap-1.5 min-h-[42px] cursor-pointer transition-colors"
              >
                <RefreshCw size={14} /> Reload Page
              </button>
              <button
                type="button"
                onClick={this.handleResetSession}
                className="py-2.5 px-4 rounded-xl bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-semibold flex items-center justify-center gap-1.5 min-h-[42px] cursor-pointer transition-colors"
              >
                <LogOut size={14} /> Sign Out &amp; Retry
              </button>
            </div>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
