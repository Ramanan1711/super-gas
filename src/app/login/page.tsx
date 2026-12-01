'use client';

import React, { useEffect, useRef, useState } from 'react';
import Image from 'next/image';
import { useRouter } from 'next/navigation';
import { clearAdminPermissionsCache } from '@/hooks/useAdminPermissions';
import {
  Lock,
  User,
  Eye,
  EyeOff,
  ArrowRight,
  ShieldAlert,
  CheckCircle2,
} from 'lucide-react';
import LoginTruckBackground from '@/components/LoginTruckBackground';

function getSafeCallbackUrl(raw: string | null, role?: string): string {
  const defaultPath = role === 'DELIVERY_PARTNER' ? '/' : '/admin';
  if (!raw) return defaultPath;
  if (!raw.startsWith('/') || raw.startsWith('//') || raw.startsWith('/\\')) {
    return defaultPath;
  }
  if (raw === '/login' || raw.startsWith('/login?')) {
    return defaultPath;
  }
  if (role === 'DELIVERY_PARTNER' && raw.startsWith('/admin')) {
    return '/';
  }
  return raw;
}

export default function LoginPage() {
  const router = useRouter();
  const [phoneOrEmail, setPhoneOrEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successInfo, setSuccessInfo] = useState<{ role: string; name: string } | null>(null);
  const redirectTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (redirectTimerRef.current) {
        clearTimeout(redirectTimerRef.current);
      }
    };
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (loading || successInfo) return;
    setErrorMessage(null);

    const cleanInput = phoneOrEmail.trim();
    if (!cleanInput) {
      setErrorMessage('Please enter your Phone number, Email, or Partner Code (e.g. DP-006)');
      return;
    }

    if (!password) {
      setErrorMessage('Please enter your password');
      return;
    }

    setLoading(true);

    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ phoneOrEmail: cleanInput, password }),
      });

      const data = await res.json();

      if (!res.ok || !data.success) {
        throw new Error(data.error?.message || data.message || 'Invalid credentials.');
      }

      const role = data.data?.user?.role;
      const name = data.data?.user?.name || 'User';

      clearAdminPermissionsCache();
      setSuccessInfo({ role, name });

      const rawCallbackUrl =
        typeof window !== 'undefined'
          ? new URLSearchParams(window.location.search).get('callbackUrl')
          : null;
      const targetUrl = getSafeCallbackUrl(rawCallbackUrl, role);

      if (redirectTimerRef.current) {
        clearTimeout(redirectTimerRef.current);
      }

      // Short delay for smooth UI feedback then redirect; keep loading=true to prevent double-submit
      redirectTimerRef.current = setTimeout(() => {
        router.push(targetUrl);
        router.refresh();
      }, 600);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Login failed. Please check your credentials.';
      setErrorMessage(message);
      setSuccessInfo(null);
      setLoading(false);
    }
  };

  const handleIdentifierChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setPhoneOrEmail(e.target.value);
    if (errorMessage) setErrorMessage(null);
    if (successInfo) setSuccessInfo(null);
  };

  const handlePasswordChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setPassword(e.target.value);
    if (errorMessage) setErrorMessage(null);
    if (successInfo) setSuccessInfo(null);
  };

  return (
    <div className="min-h-screen bg-slate-950 flex flex-col justify-center items-center px-4 py-8 relative overflow-hidden font-sans">
      {/* Animated moving gas delivery truck background */}
      <LoginTruckBackground />

      {/* Main Container */}
      <div className="w-full max-w-[440px] z-10 flex flex-col space-y-6">
        {/* Brand Header */}
        <div className="text-center space-y-2">
          <div className="inline-flex items-center justify-center w-14 h-14 rounded-2xl bg-white p-2.5 shadow-xl shadow-red-900/30 border border-white/20 mb-1">
            <Image
              src="/images/login-logo.png"
              alt="Super Gas Logo"
              width={40}
              height={40}
              className="w-9 h-9 object-contain"
              priority
            />
          </div>
          <h1 className="text-2xl sm:text-3xl font-black text-white tracking-tight">
            Super Gas <span className="text-[#BC0118]">Portal</span>
          </h1>
          <p className="text-slate-400 text-xs sm:text-sm font-medium">
            Single Sign-On for Operations & Fleet Delivery
          </p>
        </div>

        {/* Card Form */}
        <div className="bg-slate-900/90 backdrop-blur-md rounded-3xl p-6 sm:p-7 border border-slate-800 shadow-2xl space-y-5">
          {errorMessage && (
            <div className="bg-red-950/60 border border-red-800/80 rounded-2xl p-3.5 flex items-start gap-3 text-red-200 text-xs animate-in fade-in zoom-in-95 duration-200">
              <ShieldAlert className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
              <div className="flex-1 leading-snug">{errorMessage}</div>
            </div>
          )}

          {successInfo && (
            <div className="bg-emerald-950/70 border border-emerald-700/80 rounded-2xl p-3.5 flex items-center gap-3 text-emerald-200 text-xs animate-in fade-in zoom-in-95 duration-200">
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
              <div className="flex-1 leading-snug">
                Welcome <span className="font-bold">{successInfo.name}</span>! Redirecting to{' '}
                <span className="font-bold underline">
                  {successInfo.role === 'DELIVERY_PARTNER' ? 'Delivery Terminal' : 'Admin Dashboard'}
                </span>
                ...
              </div>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            {/* Field 1: Identifier */}
            <div className="space-y-1.5">
              <label htmlFor="login-identifier" className="text-[11px] font-bold text-slate-300 uppercase tracking-wider block">
                User ID / Phone / Email / Partner Code
              </label>
              <div className="relative">
                <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-slate-400">
                  <User className="w-4 h-4 stroke-[2]" />
                </div>
                <input
                  id="login-identifier"
                  type="text"
                  value={phoneOrEmail}
                  onChange={handleIdentifierChange}
                  placeholder="e.g. 9080995108, DP-006, or email"
                  autoComplete="username"
                  disabled={loading}
                  className="w-full bg-slate-950/80 border border-slate-700/80 focus:border-red-500 focus:ring-2 focus:ring-red-500/20 text-white rounded-xl pl-10 pr-3.5 py-3 text-sm placeholder:text-slate-500 outline-none transition font-medium disabled:opacity-60"
                />
              </div>
            </div>

            {/* Field 2: Password */}
            <div className="space-y-1.5">
              <div className="flex justify-between items-center">
                <label htmlFor="login-password" className="text-[11px] font-bold text-slate-300 uppercase tracking-wider">
                  Password
                </label>
              </div>
              <div className="relative">
                <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-slate-400">
                  <Lock className="w-4 h-4 stroke-[2]" />
                </div>
                <input
                  id="login-password"
                  type={showPassword ? 'text' : 'password'}
                  value={password}
                  onChange={handlePasswordChange}
                  placeholder="••••••••••••"
                  autoComplete="current-password"
                  disabled={loading}
                  className="w-full bg-slate-950/80 border border-slate-700/80 focus:border-red-500 focus:ring-2 focus:ring-red-500/20 text-white rounded-xl pl-10 pr-10 py-3 text-sm placeholder:text-slate-500 outline-none transition font-medium disabled:opacity-60"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="absolute inset-y-0 right-0 pr-3 flex items-center text-slate-400 hover:text-slate-200 transition cursor-pointer"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            {/* Submit Button - Always clickable unless actively submitting */}
            <button
              type="submit"
              disabled={loading}
              className="w-full mt-2 py-3.5 px-4 rounded-xl bg-gradient-to-r from-[#BC0118] to-red-600 hover:from-red-700 hover:to-red-600 active:scale-[0.99] text-white font-bold text-sm shadow-lg shadow-red-900/30 flex items-center justify-center gap-2 transition cursor-pointer disabled:opacity-50 disabled:pointer-events-none"
            >
              {loading ? (
                <>
                  <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                  <span>Signing In...</span>
                </>
              ) : (
                <>
                  <span>Sign In</span>
                  <ArrowRight className="w-4 h-4" />
                </>
              )}
            </button>
          </form>
        </div>

        {/* Security Footer Notice */}
        <div className="text-center text-[11px] text-slate-500 font-medium">
          Protected by Super Gas RBAC Authorization.
          <br />
          Delivery partner accounts are restricted from accessing administrative records.
        </div>
      </div>
    </div>
  );
}
