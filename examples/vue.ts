import { ref, watch } from 'vue'
import { createRaceSafeTask } from '../src/index'

type User = {
  id: string
  name: string
}

const query = ref('')
const users = ref<User[]>([])
const error = ref<unknown>()

const searchUsers = createRaceSafeTask(async ({ signal }, query: string) => {
  const response = await fetch(`/api/users?q=${encodeURIComponent(query)}`, {
    signal,
  })

  return response.json() as Promise<User[]>
})

watch(query, async value => {
  const result = await searchUsers.run(value)

  if (result.ok) {
    users.value = result.data
    error.value = undefined
    return
  }

  if (result.status === 'error') {
    error.value = result.error
  }
})
