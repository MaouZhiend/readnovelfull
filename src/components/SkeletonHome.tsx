export function SkeletonHome() {
  return (
    <div
      className="mx-auto max-w-[1280px] px-4 py-8 sm:px-6 lg:px-8"
      aria-busy="true"
      aria-label="Loading latest webnovel releases"
    >
      {/* Toolbar skeleton */}
      <div className="mb-8 flex flex-col gap-4 border-b border-slate-200 pb-5 sm:flex-row sm:items-center sm:justify-between dark:border-slate-800">
        <div className="h-10 w-full rounded-lg sm:w-80 skeleton-shimmer" />
        <div className="flex items-center gap-2">
          <div className="h-9 w-24 rounded-lg skeleton-shimmer" />
          <div className="h-9 w-24 rounded-lg skeleton-shimmer" />
          <div className="h-9 w-24 rounded-lg skeleton-shimmer" />
        </div>
      </div>

      {/* Featured Spotlight Skeleton */}
      <div className="mb-10 rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
        <div className="grid grid-cols-1 gap-6 md:grid-cols-12">
          <div className="md:col-span-3">
            <div className="aspect-[3/4] w-full max-w-[210px] rounded-lg skeleton-shimmer" />
          </div>
          <div className="flex flex-col justify-center space-y-4 md:col-span-9">
            <div className="h-4 w-44 rounded skeleton-shimmer" />
            <div className="h-8 w-3/4 rounded skeleton-shimmer" />
            <div className="space-y-2">
              <div className="h-4 w-full rounded skeleton-shimmer" />
              <div className="h-4 w-11/12 rounded skeleton-shimmer" />
              <div className="h-4 w-2/3 rounded skeleton-shimmer" />
            </div>
            <div className="flex gap-3 pt-2">
              <div className="h-10 w-36 rounded-lg skeleton-shimmer" />
              <div className="h-10 w-32 rounded-lg skeleton-shimmer" />
            </div>
          </div>
        </div>
      </div>

      {/* LazyGirlTranslations Two-Column Feed + Sidebar Skeleton */}
      <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
        {/* Main Column: Latest Updates */}
        <div className="space-y-4 lg:col-span-8">
          <div className="flex items-center justify-between pb-2">
            <div className="h-6 w-48 rounded skeleton-shimmer" />
            <div className="h-4 w-24 rounded skeleton-shimmer" />
          </div>

          {[0, 1, 2, 3, 4].map((row) => (
            <div
              key={row}
              className="flex gap-4 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900"
            >
              <div className="h-28 w-20 shrink-0 rounded-lg skeleton-shimmer" />
              <div className="flex-1 space-y-3">
                <div className="h-5 w-3/5 rounded skeleton-shimmer" />
                <div className="h-3.5 w-2/5 rounded skeleton-shimmer" />
                <div className="space-y-2 pt-1">
                  <div className="h-7 w-full rounded-md skeleton-shimmer" />
                  <div className="h-7 w-full rounded-md skeleton-shimmer" />
                </div>
              </div>
            </div>
          ))}
        </div>

        {/* Right Sidebar Widgets */}
        <aside className="space-y-6 lg:col-span-4">
          <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
            <div className="mb-4 h-5 w-40 rounded skeleton-shimmer" />
            <div className="space-y-3">
              <div className="h-16 w-full rounded-lg skeleton-shimmer" />
              <div className="h-16 w-full rounded-lg skeleton-shimmer" />
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
            <div className="mb-4 h-5 w-36 rounded skeleton-shimmer" />
            <div className="space-y-3">
              {[0, 1, 2, 3].map((idx) => (
                <div key={idx} className="flex items-center gap-3">
                  <div className="h-12 w-9 shrink-0 rounded skeleton-shimmer" />
                  <div className="flex-1 space-y-2">
                    <div className="h-4 w-4/5 rounded skeleton-shimmer" />
                    <div className="h-3 w-1/2 rounded skeleton-shimmer" />
                  </div>
                </div>
              ))}
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
}
