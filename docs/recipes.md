# Recipes

## Live search

```ts
const searchTask = createRaceSafeTask(async ({ signal }, query: string) => {
  const response = await fetch(`/api/search?q=${query}`, { signal })
  return response.json()
})

async function onInput(query: string) {
  const result = await searchTask.run(query)

  if (result.ok) {
    render(result.data)
  }
}
```

## Route change fetch

```ts
const loadPage = createRaceSafeTask(async ({ signal }, slug: string) => {
  return fetch(`/api/pages/${slug}`, { signal }).then(r => r.json())
})

router.afterEach(async route => {
  const result = await loadPage.run(String(route.params.slug))

  if (result.ok) {
    page.value = result.data
  }
})
```

## Keep previous data while loading

```ts
const task = createRaceSafeTask(loadData, {
  keepPreviousData: true,
})
```

## Clear previous data while loading

```ts
const task = createRaceSafeTask(loadData, {
  keepPreviousData: false,
})
```

## Add timeout

```ts
const task = createRaceSafeTask(loadData, {
  timeout: 3000,
})
```

## Non-abortable promise

```ts
const task = createRaceSafeTask(
  async (_context, value: string, delay: number) => {
    await new Promise(resolve => setTimeout(resolve, delay))
    return value
  },
  {
    cancelPrevious: false,
  },
)
```

The older result will be marked as stale if a newer run exists.

## Autosave latest draft

```ts
const saveDraft = createRaceSafeTask(async ({ signal }, draft: Draft) => {
  await fetch('/api/draft', {
    method: 'PATCH',
    signal,
    body: JSON.stringify(draft),
  })
})

editor.onChange(draft => {
  saveDraft.run(draft)
})
```
