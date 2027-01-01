# Code quality

The rules of the code itself, read at the start of each step that changes code; `code-reviewer` reviews against them. A rule is followed, or the pull request says why not. What the linters enforce isn't repeated here, nor what `code-reviewer` already knows of TypeScript, Svelte, HTML and CSS (its stack files, in `claude-skills`).

## Names and comments

- A name says what a thing is or does, in the words of the site and its visitors (an offer, a former address), not how it is computed. One notion, one word, across the whole code.
- A module is named by what it gives: no `utils`, `helpers`, `misc` nor `common`.
- A name or a comment that the code has outgrown is a bug, fixed in the same change: look for what the change makes false elsewhere, `specs.md` and the guides of `docs/tests/` included.
- A comment says what the thing is for, or why; never what the code already says. A number of the rules is a named constant, with where it comes from; a measure quoted has its code in the repository.

## Structure

- One rule in one place: a rule of the site or of an external service (an address, a limit, a price) is written once and called by every use, the checks of `scripts/` included when they can import it.
- The logic in `src/lib/`, in plain TypeScript without Astro, Svelte nor the DOM; the page, the component or the script that calls it stays thin. `src/lib/` imports none of them.
- One file, one responsibility, named by it.
- No JavaScript reaches the visitor without its reason in the pull request: what it brings, its weight, and what the page does without it. HTML and CSS first (`<details>`, `<dialog>`, `:has()`).
- `set:html` only on what the repository holds (a logo), never on a value from outside.

## Errors

- A broken content, address or image fails the build, with a message that says which file and what was expected: never a page published with a hole.
- In the browser, a file that doesn't load or a storage refused is shown to the visitor, or the page goes on without it: never a blank page.

## Tests

- The template has no test runner: the first function of `src/lib/` that decides something (a computation, a choice, a reading) brings one (Vitest), added to `npm run check` and to `docs/technical-choices.md`.
- A test is named by the behavior it pins, as a sentence. What it expects comes from `specs.md` or a real source, never from the code it checks; a difference is a finding, and the owner decides which is wrong.
- An assertion compares the whole value; an expected exception is a named list, compared whole.
- A threshold is tested on both sides, at its edge.
- A rule of a kind that already exists takes the list of the tests of the others: each one is written for it too, or the pull request says why not.
- A check is written from the effect to prevent (a page hidden from the search engines, a text in the wrong font), with every way to get it, not from the line of code of the day.

## Refactoring

The method of a pass is the shared `refactoring-pass` skill. What this project checks after each commit:

- `npm run check` passes, and the tests stay the same: a test whose assertion changes is named in the pull request, with its reason.
- The built site stays the same: compare the `dist/` of `main`, kept outside the project, with the new one (`diff -r`). When class names, scope attributes or the hashes of the files change, compare screenshots of each page at phone and computer width too.
- A refactored script gives the same files and prints the same lines as on `main`.
