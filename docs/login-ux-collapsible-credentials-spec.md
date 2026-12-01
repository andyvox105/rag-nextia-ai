# Spec: Role-First Demo Login with Collapsible Manual JWT Form

## Problem Statement

When a visitor or hiring manager signs out of Policy Assistant and lands on the login screen, the page currently splits visual weight between a large manual Email/Password form and the 1-click Quick Demo Login cards. Because the application already opens into a default Public session and provides a 1-click role switcher in the header, giving the manual credentials form half of the screen creates visual clutter and feels redundant in demo mode—while removing it completely would make it harder for technical reviewers to verify that real backend JWT authentication and `401 Unauthorized` error handling are implemented.

## Solution

Redesign the login screen around a **role-first, centered 1-click Demo Persona layout** (`Public`, `Staff`, `Admin`) so users can switch or re-enter any persona cleanly in a single click. Move the manual Email/Password credentials form—along with the visible demo account reference and 1-click "Fill" helpers—into a **collapsible disclosure panel positioned below the role cards, collapsed by default**. Visitors see a clean, distraction-free persona picker, while technical reviewers can expand the manual JWT login section on demand to inspect or negative-test (`401`) the real backend authentication endpoint.

## User Stories

1. As a first-time visitor, I want the login screen to present the three demo personas (`Public`, `Staff`, `Admin`) front and center, so that I can immediately understand each role's scope and sign in with one click.
2. As a recruiter evaluating the portfolio, I want the login page to look clean and uncluttered without a redundant email/password form dominating the viewport, so that the demo feels polished and intentional.
3. As a hiring manager or tech lead, I want a subtle toggle below the persona cards to expand the manual Email/Password login form, so that I can verify the app authenticates against a real HS256 JWT backend.
4. As a technical reviewer testing negative security paths, I want to type an invalid email or wrong password into the expanded manual form and receive a real backend `401 Unauthorized` error message, so that I can confirm authentication is enforced server-side.
5. As a user testing the manual login form, I want the three demo credentials (`email` and `password`) and 1-click "Fill" buttons visible inside the expanded manual section, so that I do not have to guess or memorize demo passwords.
6. As a user whose JWT session actually expired (`TOKEN_EXPIRED`), I want the session-expired notice banner to remain clearly visible above the persona cards, so that I understand why I was returned to the login screen.
7. As a Vietnamese-speaking user, I want all persona cards, permissions, the collapsible toggle label, and the expanded manual form to switch cleanly between English and Vietnamese via the existing `EN | VI` locale switcher, so that the entire login flow is accessible in both languages.
8. As a keyboard and screen-reader user, I want the collapsible manual login toggle to expose `aria-expanded` and `aria-controls` attributes, so that the disclosure state is accessible.
9. As a returning user who clicks "Logout" from the header, I want to land on this streamlined persona picker without being auto-logged back in, so that I can deliberately choose another role or test manual sign-in.

## Implementation Decisions

- **Layout hierarchy**: Replace the 2-column split on the login page with a centered single-flow layout: header/branding + locale toggle at top, optional session-expired notice banner, a responsive 3-column grid (1-column on mobile) of the three Quick Demo Login persona cards, and a centered collapsible disclosure section underneath.
- **Collapsible manual JWT login panel**: Controlled by local boolean component state defaulting to `false` (collapsed). Toggling the disclosure button reveals the standard Email/Password form and the compact Demo Accounts "Fill" bar inside a bordered card.
- **Accessibility**: The disclosure button uses `type="button"`, `aria-expanded`, and `aria-controls` pointing to the collapsible panel ID.
- **Zero backend contract changes**: Both the 1-click persona cards and the manual credentials form continue to invoke the exact same backend login endpoint (`POST /api/auth/login`) and HS256 JWT verification flow (`GET /api/auth/me`).
- **Bilingual parity**: Reuse the existing locale context (`en` / `vi`) for the disclosure toggle text, form labels, placeholders, error messages, and persona card descriptions.

## Testing Decisions

- **What makes a good test here**: Verify observable external behavior at the highest available seam—strict TypeScript compilation & production SPA bundling, plus HTTP-level authentication contracts—rather than brittle CSS or internal React state assertions.
- **Single highest seam**:
  - Frontend build verification (`tsc -b && vite build`) to guarantee type safety and clean SPA bundle output.
  - Existing backend Auth & SPA HTTP integration tests (`POST /api/auth/login`, `GET /api/auth/me`, SPA serving) to guarantee zero regression on JWT issue, `401` rejection, and bundle serving.
- **Prior art**: Existing API auth and SPA integration tests in the repository's `tests/` suite.

## Out of Scope

- Changing backend JWT signing, token TTL, demo account credentials, or rate limits.
- Adding user self-registration, password reset, or OAuth providers.
- Removing the `Logout` button or altering the Header's 1-click role switcher.

## Further Notes

- No external issue tracker is configured in this repository; this specification is published in `docs/` alongside existing project specs (`ready-for-agent`).
