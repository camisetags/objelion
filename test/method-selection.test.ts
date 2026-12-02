import { describe, expect, it } from 'vitest'
import { collectMethodNames, resolveSelectedMethods } from '../src/method-selection.js'

class BaseRepository {
  findById(): void {}
}

class UserRepository extends BaseRepository {
  name = 'users'
  save = (): void => {}
  list(): void {}
  [Symbol.iterator](): void {}
}

const repository = new UserRepository()

describe('collectMethodNames', () => {
  it('collects own and prototype methods, excluding Object.prototype and constructor', () => {
    expect(collectMethodNames(repository)).toEqual(new Set(['findById', 'list', 'save']))
  })

  it('ignores non-function properties and symbol keys', () => {
    const names = collectMethodNames(repository)
    expect(names.has('name')).toBe(false)
    expect([...names].every((name) => typeof name === 'string')).toBe(true)
  })

  it('collects methods of a plain object', () => {
    expect(collectMethodNames({ sum: () => 4, total: 4 })).toEqual(new Set(['sum']))
  })
})

describe('resolveSelectedMethods', () => {
  it('only returns exactly the listed names', () => {
    expect(resolveSelectedMethods(repository, { only: ['findById'] })).toEqual(
      new Set(['findById']),
    )
  })

  it('except returns all methods minus the listed names', () => {
    expect(resolveSelectedMethods(repository, { except: ['save'] })).toEqual(
      new Set(['findById', 'list']),
    )
  })

  it('except: [] returns all methods', () => {
    expect(resolveSelectedMethods(repository, { except: [] })).toEqual(
      new Set(['findById', 'list', 'save']),
    )
  })
})
