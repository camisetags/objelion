export type KeyInput = {
  namespace: string | undefined
  method: string
  args: readonly unknown[]
}

export type KeyBuilder = (input: KeyInput) => string
