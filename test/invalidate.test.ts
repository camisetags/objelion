import { describe, expect, it, vi } from 'vitest'
import { invalidate } from '../src/invalidate.js'
import { objelion } from '../src/objelion.js'

const flushBackgroundWork = () => new Promise((resolve) => setTimeout(resolve, 0))

describe('invalidate', () => {
  it('deletes exactly the entry for method + args', async () => {
    const findById = vi.fn((id: number) => ({ id }))
    const users = objelion({ findById }, { methods: { only: ['findById'] } })
    await users.findById(1)
    await users.findById(2)
    await flushBackgroundWork()

    await invalidate(users, 'findById', [1])
    await users.findById(1)
    await users.findById(2)

    expect(findById.mock.calls.map(([id]) => id)).toEqual([1, 2, 1])
  })

  it('respects a custom key builder', async () => {
    const findById = vi.fn((id: number) => ({ id }))
    const users = objelion(
      { findById },
      {
        methods: { only: ['findById'] },
        key: ({ method, args }) => `${method}/${String(args[0])}`,
      },
    )
    await users.findById(1)
    await flushBackgroundWork()

    await invalidate(users, 'findById', [1])
    await users.findById(1)

    expect(findById).toHaveBeenCalledTimes(2)
  })

  it('throws TypeError for an object not created by objelion()', async () => {
    const plain = { findById: (id: number) => id }
    await expect(invalidate(plain, 'findById', [1])).rejects.toThrow(TypeError)
  })
})
