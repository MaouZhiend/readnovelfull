import { Check, Crown, ShieldCheck, X } from 'lucide-react';
import { useState } from 'react';
import type { SiteLanguage, SiteSettings, UserAccount } from '../types';
import { api } from '../utils/api';

interface VipMembershipModalProps {
  open: boolean;
  onClose: () => void;
  currentUser: UserAccount | null;
  settings: SiteSettings;
  language: SiteLanguage;
  onRequireLogin: () => void;
  onUpgraded: (user: UserAccount) => void;
}

export function VipMembershipModal({
  open,
  onClose,
  currentUser,
  settings,
  language,
  onRequireLogin,
  onUpgraded,
}: VipMembershipModalProps) {
  const [plan, setPlan] = useState<'monthly' | 'annual'>('monthly');
  const [paymentMethod, setPaymentMethod] = useState<'qris' | 'va' | 'card'>('qris');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  if (!open) return null;

  const isId = language === 'id';
  const isVip = Boolean(currentUser?.isPaidMember);

  async function handleActivateVip(e: React.FormEvent) {
    e.preventDefault();
    if (!currentUser) {
      onClose();
      onRequireLogin();
      return;
    }
    setError('');
    setSubmitting(true);
    try {
      const res = await api.upgradeMembership({ plan, paymentMethod });
      onUpgraded(res.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to activate VIP membership.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-label="VIP Ad-Free Membership"
    >
      <div className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-6 shadow-xl dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-start justify-between border-b border-slate-200 pb-4 dark:border-slate-800">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-100 text-amber-700 dark:bg-amber-950/60 dark:text-amber-400">
              <Crown className="h-5 w-5" />
            </div>
            <div>
              <h2 className="font-serif text-lg font-bold text-slate-900 dark:text-white">
                {isId ? 'Membership VIP Bebas Iklan' : 'VIP Ad-Free Membership'}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {isId
                  ? 'Baca novel tanpa gangguan banner iklan & skrip pihak ketiga.'
                  : 'Enjoy uninterrupted reading with zero ad banners and no third-party scripts.'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close VIP modal"
            className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Benefits Breakdown */}
        <ul className="mt-4 space-y-2 rounded-xl border border-slate-100 bg-slate-50 p-4 text-xs text-slate-700 dark:border-slate-800 dark:bg-slate-800/50 dark:text-slate-300">
          <li className="flex items-center gap-2">
            <Check className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
            <span>
              {isId
                ? 'Menghilangkan seluruh slot iklan (Header, In-Feed, Sidebar, Chapter).'
                : 'Removes all website ad slots (Header, In-Feed, Sidebar, Chapter Bottom).'}
            </span>
          </li>
          <li className="flex items-center gap-2">
            <Check className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
            <span>
              {isId
                ? 'Menonaktifkan Custom Script Footer (popunder & pelacak eksternal).'
                : 'Disables Custom Footer Scripts (external trackers & popunders) for clean loading.'}
            </span>
          </li>
          <li className="flex items-center gap-2">
            <Check className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
            <span>
              {isId
                ? 'Mendukung langsung penerjemah dan penulis aktif.'
                : 'Directly supports active translators and independent authors.'}
            </span>
          </li>
        </ul>

        {isVip ? (
          <div className="mt-5 space-y-4">
            <div className="flex items-center gap-3 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-xs text-emerald-900 dark:border-emerald-900 dark:bg-emerald-950/50 dark:text-emerald-200">
              <ShieldCheck className="h-5 w-5 shrink-0 text-emerald-600 dark:text-emerald-400" />
              <div>
                <p className="font-bold">
                  {isId ? 'Akun VIP Anda Sudah Aktif' : 'Your VIP Membership Is Active'}
                </p>
                <p className="mt-0.5 opacity-90">
                  {isId
                    ? 'Seluruh banner iklan dan custom script footer telah dinonaktifkan otomatis untuk sesi Anda.'
                    : 'All ads and custom footer scripts are automatically disabled across your reading session.'}
                </p>
                {currentUser?.vipExpiresAt ? (
                  <p className="mt-1 font-mono text-[11px] font-semibold">
                    {isId ? 'Berlaku hingga: ' : 'Valid until: '}
                    {new Date(currentUser.vipExpiresAt).toLocaleDateString(
                      isId ? 'id-ID' : 'en-US',
                      { day: 'numeric', month: 'short', year: 'numeric' }
                    )}
                  </p>
                ) : (
                  <p className="mt-1 font-mono text-[11px] font-semibold">
                    {isId ? 'Masa aktif: Selamanya' : 'Validity: Lifetime'}
                  </p>
                )}
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="h-10 w-full cursor-pointer rounded-lg bg-slate-900 text-xs font-semibold text-white dark:bg-indigo-600"
            >
              {isId ? 'Lanjutkan Membaca' : 'Continue Reading'}
            </button>
          </div>
        ) : (
          <form onSubmit={handleActivateVip} className="mt-5 space-y-4">
            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => setPlan('monthly')}
                className={`cursor-pointer rounded-xl border p-3 text-left transition-colors ${
                  plan === 'monthly'
                    ? 'border-indigo-600 bg-indigo-50/70 dark:border-indigo-500 dark:bg-indigo-950/40'
                    : 'border-slate-200 hover:bg-slate-50 dark:border-slate-800'
                }`}
              >
                <span className="text-xs font-bold text-slate-900 dark:text-white">
                  {isId ? 'Paket Bulanan' : 'Monthly Plan'}
                </span>
                <p className="mt-1 font-mono text-sm font-bold text-indigo-600 tabular-nums dark:text-indigo-400">
                  {settings.vipMonthlyPrice || 'Rp 29.000'}
                </p>
                <span className="text-[11px] text-slate-500">
                  {isId ? 'Per 30 hari' : 'Per 30 days'}
                </span>
              </button>

              <button
                type="button"
                onClick={() => setPlan('annual')}
                className={`cursor-pointer rounded-xl border p-3 text-left transition-colors ${
                  plan === 'annual'
                    ? 'border-indigo-600 bg-indigo-50/70 dark:border-indigo-500 dark:bg-indigo-950/40'
                    : 'border-slate-200 hover:bg-slate-50 dark:border-slate-800'
                }`}
              >
                <span className="text-xs font-bold text-slate-900 dark:text-white">
                  {isId ? 'Paket Tahunan' : 'Annual Plan'}
                </span>
                <p className="mt-1 font-mono text-sm font-bold text-indigo-600 tabular-nums dark:text-indigo-400">
                  {isId ? 'Hemat 2 Bulan' : 'Save 2 Months'}
                </p>
                <span className="text-[11px] text-slate-500">
                  {isId ? 'Akses penuh 12 bulan' : '12 months ad-free'}
                </span>
              </button>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                {isId ? 'Metode Pembayaran' : 'Payment Method'}
              </label>
              <div className="grid grid-cols-3 gap-2">
                {(
                  [
                    { id: 'qris', label: 'QRIS / E-Wallet' },
                    { id: 'va', label: 'Virtual Account' },
                    { id: 'card', label: 'Debit / Credit' },
                  ] as const
                ).map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setPaymentMethod(m.id)}
                    className={`cursor-pointer rounded-lg border py-2 text-center text-[11px] font-semibold transition-colors ${
                      paymentMethod === m.id
                        ? 'border-indigo-600 bg-indigo-50 text-indigo-700 dark:border-indigo-500 dark:bg-indigo-950/50 dark:text-indigo-300'
                        : 'border-slate-200 text-slate-600 dark:border-slate-700 dark:text-slate-300'
                    }`}
                  >
                    {m.label}
                  </button>
                ))}
              </div>
            </div>

            {error && (
              <p className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700 dark:border-rose-900 dark:bg-rose-950/60 dark:text-rose-300">
                {error}
              </p>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="inline-flex h-10 w-full cursor-pointer items-center justify-center gap-2 rounded-lg bg-indigo-600 text-xs font-semibold text-white transition-colors hover:bg-indigo-700 disabled:opacity-50"
            >
              <Crown className="h-3.5 w-3.5" />
              {!currentUser
                ? isId
                  ? 'Masuk / Daftar untuk Aktifkan VIP'
                  : 'Sign In / Register to Upgrade'
                : submitting
                ? isId
                  ? 'Mengaktifkan...'
                  : 'Activating...'
                : isId
                ? 'Aktifkan VIP Bebas Iklan'
                : 'Activate VIP Ad-Free'}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
