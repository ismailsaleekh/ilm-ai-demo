# materials-library Specification

## MODIFIED Requirements

### Requirement: Per-User Materials Isolation
All data-access functions for materials and collections in `lib/dal/` MUST
require a `userId` parameter sourced from the session, never from request
input. Every query MUST be scoped by that `userId`. This includes every
mutation of a material's state — its collection, its name, and its favorite
flag. Access to a material or collection owned by another user MUST return
404 (not 403) so existence is not leaked.

#### Scenario: Owner reads their own material
- WHEN a materials DAL function is called with the userId of the material's
  owner
- THEN the material is returned

#### Scenario: Cross-user access is denied as not-found
- WHEN a materials or collections DAL function is called with a userId that
  does not own the requested row
- THEN the function returns null and the route responds 404, never 403

#### Scenario: Cross-user favorite toggle is denied as not-found
- WHEN the favorite-toggle DAL function is called with a userId that does
  not own the target material
- THEN no row is updated, the function returns null, and the route responds
  404, never 403

## ADDED Requirements

### Requirement: Material Favorites
The system MUST allow an authenticated user to mark any material they own as
a favorite, and to un-mark it, so favorited materials can be surfaced for
quick access. Each material MUST carry a boolean favorite flag that defaults
to not-favorite. Toggling the flag MUST be owner-scoped: only the owner of a
material may change its favorite state, and the favorite state of a material
owned by another user MUST NOT be readable or changeable.

#### Scenario: Owner toggles a material on as a favorite
- WHEN the owner of a material toggles its favorite flag while it is not a
  favorite
- THEN the material's favorite flag becomes true and the updated state is
  returned to the owner

#### Scenario: Owner toggles a favorite back off
- WHEN the owner of a material toggles its favorite flag while it is already
  a favorite
- THEN the material's favorite flag becomes false and the updated state is
  returned to the owner

#### Scenario: Non-owner cannot toggle another user's favorite
- WHEN a user attempts to toggle the favorite flag of a material owned by a
  different user
- THEN no row is updated, the favorite-toggle function returns null, and the
  API route responds 404 so the material's existence is not leaked

#### Scenario: Favorite flag defaults to not-favorite
- WHEN a new material is created
- THEN its favorite flag is false until the owner explicitly toggles it on
