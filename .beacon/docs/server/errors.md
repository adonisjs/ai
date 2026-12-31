# Errors

## Contents

Read when writing or changing code of a library package that can fail, or when a consumer reports an error of the package that they cannot handle or understand.

- Write or change code that can fail, such as a check of a config option or a call to an HTTP API, a database or an SDK
- Fix an error that a consumer cannot catch, or a message that does not say what to fix

## Recommended Defaults

- Throw a branded error for each failure that the consumer can catch and handle, such as a missing flag or a mail that a transport cannot send. A branded error is an error with its own `E_*` code.
- Make each branded error with `createError<[labelled tuple]>(message, code)` from `@poppinss/exception`.
- Put each branded error in `src/errors.ts`.
- Export the errors from the root `index.ts` as `export * as errors from './src/errors.ts'`.
- Throw `RuntimeException` from `@poppinss/exception` for a mistake in the code of the developer, such as a call in the wrong state.
- Throw `InvalidArgumentsException` from `@poppinss/exception` for a mistake in the config or the arguments of the developer.
- Name the thing that is wrong in the message, such as the option, the file or the key path.
- Put the name in double quotes.
- End the message with the fix when the name of the wrong thing does not already show it, such as `Session store has not been initiated. Make sure you have registered the session middleware`.
- Wrap the error of a service or a package that this package does not own only when the consumer needs one standard error. For example, the package puts one interface over several drivers, and the consumer calls only that interface.
- Let the original error reach the consumer when the consumer does not need one standard error.
- To wrap an error, catch it and throw a branded error of this package in its place.
- Say in the message what this package tried to do.
- Name the driver in the message when the package has drivers.
- Pass the original error as the `cause` option.
- Make one branded error for each failure, and use it for each driver. The consumer then handles one code.

## Avoid By Default

- Do not throw a plain `Error` or a string, such as `throw new Error('Missing flag')`. Use `throw new E_MISSING_FLAG([flagName])`.
- Do not throw a branded error for a mistake of the developer, such as `throw new E_MISSING_ROUTE_BASE_PATH([name])` for a missing config option. Use `throw new InvalidArgumentsException('Invalid drive config. Missing "routeBasePath" option')`.

## Invalid Patterns

- Do not let the error of a driver reach the consumer, such as the `TypeError` of a failed `fetch` in the `brevo` mail transport. Use `throw new E_MAIL_TRANSPORT_ERROR(['brevo'], { cause: error })`.
- Do not drop the original error when you wrap it, such as `throw new E_MAIL_TRANSPORT_ERROR(['brevo'])` in a `catch`. Use `throw new E_MAIL_TRANSPORT_ERROR(['brevo'], { cause: error })`.
- Do not write a message that does not name the thing that is wrong, such as `Invalid config`. Use `Invalid drive config. Missing "routeBasePath" option in "services.s3" object`.

## Recipes

The recipes leave out the license header of the file.

### Define a branded error

Install `@poppinss/exception` with the package manager of the project.

```sh
npm install @poppinss/exception
```

```ts title="src/errors.ts"
import { createError } from '@poppinss/exception'

export const E_MISSING_FLAG = createError<[flag: string]>(
  'Missing required option "%s"',
  'E_MISSING_FLAG'
)
```

```ts title="index.ts"
export * as errors from './src/errors.ts'
```

### Throw a branded error

```ts title="src/commands/base_command.ts"
import { E_MISSING_FLAG } from '../errors.ts'

export class BaseCommand {
  assertFlag(flagName: string, value: unknown) {
    if (value === undefined) {
      throw new E_MISSING_FLAG([flagName])
    }
  }
}
```

### Throw an exception for a mistake of the developer

```ts title="src/types.ts"
export type DriveConfig = {
  default: string
  services: Record<string, { routeBasePath?: string }>
}
```

```ts title="src/define_config.ts"
import { InvalidArgumentsException } from '@poppinss/exception'
import type { DriveConfig } from './types.ts'

export function defineConfig(config: DriveConfig) {
  Object.entries(config.services).forEach(([name, service]) => {
    if (!service.routeBasePath) {
      throw new InvalidArgumentsException(
        `Invalid drive config. Missing "routeBasePath" option in "services.${name}" object`
      )
    }
  })

  return config
}
```

### Wrap the error of an outside service

```ts title="src/errors.ts"
import { createError } from '@poppinss/exception'

export const E_MAIL_TRANSPORT_ERROR = createError<[transport: string]>(
  'Unable to send email using the "%s" transport',
  'E_MAIL_TRANSPORT_ERROR'
)
```

```ts title="src/transports/brevo.ts"
import { E_MAIL_TRANSPORT_ERROR } from '../errors.ts'

export class BrevoTransport {
  async send(body: Record<string, unknown>) {
    let response: Response
    try {
      response = await fetch('https://api.brevo.com/v3/smtp/email', {
        method: 'POST',
        body: JSON.stringify(body),
      })
    } catch (error) {
      throw new E_MAIL_TRANSPORT_ERROR(['brevo'], { cause: error })
    }

    if (!response.ok) {
      throw new E_MAIL_TRANSPORT_ERROR(['brevo'], {
        cause: { status: response.status, statusText: response.statusText },
      })
    }

    return response
  }
}
```
