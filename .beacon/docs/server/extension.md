# Extension

## Contents

Read when starting a new piece of work in a library package, to decide whether its new abstraction must be extendable.

- Start a new feature, class or type

## Recommended Defaults

- Ask two questions of each new abstraction before you write it:
  - Must the consumer or another package add fields to one of its types, such as the state of a shared request?
  - Does the consumer hold and call its objects, such as a request, a message or a query builder?
- Make the abstraction extendable only for each question that has the answer yes.
- Export a type that the consumer or another package adds entries to as an `interface` in `src/types.ts`.
- Use that interface in the public API, such as the type of a field, so that each entry is typed where the code reads it.
- Let the extender add its entries with `declare module '<package>/types'`.
- Make a class `Macroable` from `@poppinss/macroable` when the consumer holds and calls its objects.
- Let the consumer add a method with `<Class>.macro(name, fn)`.
- Let the consumer type the method with `declare module '<package>'`.

## Invalid Patterns

- Do not export a type that grows from outside as a `type` alias, such as `export type RequestState = {}`. A `type` cannot merge. Use `export interface RequestState {}`.
- Do not make each package that adds fields pass them as a generic argument, such as `Request<{ user: User }>`. Two packages cannot both add fields that way. Use an interface that each package merges into.
- Do not make a manager or a driver `Macroable`, such as `class MailManager extends Macroable`. A consumer extends a driver through its contract. Use `class PostmarkTransport implements Transport`.

## Recipes

The recipes leave out the license header of the file.

```sh
npm install @poppinss/macroable
```

### Let the consumer add entries to a type

```ts title="src/types.ts"
export interface RequestState {}
```

```ts title="src/request.ts"
import type { RequestState } from './types.ts'

export class Request {
  state: Partial<RequestState> = {}
}
```

```ts title="types/http.ts"
import type { User } from '../models/user.ts'

declare module 'my-http/types' {
  interface RequestState {
    user: User
  }
}
```

```json title="package.json"
{
  "name": "my-http",
  "exports": {
    ".": "./build/index.js",
    "./types": "./build/src/types.js"
  }
}
```

```ts title="index.ts"
export { Request } from './src/request.ts'
```

### Let the consumer add methods to an object

```ts title="src/message.ts"
import Macroable from '@poppinss/macroable'

export class Message extends Macroable {
  #subject = ''

  subject(subject: string) {
    this.#subject = subject
    return this
  }
}
```

```ts title="mail_macros.ts"
import { Message } from 'my-mail'

declare module 'my-mail' {
  interface Message {
    urgentSubject(subject: string): this
  }
}

Message.macro('urgentSubject', function (this: Message, subject: string) {
  return this.subject(`[Urgent] ${subject}`)
})
```
