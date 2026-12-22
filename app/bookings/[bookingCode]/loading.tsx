export default function BookingDetailLoading() {
  return (
    <div className="min-h-screen bg-surface pt-20 pb-16 animate-pulse">
      <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-10 space-y-6">
        <div className="h-12 w-full bg-white rounded-2xl border border-slate-100" />
        <div className="bg-white rounded-2xl p-6 sm:p-8 space-y-5 border border-slate-100 shadow-sm">
          <div className="flex items-center justify-between">
            <div className="h-6 w-48 bg-slate-200 rounded" />
            <div className="h-7 w-28 bg-slate-200 rounded-full" />
          </div>
          <div className="h-40 w-full bg-slate-100 rounded-xl" />
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="h-20 bg-slate-100 rounded-xl" />
            <div className="h-20 bg-slate-100 rounded-xl" />
          </div>
        </div>
      </div>
    </div>
  );
}
