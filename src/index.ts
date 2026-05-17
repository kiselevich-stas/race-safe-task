export type MaybePromise<T> = T | Promise<T>

export type TaskStatus = 'idle' | 'running' | 'success' | 'error' | 'aborted'

export type TaskContext = {
  /** Signal for canceling the current run. Pass it to fetch or your own abortable code. */
  signal: AbortSignal
  /** Monotonic run id. Useful for logs and debugging. */
  runId: number
  /** Returns true when this run is still the latest run. */
  isLatest: () => boolean
  /** Throws a DOMException AbortError when this run is no longer latest or was aborted. */
  throwIfStale: () => void
}

export type TaskState<TResult = unknown> = {
  status: TaskStatus
  runId: number
  latestRunId: number
  isRunning: boolean
  isIdle: boolean
  isSuccess: boolean
  isError: boolean
  isAborted: boolean
  data: TResult | undefined
  error: unknown
}

export type TaskSuccess<TResult> = {
  ok: true
  status: 'success'
  data: TResult
  runId: number
}

export type TaskError = {
  ok: false
  status: 'error'
  error: unknown
  runId: number
}

export type TaskAborted = {
  ok: false
  status: 'aborted'
  error: unknown
  runId: number
}

export type TaskStale = {
  ok: false
  status: 'stale'
  runId: number
  latestRunId: number
}

export type TaskRunResult<TResult> =
  | TaskSuccess<TResult>
  | TaskError
  | TaskAborted
  | TaskStale

export type RaceSafeTaskOptions<TResult = unknown> = {
  /** Abort the previous run when a new run starts. Defaults to true. */
  cancelPrevious?: boolean
  /** Abort a run after this many milliseconds. Disabled by default. */
  timeout?: number
  /** Keep the last successful data in state when a new run starts. Defaults to true. */
  keepPreviousData?: boolean
  /** Treat a thrown value as an abort error. */
  isAbortError?: (error: unknown) => boolean
  onSuccess?: (data: TResult, runId: number) => void
  onError?: (error: unknown, runId: number) => void
  onAbort?: (error: unknown, runId: number) => void
  onStale?: (runId: number, latestRunId: number) => void
}

export type RaceSafeTask<TArgs extends readonly unknown[], TResult> = {
  run: (...args: TArgs) => Promise<TaskRunResult<TResult>>
  runOrThrow: (...args: TArgs) => Promise<TResult>
  cancel: (reason?: unknown) => void
  getState: () => TaskState<TResult>
  subscribe: (listener: (state: TaskState<TResult>) => void) => () => void
}

type InternalState<TResult> = {
  status: TaskStatus
  runId: number
  latestRunId: number
  data: TResult | undefined
  error: unknown
}

const DEFAULT_ABORT_MESSAGE = 'Task was aborted'
const STALE_MESSAGE = 'Task result is stale'

