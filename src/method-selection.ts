import type { MethodSelection } from './types.js'

const EXCLUDED_METHOD_NAMES = new Set(['constructor'])

export function collectMethodNames(target: object): Set<string> {
  const names = new Set<string>()
  for (const owner of ownersUpToObjectPrototype(target)) {
    for (const name of Object.getOwnPropertyNames(owner)) {
      if (isMethodName(target, name)) names.add(name)
    }
  }
  return names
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

function isMethodName(target: object, name: string): boolean {
  return !EXCLUDED_METHOD_NAMES.has(name) && typeof Reflect.get(target, name) === 'function'
}
