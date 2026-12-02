import { createKeyvNonBlocking } from '@keyv/redis'
import { invalidate, objelion } from '../src/index.js'

type User = { id: number; name: string }

const database = new Map<number, User>([[1, { id: 1, name: 'Ada' }]])

const userRepository = {
  async findById(id: number): Promise<User | undefined> {
    return database.get(id)
  },
  async save(user: User): Promise<User> {
    database.set(user.id, user)
    return user
  },
}

// Non-blocking: if Redis is down, calls fall through to the repository instead of hanging.
const redis = createKeyvNonBlocking(process.env.REDIS_URL ?? 'redis://localhost:6379')
redis.on('error', (error) => console.warn('cache unavailable', error))

const users = objelion(userRepository, {
  methods: { only: ['findById'] },
  store: redis,
  namespace: 'users',
  ttl: 60_000,
})

await users.findById(1)
await users.save({ id: 1, name: 'Ada Lovelace' })
await invalidate(users, 'findById', [1])
console.log(await users.findById(1)) // fresh: { id: 1, name: 'Ada Lovelace' }

await redis.disconnect()
