# objelion 1.0 — design

Data: 2026-12-02 · Branch: `v1-redesign`

## Intenção e porquê

O objelion cacheia os métodos de um objeto inteiro (um repositório, um cliente HTTP, um
service) com um `Proxy`, sem decorators e sem embrulhar função por função. A versão 0.4.5
tem bugs que tornam o cache incorreto (ver "Estado atual") e testes que não verificam nada.

O objetivo é uma **1.0 que outras pessoas adotem** e que sirva de **peça de portfólio**.
Portanto qualidade visível conta tanto quanto o código: tipos precisos, testes reais,
CI verde, README que convence em 30 segundos, publicação com proveniência no npm.

## Estado atual (0.4.5) — o que motiva a reescrita

- `isInternalClient` invertido (`src/objelion.ts:88`, `:118`): com Redis usa memória;
  sem cliente usa memória sem expiração (vazamento).
- O método original roda com `this` = handler do Proxy (`:131`, `:139`); métodos que usam
  `this` quebram.
- O Proxy embrulha toda propriedade: campos viram função, `Symbol` estoura em
  `toLowerCase()`, o objeto vira "thenable" (`await proxy` quebra).
- Métodos a pular são detectados por substring (`getAddress` contém "add"). A 1.0 elimina a heurística.
- Falha do store derruba a chamada; não há deduplicação de chamadas concorrentes;
  `setex` não é aguardado (rejeição não tratada).
- Testes com `expect` dentro de `.then()` sem `await` e com `.catch(() => {})`: passam sempre.
- Ferramental de 2018 (TS 3, tslint, rollup 0.67, Travis, Node ≥6); `package.json` sem
  descrição/repositório; README com exemplo que não compila.

Uso real hoje: ~521 downloads/ano no npm, sem dependentes conhecidos. Quebrar a API na 1.0
é aceitável; a 0.4.5 continua publicada.

## Metas

1. Cache correto de métodos de um objeto, com tipos preservados.
2. Seguro por padrão: nunca cachear escrita sem querer; falha do cache nunca derruba a app.
3. Funciona com qualquer store compatível com Keyv (Redis, Valkey, SQLite, Postgres…) sem
   adaptador próprio, e com um store em memória embutido.
4. Zero dependências de runtime.
5. Projeto com cara de lib séria: ESM+CJS, tipos validados, CI, release automatizado,
   README e exemplos.

## Não-metas (1.0)

- `clear(proxy)` (ver Invalidação).
- Decorators, cache de funções soltas (pode vir depois como `cacheFunction`).
- Invalidação automática por mutação ou por padrão de chave (`users:*`).
- Stale-while-revalidate, cache em múltiplas camadas, métricas.
- Site de documentação (README + exemplos bastam).
- Suporte a browser como alvo testado (não deve quebrar, mas não é testado).

## Anti-metas (falha mesmo funcionando)

- Um método de escrita (ex.: `save`) ser cacheado sem o usuário pedir.
- Redis fora do ar derrubar a chamada original.
- O objeto cacheado perder os tipos (`any`).
- Dependências de runtime ou API que exija ler o código para entender.

## Abordagens consideradas

|       | Abordagem                                                                     | Troca                                                                              | Decisão                    |
| ----- | ----------------------------------------------------------------------------- | ---------------------------------------------------------------------------------- | -------------------------- |
| A     | Reforma incremental mantendo a API atual                                      | Menor risco, mas preserva API estranha e heurística por substring; lê como remendo | Descartada                 |
| **B** | **Reescrita 1.0 com API nova e ferramental atual, mantendo a ideia do Proxy** | Mais trabalho; resolve todos os problemas e é a melhor vitrine                     | **Escolhida pelo Gabriel** |
| C     | Camada fina de Proxy sobre `cache-manager`                                    | Menos código, mas dependência pesada e pouco a mostrar                             | Descartada                 |

## API pública

