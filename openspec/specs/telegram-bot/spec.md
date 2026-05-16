# telegram-bot Specification

## Purpose
The telegram-bot capability gives Ilm AI a Telegram bot so a user can link
their Telegram account to their Ilm AI profile, receive a daily study reminder
at a time they choose, be notified when they keep an engagement streak, and
check their streak and learning goal with a `/status` command. It defines the
account-linkage security model — one-time codes stored hashed (SHA-256), a TTL
of at most 300 seconds, a 5-attempt cap, and no valid-but-expired oracle — the
webhook update-delivery contract (secret-token verification, bot token from the
environment), and the reliability rules for the node-cron daily-reminder and
streak-check jobs (idempotent bodies, overlap guards, timezone-correct
schedules, caught-and-logged failures).

## Requirements
### Requirement: One-Time Hashed Link Codes
Account linkage MUST use one-time codes that are stored hashed (SHA-256),
TTL ≤ 300 seconds, max 5 verification attempts before the code is invalidated.

#### Scenario: Successful linkage
- WHEN the bot receives /start with a valid unexpired code payload
- THEN the user's telegram_chat_id is set and the code is invalidated

#### Scenario: Expired code
- WHEN the bot receives /start with a payload that has exceeded TTL
- THEN the bot replies "this link expired, generate a new one" and increments
  no attempt counter (no oracle for valid-but-expired vs invalid)

#### Scenario: Attempt cap reached
- WHEN /start is sent with a wrong code payload for a 5th time against an
  unexpired link code
- THEN the code is invalidated and all further /start attempts with it are
  rejected

### Requirement: Account Linkage Flow
A user MUST be able to link their Telegram account to their Ilm AI profile by
generating a one-time code in the app and sending `/start <code>` to the bot.
The code MUST be minted against the authenticated user's profile; the linked
Telegram chat id MUST come from the Telegram-verified update, never from
user-typed input. One code MUST link at most one chat.

#### Scenario: A user generates and redeems a link code
- WHEN a signed-in user generates a link code in the app and sends
  `/start <code>` to the bot within the TTL
- THEN the bot links that Telegram chat to the user's profile and confirms the
  link

#### Scenario: A consumed code cannot link a second chat
- WHEN a link code that has already been redeemed is sent in a second `/start`
- THEN the bot rejects it and links no further chat

### Requirement: Webhook Update Delivery
The bot MUST receive updates via a Telegram webhook, not long-polling. The
webhook route MUST verify Telegram's `X-Telegram-Bot-Api-Secret-Token` header
against `TELEGRAM_WEBHOOK_SECRET` before processing an update, and MUST hand
the raw update to grammY. The bot token MUST be read from
`process.env.TELEGRAM_BOT_TOKEN`, never a source literal.

#### Scenario: An update with a valid secret token is processed
- WHEN Telegram delivers an update whose secret-token header matches the
  configured secret
- THEN the route passes the update to the bot and responds 200

#### Scenario: An update with a missing or wrong secret token is rejected
- WHEN a request arrives whose secret-token header is missing or does not match
- THEN the route responds with a 401 and processes no update

### Requirement: Daily Reminder
The system MUST send a linked user a daily study reminder at a time the user
chooses. The reminder MUST be scheduled with `node-cron` and MUST be
idempotent — a user MUST NOT receive more than one reminder on the same day.

#### Scenario: A user receives one reminder at their chosen time
- WHEN the scheduled tick runs at a minute matching a linked user's chosen
  reminder time and that user has not been reminded today
- THEN the bot sends exactly one reminder message and records the reminder for
  that day

#### Scenario: A user is not reminded twice in one day
- WHEN a reminder tick runs again on a day a linked user has already been
  reminded
- THEN no second reminder is sent to that user

### Requirement: Streak Notifications
The system MUST track each linked user's engagement streak — the count of
consecutive days the user opened the app or interacted with the bot — and MUST
notify the user, via a `node-cron`-scheduled job, when the streak reaches a
milestone.

#### Scenario: A streak milestone is announced
- WHEN the streak job runs and a linked user's consecutive-day streak has
  reached a milestone
- THEN the bot sends that user a streak notification

### Requirement: Status Command
The bot MUST answer the `/status` command for a linked chat with that user's
current engagement streak and learning goal.

#### Scenario: A linked user checks their status
- WHEN a linked user sends `/status`
- THEN the bot replies with the user's current streak and their learning goal

#### Scenario: An unlinked chat sends /status
- WHEN a chat that has not completed linkage sends `/status`
- THEN the bot replies that the chat is not linked and explains how to link

### Requirement: Per-Chat Rate Limiting
The bot MUST rate-limit inbound updates per Telegram chat id so a single chat
cannot flood the bot or brute-force link-code verification faster than the
attempt cap allows.

#### Scenario: A flooding chat is throttled
- WHEN a single chat sends more updates than the per-chat window allows
- THEN updates beyond the limit are dropped without being processed

### Requirement: Scheduled Job Reliability
Every scheduled job MUST be idempotent and MUST be guarded against overlap — a
new tick MUST be skipped while the previous run of that job is still active. A
job failure MUST be caught and logged, never thrown into the scheduler.

#### Scenario: An overrunning job does not run twice concurrently
- WHEN a scheduled tick fires while the previous run of the same job has not
  finished
- THEN the new tick is skipped and the previous run is left to complete

#### Scenario: A job failure does not crash the scheduler
- WHEN a scheduled job throws during a run
- THEN the error is caught and logged and the scheduler continues to fire
  later ticks

### Requirement: Per-User Telegram Linkage Isolation
All data-access functions for Telegram linkage in `lib/dal/telegram.ts` MUST be
scoped either by a `userId` sourced from the authenticated session or by a
Telegram chat id taken from a Telegram-verified update. A user MUST NOT be able
to read or influence another user's linkage, streak, or reminder state.

#### Scenario: A user reads only their own linkage
- WHEN a linkage or status lookup is performed for a session userId or a
  verified chat id
- THEN it returns only that user's linkage state and never another user's

