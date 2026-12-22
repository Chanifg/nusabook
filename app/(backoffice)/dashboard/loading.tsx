export default function DashboardSubpageLoading() {
  return (
    <div className="flex flex-col w-full gap-6 animate-pulse">
      <div className="h-24 rounded-2xl bg-surface-container-high/70 border border-outline-variant/20" />
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {[1, 2, 3, 4].map((item) => (
          <div
            key={item}
            className="h-28 rounded-2xl bg-surface-container-high/70 border border-outline-variant/20"
          />
        ))}
      </div>
      <div className="h-72 rounded-2xl bg-surface-container-high/70 border border-outline-variant/20" />
    </div>
  );
}
