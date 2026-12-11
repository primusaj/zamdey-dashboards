import React, { useState, useEffect } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import {
  Lock,
  User,
  Mail,
  ArrowRight,
  ArrowLeft,
  Loader2,
  Store,
  Bike,
  MapPin,
  Phone,
  Wallet,
  Building,
  UploadCloud,
  CheckCircle2,
  Check,
  Eye,
  EyeOff,
  X,
  AlertCircle,
  FileText,
  ChevronDown,
  MessageCircle,
} from 'lucide-react';
import {
  API_URL,
  DEFAULT_ZONES,
  fetchPlatformSettings,
  fetchSafeZones,
  getWhatsAppHref,
} from '../config';
import { useToast } from '../context/ToastContext';
import {
  loginSchema,
  partnerRegisterStep1Schema,
  partnerRegisterStep2Schema,
  partnerRegisterStep3Schema,
} from '../schemas';
import { FormError } from '../components/FormField';
import portalHeroImg from '../assets/images/zamdey_portal_hero_1796962315901.jpg';

const REGISTER_STEPS = [
  { id: 1, title: 'Account' },
  { id: 2, title: 'Operations' },
  { id: 3, title: 'Payouts & ID' },
];

function formatBytes(bytes) {
  if (!bytes) return '';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export default function Login({ onLogin }) {
  const toast = useToast();
  const [isRegister, setIsRegister] = useState(false);
  const [registerStep, setRegisterStep] = useState(1);
  const [loading, setLoading] = useState(false);
  const [role, setRole] = useState('RESTAURANT');
  const [zones, setZones] = useState(DEFAULT_ZONES);
  const [showLoginPassword, setShowLoginPassword] = useState(false);
  const [showRegPassword, setShowRegPassword] = useState(false);
  const [authBanner, setAuthBanner] = useState(null);
  const [heroImgFailed, setHeroImgFailed] = useState(false);
  const [supportSettings, setSupportSettings] = useState(null);

  const [files, setFiles] = useState({
    idCardFront: null,
    idCardBack: null,
    drivingLicense: null,
  });
  const [fileErrors, setFileErrors] = useState({});

  const {
    register: registerLogin,
    handleSubmit: handleLoginSubmit,
    formState: { errors: loginErrors },
  } = useForm({
    resolver: zodResolver(loginSchema),
    defaultValues: { email: '', password: '' },
    mode: 'onTouched',
  });

  const {
    register: registerForm,
    handleSubmit: handleRegSubmit,
    getValues,
    setError,
    clearErrors,
    reset: resetRegForm,
    formState: { errors: regErrors },
  } = useForm({
    defaultValues: {
      fullName: '',
      email: '',
      password: '',
      phone: '',
      zone: '',
      vehicleType: 'BIKE',
      restaurantName: '',
      address: '',
      momoProvider: 'MTN',
      momoNumber: '',
      momoAccountName: '',
    },
    mode: 'onTouched',
  });

  useEffect(() => {
    let isMounted = true;
    const loadPublicData = async () => {
      try {
        const [safeZones, support] = await Promise.all([
          fetchSafeZones(),
          fetchPlatformSettings(null, false),
        ]);
        if (isMounted && safeZones && safeZones.length > 0) {
          setZones(safeZones);
        }
        if (isMounted && support) {
          setSupportSettings(support);
        }
      } catch {
        if (isMounted) setZones(DEFAULT_ZONES);
      }
    };
    loadPublicData();
    return () => {
      isMounted = false;
    };
  }, []);

  const switchMode = (registerMode) => {
    setIsRegister(registerMode);
    setRegisterStep(1);
    setAuthBanner(null);
    setFiles({ idCardFront: null, idCardBack: null, drivingLicense: null });
    setFileErrors({});
    clearErrors();
  };

  const handleRoleChange = (newRole) => {
    if (role !== newRole) {
      setRole(newRole);
      setFiles((prev) => ({ ...prev, drivingLicense: null }));
      setFileErrors({});
      clearErrors(['restaurantName', 'address', 'vehicleType']);
    }
  };

  const handleFileChange = (e) => {
    const { name, files: selectedFiles } = e.target;
    const file = selectedFiles?.[0];
    if (!file) return;
    if (file.size > 10 * 1024 * 1024) {
      setFileErrors((prev) => ({ ...prev, [name]: 'File must be smaller than 10 MB' }));
      return;
    }
    setFiles((prev) => ({ ...prev, [name]: file }));
    setFileErrors((prev) => ({ ...prev, [name]: null }));
  };

  const clearFile = (name) => {
    setFiles((prev) => ({ ...prev, [name]: null }));
    setFileErrors((prev) => ({ ...prev, [name]: null }));
  };

  const applyZodIssuesToForm = (issues) => {
    issues.forEach((issue) => {
      const field = issue.path?.[0];
      if (field) {
        setError(String(field), { type: 'manual', message: issue.message });
      }
    });
  };

  const handleNextStep = () => {
    setAuthBanner(null);
    const values = getValues();

    if (registerStep === 1) {
      const fields = ['fullName', 'email', 'password', 'phone'];
      clearErrors(fields);
      const parsed = partnerRegisterStep1Schema.safeParse({
        fullName: values.fullName,
        email: values.email,
        password: values.password,
        phone: values.phone,
      });

      if (!parsed.success) {
        applyZodIssuesToForm(parsed.error.issues);
        toast.warning(parsed.error.issues[0]?.message || 'Please check the highlighted fields.', 'Incomplete Step');
        return;
      }
      setRegisterStep(2);
    } else if (registerStep === 2) {
      const fields = ['zone', 'restaurantName', 'address', 'vehicleType'];
      clearErrors(fields);
      const parsed = partnerRegisterStep2Schema.safeParse({
        zone: values.zone,
        restaurantName: role === 'RESTAURANT' ? values.restaurantName : undefined,
        address: role === 'RESTAURANT' ? values.address : undefined,
        vehicleType: role === 'RIDER' ? values.vehicleType : undefined,
      });

      if (!parsed.success) {
        applyZodIssuesToForm(parsed.error.issues);
        toast.warning(parsed.error.issues[0]?.message || 'Please complete your operations details.', 'Incomplete Step');
        return;
      }
      setRegisterStep(3);
    }
  };

  const onExecuteLogin = async (data) => {
    setLoading(true);
    setAuthBanner(null);
    try {
      const res = await fetch(`${API_URL}/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: data.email, password: data.password }),
      });

      const resData = await res.json().catch(() => ({}));

      if (res.ok && resData.token) {
        localStorage.setItem('token', resData.token);
        let appRole = 'vendor';
        if (resData.role === 'ADMIN') appRole = 'admin';
        if (resData.role === 'RIDER') appRole = 'rider';

        toast.success(`Welcome back, ${resData.name || 'User'}!`, 'Login Successful');
        onLogin({
          id: resData._id || resData.id,
          profile_id: resData.profile_id || null,
          full_name: resData.name,
          name: resData.name,
          email: resData.email,
          phone: resData.phone,
          role: appRole,
          token: resData.token,
        });
      } else {
        if (res.status === 403 && resData.status === 'PENDING') {
          const msg = 'Your partner application is still under review by our operations team.';
          setAuthBanner({ type: 'info', message: msg });
          toast.info(msg, 'Account Pending');
        } else if (res.status === 403 && resData.message?.includes('suspended')) {
          const contactHint = supportSettings?.support_phone
            ? ` Please contact partner support (${supportSettings.support_phone}).`
            : ' Please contact partner support.';
          const msg = `This account is currently suspended.${contactHint}`;
          setAuthBanner({ type: 'error', message: msg });
          toast.error(msg, 'Account Suspended');
        } else {
          const msg = resData.message || 'Invalid email or password. Please verify your credentials.';
          setAuthBanner({ type: 'error', message: msg });
          toast.error(msg, 'Authentication Failed');
        }
      }
    } catch {
      const msg = 'Unable to reach the authentication server. Please check your connection.';
      setAuthBanner({ type: 'error', message: msg });
      toast.error(msg, 'Connection Error');
    } finally {
      setLoading(false);
    }
  };

  const onExecuteRegister = async (formValues) => {
    setAuthBanner(null);
    clearErrors(['momoProvider', 'momoNumber', 'momoAccountName']);

    const parsedStep3 = partnerRegisterStep3Schema.safeParse({
      momoProvider: formValues.momoProvider,
      momoNumber: formValues.momoNumber,
      momoAccountName: formValues.momoAccountName,
    });

    if (!parsedStep3.success) {
      applyZodIssuesToForm(parsedStep3.error.issues);
      toast.warning(parsedStep3.error.issues[0]?.message || 'Please verify your payout details.', 'Incomplete Payout Info');
      return;
    }

    const docErrors = {};
    if (!files.idCardFront) docErrors.idCardFront = 'National ID (Front) is required';
    if (!files.idCardBack) docErrors.idCardBack = 'National ID (Back) is required';
    if (role === 'RIDER' && !files.drivingLicense) {
      docErrors.drivingLicense = 'Valid driving license is required for riders';
    }

    if (Object.keys(docErrors).length > 0) {
      setFileErrors(docErrors);
      toast.warning('Please upload all required verification documents.', 'Missing Documents');
      return;
    }

    setLoading(true);
    const payload = new FormData();
    payload.append('email', formValues.email);
    payload.append('password', formValues.password);
    payload.append('role', role);
    payload.append('full_name', formValues.fullName);
    payload.append('phone', formValues.phone);
    payload.append('zone_name', formValues.zone);
    payload.append('momo_provider', formValues.momoProvider);
    payload.append('momo_number', formValues.momoNumber);
    payload.append('momo_account_name', formValues.momoAccountName);

    if (files.idCardFront) payload.append('idCardFront', files.idCardFront);
    if (files.idCardBack) payload.append('idCardBack', files.idCardBack);

    if (role === 'RIDER') {
      payload.append('vehicle_type', formValues.vehicleType);
      if (files.drivingLicense) payload.append('drivingLicense', files.drivingLicense);
    }

    if (role === 'RESTAURANT') {
      payload.append('restaurant_name', formValues.restaurantName);
      payload.append('address', formValues.address);
    }

    try {
      const res = await fetch(`${API_URL}/auth/register`, {
        method: 'POST',
        body: payload,
      });

      const data = await res.json().catch(() => ({}));

      if (res.ok) {
        setIsRegister(false);
        setRegisterStep(1);
        resetRegForm();
        setFiles({ idCardFront: null, idCardBack: null, drivingLicense: null });
        setFileErrors({});
        setAuthBanner({
          type: 'success',
          message: 'Application submitted! You can sign in once an administrator approves your account.',
        });
        toast.success(
          'Your partner application has been submitted for review.',
          'Application Received'
        );
      } else {
        const msg = data.message || 'Failed to submit application. Please verify your details.';
        setAuthBanner({ type: 'error', message: msg });
        toast.error(msg, 'Registration Rejected');
      }
    } catch {
      const msg = 'Server is temporarily unreachable. Please try again shortly.';
      setAuthBanner({ type: 'error', message: msg });
      toast.error(msg, 'Network Error');
    } finally {
      setLoading(false);
    }
  };

  const renderFieldLabel = (htmlFor, text, hint) => (
    <div className="flex items-center justify-between mb-1.5">
      <label htmlFor={htmlFor} className="text-xs font-semibold text-slate-700">
        {text}
      </label>
      {hint && <span className="text-[11px] text-slate-400">{hint}</span>}
    </div>
  );

  const renderFileDropzone = (name, label, required = true) => {
    const file = files[name];
    const err = fileErrors[name];
    return (
      <div>
        <input
          type="file"
          name={name}
          accept="image/jpeg, image/png, application/pdf"
          onChange={handleFileChange}
          className="hidden"
          id={`file-${name}`}
        />
        <div
          className={`flex items-center justify-between w-full px-3.5 py-3 rounded-xl border transition-colors min-h-[52px] ${
            file
              ? 'bg-indigo-50/70 border-indigo-200'
              : err
                ? 'bg-rose-50/50 border-rose-300'
                : 'bg-white border-slate-200 hover:border-slate-300'
          }`}
        >
          <label
            htmlFor={`file-${name}`}
            className="flex items-center gap-3 flex-1 min-w-0 cursor-pointer"
          >
            <div
              className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 ${
                file
                  ? 'bg-indigo-600 text-white'
                  : err
                    ? 'bg-rose-100 text-rose-600'
                    : 'bg-slate-100 text-slate-500'
              }`}
            >
              {file ? <FileText size={16} /> : <UploadCloud size={16} />}
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-xs font-semibold text-slate-800 truncate">
                {label}
                {required && <span className="text-rose-500 ml-0.5">*</span>}
              </p>
              <p className="text-[11px] text-slate-500 truncate">
                {file ? `${file.name} · ${formatBytes(file.size)}` : 'Click to upload PDF, JPG, or PNG'}
              </p>
            </div>
          </label>
          {file ? (
            <button
              type="button"
              onClick={() => clearFile(name)}
              aria-label={`Remove ${label}`}
              className="ml-2 p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-white transition-colors shrink-0 cursor-pointer"
            >
              <X size={15} />
            </button>
          ) : (
            <label
              htmlFor={`file-${name}`}
              className="ml-2 px-2.5 py-1 text-[11px] font-semibold text-indigo-700 bg-indigo-50 rounded-md cursor-pointer hover:bg-indigo-100 transition-colors whitespace-nowrap shrink-0"
            >
              Browse
            </label>
          )}
        </div>
        <FormError message={err} />
      </div>
    );
  };

  const inputBaseClass = (hasError) =>
    `w-full bg-white border rounded-xl py-2.5 pl-10 pr-4 text-sm font-medium text-slate-900 placeholder:text-slate-400 outline-none transition-colors min-h-[44px] ${
      hasError
        ? 'border-rose-400 bg-rose-50/20 focus:border-rose-500 focus:ring-2 focus:ring-rose-500/15'
        : 'border-slate-200 hover:border-slate-300 focus:border-indigo-600 focus:ring-2 focus:ring-indigo-600/15'
    }`;

  return (
    <div className="min-h-screen w-full flex flex-col md:flex-row bg-white font-sans">
      {/* LEFT PANEL: 50vw on md+ */}
      <div className="w-full md:w-[50vw] md:min-h-screen flex flex-col justify-between px-5 sm:px-8 lg:px-14 py-6 md:py-8 bg-white order-2 md:order-1">
        {/* Top Brand + Segmented Auth Mode Switch */}
        <div className="w-full max-w-md mx-auto flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-slate-900 text-white flex items-center justify-center font-bold text-sm">
              Z
            </div>
            <span className="text-base font-bold tracking-tight text-slate-900 whitespace-nowrap">
              Zamdey
            </span>
          </div>

          <div
            role="tablist"
            aria-label="Authentication mode"
            className="inline-flex items-center p-1 bg-slate-100 rounded-lg border border-slate-200/70"
          >
            <button
              type="button"
              role="tab"
              aria-selected={!isRegister}
              onClick={() => switchMode(false)}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                !isRegister
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Sign in
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={isRegister}
              onClick={() => switchMode(true)}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                isRegister
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Apply as partner
            </button>
          </div>
        </div>

        {/* Main Form Container */}
        <div className="w-full max-w-md mx-auto my-auto py-8">
          <div className="mb-6">
            <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900">
              {isRegister ? 'Become a Zamdey partner' : 'Sign in to your portal'}
            </h2>
            <p className="text-sm text-slate-500 mt-1.5">
              {isRegister
                ? 'Complete the three steps below to register your restaurant or rider profile.'
                : 'Access your Admin, Vendor, or Rider operations workspace.'}
            </p>
          </div>

          {/* Inline Feedback Banner */}
          {authBanner && (
            <div
              role="alert"
              className={`mb-5 p-3.5 rounded-xl border flex items-start gap-2.5 text-xs font-medium ${
                authBanner.type === 'success'
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                  : authBanner.type === 'info'
                    ? 'bg-indigo-50 border-indigo-200 text-indigo-800'
                    : 'bg-rose-50 border-rose-200 text-rose-800'
              }`}
            >
              {authBanner.type === 'success' ? (
                <CheckCircle2 size={16} className="shrink-0 mt-0.5 text-emerald-600" />
              ) : (
                <AlertCircle
                  size={16}
                  className={`shrink-0 mt-0.5 ${
                    authBanner.type === 'info' ? 'text-indigo-600' : 'text-rose-600'
                  }`}
                />
              )}
              <span>{authBanner.message}</span>
            </div>
          )}

          {/* LOGIN VIEW */}
          {!isRegister ? (
            <form onSubmit={handleLoginSubmit(onExecuteLogin)} className="space-y-4" noValidate>
              <div>
                {renderFieldLabel('login-email', 'Email address')}
                <div className="relative">
                  <Mail
                    className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none"
                    size={16}
                  />
                  <input
                    id="login-email"
                    type="email"
                    autoComplete="email"
                    placeholder="you@company.com"
                    {...registerLogin('email')}
                    className={inputBaseClass(loginErrors.email)}
                  />
                </div>
                <FormError message={loginErrors.email?.message} />
              </div>

              <div>
                {renderFieldLabel('login-password', 'Password')}
                <div className="relative">
                  <Lock
                    className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none"
                    size={16}
                  />
                  <input
                    id="login-password"
                    type={showLoginPassword ? 'text' : 'password'}
                    autoComplete="current-password"
                    placeholder="Enter your password"
                    {...registerLogin('password')}
                    className={`${inputBaseClass(loginErrors.password)} pr-11`}
                  />
                  <button
                    type="button"
                    onClick={() => setShowLoginPassword((prev) => !prev)}
                    aria-label={showLoginPassword ? 'Hide password' : 'Show password'}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1.5 text-slate-400 hover:text-slate-700 rounded-md transition-colors cursor-pointer"
                  >
                    {showLoginPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                  </button>
                </div>
                <FormError message={loginErrors.password?.message} />
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full mt-2 bg-slate-900 text-white py-3 px-4 rounded-xl font-semibold text-sm hover:bg-indigo-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600 focus-visible:ring-offset-2 active:scale-[0.99] transition-all flex items-center justify-center gap-2 disabled:opacity-60 min-h-[46px] cursor-pointer"
              >
                {loading ? (
                  <>
                    <Loader2 className="animate-spin" size={17} />
                    <span>Signing in...</span>
                  </>
                ) : (
                  <>
                    <span>Sign in to portal</span>
                    <ArrowRight size={16} />
                  </>
                )}
              </button>
            </form>
          ) : (
            /* REGISTRATION VIEW */
            <div className="space-y-5">
              {/* Interactive 3-Step Indicator */}
              <nav aria-label="Registration steps" className="grid grid-cols-3 gap-2">
                {REGISTER_STEPS.map((step) => {
                  const isCompleted = registerStep > step.id;
                  const isCurrent = registerStep === step.id;
                  const canJumpBack = step.id < registerStep;
                  return (
                    <button
                      key={step.id}
                      type="button"
                      disabled={!canJumpBack}
                      onClick={() => canJumpBack && setRegisterStep(step.id)}
                      className={`flex items-center gap-2 px-2.5 py-2 rounded-lg border text-left transition-colors ${
                        isCurrent
                          ? 'border-indigo-600 bg-indigo-50/70 text-indigo-900'
                          : isCompleted
                            ? 'border-emerald-200 bg-emerald-50/60 text-emerald-800 hover:bg-emerald-50 cursor-pointer'
                            : 'border-slate-200 bg-slate-50 text-slate-400 cursor-default'
                      }`}
                    >
                      <span
                        className={`w-5 h-5 rounded-full text-[11px] font-bold flex items-center justify-center shrink-0 ${
                          isCurrent
                            ? 'bg-indigo-600 text-white'
                            : isCompleted
                              ? 'bg-emerald-600 text-white'
                              : 'bg-slate-200 text-slate-500'
                        }`}
                      >
                        {isCompleted ? <Check size={12} strokeWidth={3} /> : step.id}
                      </span>
                      <span className="text-xs font-semibold truncate">{step.title}</span>
                    </button>
                  );
                })}
              </nav>

              <form onSubmit={handleRegSubmit(onExecuteRegister)} className="space-y-4" noValidate>
                {/* STEP 1: ACCOUNT & ROLE */}
                {registerStep === 1 && (
                  <div className="space-y-4">
                    <div>
                      {renderFieldLabel(undefined, 'Partner type')}
                      <div className="grid grid-cols-2 gap-3">
                        <button
                          type="button"
                          onClick={() => handleRoleChange('RESTAURANT')}
                          className={`p-3.5 rounded-xl border text-left flex items-start gap-3 transition-all cursor-pointer min-h-[68px] ${
                            role === 'RESTAURANT'
                              ? 'border-indigo-600 bg-indigo-50/60 ring-1 ring-indigo-600'
                              : 'border-slate-200 bg-white hover:border-slate-300'
                          }`}
                        >
                          <div
                            className={`p-2 rounded-lg shrink-0 ${
                              role === 'RESTAURANT'
                                ? 'bg-indigo-600 text-white'
                                : 'bg-slate-100 text-slate-500'
                            }`}
                          >
                            <Store size={18} />
                          </div>
                          <div>
                            <p className="text-xs font-bold text-slate-900">Vendor</p>
                            <p className="text-[11px] text-slate-500 leading-tight mt-0.5">
                              Restaurant or kitchen
                            </p>
                          </div>
                        </button>

                        <button
                          type="button"
                          onClick={() => handleRoleChange('RIDER')}
                          className={`p-3.5 rounded-xl border text-left flex items-start gap-3 transition-all cursor-pointer min-h-[68px] ${
                            role === 'RIDER'
                              ? 'border-indigo-600 bg-indigo-50/60 ring-1 ring-indigo-600'
                              : 'border-slate-200 bg-white hover:border-slate-300'
                          }`}
                        >
                          <div
                            className={`p-2 rounded-lg shrink-0 ${
                              role === 'RIDER'
                                ? 'bg-indigo-600 text-white'
                                : 'bg-slate-100 text-slate-500'
                            }`}
                          >
                            <Bike size={18} />
                          </div>
                          <div>
                            <p className="text-xs font-bold text-slate-900">Rider</p>
                            <p className="text-[11px] text-slate-500 leading-tight mt-0.5">
                              Delivery courier
                            </p>
                          </div>
                        </button>
                      </div>
                    </div>

                    <div>
                      {renderFieldLabel('reg-fullname', 'Legal full name')}
                      <div className="relative">
                        <User
                          className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none"
                          size={16}
                        />
                        <input
                          id="reg-fullname"
                          autoComplete="name"
                          placeholder="e.g. Jean-Paul Kamga"
                          {...registerForm('fullName')}
                          className={inputBaseClass(regErrors.fullName)}
                        />
                      </div>
                      <FormError message={regErrors.fullName?.message} />
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                      <div>
                        {renderFieldLabel('reg-email', 'Email address')}
                        <div className="relative">
                          <Mail
                            className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none"
                            size={16}
                          />
                          <input
                            id="reg-email"
                            type="email"
                            autoComplete="email"
                            placeholder="name@domain.com"
                            {...registerForm('email')}
                            className={inputBaseClass(regErrors.email)}
                          />
                        </div>
                        <FormError message={regErrors.email?.message} />
                      </div>

                      <div>
                        {renderFieldLabel('reg-phone', 'Phone number')}
                        <div className="relative">
                          <Phone
                            className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none"
                            size={16}
                          />
                          <input
                            id="reg-phone"
                            type="tel"
                            autoComplete="tel"
                            placeholder="670 123 456"
                            {...registerForm('phone')}
                            className={inputBaseClass(regErrors.phone)}
                          />
                        </div>
                        <FormError message={regErrors.phone?.message} />
                      </div>
                    </div>

                    <div>
                      {renderFieldLabel('reg-password', 'Create password', 'Min 6 characters')}
                      <div className="relative">
                        <Lock
                          className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none"
                          size={16}
                        />
                        <input
                          id="reg-password"
                          type={showRegPassword ? 'text' : 'password'}
                          autoComplete="new-password"
                          placeholder="Choose a secure password"
                          {...registerForm('password')}
                          className={`${inputBaseClass(regErrors.password)} pr-11`}
                        />
                        <button
                          type="button"
                          onClick={() => setShowRegPassword((prev) => !prev)}
                          aria-label={showRegPassword ? 'Hide password' : 'Show password'}
                          className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1.5 text-slate-400 hover:text-slate-700 rounded-md transition-colors cursor-pointer"
                        >
                          {showRegPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                        </button>
                      </div>
                      <FormError message={regErrors.password?.message} />
                    </div>
                  </div>
                )}

                {/* STEP 2: OPERATIONS */}
                {registerStep === 2 && (
                  <div className="space-y-4">
                    <div>
                      {renderFieldLabel('reg-zone', 'Primary operating zone')}
                      <div className="relative">
                        <MapPin
                          className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none"
                          size={16}
                        />
                        <select
                          id="reg-zone"
                          {...registerForm('zone')}
                          className={`${inputBaseClass(regErrors.zone)} pr-10 appearance-none cursor-pointer`}
                        >
                          <option value="">Select operating zone</option>
                          {zones.map((z) => (
                            <option key={z.id} value={z.name}>
                              {z.name}
                            </option>
                          ))}
                        </select>
                        <ChevronDown
                          className="absolute right-3.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none"
                          size={16}
                        />
                      </div>
                      <FormError message={regErrors.zone?.message} />
                    </div>

                    {role === 'RESTAURANT' && (
                      <>
                        <div>
                          {renderFieldLabel('reg-restaurant', 'Restaurant trade name')}
                          <div className="relative">
                            <Store
                              className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none"
                              size={16}
                            />
                            <input
                              id="reg-restaurant"
                              placeholder="e.g. Mama's Kitchen"
                              {...registerForm('restaurantName')}
                              className={inputBaseClass(regErrors.restaurantName)}
                            />
                          </div>
                          <FormError message={regErrors.restaurantName?.message} />
                        </div>

                        <div>
                          {renderFieldLabel('reg-address', 'Street address & landmark')}
                          <div className="relative">
                            <Building
                              className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none"
                              size={16}
                            />
                            <input
                              id="reg-address"
                              placeholder="e.g. Commercial Ave, near Total Station"
                              {...registerForm('address')}
                              className={inputBaseClass(regErrors.address)}
                            />
                          </div>
                          <FormError message={regErrors.address?.message} />
                        </div>
                      </>
                    )}

                    {role === 'RIDER' && (
                      <div>
                        {renderFieldLabel('reg-vehicle', 'Delivery vehicle')}
                        <div className="relative">
                          <Bike
                            className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none"
                            size={16}
                          />
                          <select
                            id="reg-vehicle"
                            {...registerForm('vehicleType')}
                            className={`${inputBaseClass(regErrors.vehicleType)} pr-10 appearance-none cursor-pointer`}
                          >
                            <option value="BIKE">Motorbike (Express Fleet)</option>
                            <option value="CAR">Car / Van (High Capacity)</option>
                          </select>
                          <ChevronDown
                            className="absolute right-3.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none"
                            size={16}
                          />
                        </div>
                        <p className="text-[11px] text-slate-500 mt-1.5">
                          Select the primary vehicle you will use for deliveries.
                        </p>
                      </div>
                    )}
                  </div>
                )}

                {/* STEP 3: PAYOUTS & DOCUMENTS */}
                {registerStep === 3 && (
                  <div className="space-y-4">
                    <div className="p-4 bg-slate-50 rounded-xl border border-slate-200 space-y-3">
                      <div className="flex items-center gap-2 text-xs font-bold text-slate-800">
                        <Wallet size={15} className="text-indigo-600" />
                        <span>Mobile Money Payout Account</span>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                          {renderFieldLabel('reg-momo-provider', 'Provider')}
                          <div className="relative">
                            <select
                              id="reg-momo-provider"
                              {...registerForm('momoProvider')}
                              className="w-full bg-white border border-slate-200 rounded-xl py-2.5 px-3 pr-8 text-sm font-medium text-slate-900 outline-none focus:border-indigo-600 focus:ring-2 focus:ring-indigo-600/15 appearance-none cursor-pointer min-h-[44px]"
                            >
                              <option value="MTN">MTN MoMo</option>
                              <option value="ORANGE">Orange Money</option>
                            </select>
                            <ChevronDown
                              className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none"
                              size={15}
                            />
                          </div>
                        </div>

                        <div>
                          {renderFieldLabel('reg-momo-number', 'MoMo number')}
                          <input
                            id="reg-momo-number"
                            type="tel"
                            placeholder="670 000 000"
                            {...registerForm('momoNumber')}
                            className={`w-full bg-white border rounded-xl py-2.5 px-3 text-sm font-medium text-slate-900 placeholder:text-slate-400 outline-none min-h-[44px] ${
                              regErrors.momoNumber
                                ? 'border-rose-400 focus:border-rose-500'
                                : 'border-slate-200 focus:border-indigo-600 focus:ring-2 focus:ring-indigo-600/15'
                            }`}
                          />
                        </div>
                      </div>
                      <FormError message={regErrors.momoNumber?.message} />

                      <div>
                        {renderFieldLabel('reg-momo-name', 'Registered account holder name')}
                        <input
                          id="reg-momo-name"
                          placeholder="Name shown on Mobile Money"
                          {...registerForm('momoAccountName')}
                          className={`w-full bg-white border rounded-xl py-2.5 px-3 text-sm font-medium text-slate-900 placeholder:text-slate-400 outline-none min-h-[44px] ${
                            regErrors.momoAccountName
                              ? 'border-rose-400 focus:border-rose-500'
                              : 'border-slate-200 focus:border-indigo-600 focus:ring-2 focus:ring-indigo-600/15'
                          }`}
                        />
                        <FormError message={regErrors.momoAccountName?.message} />
                      </div>
                    </div>

                    <div className="space-y-2.5">
                      <p className="text-xs font-bold text-slate-800">Verification documents</p>
                      {renderFileDropzone('idCardFront', 'National ID Card (Front)')}
                      {renderFileDropzone('idCardBack', 'National ID Card (Back)')}
                      {role === 'RIDER' &&
                        renderFileDropzone('drivingLicense', 'Valid Driving License')}
                    </div>
                  </div>
                )}

                {/* WIZARD NAVIGATION */}
                <div className="flex items-center gap-3 pt-2">
                  {registerStep > 1 && (
                    <button
                      type="button"
                      onClick={() => setRegisterStep((prev) => prev - 1)}
                      className="px-4 py-3 rounded-xl border border-slate-200 bg-white text-slate-700 font-semibold text-sm hover:bg-slate-50 transition-colors flex items-center justify-center gap-1.5 min-h-[46px] cursor-pointer"
                    >
                      <ArrowLeft size={16} />
                      <span>Back</span>
                    </button>
                  )}

                  {registerStep < 3 ? (
                    <button
                      type="button"
                      onClick={handleNextStep}
                      className="flex-1 bg-slate-900 text-white py-3 px-4 rounded-xl font-semibold text-sm hover:bg-indigo-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600 focus-visible:ring-offset-2 active:scale-[0.99] transition-all flex items-center justify-center gap-2 min-h-[46px] cursor-pointer"
                    >
                      <span>Continue</span>
                      <ArrowRight size={16} />
                    </button>
                  ) : (
                    <button
                      type="submit"
                      disabled={loading}
                      className="flex-1 bg-indigo-700 text-white py-3 px-4 rounded-xl font-semibold text-sm hover:bg-indigo-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600 focus-visible:ring-offset-2 active:scale-[0.99] transition-all flex items-center justify-center gap-2 disabled:opacity-60 min-h-[46px] cursor-pointer"
                    >
                      {loading ? (
                        <>
                          <Loader2 className="animate-spin" size={17} />
                          <span>Submitting...</span>
                        </>
                      ) : (
                        <>
                          <span>Submit application</span>
                          <CheckCircle2 size={16} />
                        </>
                      )}
                    </button>
                  )}
                </div>
              </form>
            </div>
          )}

          {/* Bottom Mode Switch Link */}
          <p className="text-center text-xs text-slate-500 mt-6">
            {isRegister ? 'Already have a partner account?' : 'Want to join as a vendor or rider?'}{' '}
            <button
              type="button"
              onClick={() => switchMode(!isRegister)}
              className="text-indigo-700 font-semibold hover:underline cursor-pointer"
            >
              {isRegister ? 'Sign in' : 'Apply now'}
            </button>
          </p>
        </div>

        {/* Quiet Footer */}
        <div className="w-full max-w-md mx-auto pt-4 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-400">
          <span>Zamdey Operations</span>
          {supportSettings?.support_phone || supportSettings?.support_whatsapp ? (
            <div className="flex items-center gap-3">
              {supportSettings.support_phone && (
                <a
                  href={`tel:${supportSettings.support_phone.replace(/\s+/g, '')}`}
                  className="inline-flex items-center gap-1 text-slate-600 hover:text-indigo-700 font-medium"
                >
                  <Phone size={12} />
                  <span>{supportSettings.support_phone}</span>
                </a>
              )}
              {supportSettings.support_whatsapp && (
                <a
                  href={getWhatsAppHref(supportSettings.support_whatsapp)}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 text-emerald-700 hover:text-emerald-800 font-medium"
                >
                  <MessageCircle size={12} />
                  <span>WhatsApp</span>
                </a>
              )}
            </div>
          ) : (
            <span>Admin · Vendor · Rider</span>
          )}
        </div>
      </div>

      {/* RIGHT PANEL: 50vw x 100vh Full-Bleed Image on md+, compact top banner on mobile */}
      <div className="relative w-full h-52 sm:h-64 md:w-[50vw] md:h-screen md:sticky md:top-0 shrink-0 overflow-hidden bg-slate-900 order-1 md:order-2">
        {!heroImgFailed ? (
          <img
            src={portalHeroImg}
            alt="Zamdey restaurant dispatch counter with fresh delivery orders ready for courier pickup"
            referrerPolicy="no-referrer"
            onError={() => setHeroImgFailed(true)}
            className="w-full h-full object-cover"
          />
        ) : (
          <div className="w-full h-full bg-gradient-to-br from-slate-900 via-indigo-950 to-slate-900 flex items-center justify-center p-12">
            <Store size={64} className="text-indigo-400/40" />
          </div>
        )}
        <div className="absolute inset-0 bg-gradient-to-t from-slate-950/85 via-slate-950/25 to-slate-950/15 pointer-events-none" />
        <div className="absolute bottom-5 left-5 right-5 md:bottom-12 md:left-12 md:right-12 z-10 text-white max-w-lg">
          <p className="text-[11px] md:text-xs font-semibold tracking-wide text-slate-300 mb-1 md:mb-2">
            Zamdey Delivery Network
          </p>
          <h3 className="text-lg sm:text-xl md:text-3xl font-bold tracking-tight text-white leading-tight [text-wrap:balance]">
            Coordinating kitchens, couriers, and citywide dispatch in real time.
          </h3>
        </div>
      </div>
    </div>
  );
}