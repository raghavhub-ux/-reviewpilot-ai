"use client";
export default function WorkspaceError({ retry }: { retry: () => void }) {
  return (
    <div className="panel p-8" role="alert">
      Workspace unavailable. <button onClick={retry}>Retry</button>
    </div>
  );
}
