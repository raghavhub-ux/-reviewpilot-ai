export default function Loading() {
  return (
    <div role="status" className="space-y-5 p-8 animate-pulse">
      <p>Loading your workspace…</p>
      <div className="panel h-24" />
      <div className="panel h-64" />
    </div>
  );
}
