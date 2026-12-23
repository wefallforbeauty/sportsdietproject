# Update log

## 01 (2026-12-23)

The foundation and the daily card.

- **An app that opens without a connection,** installable on a phone, published
  from `app/` once the tests pass. A new version is announced and taken only
  when you choose to reload.
- **Today:** weight, calories, protein, waist, a note and a mark for incomplete
  days. Comma and point both work as the decimal mark, and `2.350` is read as
  2350 calories. A value that cannot be right is refused with the reason. A
  half-typed value is saved when the app goes to the background.
- **Goal:** starting ranges from the first questions, with their sources. No
  calorie deficit is suggested to somebody who is at the goal or already light,
  and no ranges are shown to minors.
- **Backup and restore** as one JSON file, taken whole or not at all, and a
  notice when records have gone a week without a backup.
- **Records made for syncing:** each value has its own time and device, so two
  copies can be joined in either order with the same result.
- English and Turkish; light and dark.

Not in 01: syncing (02), workouts (03), and anything measured from your own
records beyond the seven-day mean (05).
