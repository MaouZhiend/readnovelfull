import { BookPlus, Globe, Image as ImageIcon, Languages, Save, Upload, X } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import type { NovelWithMeta, SiteLanguage, UserAccount } from '../types';
import { api } from '../utils/api';
import { TRANSLATE_LANGUAGES } from '../utils/translateLanguages';
import { AccountAvatar } from './AccountAvatar';

interface AuthorWorkspaceModalProps {
  open: boolean;
  user: UserAccount;
  novels: NovelWithMeta[];
  onClose: () => void;
  onRefreshAll: () => Promise<void>;
  onUserUpdated?: (user: UserAccount) => void;
  language: SiteLanguage;
  onChangeLanguage: (lang: SiteLanguage) => void;
}

export function AuthorWorkspaceModal({
  open,
  user,
  novels,
  onClose,
  onRefreshAll,
  onUserUpdated,
  language,
  onChangeLanguage,
}: AuthorWorkspaceModalProps) {
  const myNovels = useMemo(
    () => novels.filter((n) => n.authorId === user.authorId),
    [novels, user.authorId]
  );

  const [mode, setMode] = useState<'chapter' | 'novel'>(
    myNovels.length > 0 ? 'chapter' : 'novel'
  );
  const [selectedNovelId, setSelectedNovelId] = useState(myNovels[0]?.id || '');

  const [novelTitle, setNovelTitle] = useState('');
  const [novelGenres, setNovelGenres] = useState('Fantasy, Adventure');
  const [novelSynopsis, setNovelSynopsis] = useState('');
  const [novelCoverUrl, setNovelCoverUrl] = useState('');
  const [novelBigCoverUrl, setNovelBigCoverUrl] = useState('');
  const [uploadingKind, setUploadingKind] = useState<'cover' | 'bigCover' | null>(null);

  const [chapterNum, setChapterNum] = useState(1);
  const [chapterTitle, setChapterTitle] = useState('');
  const [chapterContent, setChapterContent] = useState('');
  const [saving, setSaving] = useState(false);
  const [statusMsg, setStatusMsg] = useState('');
  const [translateLangPref, setTranslateLangPref] = useState(
    user.preferredTranslateLanguage || 'site'
  );
  const [savingTranslatePref, setSavingTranslatePref] = useState(false);

  useEffect(() => {
    setTranslateLangPref(user.preferredTranslateLanguage || 'site');
  }, [user.preferredTranslateLanguage]);

  if (!open) return null;

  async function handleTranslateLangChange(nextLang: string) {
    setTranslateLangPref(nextLang);
    setSavingTranslatePref(true);
    setStatusMsg('');
    try {
      const res = await api.updateUserProfile({ preferredTranslateLanguage: nextLang });
      onUserUpdated?.(res.user);
      setStatusMsg(
        language === 'id'
          ? 'Bahasa hasil terjemahan chapter untuk akun penulis berhasil disimpan.'
          : 'Author chapter translation language updated.'
      );
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : 'Gagal menyimpan preferensi bahasa.');
    } finally {
      setSavingTranslatePref(false);
    }
  }

  async function handleCoverUpload(kind: 'cover' | 'bigCover', file?: File | null) {
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setStatusMsg('Format file harus berupa gambar (PNG, JPG, WEBP, GIF).');
      return;
    }
    if (file.size > 4 * 1024 * 1024) {
      setStatusMsg('Ukuran gambar maksimal 4 MB.');
      return;
    }
    setUploadingKind(kind);
    setStatusMsg('');
    try {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = () => reject(new Error('Gagal membaca file gambar.'));
        reader.readAsDataURL(file);
      });
      const res = await api.uploadNovelCover(kind, dataUrl, false);
      if (kind === 'cover') {
        setNovelCoverUrl(res.url);
      } else {
        setNovelBigCoverUrl(res.url);
      }
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : 'Gagal mengunggah gambar.');
    } finally {
      setUploadingKind(null);
    }
  }

  async function handleCreateNovel(e: React.FormEvent) {
    e.preventDefault();
    if (!novelTitle.trim()) return;
    if (!novelCoverUrl.trim()) {
      setStatusMsg('Cover image wajib diunggah terlebih dahulu.');
      return;
    }
    setSaving(true);
    setStatusMsg('');
    try {
      const res = await api.createNovel({
        title: novelTitle.trim(),
        authorId: user.authorId,
        genres: novelGenres
          .split(',')
          .map((g) => g.trim())
          .filter(Boolean),
        synopsis: novelSynopsis.trim(),
        coverUrl: novelCoverUrl.trim(),
        bigCoverUrl: novelBigCoverUrl.trim() || undefined,
      });
      await onRefreshAll();
      setSelectedNovelId(res.novel.id);
      setNovelTitle('');
      setNovelSynopsis('');
      setNovelCoverUrl('');
      setNovelBigCoverUrl('');
      setMode('chapter');
      setStatusMsg(`Novel "${res.novel.title}" berhasil dibuat. Silakan tulis bab pertama.`);
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : 'Gagal membuat novel.');
    } finally {
      setSaving(false);
    }
  }

  async function handlePublishChapter(e: React.FormEvent) {
    e.preventDefault();
    const targetId = selectedNovelId || myNovels[0]?.id;
    if (!targetId || !chapterContent.trim()) return;
    setSaving(true);
    setStatusMsg('');
    try {
      const res = await api.createChapter(targetId, {
        number: chapterNum,
        title: chapterTitle.trim() || `Chapter ${chapterNum}`,
        content: chapterContent,
        status: 'published',
      });
      await onRefreshAll();
      setChapterTitle('');
      setChapterContent('');
      setChapterNum((n) => n + 1);
      setStatusMsg(
        `Chapter ${res.chapter.number} diterbitkan dan notifikasi pembaca telah dikirim.`
      );
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : 'Gagal menerbitkan bab.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-label="Author Writing Workspace"
    >
      <div className="max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-2xl border border-slate-200 bg-white p-6 shadow-xl dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center justify-between gap-3 border-b border-slate-200 pb-4 dark:border-slate-800">
          <div className="flex items-center gap-3 min-w-0">
            <AccountAvatar user={user} size="md" />
            <div className="min-w-0">
              <h2 className="font-serif text-lg font-bold text-slate-900 dark:text-white">
                {language === 'id' ? 'Workspace Penulis Terverifikasi' : 'Verified Author Workspace'}
              </h2>
              <p className="truncate text-xs text-slate-500 dark:text-slate-400">
                {user.name} ·{' '}
                {language === 'id'
                  ? 'Kelola novel dan terbitkan bab baru langsung ke pembaca.'
                  : 'Manage your series and publish new chapters directly to readers.'}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <div className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 p-1 dark:border-slate-700 dark:bg-slate-800">
              <Globe className="ml-1 h-3.5 w-3.5 text-slate-400" />
              {(['en', 'id'] as const).map((lang) => (
                <button
                  key={lang}
                  type="button"
                  onClick={() => onChangeLanguage(lang)}
                  className={`cursor-pointer rounded px-2 py-0.5 text-[11px] font-semibold uppercase ${
                    language === lang
                      ? 'bg-indigo-600 text-white'
                      : 'text-slate-500 hover:text-slate-900 dark:text-slate-300'
                  }`}
                >
                  {lang}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={onClose}
              className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="mt-4 flex gap-2">
          <button
            type="button"
            onClick={() => setMode('chapter')}
            className={`cursor-pointer rounded-lg px-3 py-1.5 text-xs font-semibold ${
              mode === 'chapter'
                ? 'bg-indigo-600 text-white'
                : 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300'
            }`}
          >
            Terbitkan Chapter
          </button>
          <button
            type="button"
            onClick={() => setMode('novel')}
            className={`inline-flex cursor-pointer items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold ${
              mode === 'novel'
                ? 'bg-indigo-600 text-white'
                : 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300'
            }`}
          >
            <BookPlus className="h-3.5 w-3.5" />
            Buat Novel Baru
          </button>
        </div>

        {/* Author Chapter Translation Language Setting */}
        <div className="mt-3 flex flex-col gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2.5 sm:flex-row sm:items-center sm:justify-between dark:border-slate-700 dark:bg-slate-800/60">
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200">
            <Languages className="h-3.5 w-3.5 text-indigo-600 dark:text-indigo-400" />
            {language === 'id' ? 'Bahasa Translate Chapter:' : 'Chapter Translate Language:'}
          </span>
          <select
            value={translateLangPref}
            disabled={savingTranslatePref}
            onChange={(e) => void handleTranslateLangChange(e.target.value)}
            className="h-8 rounded-md border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-800 focus:border-indigo-500 focus:outline-none disabled:opacity-60 dark:border-slate-600 dark:bg-slate-900 dark:text-slate-100"
          >
            <option value="site">
              {language === 'id' ? 'Ikuti Bahasa Website (Default)' : 'Follow Website Language (Default)'}
            </option>
            {TRANSLATE_LANGUAGES.map((opt) => (
              <option key={opt.code} value={opt.code}>
                {language === 'id' ? opt.labelId : opt.labelEn}
              </option>
            ))}
          </select>
        </div>

        {statusMsg && (
          <p className="mt-3 rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-2 text-xs text-indigo-800 dark:border-indigo-900 dark:bg-indigo-950/60 dark:text-indigo-200">
            {statusMsg}
          </p>
        )}

        {mode === 'novel' ? (
          <form onSubmit={handleCreateNovel} className="mt-4 space-y-3">
            <input
              type="text"
              required
              value={novelTitle}
              onChange={(e) => setNovelTitle(e.target.value)}
              placeholder="Judul Novel Baru"
              className="h-10 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 text-sm dark:border-slate-700 dark:bg-slate-800"
            />
            <input
              type="text"
              value={novelGenres}
              onChange={(e) => setNovelGenres(e.target.value)}
              placeholder="Genre (pisahkan dengan koma)"
              className="h-10 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 text-sm dark:border-slate-700 dark:bg-slate-800"
            />

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 dark:border-slate-700 dark:bg-slate-800/50">
                <p className="mb-2 text-xs font-semibold text-slate-700 dark:text-slate-200">
                  Cover Image <span className="text-rose-500">(Wajib)</span>
                </p>
                <div className="flex items-center gap-3">
                  <div className="h-16 w-12 shrink-0 overflow-hidden rounded border border-slate-200 bg-white dark:border-slate-700 dark:bg-slate-900">
                    {novelCoverUrl ? (
                      <img src={novelCoverUrl} alt="Cover" className="h-full w-full object-cover" />
                    ) : (
                      <div className="flex h-full w-full items-center justify-center text-slate-400">
                        <ImageIcon className="h-4 w-4" />
                      </div>
                    )}
                  </div>
                  <label className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-md border border-slate-300 bg-white px-2.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-600 dark:bg-slate-900 dark:text-slate-200">
                    <Upload className="h-3.5 w-3.5" />
                    {uploadingKind === 'cover' ? 'Mengunggah...' : 'Upload Cover'}
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp,image/gif"
                      disabled={uploadingKind !== null}
                      onChange={(e) => {
                        void handleCoverUpload('cover', e.target.files?.[0]);
                        e.target.value = '';
                      }}
                      className="sr-only"
                    />
                  </label>
                </div>
              </div>

              <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 dark:border-slate-700 dark:bg-slate-800/50">
                <div className="mb-2 flex items-center justify-between">
                  <p className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                    Big Cover <span className="text-slate-400">(Opsional)</span>
                  </p>
                  {novelBigCoverUrl && (
                    <button
                      type="button"
                      onClick={() => setNovelBigCoverUrl('')}
                      className="cursor-pointer text-[11px] text-rose-500 hover:underline"
                    >
                      Hapus
                    </button>
                  )}
                </div>
                <div className="flex items-center gap-3">
                  <div className="h-16 w-24 shrink-0 overflow-hidden rounded border border-slate-200 bg-white dark:border-slate-700 dark:bg-slate-900">
                    {novelBigCoverUrl ? (
                      <img
                        src={novelBigCoverUrl}
                        alt="Big cover"
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <div className="flex h-full w-full items-center justify-center text-slate-400">
                        <ImageIcon className="h-4 w-4" />
                      </div>
                    )}
                  </div>
                  <label className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-md border border-slate-300 bg-white px-2.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-600 dark:bg-slate-900 dark:text-slate-200">
                    <Upload className="h-3.5 w-3.5" />
                    {uploadingKind === 'bigCover' ? 'Mengunggah...' : 'Upload'}
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp,image/gif"
                      disabled={uploadingKind !== null}
                      onChange={(e) => {
                        void handleCoverUpload('bigCover', e.target.files?.[0]);
                        e.target.value = '';
                      }}
                      className="sr-only"
                    />
                  </label>
                </div>
              </div>
            </div>

            <textarea
              rows={3}
              required
              value={novelSynopsis}
              onChange={(e) => setNovelSynopsis(e.target.value)}
              placeholder="Sinopsis cerita..."
              className="w-full rounded-lg border border-slate-200 bg-slate-50 p-3 text-sm dark:border-slate-700 dark:bg-slate-800"
            />
            <button
              type="submit"
              disabled={saving || uploadingKind !== null}
              className="h-10 cursor-pointer rounded-lg bg-indigo-600 px-5 text-xs font-semibold text-white disabled:opacity-50"
            >
              {saving ? 'Menyimpan...' : 'Simpan Novel'}
            </button>
          </form>
        ) : myNovels.length === 0 ? (
          <div className="mt-6 rounded-xl border border-dashed border-slate-300 p-6 text-center text-xs text-slate-500 dark:border-slate-700">
            Anda belum memiliki seri novel. Klik &ldquo;Buat Novel Baru&rdquo; untuk memulai.
          </div>
        ) : (
          <form onSubmit={handlePublishChapter} className="mt-4 space-y-3">
            <select
              value={selectedNovelId || myNovels[0]?.id}
              onChange={(e) => setSelectedNovelId(e.target.value)}
              className="h-10 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 text-sm dark:border-slate-700 dark:bg-slate-800"
            >
              {myNovels.map((n) => (
                <option key={n.id} value={n.id}>
                  {n.title}
                </option>
              ))}
            </select>

            <div className="grid grid-cols-3 gap-3">
              <input
                type="number"
                min={1}
                value={chapterNum}
                onChange={(e) => setChapterNum(Number(e.target.value))}
                className="h-10 rounded-lg border border-slate-200 bg-slate-50 px-3 font-mono text-sm dark:border-slate-700 dark:bg-slate-800"
              />
              <input
                type="text"
                required
                value={chapterTitle}
                onChange={(e) => setChapterTitle(e.target.value)}
                placeholder="Judul Chapter"
                className="col-span-2 h-10 rounded-lg border border-slate-200 bg-slate-50 px-3 text-sm dark:border-slate-700 dark:bg-slate-800"
              />
            </div>

            <textarea
              rows={7}
              required
              value={chapterContent}
              onChange={(e) => setChapterContent(e.target.value)}
              placeholder="Tulis isi chapter di sini..."
              className="w-full rounded-lg border border-slate-200 bg-slate-50 p-3 font-serif text-sm dark:border-slate-700 dark:bg-slate-800"
            />

            <button
              type="submit"
              disabled={saving}
              className="inline-flex h-10 cursor-pointer items-center gap-2 rounded-lg bg-indigo-600 px-5 text-xs font-semibold text-white"
            >
              <Save className="h-3.5 w-3.5" />
              {saving ? 'Menerbitkan...' : 'Terbitkan & Kirim Notifikasi'}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
