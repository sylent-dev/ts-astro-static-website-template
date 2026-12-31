# Code quality

How the code of the site is written. `CLAUDE.md` holds the conventions of the project (files, language, commits, checks); this file holds the rules of the code itself.

Read it at the start of each step that changes code; `code-reviewer` reviews against it. A rule is followed, or the pull request says why not. TypeScript, ESLint, Stylelint and Prettier already enforce their own rules: they aren't repeated here. The examples come from the projects this file was learned on; replace them with the project's own as they come.

## Names

- A name says what a thing is or does, in the words of the site and its visitors (an offer, a former address), not how it is computed. One notion, one word, across the whole code; two notions never share a word.
- A module is named by what it gives: no `utils`, `helpers`, `misc` nor `common`.
- Whole words; no abbreviation but those of the web and of the domain (`id`, `url`, `nav`, `i18n`).
- A function that computes a value is named by what it returns (`redirectOf`); one that acts, by a verb (`writeSitemap`). A predicate, and a boolean, reads as a question (`isRedirect`, `hasImage`).
- A number with a unit says it (`delayMs`, `widthPixels`).
- A CSS class says what the block is (`.offer-card`), not what it looks like (`.blue-box`); a token, its role (`--color-accent`), not its value (`--color-blue`).
- A name the code has outgrown is renamed in the change that outgrew it.

## Functions

- One function does one thing, at one level of detail. Past about 50 lines or three levels of nesting, look for the part that deserves a name.
- The case that stops returns early; the main path isn't nested.
- At most four parameters; two of the same type side by side, which a call can swap unseen, become an object with named fields.
- No boolean parameter that switches what a function does: two functions, or a union named by its cases.
- The decision apart from the wiring: the rule in a pure function of `src/lib/`, without Astro nor the DOM; the page, the component or the script that calls it stays thin.

## Types

- Invalid states can't be written: a discriminated union (`{ kind: "page"; … } | { kind: "redirect"; … }`), not two fields always set together, not flags that cross.
- A `switch` on a union of the project names every case, without `default`: adding a case points to every place to update. A table keyed by a closed list `satisfies Record<…>`.
- `undefined` for an absent value, never a sentinel (`-1`, `""`, `NaN`).
- What comes from outside (the front matter of a content file, the address, the storage of the browser) is checked before it has a type: a schema for the content collections, never an `as`.
- A type that another file imports lives in a `.ts` file, not in a component.

## Modules

- One file, one responsibility, named by it. The data kept by hand (`src/data/`) and the texts (`src/content/`, `src/i18n/`) apart from the code that reads them.
- Past about 800 lines of code (tests aside), a file is looked at for its parts. The length is a sign; the responsibilities decide.
- The dependencies go one way: the pages import the layouts and the components, which import `src/lib/`; `src/lib/` imports none of them.
- One rule in one place: a rule of the site or of an external service (an address, a limit, a price) is written once and called by every use, the checks of `scripts/` included when they can import it.
- A number of the rules gets a named constant, with a comment that says where it comes from.

## Astro

- A page puts components together: no text in it, and no computing beyond reading its content and passing it on.
- A component takes its data through its props, typed by `interface Props`; it doesn't read the content of a page itself. The frame of the site (header, footer) reads the interface texts.
- No JavaScript reaches the visitor without its reason in the pull request: what it brings, its weight, and what the page does without it. HTML and CSS first (`<details>`, `<dialog>`, `:has()`).
- A component is made at the second use of a block, or when a page grows too long to read; not for one line of HTML.
- `set:html` only on what the repository holds (a logo), never on a value from outside.

## Styles

- The tokens of `src/styles/tokens.css` only: no raw color, font, text size nor spacing in a component. A size that belongs to one drawing (the height of the logo, a border of 1 px) may stay in its component. A page served without the stylesheet (`src/pages/3xx.astro`) writes its few values itself.
- A style lives in the `<style>` of its component; `src/styles/global.css` holds only the base styles and what several components share.
- `:global(…)` only inside a selector of the component, for what it can't reach otherwise (the inside of an SVG logo).
- No `!important`, but to respect the visitor's settings (reduced motion): a selector too weak means a style in the wrong place.
- Phone first: the base styles are those of the phone, the media queries (`min-width`) add the larger screens, at the breakpoints of `docs/branding.md`.
- The layout follows the content: no fixed width or height on a block that holds text, which another language or a larger text size would cut.

## Svelte

<!-- For a site with an interactive island; remove this section when the site has none. -->

- An island only for what needs a state (a questionnaire, a live preview); the rest of the page stays in Astro.
- All the logic in `src/lib/`, in plain TypeScript without Svelte, tested; the component only wires it.
- A value is kept in one place: what can be computed from it is a `$derived`, never a copy kept up to date by an `$effect`.

## Errors

- A broken content, address or image fails the build, with a message that says which file and what was expected: never a page published with a hole.
- In the browser, the world is expected to be wrong at times (a file that doesn't load, a storage refused): the visitor sees it, or the page goes on without it, never a blank page.
- An error is caught where its information still is, not swallowed nor flattened into one message.

## Comments

- Each module, component, and exported function, type and constant has a comment that says what it is for, in one sentence, before how; but the tests, whose name is their sentence.
- A comment in a body says why, never what the code already says.
- A comment that no longer matches the code is a bug, fixed in the same change.
- The code says the rule of today, with the source of a fact next to it; the story of the decisions lives in `docs/`.

## Patterns

- Simple first: a function before a class, an object literal before a builder, the platform before a package.
- A pattern only once its value is diagnosed, and that value written in the pull request. Never a layer that adds without giving: no interface with one implementation, no generic used with one type.
- When a second fix lands on the same case, look for the rule that makes the case impossible rather than a third condition.

## Tests

- The checks of `npm run check` cover the built pages. The template has no test runner: the first function of `src/lib/` that decides something (a computation, a choice, a reading) brings one (Vitest), added to `npm run check` and to `docs/technical-choices.md`.
- A test is named by the behavior it pins, as a sentence, and reads as an example of its rule. Two behaviors are two tests.
- The expected value is written from what the function says it does (its comment, `specs.md`) or from a real source, never from the code it checks. A difference is a finding, and the owner decides which is wrong.
- An assertion compares the whole value; an expected exception is a named list, compared whole.
- A check is written from the effect to prevent (a page hidden from the search engines, a text in the wrong font), with every way to get it, not from the line of code of the day.

## Refactoring

The method of a refactoring pass is the shared `refactoring-pass` skill. Here, what this project checks during a pass, after each commit:

- `npm run check` passes, and the tests, if any, stay the same: a test whose assertion changes is named in the pull request, with its reason.
- The built site stays the same: keep the `dist/` of `main` in a folder outside the project, and compare it with the new one (`diff -r`). A refactoring of the styles or of the components may change class names, scope attributes and the hashes of the files: then compare screenshots of each page at phone and computer width too.
- A refactored script gives the same files and prints the same lines as on `main`.
