# objelion

## 1.0.0

### Major Changes

- 513ffe0: Rewrite objelion as a typed, zero-dependency 1.0.
  
  - New API: `objelion(target, { methods: { only | except }, store, namespace, ttl, key, enabled, onError })`.
  - Methods to cache are always explicit; no more name-based guessing.
  - Works with any Keyv store (Redis, Valkey, SQLite…) or the built-in `memoryStore()`.
  - Cache failures never break the call; concurrent identical calls are deduplicated.
  - `invalidate(proxy, method, args)` removes a single entry.
  - Fixes from 0.4.5: a provided Redis client was ignored, methods ran with the wrong `this`, and every property was wrapped.
  
  See the [migration guide](https://github.com/camisetags/objelion#migrating-from-0x).
