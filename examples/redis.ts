import KeyvRedis from '@keyv/redis'
import Keyv from 'keyv'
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

const users = objelion(userRepository, {
  methods: { only: ['findById'] },
  store: new Keyv(new KeyvRedis(process.env.REDIS_URL ?? 'redis://localhost:6379')),
  namespace: 'users',
  ttl: 60_000,
  onError: (error, context) => console.warn('cache unavailable', context, error),
})

await users.findById(1)
await users.save({ id: 1, name: 'Ada Lovelace' })
await invalidate(users, 'findById', [1])
console.log(await users.findById(1)) // fresh: { id: 1, name: 'Ada Lovelace' }
