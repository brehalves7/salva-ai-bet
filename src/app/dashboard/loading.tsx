/** Esqueleto exibido enquanto o painel e o Raio-X carregam do banco. */
export default function DashboardLoading() {
  return (
    <div className="space-y-8 animate-pulse" aria-busy="true" aria-label="Carregando">
      <div className="space-y-3 border-b border-zinc-800/80 pb-6">
        <div className="h-3 w-32 rounded bg-zinc-800" />
        <div className="h-8 w-64 rounded-lg bg-zinc-800" />
        <div className="h-4 w-80 max-w-full rounded bg-zinc-900" />
      </div>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className="h-32 rounded-2xl border border-zinc-800 bg-zinc-900/80" />
        ))}
      </div>
      <div className="rounded-2xl border border-zinc-800 bg-zinc-900/80">
        <div className="h-16 border-b border-zinc-800" />
        {Array.from({ length: 5 }).map((_, i) => (
          <div key={i} className="flex items-center gap-4 border-b border-zinc-800/70 px-5 py-4 last:border-0">
            <div className="h-4 flex-1 rounded bg-zinc-800" />
            <div className="h-4 w-16 rounded bg-zinc-800" />
            <div className="h-4 w-20 rounded bg-zinc-800" />
          </div>
        ))}
      </div>
    </div>
  );
}