export function createRaceSafeTask<TArgs extends readonly unknown[], TResult>(
  handler: (context: TaskContext, ...args: TArgs) => MaybePromise<TResult>,
  options: RaceSafeTaskOptions<TResult> = {},
): RaceSafeTask<TArgs, TResult> {
  let latestRunId = 0
  let activeController: AbortController | undefined
  let timeoutId: ReturnType<typeof setTimeout> | undefined

  const listeners = new Set<(state: TaskState<TResult>) => void>()

  const state: InternalState<TResult> = {
    status: 'idle',
    runId: 0,
    latestRunId: 0,
    data: undefined,
    error: undefined,
  }

  const emit = () => {
    const publicState = toPublicState(state)
    listeners.forEach(listener => listener(publicState))
  }

  const setState = (patch: Partial<InternalState<TResult>>) => {
    Object.assign(state, patch)
    emit()
  }

  const clearActiveTimeout = () => {
    if (timeoutId !== undefined) {
      clearTimeout(timeoutId)
      timeoutId = undefined
    }
  }

  const abortActiveController = (reason?: unknown) => {
    if (activeController && !activeController.signal.aborted) {
      activeController.abort(reason ?? createAbortError(DEFAULT_ABORT_MESSAGE))
    }
  }

  const run = async (...args: TArgs): Promise<TaskRunResult<TResult>> => {
    if (options.cancelPrevious ?? true) {
      abortActiveController(createAbortError('Task was superseded by a newer run'))
    }

    clearActiveTimeout()

    const runId = ++latestRunId
    const controller = new AbortController()
    activeController = controller

    state.latestRunId = latestRunId

    if (options.timeout !== undefined) {
      timeoutId = setTimeout(() => {
        if (!controller.signal.aborted) {
          controller.abort(createAbortError(`Task timed out after ${options.timeout}ms`))
        }
      }, options.timeout)
    }

    setState({
      status: 'running',
      runId,
      latestRunId,
      error: undefined,
      data: options.keepPreviousData ?? true ? state.data : undefined,
    })

    const context: TaskContext = {
      signal: controller.signal,
      runId,
      isLatest: () => runId === latestRunId && !controller.signal.aborted,
      throwIfStale: () => {
        if (controller.signal.aborted) {
          throw getAbortReason(controller.signal)
        }

        if (runId !== latestRunId) {
          throw createAbortError(STALE_MESSAGE)
        }
      },
    }

    try {
      const data = await handler(context, ...args)

      if (runId !== latestRunId) {
        options.onStale?.(runId, latestRunId)
        return {
          ok: false,
          status: 'stale',
          runId,
          latestRunId,
        }
      }

      if (controller.signal.aborted) {
        const error = getAbortReason(controller.signal)
        setState({ status: 'aborted', runId, latestRunId, error })
        options.onAbort?.(error, runId)
        return {
          ok: false,
          status: 'aborted',
          error,
          runId,
        }
      }

      clearActiveTimeout()
      setState({ status: 'success', runId, latestRunId, data, error: undefined })
      options.onSuccess?.(data, runId)

      return {
        ok: true,
        status: 'success',
        data,
        runId,
      }
    } catch (error) {
      if (runId !== latestRunId) {
        options.onStale?.(runId, latestRunId)
        return {
          ok: false,
          status: 'stale',
          runId,
          latestRunId,
        }
      }

      if (isAbortError(error, options.isAbortError) || controller.signal.aborted) {
        const abortError = controller.signal.aborted ? getAbortReason(controller.signal) : error
        clearActiveTimeout()
        setState({ status: 'aborted', runId, latestRunId, error: abortError })
        options.onAbort?.(abortError, runId)
        return {
          ok: false,
          status: 'aborted',
          error: abortError,
          runId,
        }
      }

      clearActiveTimeout()
      setState({ status: 'error', runId, latestRunId, error })
      options.onError?.(error, runId)

      return {
        ok: false,
        status: 'error',
        error,
        runId,
      }
    } finally {
      if (activeController === controller) {
        activeController = undefined
        clearActiveTimeout()
      }
    }
  }

  const runOrThrow = async (...args: TArgs): Promise<TResult> => {
    const result = await run(...args)

    if (result.ok) {
      return result.data
    }

    if (result.status === 'stale') {
      throw createAbortError(STALE_MESSAGE)
    }

    throw result.error
  }

  const cancel = (reason?: unknown) => {
    abortActiveController(reason ?? createAbortError(DEFAULT_ABORT_MESSAGE))
  }

  const getState = () => toPublicState(state)

  const subscribe = (listener: (state: TaskState<TResult>) => void) => {
    listeners.add(listener)
    listener(getState())

    return () => {
      listeners.delete(listener)
    }
  }

  return {
    run,
    runOrThrow,
    cancel,
    getState,
    subscribe,
  }
}

export function createLatestTask<TArgs extends readonly unknown[], TResult>(
  handler: (context: TaskContext, ...args: TArgs) => MaybePromise<TResult>,
  options: RaceSafeTaskOptions<TResult> = {},
): RaceSafeTask<TArgs, TResult> {
  return createRaceSafeTask(handler, {
    cancelPrevious: true,
    ...options,
  })
}

export async function abortableSleep(ms: number, signal?: AbortSignal): Promise<void> {
  if (signal?.aborted) {
    throw getAbortReason(signal)
  }

  await new Promise<void>((resolve, reject) => {
    const timeout = setTimeout(() => {
      cleanup()
      resolve()
    }, ms)

    const onAbort = () => {
      cleanup()
      reject(signal ? getAbortReason(signal) : createAbortError(DEFAULT_ABORT_MESSAGE))
    }

    const cleanup = () => {
      clearTimeout(timeout)
      signal?.removeEventListener('abort', onAbort)
    }

    signal?.addEventListener('abort', onAbort, { once: true })
  })
}

export function isAbortError(
  error: unknown,
  customMatcher?: (error: unknown) => boolean,
): boolean {
  if (customMatcher?.(error)) {
    return true
  }

  if (error instanceof DOMException && error.name === 'AbortError') {
    return true
  }

  if (isObject(error) && error.name === 'AbortError') {
    return true
  }

  return false
}

export function createAbortError(message = DEFAULT_ABORT_MESSAGE): DOMException {
  if (typeof DOMException !== 'undefined') {
    return new DOMException(message, 'AbortError')
  }

  const error = new Error(message) as Error & { name: 'AbortError' }
  error.name = 'AbortError'
  return error as unknown as DOMException
}

function toPublicState<TResult>(state: InternalState<TResult>): TaskState<TResult> {
  return {
    ...state,
    isRunning: state.status === 'running',
    isIdle: state.status === 'idle',
    isSuccess: state.status === 'success',
    isError: state.status === 'error',
    isAborted: state.status === 'aborted',
  }
}

function getAbortReason(signal: AbortSignal): unknown {
  return signal.reason ?? createAbortError(DEFAULT_ABORT_MESSAGE)
}

function isObject(value: unknown): value is { name?: unknown } {
  return typeof value === 'object' && value !== null
}
