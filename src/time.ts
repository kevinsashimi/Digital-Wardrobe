/** Rejects if the work gets no answer in time, naming what was being done. */
export function inTime<T>(work: Promise<T>, ms: number, doing: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout>
  const late = new Promise<never>((_, no) => {
    timer = setTimeout(() => no(new Error(`No answer after ${ms / 1000} seconds while ${doing}.`)), ms)
  })
  return Promise.race([work, late]).finally(() => clearTimeout(timer))
}
