import React, { useState, useEffect, useRef } from 'react';
import { useCampaign } from '../../context/CampaignContext';
import {
  Lock,
  Mail,
  KeyRound,
  ShieldCheck,
  Eye,
  EyeOff,
  AlertCircle,
  ArrowRight,
  X,
  Loader2,
} from 'lucide-react';

interface AdminLoginModalProps {
  isOpenDirect?: boolean;
}

export const AdminLoginModal: React.FC<AdminLoginModalProps> = ({ isOpenDirect = false }) => {
  const { isAdminLoginModalOpen } = useCampaign();
  const isOpen = isOpenDirect || isAdminLoginModalOpen;
  if (!isOpen) return null;
  return <AdminLoginModalContent isOpenDirect={isOpenDirect} />;
};

const AdminLoginModalContent: React.FC<AdminLoginModalProps> = ({ isOpenDirect = false }) => {
  const {
    setIsAdminLoginModalOpen,
    loginAdmin,
    setCurrentPage,
    config,
  } = useCampaign();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [isVerifying, setIsVerifying] = useState(false);
  const emailInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const timer = setTimeout(() => {
      emailInputRef.current?.focus();
    }, 100);
    return () => clearTimeout(timer);
  }, []);

  const handleClose = () => {
    setIsAdminLoginModalOpen(false);
    setPassword('');
    if (isOpenDirect) {
      setCurrentPage('home');
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim() || !password) {
      setErrorMsg('Please enter both your staff email address and password.');
      return;
    }

    setIsVerifying(true);
    setErrorMsg('');

    try {
      const result = await loginAdmin(email, password);
      if (!result.ok) {
        setErrorMsg(result.error || 'Authentication failed. Access denied.');
      } else {
        setPassword('');
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Authentication error. Please retry.';
      setErrorMsg(msg);
    } finally {
      setIsVerifying(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="admin-login-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6 overflow-y-auto bg-stone-950/85 backdrop-blur-md animate-in fade-in duration-200"
    >
      <div className="relative w-full max-w-md bg-stone-900 border border-stone-700/80 rounded-3xl shadow-2xl text-white overflow-hidden my-8">
        {/* Header Ribbon */}
        <div className="flex items-center justify-between p-6 border-b border-stone-800 bg-stone-900/90">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-emerald-950 border border-emerald-600/50 flex items-center justify-center text-emerald-400 shadow-md">
              <Lock className="w-5 h-5" />
            </div>
            <div>
              <h3 id="admin-login-title" className="text-base font-bold text-white tracking-tight">
                Staff Operations Portal
              </h3>
              <p className="text-[11px] text-stone-400 flex items-center gap-1">
                <ShieldCheck className="w-3 h-3 text-emerald-400 inline" />
                <span>Role-Verified Supabase Authentication</span>
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={handleClose}
            className="w-8 h-8 rounded-full bg-stone-800 hover:bg-stone-700 text-stone-400 hover:text-white flex items-center justify-center transition focus:outline-none focus:ring-2 focus:ring-emerald-500"
            aria-label="Close staff login dialog"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Modal Form Content */}
        <div className="p-6 sm:p-8 space-y-6">
          <div className="text-left space-y-1.5">
            <h4 className="text-sm font-semibold text-stone-200">
              Authorized Campaign Staff Sign-In
            </h4>
            <p className="text-xs text-stone-400 leading-relaxed">
              Sign in with your provisioned campaign staff credentials. Sessions are verified server-side via HttpOnly cookies and role-based access control.
            </p>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label
                htmlFor="admin-email-input"
                className="block text-xs font-semibold text-stone-300 mb-2"
              >
                Staff Email Address
              </label>
              <div className="relative">
                <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-stone-500">
                  <Mail className="w-4 h-4" />
                </div>
                <input
                  ref={emailInputRef}
                  id="admin-email-input"
                  type="email"
                  required
                  placeholder="staff@buradumforhouse.ng"
                  value={email}
                  onChange={(e) => {
                    setEmail(e.target.value);
                    if (errorMsg) setErrorMsg('');
                  }}
                  className="w-full bg-stone-950 border border-stone-700 rounded-xl pl-10 pr-4 py-3 text-sm text-white placeholder-stone-500 focus:outline-none focus:ring-2 focus:ring-emerald-500 focus:border-emerald-500 transition"
                  autoComplete="email"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="admin-password-input"
                className="block text-xs font-semibold text-stone-300 mb-2"
              >
                Password
              </label>
              <div className="relative">
                <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-stone-500">
                  <KeyRound className="w-4 h-4" />
                </div>
                <input
                  id="admin-password-input"
                  type={showPassword ? 'text' : 'password'}
                  required
                  minLength={8}
                  placeholder="Enter your staff password"
                  value={password}
                  onChange={(e) => {
                    setPassword(e.target.value);
                    if (errorMsg) setErrorMsg('');
                  }}
                  className="w-full bg-stone-950 border border-stone-700 rounded-xl pl-10 pr-11 py-3 text-sm text-white placeholder-stone-500 focus:outline-none focus:ring-2 focus:ring-emerald-500 focus:border-emerald-500 transition"
                  autoComplete="current-password"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute inset-y-0 right-0 pr-3.5 flex items-center text-stone-400 hover:text-stone-200 transition focus:outline-none focus:ring-2 focus:ring-emerald-500 rounded-r-xl"
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            {errorMsg && (
              <div
                role="alert"
                className="flex items-start gap-2 text-xs text-rose-300 bg-rose-950/60 border border-rose-800/70 rounded-xl p-3"
              >
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-400" />
                <span>{errorMsg}</span>
              </div>
            )}

            <div className="pt-2">
              <button
                id="admin-login-submit-btn"
                type="submit"
                disabled={isVerifying}
                className="w-full bg-emerald-600 hover:bg-emerald-500 active:scale-[0.99] disabled:opacity-50 text-white font-bold py-3.5 px-6 rounded-xl transition shadow-lg shadow-emerald-950/60 flex items-center justify-center gap-2 text-sm border border-emerald-400/30 focus:outline-none focus:ring-2 focus:ring-emerald-400"
              >
                {isVerifying ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin text-emerald-200" />
                    <span>Verifying Staff Session...</span>
                  </>
                ) : (
                  <>
                    <span>SIGN IN TO STAFF PORTAL</span>
                    <ArrowRight className="w-4 h-4" />
                  </>
                )}
              </button>
            </div>

            <div>
              <button
                type="button"
                onClick={handleClose}
                className="w-full py-2.5 text-xs text-stone-400 hover:text-white transition font-medium text-center"
              >
                Cancel & Return to Public Site
              </button>
            </div>
          </form>

          <div className="pt-2 border-t border-stone-800 text-center">
            <p className="text-[10px] text-stone-400 leading-normal">
              {config.candidateName} Campaign Organization • Staff accounts must be provisioned by a Super Administrator. All activity is logged.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
};
