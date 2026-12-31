---
name: server-code-placement
description: "Use before you add a helper, a shared function, a utility file, or code that more than one class uses in a Node.js library. Decides if the code stays in the class that needs it or moves to a domain object in `src/<concept>/`, and removes abstractions that the package does not need. Also use when you review a package for helpers, utility files or abstractions that it does not need."
---
# Code Placement

These rules apply to the code under `src/` of a library package for Node.js. They do not apply to the tests under `tests/`, or to frontend code.

## Rules

- Do not extract code into a helper function. When a step meets one of the two cases for a domain object under "Where a step goes", make a domain object that owns the step.
- The default is no abstraction. Duplicate code alone is not a reason to make one. When two classes need the same code and the code has no name in the domain of the package, each class keeps its own copy.

## Where a step goes

Look at one step at a time. A step is one part of the work that a method does, for example a query, a check, or a write. A class can keep some steps and move others.

When a change is in progress, apply these rules only to the lines that the change adds. Do not apply them to lines that the change only moves or renames.

Before you make an abstraction, list the files under `src/` of the package. If a class for the same concept exists, use it. Do not make a second one.

- **The class that needs the step** keeps it by default.
- **A domain object** takes the step in two cases:
  - The step is part of a process that the domain of the package has a name for, such as a migration run.
  - The step acts on a concept that has a value and more than one representation or operation. One operation on a value stays in the class that needs it.

Then check the name of each abstraction. The name must mean something in the domain of the package. If it only says what the steps do, put the steps back in the class that needs them.

## Domain objects

- Put a domain object in a folder that has the name of its concept: `src/<concept>/`.
- When you write a domain object, do not make a generic class unless the task or the person asks for one. A generic class is a base class, or a class for more than one concept.
- Use the server-domain-object-design skill (read `.agents/skills/server-domain-object-design/SKILL.md` in full) to write a domain object that keeps a value.

## Where code does not go

- Do not write top-level functions or utility modules. Use a class. The only exception is a factory. A factory is an exported function. It returns a class instance. Its name starts with `create` or `make`.

## Hand back

Give these blocks. Omit a block that has nothing in it.

- **Abstractions to make** — each one with its place and its file.
- **Abstractions to remove** — each one with its file and the rule it breaks.
