// Bound stalled auth and data requests without caching per-user responses.
// Preserve the SDK's abort signal, including an aborted page navigation.
export const databaseFetch: typeof fetch = (input, init) => {
  const caller =
    init?.signal ?? (input instanceof Request ? input.signal : null);
  const timeout = AbortSignal.timeout(12000);
  return fetch(input, {
    ...init,
    cache: "no-store",
    signal: caller ? AbortSignal.any([caller, timeout]) : timeout,
  });
};
