import { objelion } from '../src/index.js'

type User = { id: number; name: string }

class UserRepository {
  async findById(id: number): Promise<User> {
    console.log(`querying database for user ${id}`)
    return { id, name: 'Ada' }
  }

  async save(user: User): Promise<User> {
    return user
  }
}

const users = objelion(new UserRepository(), {
  methods: { only: ['findById'] },
  ttl: 30_000,
})

await users.findById(1) // logs "querying database for user 1"
await users.findById(1) // served from memory, no query
await users.save({ id: 1, name: 'Ada' }) // never cached
