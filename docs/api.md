# API Reference

## `createRaceSafeTask(handler, options?)`

Creates a task where only the latest run can produce a successful result.

```ts
const task = createRaceSafeTask(async (context, ...args) => {
  // your async code
})
```

Returns:

```ts
{
  run,
  runOrThrow,
  cancel,
  getState,
  subscribe,
}
```

## `createLatestTask(handler, options?)`

Alias for `createRaceSafeTask` with `cancelPrevious: true`.

```ts
const task = createLatestTask(async ({ signal }, id: string) => {
  return fetch(`/api/items/${id}`, { signal }).then(r => r.json())
})
```

## `task.run(...args)`

Runs the task and returns a typed result object.

```ts
const result = await task.run('vue')
```

Possible results:

```ts
type TaskRunResult<T> =
  | { ok: true; status: 'success'; data: T; runId: number }
  | { ok: false; status: 'error'; error: unknown; runId: number }
  | { ok: false; status: 'aborted'; error: unknown; runId: number }
  | { ok: false; status: 'stale'; runId: number; latestRunId: number }
```

## `task.runOrThrow(...args)`

Runs the task and returns successful data directly.

Throws when the task fails, is aborted or becomes stale.

```ts
const data = await task.runOrThrow('vue')
```

## `task.cancel(reason?)`

Aborts the active run.

```ts
task.cancel()
```

## `task.getState()`

Returns the current task state.

```ts
const state = task.getState()

state.status
state.isRunning
state.data
```

## `task.subscribe(listener)`

Subscribes to state updates.

```ts
const unsubscribe = task.subscribe(state => {
  console.log(state.status)
})

unsubscribe()
```

## `TaskContext`

The first argument passed to the handler.

```ts
type TaskContext = {
  signal: AbortSignal
  runId: number
  isLatest: () => boolean
  throwIfStale: () => void
}
```

## `abortableSleep(ms, signal?)`

Abortable timeout helper.

```ts
await abortableSleep(1000, context.signal)
```

## `isAbortError(error)`

Checks whether an error is an AbortError.

```ts
if (isAbortError(error)) {
  return
}
```

## `createAbortError(message?)`

Creates an AbortError-compatible `DOMException`.

```ts
throw createAbortError('Canceled')
```
