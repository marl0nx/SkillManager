/** Minimal Nitro globals so the domain layer can throw HTTP errors under vitest. */
;(globalThis as unknown as { createError: typeof import('h3').createError }).createError = ((input: unknown) => {
  const error = new Error(typeof input === 'string' ? input : String((input as { statusMessage?: string }).statusMessage ?? 'Error')) as Error & Record<string, unknown>
  if (input && typeof input === 'object') Object.assign(error, input)
  return error
}) as typeof import('h3').createError
