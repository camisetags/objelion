import type { MethodSelection } from './types.js'

const EXCLUDED_METHOD_NAMES = new Set(['constructor'])

// Reads descriptors instead of values so that getters never run while inspecting the target.
export function collectMethodNames(target: object): Set<string> {
  const methods = new Set<string>()
  const seen = new Set<string>()
  for (const owner of ownersUpToObjectPrototype(target)) {
    for (const name of Object.getOwnPropertyNames(owner)) {
      if (seen.has(name)) continue
      seen.add(name)
      if (isMethodDescriptor(name, Reflect.getOwnPropertyDescriptor(owner, name))) {
        methods.add(name)
      }
    }
  }
  return methods
}

export function resolveSelectedMethods<T extends object>(
  target: T,
  selection: MethodSelection<T>,
): Set<string> {
  if (selection.only !== undefined) return new Set(selection.only)
  const excluded = new Set<string>(selection.except)
  const allMethods = collectMethodNames(target)
  return new Set([...allMethods].filter((name) => !excluded.has(name)))
}

function* ownersUpToObjectPrototype(target: object): Generator<object> {
  let owner: object | null = target
  while (owner !== null && owner !== Object.prototype) {
    yield owner
    owner = Object.getPrototypeOf(owner)
  }
}

function isMethodDescriptor(name: string, descriptor: PropertyDescriptor | undefined): boolean {
  return !EXCLUDED_METHOD_NAMES.has(name) && typeof descriptor?.value === 'function'
}
