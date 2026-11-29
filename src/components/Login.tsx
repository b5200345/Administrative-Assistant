import React, { useState } from 'react';
import { ShieldCheck, ShieldAlert, RefreshCw, LogIn } from 'lucide-react';
import { signInWithPopup, GoogleAuthProvider } from 'firebase/auth';
import { auth, isFirebaseConfigured } from '../utils/firebase';
import type { AuthErrorInfo } from '../hooks/useAuth';

interface LoginProps {
  authError?: AuthErrorInfo | null;
  isRechecking?: boolean;
  onClearError?: () => void;
  onRecheck?: () => Promise<void>;
  onSwitchAccount?: () => Promise<void>;
}

export const Login = ({
  authError = null,
  isRechecking = false,
  onClearError,
  onRecheck,
  onSwitchAccount,
}: LoginProps) => {
  const [error, setError] = useState('');
  const [isLoading, setIsLoading] = useState(false);

  const handleGoogleLogin = async () => {
    try {
      setIsLoading(true);
      setError('');
      onClearError?.();

      if (!isFirebaseConfigured || !auth) {
        throw new Error('Firebase 認證環境變數尚未設定。');
      }

      const provider = new GoogleAuthProvider();
      provider.setCustomParameters({ prompt: 'select_account' });
      await signInWithPopup(auth, provider);
      setIsLoading(false);
    } catch (popupErr: any) {
      const code = popupErr?.code || '';
      if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
        setError('已取消 Google 登入。');
      } else if (code === 'auth/unauthorized-domain') {
        setError('此網域尚未加入 Firebase 授權網域，請至 Firebase Console → Authentication → 授權網域新增目前網址。');
      } else if (code === 'auth/popup-blocked') {
        setError('瀏覽器封鎖了登入視窗，請允許彈出視窗後重試。');
      } else {
        setError(popupErr?.message || '登入發生錯誤，請稍後再試。');
      }
      setIsLoading(false);
    }
  };

  const isBusy = isLoading || isRechecking;

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-950 via-slate-900 to-sky-950 flex flex-col justify-center items-center p-4 relative overflow-hidden">
      {/* Decorative background glows */}
      <div className="absolute top-1/4 left-1/4 w-96 h-96 bg-blue-600/15 rounded-full blur-3xl pointer-events-none" />
      <div className="absolute bottom-1/4 right-1/4 w-96 h-96 bg-cyan-500/10 rounded-full blur-3xl pointer-events-none" />

      <div className="w-full max-w-md bg-white/95 backdrop-blur-xl rounded-3xl shadow-2xl shadow-black/40 border border-white/20 overflow-hidden relative z-10 animate-in fade-in zoom-in-95 duration-300">
        <div className="bg-gradient-to-b from-slate-900 to-slate-850 p-8 text-center border-b border-slate-800">
          <div className="w-18 h-18 bg-gradient-to-tr from-blue-600 to-cyan-500 rounded-2xl flex items-center justify-center mx-auto mb-4 shadow-lg shadow-blue-500/30 ring-4 ring-white/10">
            <ShieldCheck size={36} className="text-white drop-shadow" />
          </div>
          <h1 className="text-2xl font-black text-white tracking-widest uppercase">iDiving</h1>
          <p className="text-cyan-400 font-medium text-xs mt-1 tracking-wider">ADMINISTRATIVE & FINANCE SYSTEM</p>
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-slate-800/80 border border-slate-700/60 text-slate-300 text-[11px] mt-4 font-mono">
            <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
            系統安全就緒 (Cloud Firestore)
          </div>
        </div>
        
        <div className="p-8">
          <div className="space-y-5">
            {authError && (
              <div className="bg-red-50/90 border border-red-200 rounded-2xl p-4 text-left space-y-3 shadow-sm">
                <div className="flex items-start gap-2.5">
                  <ShieldAlert size={18} className="text-red-600 shrink-0 mt-0.5" />
                  <div className="min-w-0">
                    <h2 className="text-xs font-bold text-red-800 leading-snug">{authError.title}</h2>
                    <p className="text-xs text-red-700/90 mt-1 leading-relaxed break-all">{authError.message}</p>
                  </div>
                </div>

                {authError.guidance.length > 0 && (
                  <div className="bg-white/80 rounded-xl p-3 border border-red-100">
                    <p className="text-[11px] font-bold text-slate-700 mb-1.5">建議排解步驟：</p>
                    <ol className="list-decimal list-inside space-y-1 text-[11px] text-slate-600 leading-relaxed">
                      {authError.guidance.map((step, idx) => (
                        <li key={idx}>{step}</li>
                      ))}
                    </ol>
                  </div>
                )}

                {authError.canRetry && (
                  <div className="flex flex-col sm:flex-row gap-2 pt-1">
                    {onRecheck && (
                      <button
                        type="button"
                        onClick={() => void onRecheck()}
                        disabled={isBusy}
                        className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-bold transition-colors disabled:opacity-50"
                      >
                        <RefreshCw size={14} className={isRechecking ? 'animate-spin' : ''} />
                        <span>{isRechecking ? '重新驗證中...' : '重新驗證權限'}</span>
                      </button>
                    )}
                    {onSwitchAccount && (
                      <button
                        type="button"
                        onClick={() => void onSwitchAccount()}
                        disabled={isBusy}
                        className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-white hover:bg-slate-50 text-slate-700 text-xs font-bold border border-slate-200 transition-colors disabled:opacity-50"
                      >
                        <LogIn size={14} />
                        <span>切換其他帳號</span>
                      </button>
                    )}
                  </div>
                )}
              </div>
            )}

            {error && (
              <div className="bg-red-50 text-red-600 p-3.5 rounded-xl text-xs font-semibold text-center border border-red-200/80 shadow-sm">
                {error}
              </div>
            )}
            
            <button
              onClick={handleGoogleLogin}
              disabled={isBusy}
              className="w-full bg-white hover:bg-slate-50 text-slate-800 font-bold py-3.5 px-4 rounded-xl shadow-md shadow-slate-200 hover:shadow-lg transition-all duration-200 active:scale-[0.98] border border-slate-200 flex justify-center items-center group disabled:opacity-50"
            >
              <svg className="w-5 h-5 mr-3 transition-transform group-hover:scale-110" viewBox="0 0 24 24">
                <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" />
                <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
                <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" />
                <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" />
              </svg>
              <span className="tracking-wide">{isBusy ? '驗證連線中...' : '使用 Google 帳號授權登入'}</span>
            </button>

            <div className="pt-2 text-center">
              <p className="text-[11px] text-slate-400 leading-relaxed">
                本系統受 Firebase 認證保護，僅限 iDiving 授權名單之人員存取
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
