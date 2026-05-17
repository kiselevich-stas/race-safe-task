import { describe, expect, it, vi } from 'vitest'
import {
  abortableSleep,
  createAbortError,
  createLatestTask,
  createRaceSafeTask,
  isAbortError,
} from '../src/index'

describe('createRaceSafeTask', () => {
  it('returns a successful result', async () => {
    const task = createRaceSafeTask(async (_context, value: number) => value * 2)

    const result = await task.run(2)

    expect(result).toEqual({ ok: true, status: 'success', data: 4, runId: 1 })
    expect(task.getState().data).toBe(4)
    expect(task.getState().isSuccess).toBe(true)
  })

  it('keeps only the latest result when requests resolve out of order', async () => {
    const task = createRaceSafeTask(
      async (_context, value: string, delay: number) => {
        await abortableSleep(delay)
        return value
      },
      { cancelPrevious: false },
    )

    const first = task.run('old', 30)
    const second = task.run('new', 1)

    await expect(second).resolves.toMatchObject({ ok: true, data: 'new' })
    await expect(first).resolves.toMatchObject({ ok: false, status: 'stale' })
    expect(task.getState().data).toBe('new')
  })

  it('aborts the previous run by default', async () => {
    const aborts: number[] = []

    const task = createRaceSafeTask(async (context, value: string) => {
      context.signal.addEventListener('abort', () => aborts.push(context.runId))
      await abortableSleep(50, context.signal)
      return value
    })

    const first = task.run('old')
    const second = task.run('new')

    await expect(first).resolves.toMatchObject({ ok: false, status: 'stale' })
    task.cancel()
    await expect(second).resolves.toMatchObject({ ok: false, status: 'aborted' })
    expect(aborts).toEqual([1, 2])
  })

  it('supports runOrThrow', async () => {
    const task = createRaceSafeTask(async (_context, value: string) => value.toUpperCase())

    await expect(task.runOrThrow('hello')).resolves.toBe('HELLO')
  })

  it('throws from runOrThrow for errors', async () => {
    const error = new Error('Request failed')
    const task = createRaceSafeTask(async () => {
      throw error
    })

    await expect(task.runOrThrow()).rejects.toBe(error)
    expect(task.getState().isError).toBe(true)
  })

  it('supports timeout', async () => {
    const task = createRaceSafeTask(
      async context => {
        await abortableSleep(50, context.signal)
        return 'done'
      },
      { timeout: 1 },
    )

    const result = await task.run()

    expect(result.ok).toBe(false)
    expect(result.status).toBe('aborted')
    expect(task.getState().isAborted).toBe(true)
  })

  it('supports manual cancel', async () => {
    const task = createRaceSafeTask(async context => {
      await abortableSleep(50, context.signal)
      return 'done'
    })

    const resultPromise = task.run()
    task.cancel(createAbortError('User canceled'))

    const result = await resultPromise

    expect(result.ok).toBe(false)
    expect(result.status).toBe('aborted')
  })

  it('supports subscribers', async () => {
    const listener = vi.fn()
    const task = createRaceSafeTask(async (_context, value: number) => value)

    const unsubscribe = task.subscribe(listener)
    await task.run(1)
    unsubscribe()
    await task.run(2)

    expect(listener).toHaveBeenCalledWith(expect.objectContaining({ status: 'idle' }))
    expect(listener).toHaveBeenCalledWith(expect.objectContaining({ status: 'running' }))
    expect(listener).toHaveBeenCalledWith(expect.objectContaining({ status: 'success', data: 1 }))
    expect(listener).not.toHaveBeenCalledWith(expect.objectContaining({ data: 2 }))
  })

  it('supports callbacks', async () => {
    const onSuccess = vi.fn()
    const onError = vi.fn()
    const onAbort = vi.fn()
    const onStale = vi.fn()

    const task = createRaceSafeTask(
      async (_context, value: string, delay: number) => {
        await abortableSleep(delay)
        return value
      },
      {
        cancelPrevious: false,
        onSuccess,
        onError,
        onAbort,
        onStale,
      },
    )

    const first = task.run('old', 20)
    const second = task.run('new', 1)

    await second
    await first

    expect(onSuccess).toHaveBeenCalledWith('new', 2)
    expect(onStale).toHaveBeenCalledWith(1, 2)
    expect(onError).not.toHaveBeenCalled()
    expect(onAbort).not.toHaveBeenCalled()
  })

  it('supports createLatestTask alias', async () => {
    const task = createLatestTask(async (_context, value: string) => value)

    const result = await task.run('latest')

    expect(result).toMatchObject({ ok: true, data: 'latest' })
  })

  it('detects abort errors', () => {
    expect(isAbortError(createAbortError())).toBe(true)
    expect(isAbortError(new Error('Nope'))).toBe(false)
    expect(isAbortError({ name: 'AbortError' })).toBe(true)
  })

  it('supports throwIfStale inside long custom handlers', async () => {
    const task = createRaceSafeTask(
      async (context, value: string, delay: number) => {
        await abortableSleep(delay)
        context.throwIfStale()
        return value
      },
      { cancelPrevious: false },
    )

    const first = task.run('old', 20)
    const second = task.run('new', 1)

    await expect(second).resolves.toMatchObject({ ok: true, data: 'new' })
    await expect(first).resolves.toMatchObject({ ok: false, status: 'stale' })
  })
})
