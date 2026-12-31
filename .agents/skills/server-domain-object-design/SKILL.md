---
name: server-domain-object-design
description: "Use before you write a class that keeps one value, a class with only static methods, or a function outside a class that reads or changes a value, in a Node.js library. Writes the concept as one class with its value, its representations and its operations. Also use when a method takes an argument that selects between two behaviours, when you review such a class, or when `code-placement` sends code to a domain object."
---
# Domain Object Design

A domain object that keeps a value is a class for one concept. The server-code-placement skill (read `.agents/skills/server-code-placement/SKILL.md` in full) decides when code goes to one.

These rules apply to the code under `src/` of a library package for Node.js. They do not apply to frontend code.

Write each domain object as an **object with affordances**: keep one value, each representation of that value, and each operation on that value in one class. `Date` is an example.

These rules do not say how to build each kind of domain object, such as a value like `Money`, or a parser. Look at a class of the same kind in this codebase. If there is none, use the common way to write that kind of class.

## Rules

- A caller must not need a function outside the class to read, show, change, or compare the value. If a caller needs one, add it to the class as a method.
- Give each representation and each operation its own method. Do not add an argument that selects between two behaviours. `Date` has `toISOString()` and `toLocaleDateString()`. It does not have `toString(mode)`.
- Do not make a class that has only static methods.
- Keep the defaults and the validation of the value in the class.
- Write the work of a method in the method. Do not split it into private methods to make it shorter. Add a private method only when its name says which part of the work it does, such as `#readHeader()` inside `parse()`.

## Hand back

Give these blocks. Omit a block that has nothing in it.

- **Objects to write** — each one with its file and its methods.
- **Rules broken** — each one with its file and the rule.
