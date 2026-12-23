# sports&dietproject 01

A workout and diet tracker for a phone and a computer. It is meant to be quick
to fill in, careful about what the numbers can and cannot say, and private: the
data stays on your own devices. There is no account, no server and no tracking.

**Open it:** <https://wefallforbeauty.github.io/sportsdietproject/>

The project grows version by version. **01** lays the foundation: an app that
opens without a connection, a daily card for weight, calories, protein and
waist, starting ranges for losing fat while building muscle, and a backup file.

![The daily card and the starting ranges, for a made-up person](docs/screens.png)

## What it does

- **Today:** weight, calories, protein, waist and a note. Every field is saved
  as you leave it. Under each number are its target, the seven-day mean and the
  last value. A day with missing meals can be marked and is left out of the
  means. Earlier days can be filled in or corrected.
- **Goal:** ranges for calories, protein, weekly weight change, sets and target
  weight, worked out from a few answers, each with its source. They are wide on
  purpose: a formula cannot know your real maintenance calories.
- **Settings:** backup and restore, language (English or Turkish), your answers.

It is not medical advice, and its ranges are for adults only.

## Install

Open the address above.

- **Android (Chrome):** menu → *Add to Home screen* → *Install*.
- **Computer:** Chrome and Edge show an install button in the address bar. In
  Firefox, use it as a normal page or a bookmark.

After the first visit it opens without a connection.

## Your data

- It is kept in the browser's own database on the device. The page's security
  policy only lets it connect to the address it was loaded from, and a test
  checks that no request goes anywhere else.
- The repository and the published page hold the code only.
- **Make backups.** Clearing the browser's data deletes the records. The backup
  is a plain JSON file and is not encrypted, so keep it somewhere private.
- Restoring joins the file with what is on the device: for each value the later
  edit wins, and the other one is kept in the history. Nothing is deleted.
- In 01, devices do not sync by themselves. Until 02, a backup file carries the
  records from one to the other.

## Development

Plain JavaScript modules; no build step and no dependencies.

```
python -m http.server --directory app 8000     # then open http://localhost:8000
pip install playwright && python -m playwright install chromium
python -m unittest discover tests
```

`app/` is what gets published. [docs/METHOD.md](docs/METHOD.md) has the formulas,
their sources and the assumptions; [UPDATE_LOG.md](UPDATE_LOG.md) has the changes.

## Roadmap

| Version | What |
|---|---|
| **01** | Foundation and daily card |
| 02 | Sync between phone and computer over the home network |
| 03 | Workout log |
| 04 | When to add weight, and reminders |
| 05 | Weight trend and measured maintenance calories |
| 06 | Progress of each exercise |
| 07 | Training balance: sets per muscle group |
| 08 | Weekly summary and dashboard |
| 09 | Other goals |
| 10 | Second look: repairs only |
