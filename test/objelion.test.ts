import { describe, expect, it, vi } from 'vitest'
import { memoryStore } from '../src/memory-store.js'
import { objelion } from '../src/objelion.js'

describe('objelion', () => {
  it('caches selected methods and passes others through', async () => {
    const repository = {
      findById: vi.fn((id: number) => ({ id })),
      save: vi.fn((user: { id: number }) => user),
    }
    const users = objelion(repository, { methods: { only: ['findById'] } })

    await users.findById(1)
    await expect(users.findById(1)).resolves.toEqual({ id: 1 })
    expect(repository.findById).toHaveBeenCalledOnce()

    expect(users.save({ id: 1 })).toEqual({ id: 1 })
    users.save({ id: 1 })
    expect(repository.save).toHaveBeenCalledTimes(2)
  })

  it('passes non-function properties, symbols and getters through unchanged', () => {
    const tag = Symbol('tag')
    const repository = {
      name: 'users',
      [tag]: 'tagged',
      get upperName() {
        return this.name.toUpperCase()
      },
      list: () => [],
    }
    const users = objelion(repository, { methods: { except: [] } })

    expect(users.name).toBe('users')
    expect(users[tag]).toBe('tagged')
    expect(users.upperName).toBe('USERS')
  })

  it('is not thenable, so awaiting the proxy returns the proxy', async () => {
    const users = objelion({ list: () => [] }, { methods: { except: [] } })
    const awaited = await users
    expect(awaited).toBe(users)
  })

  it('runs every method and getter with this = target, so #private fields work', async () => {
    class Counter {
      #count = 0
      read(): number {
        return this.#count
      }
      increment(): void {
        this.#count += 1
      }
      get current(): number {
        return this.#count
      }
    }
    const counter = objelion(new Counter(), { methods: { only: ['read'] } })

    counter.increment()

    expect(counter.current).toBe(1)
    await expect(counter.read()).resolves.toBe(1)
  })

  it('except: [] caches prototype methods but not toString', async () => {
    let calls = 0
    class Repository {
      findById(id: number): number {
        calls += 1
        return id
      }
    }
    const repository = objelion(new Repository(), { methods: { except: [] } })

    await repository.findById(1)
    await repository.findById(1)

    expect(calls).toBe(1)
    expect(typeof repository.toString()).toBe('string')
  })

  it('returns the same wrapper on repeated access', () => {
    const users = objelion(
      { findById: (id: number) => id, save: (id: number) => id },
      { methods: { only: ['findById'] } },
    )
    expect(users.findById).toBe(users.findById)
    expect(users.save).toBe(users.save)
  })

  it('rebuilds the wrapper if the method is reassigned on the target', async () => {
    const repository = { findById: (id: number) => `first ${id}` }
    const users = objelion(repository, { methods: { only: ['findById'] } })
    const firstWrapper = users.findById

    repository.findById = (id: number) => `second ${id}`

    expect(users.findById).not.toBe(firstWrapper)
    await expect(users.findById(2)).resolves.toBe('second 2')
  })

  it('regression 0.4.5: a provided store is actually used', async () => {
    const store = memoryStore()
    const getSpy = vi.spyOn(store, 'get')
    const setSpy = vi.spyOn(store, 'set')
    const users = objelion(
      { findById: (id: number) => id },
      { methods: { only: ['findById'] }, store, namespace: 'users' },
    )

    await users.findById(1)
    await new Promise((resolve) => setTimeout(resolve, 0))

    expect(getSpy).toHaveBeenCalledWith('users:findById:[1]')
    expect(setSpy).toHaveBeenCalledOnce()
  })

  it('two proxies with default stores never share entries', async () => {
    const usersFind = vi.fn(() => 'user')
    const postsFind = vi.fn(() => 'post')
    const users = objelion({ find: usersFind }, { methods: { only: ['find'] } })
    const posts = objelion({ find: postsFind }, { methods: { only: ['find'] } })

    await expect(users.find()).resolves.toBe('user')
    await expect(posts.find()).resolves.toBe('post')
  })

  it('frozen class instance: prototype methods are cached and fields still read', async () => {
    class Settings {
      name = 'app'
      list(): string[] {
        return []
      }
    }
    const cached = objelion(Object.freeze(new Settings()), { methods: { only: ['list'] } })
    expect(cached.name).toBe('app')
    await expect(cached.list()).resolves.toEqual([])
  })

  it('frozen object: own methods that are not cached are returned untouched', () => {
    const settings = Object.freeze({ read: () => 'value', list: () => [] })
    const cached = objelion(settings, { methods: { except: ['read', 'list'] } })
    expect(cached.read()).toBe('value')
  })

  it('frozen object: selecting an own frozen method fails loudly at creation', () => {
    const settings = Object.freeze({ list: () => [] })
    expect(() => objelion(settings, { methods: { only: ['list'] } })).toThrow(TypeError)
  })

  it('leaves constructor untouched and keeps name and length of uncached methods', () => {
    class Repository {
      find(id: number): number {
        return id
      }
      save(id: number, name: string): string {
        return `${id}${name}`
      }
    }
    const repository = objelion(new Repository(), { methods: { only: ['find'] } })

    expect(repository.constructor).toBe(Repository)
    expect(repository.save.length).toBe(2)
    expect(repository.save.name).toContain('save')
    expect(typeof Object.hasOwn(repository, 'find')).toBe('boolean')
  })

  it('setters run with this = target, so they can write #private fields', () => {
    class Box {
      #value = 0
      get value(): number {
        return this.#value
      }
      set value(next: number) {
        this.#value = next
      }
      read(): number {
        return this.#value
      }
    }
    const box = objelion(new Box(), { methods: { only: ['read'] } })

    box.value = 5

    expect(box.value).toBe(5)
  })
})