```ts
import { objelion, invalidate, memoryStore } from 'objelion'
import Keyv from 'keyv'
import KeyvRedis from '@keyv/redis'

const users = objelion(userRepository, {
  store: new Keyv(new KeyvRedis(process.env.REDIS_URL)), // padrão: memoryStore()
  ttl: 60_000, // ms; padrão 60_000
  namespace: 'users', // prefixo das chaves; obrigatório com store próprio
  methods: { only: ['findById', 'list'] }, // ou { except: ['save'] }
  key: ({ namespace, method, args }) => `${namespace}:${method}:${args[0]}`, // opcional
  enabled: process.env.NODE_ENV !== 'test', // padrão true
  onError: (error, context) => logger.warn({ error, ...context }), // padrão: ignora
})

await users.findById(1) // miss → chama o repositório e grava
await users.findById(1) // hit → não chama o repositório
await invalidate(users, 'findById', [1])
```

### Tipos

- `objelion<T extends object, M extends MethodSelection<T>>(target: T, options: Options<T, M>): Cached<T, M>`. `options` e `options.methods` são obrigatórios.
- Métodos cacheados passam de `(...a) => R` para `(...a) => Promise<Awaited<R>>`.
- Métodos não cacheados e propriedades que não são função mantêm o tipo original.
- `methods.only` / `methods.except` aceitam apenas nomes de métodos de `T`
  (autocompletar e erro de compilação para nome inexistente).

### Seleção de métodos

- `methods` é **obrigatório**: `{ only: [...] }` ou `{ except: [...] }`, mutuamente
  exclusivos (no tipo e com validação em runtime). Não existe padrão nem heurística por
  nome, porque qualquer heurística acaba cacheando algum método com efeito colateral
  (`sendEmail`, `chargeCard`, `getOrCreateUser`). _(decidido com o Gabriel, que delegou a
  escolha; alternativa descartada: cachear por padrão métodos com prefixo de leitura)_
- `except: []` é a forma explícita de dizer "cacheie todos os métodos".

### Comportamento do Proxy

- Só intercepta propriedades string cujo valor é função e que estão selecionadas.
  Todo o resto (campos, getters, `Symbol`, `then`, `constructor`) passa direto via
  `Reflect.get`.
- **Todo** método do alvo (cacheado ou não) roda com `this = target`, não com o proxy,
  e getters são lidos com `Reflect.get(target, prop, target)`. Assim campos privados
  `#x` funcionam também nos métodos de escrita e nos getters. _(decisão do Claude)_
- Consequência documentada no README: um método que chama `this.outroMetodo()`
  internamente não passa pelo cache.
- O wrapper de cada método é criado uma vez e memorizado (mesma referência a cada acesso).

### Chave de cache

- Padrão: `` `${namespace}:${method}:${stableStringify(args)}` `` (sem namespace:
  `` `${method}:${...}` ``). `stableStringify` ordena chaves de objetos para que
  `{a,b}` e `{b,a}` gerem a mesma chave.
- Argumentos não serializáveis (função, referência circular, BigInt): a chamada segue
  **sem cache** e `onError` é chamado com `kind: 'key'`.
- `key` customizada recebe `{ namespace, method, args }` e devolve string.

### Fluxo de uma chamada cacheada

1. `enabled === false` → chama o original e devolve `Promise`. A forma assíncrona é a
   mesma ligado ou desligado, para os tipos não mudarem.
2. Calcula a chave.
3. Se já existe chamada em andamento com a mesma chave na mesma instância → devolve a
   mesma promise (deduplicação).
4. `store.get(key)`. Erro → tratado como miss + `onError({ kind: 'get' })`.
5. Hit → devolve `envelope.value`.
6. Miss → chama o original. Se lançar, propaga o erro e **não** grava nada.
7. Grava `store.set(key, { value }, ttl)` **sem aguardar** a resposta. Erro →
   `onError({ kind: 'set' })`.

O valor é gravado num envelope `{ value }` para que `undefined`, `null`, `0` e `false`
sejam cacheados corretamente: um miss é `get` devolver `undefined`, e o envelope
nunca é `undefined`.

### Store

```ts
interface CacheStore {
  get(key: string): unknown | Promise<unknown>
  set(key: string, value: unknown, ttl?: number): unknown | Promise<unknown>
  delete(key: string): unknown | Promise<unknown>
  clear?(): unknown | Promise<unknown>
}
```

- Sem `store`, cada chamada de `objelion()` cria o **seu próprio** `memoryStore()`, então
  dois proxies nunca colidem. _(decisão do Claude)_
- Com `store` próprio, `namespace` é **obrigatório** (no tipo e em runtime), porque dois
  proxies no mesmo Redis sem namespace gerariam chaves iguais (`findById:[1]` de users e
  de posts). _(decisão do Claude)_
