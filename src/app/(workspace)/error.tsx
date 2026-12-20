"use client";
export default function WorkspaceError({ reset }: { reset: () => void }) {
  return (
    <div className="panel p-8" role="alert">
      Workspace unavailable. <button onClick={reset}>Retry</button>
    </div>
  );
}
