import { createRaceSafeTask } from '../src/index'

const searchUsers = createRaceSafeTask(async ({ signal }, query: string) => {
  const response = await fetch(`https://example.com/api/users?q=${query}`, {
    signal,
  })

  return response.json() as Promise<Array<{ id: string; name: string }>>
})

const first = searchUsers.run('v')
const second = searchUsers.run('vue')

console.log(await first)
console.log(await second)