- Uma instância de `Keyv` satisfaz essa interface por tipo estrutural; o Keyv não é
  dependência do objelion.
- Serialização é responsabilidade do store: o Keyv já serializa, e o `memoryStore`
  não precisa.
- `memoryStore({ maxEntries? })`: `Map` com expiração verificada na leitura (sem
  `setTimeout`, então nenhum timer prende o processo), despejo LRU quando passa de
  `maxEntries` (padrão 1000) e `structuredClone` na gravação e na leitura, para imitar
  um store remoto e evitar que mutar o resultado mude o cache.

### Invalidação

- `invalidate(proxy, method, args)` apaga a chave exata (usa a mesma regra de chave).
- **Sem `clear(proxy)` na 1.0.** Num store compartilhado, `store.clear()` apagaria dados
  de outros proxies ou da app. Quem precisa limpar tudo usa um `Keyv` com `namespace`
  próprio e chama `keyv.clear()`, receita documentada no README. _(decisão do Claude)_
- O proxy é ligado à sua configuração por um `WeakMap` interno. Chamar com um objeto
  que não é proxy do objelion lança `TypeError` com mensagem clara.

### Erros de configuração (falham alto, na criação)

`ttl` não positivo, `only` + `except` juntos, nome em `methods` que não é método do
alvo, alvo que não é objeto: lança `TypeError` na chamada de `objelion()`.

### Formato do valor num hit

O valor que volta num hit depende do serializador do store. `memoryStore` usa
`structuredClone`, que preserva `Date`, `Map` e `Buffer` mas perde o protótipo de
classes. Keyv com o serializador JSON padrão devolve `Date` como string e instâncias de
classe como objetos simples. Os tipos continuam `Promise<Awaited<R>>`, e o README
documenta isso com uma receita usando `@keyv/serialize-superjson`. O objelion não ganha
opções `serialize`/`deserialize`, já que serializar é trabalho do store.
_(decisão do Claude)_

## Pacote e ferramental

- TypeScript estrito, Node ≥22 (casa com o Keyv 6 e com as LTS vigentes).
- Build com tsdown (sucessor do tsup), saída ESM + CJS + `.d.ts`, `exports` map,
  `sideEffects: false`.
- Vitest com cobertura e meta de ≥95% de linhas/branches.
- Biome para lint e formatação, com estilo sem ponto e vírgula e aspas simples
  (mantém o estilo atual).
- `publint` e `@arethetypeswrong/cli` no CI para validar o pacote publicado.
- GitHub Actions: lint, typecheck, testes (Node 22 e 24), build, verificação do pacote;
  job extra com Redis como service para os testes de integração com Keyv.
- Release com Changesets + npm trusted publishing (OIDC) com `--provenance`.
- Remover Travis, tslint, rollup, husky/commitizen, `tools/` do starter antigo.
- `package.json` com descrição, keywords, repository, homepage, bugs e `files`.

## Testes

- Unidade (Vitest), escritos antes do código (TDD), cobrindo cada bug da 0.4.5 como
  teste de regressão: seleção de store, `this`, propriedades não-função,
  `Symbol`/`then`, valores falsy, `undefined`.
- Suíte de contrato do `CacheStore`, rodada contra `memoryStore` e `new Keyv()`.
- Integração com Redis real (`@keyv/redis`) no job com service do CI; pulada
  localmente se não houver `REDIS_URL`.
- Testes de tipo (`expectTypeOf` do Vitest) para `Cached<T, M>` e para `methods`.
- Teste de concorrência: N chamadas simultâneas → 1 execução do original.

## Documentação

- README em inglês: o que é (1 frase), exemplo de 10 linhas, por que usar (comparando
  com `cache-manager`/`p-memoize`), opções, stores, invalidação, receitas (repositório
  Prisma, cliente HTTP), FAQ e migração da 0.x.
- `examples/` com um exemplo de memória e um com Redis via Keyv.
- CHANGELOG gerado por Changesets; CONTRIBUTING curto; badges (CI, npm, cobertura,
  tamanho).

## Decisões deixadas para quem implementar

- Nomes internos, organização de arquivos em `src/`, implementação do `stableStringify`.
- Estrutura exata do workflow do CI e do Changesets.
- Texto do README, desde que siga a estrutura acima.
