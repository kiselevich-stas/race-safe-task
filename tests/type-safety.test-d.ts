import { createRaceSafeTask, type TaskRunResult } from '../src/index'

const searchTask = createRaceSafeTask(async (_context, query: string, limit: number) => {
  return [{ query, limit }]
})

searchTask.run('vue', 10)

// @ts-expect-error second argument must be number
searchTask.run('vue', '10')

// @ts-expect-error first argument must be string
searchTask.run(123, 10)

async function useResult() {
  const result = await searchTask.run('nuxt', 20)

  if (result.ok) {
    result.data[0]?.query.toUpperCase()
    result.data[0]?.limit.toFixed()
  }
}

type SearchResult = Awaited<ReturnType<typeof searchTask.run>>

const _result: TaskRunResult<Array<{ query: string; limit: number }>> = {} as SearchResult

const noArgTask = createRaceSafeTask(async () => 123)
noArgTask.run()

// @ts-expect-error no arguments expected
noArgTask.run('extra')
