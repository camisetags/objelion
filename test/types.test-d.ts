import { describe, expectTypeOf, it } from 'vitest'
import { invalidate } from '../src/invalidate.js'
import { memoryStore } from '../src/memory-store.js'
import { objelion } from '../src/objelion.js'

type User = { id: number }

class UserRepository {
  name = 'users'
  findById(id: number): User {
    return { id }
  }
  async list(): Promise<User[]> {
    return []
  }
  save(user: User): User {
    return user
  }
}

const repository = new UserRepository()

describe('Cached<T, M>', () => {
  it('turns cached sync methods into promises and does not double-wrap async ones', () => {
    const users = objelion(repository, { methods: { only: ['findById', 'list'] } })
    expectTypeOf(users.findById).toEqualTypeOf<(id: number) => Promise<User>>()
    expectTypeOf(users.list).toEqualTypeOf<() => Promise<User[]>>()
  })

  it('keeps uncached methods and properties exactly as they were', () => {
    const users = objelion(repository, { methods: { only: ['findById'] } })
    expectTypeOf(users.save).toEqualTypeOf<(user: User) => User>()
    expectTypeOf(users.name).toEqualTypeOf<string>()
  })

  it('except caches every other method', () => {
    const users = objelion(repository, { methods: { except: ['save'] } })
    expectTypeOf(users.findById).toEqualTypeOf<(id: number) => Promise<User>>()
    expectTypeOf(users.save).toEqualTypeOf<(user: User) => User>()
  })

  it('rejects invalid options at compile time', () => {
    // @ts-expect-error unknown method name
    objelion(repository, { methods: { only: ['findByEmail'] } })
    // @ts-expect-error a property that is not a method
    objelion(repository, { methods: { only: ['name'] } })
    // @ts-expect-error only and except together
    objelion(repository, { methods: { only: ['list'], except: ['save'] } })
    // @ts-expect-error methods is required
    objelion(repository, {})
    // @ts-expect-error a custom store needs a namespace
    objelion(repository, { methods: { only: ['list'] }, store: memoryStore() })
  })
})

describe('invalidate', () => {
  it('checks method names and argument types', () => {
    const users = objelion(repository, { methods: { only: ['findById'] } })
    invalidate(users, 'findById', [1])
    // @ts-expect-error wrong argument type
    invalidate(users, 'findById', ['1'])
    // @ts-expect-error unknown method name
    invalidate(users, 'findByEmail', [1])
  })
})

describe('async methods keep their exact signature', () => {
  class HttpClient {
    async get<R>(url: string): Promise<R> {
      return (await fetch(url)).json() as Promise<R>
    }
    load(id: number): Promise<User>
    load(slug: string): Promise<User>
    async load(idOrSlug: number | string): Promise<User> {
      return { id: Number(idOrSlug) }
    }
  }

  it('keeps generics and overloads', () => {
    const http = objelion(new HttpClient(), { methods: { only: ['get', 'load'] } })
    expectTypeOf(http.get<User>('/users/1')).toEqualTypeOf<Promise<User>>()
    expectTypeOf(http.load(1)).toEqualTypeOf<Promise<User>>()
    expectTypeOf(http.load('ada')).toEqualTypeOf<Promise<User>>()
  })
})
