# @welpco/eslint-plugin-design

ESLint plugin that enforces the Welpco design rules (`documentation/design.md`).
All rules run as `warn`. `pnpm check:design-lint` compares the counts with
`scripts/design-lint-baseline.json` and fails when a file gets worse.

## Rules

| Rule                            | Flags                                                        | Section of `design.md` |
| ------------------------------- | ------------------------------------------------------------ | ---------------------- |
| `no-disallowed-inline-style`    | Inline `style` properties outside the allow-list             | Inline styles          |
| `no-raw-semantic-color`         | Raw `color="red"` and similar on state-bearing components    | Colour                 |
| `no-js-responsive-hook`         | Breakpoint hooks and `window.matchMedia` in render paths     | Tokens                 |
| `require-iconbutton-aria-label` | `<IconButton>` without an accessible name                    | Accessibility          |
| `no-native-label-in-platform`   | Native `<label>` in `packages/*/src/platform/*`              | Forms                  |
| `canonical-signin-signout`      | "Log in", "Login", "Logout" in user-visible copy             | Voice                  |
| `require-token-size`            | `size` values outside a component's allowed scale            | Enforcement            |

## Usage (flat config)

```js
// eslint.config.js
const design = require("@welpco/eslint-plugin-design");
module.exports = [design.configs.recommended];
```

## Tests

```sh
pnpm --filter @welpco/eslint-plugin-design test
```
