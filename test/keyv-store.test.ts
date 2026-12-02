import Keyv from 'keyv'
import { runStoreContract } from './store-contract.js'

runStoreContract('keyv (in-memory)', () => new Keyv())
