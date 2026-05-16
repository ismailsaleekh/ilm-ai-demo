# user-auth Specification

## Purpose
The user-auth capability gives Ilm AI a notion of "the current user." It
covers account creation and sign-in (email/password and Google OAuth), JWT
session management in hardened cookies, the editable user profile (name,
email, learning goal, target date), and per-user data isolation enforced
through the Data Access Layer. Every later capability — the materials
library, billing, the Telegram bot — builds on the identity and the DAL
isolation pattern established here.

## Requirements
### Requirement: Email/Password Sign-Up
The system MUST allow a visitor to create an account using email and password,
hashing the password with Argon2id (m=19456, t=2, p=1) before storage.

#### Scenario: Successful signup
- WHEN a visitor submits a valid email and a password meeting policy (≥10 chars)
- THEN a User row is created, an HttpOnly+Secure session cookie is set,
  and the response redirects to /profile

#### Scenario: Duplicate email
- WHEN signup is attempted with an email that already exists
- THEN respond with 409 and a generic "email already registered" message
  that does NOT leak whether the email belongs to a Google-OAuth-only account

### Requirement: Per-User Data Isolation
All data-access functions in lib/dal/ MUST require a userId parameter sourced
from the session, not from request input. Cross-user access MUST return 404
(not 403) so existence is not leaked.

#### Scenario: Owner reads their own record
- WHEN a DAL function is called with the userId of the row's owner
- THEN the record is returned

#### Scenario: Cross-user access is denied as not-found
- WHEN a DAL function is called with a userId that does not own the requested row
- THEN the function returns null and the route responds 404, never 403

### Requirement: Email/Password Sign-In
The system MUST allow a registered user to sign in with email and password,
verifying the submitted password against the stored Argon2id hash in constant
time and never revealing whether the email or the password was the wrong one.

#### Scenario: Successful sign-in
- WHEN a registered user submits the correct email and password
- THEN a JWT session is issued in an HttpOnly+Secure+SameSite cookie
  and the response redirects to /profile

#### Scenario: Wrong credentials
- WHEN sign-in is attempted with an unknown email OR an incorrect password
- THEN respond with a single generic "invalid email or password" message
  that does not distinguish which field was wrong

### Requirement: Google OAuth Sign-In
The system MUST allow a visitor to sign in with Google via Auth.js, linking the
Google identity to a user account through the Drizzle adapter's accounts table.

#### Scenario: First Google sign-in creates an account
- WHEN a visitor completes the Google OAuth flow for an email with no account
- THEN a User row and a linked Account row are created and a JWT session is issued

#### Scenario: Returning Google sign-in reuses the account
- WHEN a visitor completes the Google OAuth flow for an email already linked to Google
- THEN the existing user is signed in and no duplicate User row is created

### Requirement: JWT Session Management
The system MUST manage sessions as JWTs delivered in cookies that are HttpOnly,
Secure, and SameSite=Lax, with an explicit expiry claim; the session strategy
MUST be JWT because the Credentials provider is incompatible with database
sessions.

#### Scenario: Session cookie attributes
- WHEN any sign-in succeeds
- THEN the session cookie is set with HttpOnly, Secure, and SameSite, and the
  token carries an exp claim no further out than 30 days

#### Scenario: Sign-out clears the session
- WHEN an authenticated user signs out
- THEN the session cookie is cleared and protected routes are no longer reachable

### Requirement: Protected Route Group
The system MUST protect every route under the (app) route group: an
unauthenticated request to a protected route MUST be redirected to /login.
Middleware performs an optimistic check; the DAL remains the authoritative gate.

#### Scenario: Unauthenticated access is redirected
- WHEN an unauthenticated visitor requests a route under /(app)/*
- THEN middleware redirects them to /login

#### Scenario: Authenticated access is allowed
- WHEN an authenticated user requests a route under /(app)/*
- THEN the request proceeds to the route handler

### Requirement: Editable User Profile
The system MUST present an authenticated user with a profile page showing their
name, email, learning goal, and target date, and MUST allow the user to edit
their name, learning goal, and target date. Email is read-only.

#### Scenario: View profile
- WHEN an authenticated user opens /profile
- THEN their name, email, learning goal, and target date are displayed

#### Scenario: Update profile
- WHEN the user submits the profile form with a changed name, learning goal,
  or target date
- THEN the user's own row is updated via the DAL and the new values are shown

#### Scenario: Profile update is scoped to the session user
- WHEN a profile update request is submitted
- THEN the update is applied only to the row whose userId equals session.userId,
  regardless of any id present in the request body

