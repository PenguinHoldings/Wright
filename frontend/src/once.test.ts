import { describe, it, expect, vi } from 'vitest'
import { once } from './once'

const defer = <T,>() => {
  let resolve!: (v: T) => void, reject!: (e: unknown) => void
  const promise = new Promise<T>((res, rej) => { resolve = res; reject = rej })
  return { promise, resolve, reject }
}

describe('once', () => {
  it('collapses concurrent calls into a single invocation', async () => {
    const d = defer<string>()
    const fn = vi.fn(() => d.promise)
    const load = once(fn)

    const a = load(), b = load(), c = load()
    d.resolve('ok')
    expect(await Promise.all([a, b, c])).toEqual(['ok', 'ok', 'ok'])
    expect(fn).toHaveBeenCalledTimes(1)
  })

  it('serves the resolved result to later callers without refetching', async () => {
    const fn = vi.fn(async () => 'v')
    const load = once(fn)
    await load()
    await load()
    await load()
    expect(fn).toHaveBeenCalledTimes(1)
  })

  it('does NOT cache a rejection — the next call retries', async () => {
    const fn = vi.fn()
      .mockRejectedValueOnce(new Error('backend booting'))
      .mockResolvedValueOnce('recovered')
    const load = once(fn)

    await expect(load()).rejects.toThrow('backend booting')
    await expect(load()).resolves.toBe('recovered')
    expect(fn).toHaveBeenCalledTimes(2)
  })

  it('reset() forces a genuine refetch', async () => {
    const fn = vi.fn(async () => 'v')
    const load = once(fn)
    await load()
    load.reset()
    await load()
    expect(fn).toHaveBeenCalledTimes(2)
  })

  it('a rejection does not poison callers already awaiting it', async () => {
    const d = defer<string>()
    const load = once(() => d.promise)
    const a = load(), b = load()
    d.reject(new Error('nope'))
    await expect(a).rejects.toThrow('nope')
    await expect(b).rejects.toThrow('nope')
  })
})
