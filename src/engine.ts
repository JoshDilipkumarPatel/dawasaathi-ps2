/** Share the first initialization across callers, but allow retry after a failed asset request. */
export function cachedEngine<T>(load: () => Promise<T>): () => Promise<T> {
  let pending: Promise<T> | undefined
  return () =>
    (pending ??= load().catch((error) => {
      pending = undefined
      throw error
    }))
}
