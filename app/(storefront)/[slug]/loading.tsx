export default function StorefrontLoading() {
  return (
    <div className="min-h-screen bg-surface pt-16 animate-pulse">
      <div className="h-72 sm:h-80 bg-slate-200 w-full" />
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-12 -mt-20 space-y-8 pb-16">
        <div className="bg-white rounded-xl p-6 lg:p-8 shadow-md border border-slate-100 flex flex-col sm:flex-row gap-6">
          <div className="w-24 h-24 rounded-xl bg-slate-200 shrink-0" />
          <div className="space-y-3 flex-1">
            <div className="h-6 w-64 bg-slate-200 rounded" />
            <div className="h-4 w-48 bg-slate-100 rounded" />
            <div className="h-4 w-full max-w-xl bg-slate-100 rounded" />
          </div>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {[1, 2, 3].map((idx) => (
            <div key={idx} className="bg-white rounded-xl p-4 shadow-sm space-y-4">
              <div className="h-48 bg-slate-200 rounded-lg" />
              <div className="h-5 w-3/4 bg-slate-200 rounded" />
              <div className="h-10 w-full bg-slate-100 rounded-lg" />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
