export default function PackageDetailLoading() {
  return (
    <div className="min-h-screen bg-surface pt-20 pb-16 animate-pulse">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-12 space-y-6">
        <div className="h-4 w-56 bg-slate-200 rounded" />
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-3">
          <div className="lg:col-span-7 h-72 sm:h-96 bg-slate-200 rounded-2xl" />
          <div className="hidden lg:grid lg:col-span-5 grid-cols-2 gap-3">
            <div className="h-46 bg-slate-200 rounded-xl" />
            <div className="h-46 bg-slate-200 rounded-xl" />
            <div className="h-46 bg-slate-200 rounded-xl" />
            <div className="h-46 bg-slate-200 rounded-xl" />
          </div>
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 pt-4">
          <div className="lg:col-span-7 space-y-4">
            <div className="h-8 w-4/5 bg-slate-200 rounded" />
            <div className="h-4 w-1/2 bg-slate-100 rounded" />
            <div className="bg-white rounded-2xl p-6 space-y-3 border border-slate-100">
              <div className="h-5 w-40 bg-slate-200 rounded" />
              <div className="h-4 w-full bg-slate-100 rounded" />
              <div className="h-4 w-5/6 bg-slate-100 rounded" />
            </div>
          </div>
          <div className="lg:col-span-5">
            <div className="bg-white rounded-2xl p-6 space-y-4 shadow-md border border-slate-100">
              <div className="h-8 w-44 bg-slate-200 rounded" />
              <div className="h-16 w-full bg-slate-100 rounded-xl" />
              <div className="h-16 w-full bg-slate-100 rounded-xl" />
              <div className="h-12 w-full bg-orange-200 rounded-xl" />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
