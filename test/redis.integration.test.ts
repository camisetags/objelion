import KeyvRedis from '@keyv/redis'
import Keyv from 'keyv'
import { afterAll, afterEach, describe, expect, it, vi } from 'vitest'
import { invalidate, objelion } from '../src/index.js'
import { realClock, runStoreContract } from './store-contract.js'

const redisUrl = process.env.REDIS_URL
const NAMESPACE = 'objelion-test'

describe.skipIf(redisUrl === undefined)('Redis via Keyv', () => {
  const stores: Keyv[] = []
  const createStore = () => {
    const store = new Keyv(new KeyvRedis(redisUrl), { namespace: NAMESPACE })
    stores.push(store)
    return store
  }

  afterEach(async () => {
    await Promise.all(stores.map((store) => store.clear()))
  })

  afterAll(async () => {
    await Promise.all(stores.map((store) => store.disconnect()))
  })

  runStoreContract('keyv + @keyv/redis', createStore, realClock)

  it('miss, hit, invalidate, miss', async () => {
    const findById = vi.fn((id: number) => ({ id }))
    const users = objelion(
      { findById },
      { methods: { only: ['findById'] }, store: createStore(), namespace: 'users' },
    )

    await users.findById(1)
    await vi.waitFor(async () =>
      expect(await stores.at(-1)?.get('users:findById:[1]')).toBeDefined(),
    )
    await users.findById(1)
    await invalidate(users, 'findById', [1])
    await users.findById(1)

    expect(findById).toHaveBeenCalledTimes(2)
  })

  it('invalidate right after a call wins over the background write', async () => {
    const findById = vi.fn((id: number) => ({ id }))
    const users = objelion(
      { findById },
      { methods: { only: ['findById'] }, store: createStore(), namespace: 'users' },
    )

    await users.findById(1)
    await invalidate(users, 'findById', [1])
    await users.findById(1)

    expect(findById).toHaveBeenCalledTimes(2)
  })

  it('returns Date results as strings with the default serializer', async () => {
    const store = createStore()
    const createdAt = new Date('2026-01-01T00:00:00.000Z')
    const events = objelion(
      { latest: () => ({ createdAt }) },
      { methods: { only: ['latest'] }, store, namespace: 'events' },
    )

    await events.latest()
    await vi.waitFor(async () => expect(await store.get('events:latest:[]')).toBeDefined())

    await expect(events.latest()).resolves.toEqual({ createdAt: '2026-01-01T00:00:00.000Z' })
  })
})
