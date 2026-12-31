---
name: server-driver-design
description: "Use before you write a Node.js library that lets the consumer choose between databases, vendor APIs, queues or mail services, or between ways to do one task, or before you add a driver to such a library. Decides if a package needs drivers, and gives the shape of the driver contract, the manager, the class that wraps each driver, and the base class for drivers that share a protocol. Also use when you review such a library, or when a consumer asks to add their own driver or to switch drivers in the config."
---
# Driver Design

A **driver** is a class that connects a package to one outside system, such as SMTP or Redis, or that does one task in one way, such as hashing with argon2. The package calls each driver through one interface. The consumer chooses the driver in the config.

These rules apply to the code under `src/` of a library package for Node.js. They do not apply to frontend code.

**Harness docs.** Open `AGENTS.md`. Find the `[AdonisJS ai docs index]` block. Join its `root:` field to the absolute path of the project root. Each `<harness>/...` path starts at that directory. If the block is missing, say that the harness is not installed, and stop.

## When to add drivers

- Add drivers when the package talks to a system that it does not own, such as a vendor API, a database or another process.
- Add drivers when the package can do one task in more than one way, and the consumer chooses the way, such as hashing with bcrypt or argon2.
- Do not add drivers when there is only one sensible way to do the task. When a consumer wants to add a method to a class of the package, make the class `Macroable`. Read `<harness>/server/extension.md`.
- Do not add drivers when each consumer uses the same standard tool, and no one will write a second driver.
- Do not add drivers when no one interface fits each vendor. An interface that is built on the first vendor breaks on the second.
- Decide on drivers when you design the package. A driver contract that you add later is a breaking change. When you review a package, list each driver contract that is missing under **Drivers to add**.
- Remove a driver contract that has one driver, when no second system and no second way to do its task exist.
- Name the drivers with the word that their domain uses, such as a transport, a store or a guard.

## Contract

- Define the methods that each driver must have as an `interface` in `src/types.ts`. Name it `<Thing>Contract`, such as `HashDriverContract`.
- Make each built-in driver implement the contract with `implements <Thing>Contract`.
- Export the contract from the package, so that a third-party driver can implement it without extending a class of the package.
- Put an optional feature of a driver in a second interface that extends the contract, such as `SessionStoreWithTaggingContract`.
- Check that a driver has an optional feature before you call it, such as `'tag' in store`.
- Use `type` for a shape of data, such as the config of a driver.

## Manager

- Add a manager when the consumer can configure more than one named driver of the same kind, such as two mailers.
- Make `manager.use(name)` return the driver with that name, in its wrapper.
- Make `manager.use()` with no name return the default driver of the config.
- Create each driver on its first use, and keep it in a `#` field for the later calls.
- Make each common method of the manager call `this.use()`, so that `manager.send(message)` uses the default driver.
- Take the list of drivers from the config as a generic of the manager, such as `MailManager<KnownMailers>`, so that `use(name)` accepts only a name from the config.

## Wrapper

- Wrap each driver in one class of the package, such as `Hash` or `Mailer`. Give the consumer the wrapper when the consumer calls the driver or type-hints it as a dependency.
- Type a slot where the consumer only hands the package a driver with the contract, such as an option that takes the driver of an event bus.
- Make the wrapper implement the same contract as the driver.
- Keep the driver in a `#` field of the wrapper, and forward each call to it.
- Put the behaviour that is the same for each driver in the wrapper, such as an event or a check. Keep only the code of the vendor in the driver.
- Let the consumer type its code with the wrapper class. The consumer can then change the driver without a change to its types.

## Base class for a protocol

- Put the protocol in an abstract base class when several drivers speak the same protocol, such as OAuth2 or a JSON HTTP API.
- Make the base class implement the contract. Type the manager, the wrapper and the config with the contract, not with the base class.
- Make only the parts of the vendor `abstract`, such as `protected abstract authorizeUrl`.
- Make each driver extend the base class and fill in only its own parts.
- Export the base class when a third party can write a driver for the same protocol.

## Loading a driver

- Import the module of a driver with `await import()` in the code that builds the driver from the config. Then only the drivers that the consumer chooses load.
- Import each driver this way, also when its dependency is not optional.
- Read `<harness>/server/package-layout.md` before you add or review a driver. It gives each driver its own subpath.

## Built-in drivers

- Register each built-in driver through the same public API that a third-party driver uses.
- When the public API cannot express a built-in driver, add to the public API. Do not add a special case for the built-in driver.

## Results

- When a driver maps the response of a vendor into a shape of the package, keep the raw response in that shape too, such as `original` on the user of an OAuth provider. The consumer can then read a field that the shape leaves out.

## Optional collaborators

- Type a service that the package can use but does not need, such as an emitter, with a small interface, such as `EmitterLike`. Import the interface with `import type`.
- Take the service through the constructor or through a `setX(): this` method, such as `setEmitter(emitter)`. Make it optional.
- Check that the service exists at each use, such as `this.#emitter?.emit(...)`. When it is missing, the package still runs and skips only that call.

## Errors

- Read `<harness>/server/errors.md` before you write or review an error of a driver. It names the driver in the message, and gives one error code to each failure for all the drivers.

## Tests

- Read `<harness>/server/testing.md` before you write or review the tests of a driver. It gives each driver its own spec file, which runs against the real backend.

## Hand back

Start with the receipt: `Reads: <the harness docs read this run>`. Then give these blocks. Omit a block that has nothing in it.

- **Drivers to add**: each outside system, or each second way to do a task, that needs drivers and has none, with its file.
- **Driver contracts to remove**: each contract that has one driver, when no second system and no second way to do its task exist, with its file.
- **Rules broken**: each one with its file and the rule.
