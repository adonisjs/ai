# Cryptography

## Contents

Read when writing or changing code of a library package that takes or checks a password, a key or a token, or that hands a client a value that it must not read or change, or when a consumer reports a sensitive value that leaked.

- Write or change code that takes or checks a sensitive value, such as a config option for an API key or a check of a token
- Hand a client a value that it must not read or change, such as a cookie, a signed URL or session data
- Fix a sensitive value that leaked, such as a key in a log

## Recommended Defaults

- Keep each sensitive value that the package holds, such as a key in the config or a token in a field, in a `Secret<string>` from `@poppinss/utils`. A `Secret` hides the value when it is logged or serialized.
- Call `.release()` only at the one point where the code needs the raw value, such as the call to the hashing library.
- Compare sensitive values with `safeEqual` from `@poppinss/utils`. It takes the same time for each input.
- Pass the trusted value to `safeEqual` first and the user input second.
- Encrypt a value with `encrypt` and `decrypt` of `@boringnode/encryption` when the reader must not see the value.
- Sign a value with `getMessageVerifier().sign` and `unsign` when the reader can see the value but must not change it.
- Pass a purpose to each call that encrypts, decrypts, signs or unsigns a value.
- Give each part of the code its own purpose, such as `email_verification` and `password_reset`. A URL signed for email verification then fails when the code that resets a password verifies it.
- Make the purpose a value that the code can compute again at verification, such as a fixed name or a name with the id of the record.

## Invalid Patterns

- Do not keep a sensitive value as a plain string, such as `apiKey: string` in the config. Use `apiKey: Secret<string>`.
- Do not call `.release()` to log or store a value, such as `debug('key %s', key.release())`. Use `debug('key %s', key)`, which logs the `Secret` as `[redacted]`.
- Do not compare sensitive values with `===` or `!==`, such as `if (state !== storedState)`. Use `if (!safeEqual(storedState, state))`.
- Do not sign or encrypt a value without a purpose, such as `encryption.encrypt(values)`. Use `encryption.encrypt(values, undefined, sessionId)`.

## Recipes

The recipes leave out the license header of the file.

```sh
npm install @poppinss/utils @boringnode/encryption argon2
```

### Keep a sensitive value in a `Secret`

```ts title="src/types.ts"
import type { Secret } from '@poppinss/utils'

export type ArgonConfig = {
  secret?: Secret<string>
}
```

```ts title="src/drivers/argon.ts"
import argon2 from 'argon2'
import type { ArgonConfig } from '../types.ts'

export class Argon {
  #config: ArgonConfig

  constructor(config: ArgonConfig) {
    this.#config = config
  }

  make(value: string) {
    return argon2.hash(value, {
      secret: this.#config.secret ? Buffer.from(this.#config.secret.release()) : undefined,
    })
  }
}
```

```ts title="config/hash.ts"
import { Secret } from '@poppinss/utils'
import { Argon } from 'my-hash'

export const argon = new Argon({ secret: new Secret('pepper-from-the-env') })
```

### Compare sensitive values

```ts title="src/oauth2_driver.ts"
import { safeEqual } from '@poppinss/utils'

export class OAuth2Driver {
  hasValidState(storedState: string, state: string) {
    return safeEqual(storedState, state)
  }
}
```

### Encrypt a value with a purpose

```ts title="config/encryption.ts"
import { Secret } from '@poppinss/utils'
import { Encryption } from '@boringnode/encryption'
import { aes256gcm } from '@boringnode/encryption/drivers/aes_256_gcm'

export const encryption = new Encryption(
  aes256gcm({ id: 'app', keys: [new Secret('replace-with-a-32-character-key!')] })
)
```

```ts title="src/stores/redis.ts"
import type { Encryption } from '@boringnode/encryption'

export class RedisStore {
  #encryption: Encryption

  constructor(encryption: Encryption) {
    this.#encryption = encryption
  }

  serialize(values: Record<string, unknown>, sessionId: string) {
    return this.#encryption.encrypt(values, undefined, sessionId)
  }

  deserialize(payload: string, sessionId: string) {
    return this.#encryption.decrypt<Record<string, unknown>>(payload, sessionId)
  }
}
```

### Sign a value with a purpose

```ts title="src/cookies/signed.ts"
import type { Encryption } from '@boringnode/encryption'

export class SignedCookie {
  #encryption: Encryption

  constructor(encryption: Encryption) {
    this.#encryption = encryption
  }

  pack(name: string, value: unknown) {
    return this.#encryption.getMessageVerifier().sign(value, undefined, name)
  }

  unpack(name: string, payload: string) {
    return this.#encryption.getMessageVerifier().unsign(payload, name)
  }
}
```
