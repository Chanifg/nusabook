export default function BookingCheckoutLoading() {
  return (
    <div className="min-h-screen bg-surface pt-20 pb-16 animate-pulse">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-10 space-y-6">
        <div className="h-12 w-full bg-white rounded-2xl border border-slate-100" />
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
          <div className="lg:col-span-7 space-y-6">
            <div className="bg-white rounded-2xl p-6 space-y-4 border border-slate-100">
              <div className="h-6 w-52 bg-slate-200 rounded" />
              <div className="h-11 w-full bg-slate-100 rounded-xl" />
              <div className="h-11 w-full bg-slate-100 rounded-xl" />
              <div className="h-11 w-full bg-slate-100 rounded-xl" />
            </div>
            <div className="bg-white rounded-2xl p-6 space-y-4 border border-slate-100">
              <div className="h-6 w-48 bg-slate-200 rounded" />
              <div className="h-24 w-full bg-slate-100 rounded-xl" />
            </div>
          </div>
          <div className="lg:col-span-5">
            <div className="bg-white rounded-2xl p-6 space-y-4 border border-slate-100">
              <div className="h-36 w-full bg-slate-200 rounded-xl" />
              <div className="h-5 w-3/4 bg-slate-200 rounded" />
              <div className="h-12 w-full bg-orange-200 rounded-xl" />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
