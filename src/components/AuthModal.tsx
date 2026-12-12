import { BookOpen, Clock, PenTool, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { UserAccount } from '../types';
import { api, setSessionCacheScope, setUserToken } from '../utils/api';
import { RecaptchaWidget, type RecaptchaWidgetHandle } from './RecaptchaWidget';

interface AuthModalProps {
  open: boolean;
  initialMode?: 'login' | 'register';
  theme?: 'light' | 'dark';
  onClose: () => void;
  onAuthenticated: (user: UserAccount) => void;
}

export function AuthModal({
  open,
  initialMode = 'login',
  theme = 'light',
  onClose,
  onAuthenticated,
}: AuthModalProps) {
  const [mode, setMode] = useState<'login' | 'register'>(initialMode);
  const [role, setRole] = useState<'reader' | 'author'>('reader');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [specialty, setSpecialty] = useState('');
  const [bio, setBio] = useState('');
  const [recaptchaToken, setRecaptchaToken] = useState('');
  const [recaptchaEnabled, setRecaptchaEnabled] = useState(false);
  const [recaptchaMisconfigured, setRecaptchaMisconfigured] = useState(false);
  const recaptchaRef = useRef<RecaptchaWidgetHandle | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [infoMessage, setInfoMessage] = useState('');

  useEffect(() => {
    if (open) {
      setMode(initialMode);
      setError('');
      setInfoMessage('');
      setRecaptchaToken('');
    }
  }, [open, initialMode]);

  if (!open) return null;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setInfoMessage('');

    if (recaptchaMisconfigured) {
      setError(
        'Konfigurasi Google reCAPTCHA di server belum lengkap. Hubungi administrator.'
      );
      return;
    }
    if (recaptchaEnabled && !recaptchaToken) {
      setError('Silakan centang verifikasi Google reCAPTCHA terlebih dahulu.');
      return;
    }

    setLoading(true);

    try {
      if (mode === 'login') {
        const res = await api.login({
          email,
          password,
          recaptchaToken: recaptchaToken || undefined,
        });
        recaptchaRef.current?.reset();
        setUserToken(res.token);
        setSessionCacheScope('user', res.user.id);
        onAuthenticated(res.user);
        onClose();
      } else {
        const res = await api.register({
          name,
          email,
          password,
          role,
          specialty: role === 'author' ? specialty : undefined,
          bio: role === 'author' ? bio : undefined,
          recaptchaToken: recaptchaToken || undefined,
        });
        recaptchaRef.current?.reset();
        setUserToken(res.token);
        setSessionCacheScope('user', res.user.id);
        onAuthenticated(res.user);
        if (res.user.status === 'pending') {
          setInfoMessage(res.message);
        } else {
          onClose();
        }
      }
    } catch (err) {
      recaptchaRef.current?.reset();
      setError(err instanceof Error ? err.message : 'Authentication failed.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-label="Login or Register"
    >
      <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-xl dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center justify-between border-b border-slate-200 pb-4 dark:border-slate-800">
          <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1 dark:bg-slate-800">
            <button
              type="button"
              onClick={() => {
                setMode('login');
                setError('');
                setInfoMessage('');
                recaptchaRef.current?.reset();
              }}
              className={`cursor-pointer rounded-md px-4 py-1.5 text-xs font-semibold transition-colors ${
                mode === 'login'
                  ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-950 dark:text-white'
                  : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              Login
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('register');
                setError('');
                setInfoMessage('');
                recaptchaRef.current?.reset();
              }}
              className={`cursor-pointer rounded-md px-4 py-1.5 text-xs font-semibold transition-colors ${
                mode === 'register'
                  ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-950 dark:text-white'
                  : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              Register
            </button>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close authentication modal"
            className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {infoMessage ? (
          <div className="mt-5 space-y-4">
            <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-xs leading-relaxed text-amber-900 dark:border-amber-900 dark:bg-amber-950/50 dark:text-amber-200">
              <div className="mb-1.5 flex items-center gap-2 font-bold">
                <Clock className="h-4 w-4" />
                Menunggu Persetujuan Administrator
              </div>
              <p>{infoMessage}</p>
              <p className="mt-2 opacity-80">
                Sementara menunggu persetujuan, Anda tetap dapat membaca novel, menyimpan riwayat
                scroll, dan menerima notifikasi rilis bab baru.
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="h-10 w-full cursor-pointer rounded-lg bg-slate-900 text-xs font-semibold text-white dark:bg-indigo-600"
            >
              Lanjutkan Membaca
            </button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="mt-5 space-y-4">
            {mode === 'register' && (
              <div>
                <span className="mb-2 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Pilih Jenis Akun
                </span>
                <div className="grid grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={() => setRole('reader')}
                    className={`flex cursor-pointer flex-col items-start rounded-xl border p-3 text-left transition-colors ${
                      role === 'reader'
                        ? 'border-indigo-600 bg-indigo-50/70 dark:border-indigo-500 dark:bg-indigo-950/40'
                        : 'border-slate-200 hover:bg-slate-50 dark:border-slate-800 dark:hover:bg-slate-800/60'
                    }`}
                  >
                    <BookOpen className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
                    <span className="mt-1.5 text-xs font-bold text-slate-900 dark:text-white">
                      Pembaca
                    </span>
                    <span className="mt-0.5 text-[11px] text-emerald-600 dark:text-emerald-400">
                      Langsung aktif
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setRole('author')}
                    className={`flex cursor-pointer flex-col items-start rounded-xl border p-3 text-left transition-colors ${
                      role === 'author'
                        ? 'border-indigo-600 bg-indigo-50/70 dark:border-indigo-500 dark:bg-indigo-950/40'
                        : 'border-slate-200 hover:bg-slate-50 dark:border-slate-800 dark:hover:bg-slate-800/60'
                    }`}
                  >
                    <PenTool className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
                    <span className="mt-1.5 text-xs font-bold text-slate-900 dark:text-white">
                      Penulis
                    </span>
                    <span className="mt-0.5 text-[11px] text-amber-600 dark:text-amber-400">
                      Perlu persetujuan admin
                    </span>
                  </button>
                </div>
              </div>
            )}

            {mode === 'register' && (
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Nama Lengkap / Nama Pena
                </label>
                <input
                  type="text"
                  required
                  minLength={2}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Nama Anda"
                  className="h-10 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 text-sm text-slate-900 focus:border-indigo-500 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                />
              </div>
            )}

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                Email
              </label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="nama@email.com"
                className="h-10 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 text-sm text-slate-900 focus:border-indigo-500 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                Password
              </label>
              <input
                type="password"
                required
                minLength={6}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Minimal 6 karakter"
                className="h-10 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 text-sm text-slate-900 focus:border-indigo-500 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              />
            </div>

            {mode === 'register' && role === 'author' && (
              <>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Genre Utama
                  </label>
                  <input
                    type="text"
                    value={specialty}
                    onChange={(e) => setSpecialty(e.target.value)}
                    placeholder="Contoh: Fantasy, Xianxia, Romance"
                    className="h-10 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 text-sm text-slate-900 focus:border-indigo-500 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Profil Singkat &amp; Rencana Karya
                  </label>
                  <textarea
                    rows={2}
                    value={bio}
                    onChange={(e) => setBio(e.target.value)}
                    placeholder="Ceritakan singkat karya yang akan Anda tulis..."
                    className="w-full rounded-lg border border-slate-200 bg-slate-50 p-2.5 text-xs text-slate-900 focus:border-indigo-500 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                  />
                </div>
              </>
            )}

            <RecaptchaWidget
              ref={recaptchaRef}
              theme={theme}
              onTokenChange={setRecaptchaToken}
              onConfigLoaded={(cfg) => {
                setRecaptchaEnabled(cfg.enabled);
                setRecaptchaMisconfigured(cfg.misconfigured);
              }}
            />

            {error && (
              <p className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700 dark:border-rose-900 dark:bg-rose-950/60 dark:text-rose-300">
                {error}
              </p>
            )}

            <button
              type="submit"
              disabled={loading}
              className="h-10 w-full cursor-pointer rounded-lg bg-indigo-600 text-xs font-semibold text-white transition-colors hover:bg-indigo-700 disabled:opacity-50"
            >
              {loading
                ? 'Memproses...'
                : mode === 'login'
                ? 'Masuk ke Akun'
                : role === 'reader'
                ? 'Daftar Pembaca (Langsung Aktif)'
                : 'Ajukan Pendaftaran Penulis'}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
