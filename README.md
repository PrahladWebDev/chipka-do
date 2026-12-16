# Chipka Do

Share code, logs and errors with a link, without sharing your passwords. Live at [chipkado.prahladsingh.in](https://chipkado.prahladsingh.in).

![Chipka Do](public/img/og.png)

- **Finds secrets before you share.** Passwords, API keys, tokens, emails, phone numbers, Aadhaar, PAN and card numbers are found in your browser and hidden in one click.
- **Reads error logs.** Shows the main error, the first line of your own code, and folds library lines.
- **JSON tree, Markdown pages, and comparing two versions.**
- **Works from a terminal:** `cat error.log | curl --data-binary @- https://chipkado.prahladsingh.in`
- **Deletes itself** after one read, or after 10 minutes to 30 days. Optional password, which encrypts the paste.
- No login, no public list, no trackers.

## Run it on your computer

Needs Node 20.19 or newer.

```bash
npm install
npm start
```

Open http://localhost:4230. Without Redis, pastes live in memory and are lost when it stops.

## Tests

```bash
npm test
TEST_REDIS_PORT=6379 npm test   # also tests Redis, using database 8
```

## How it is built

| Path | What it does |
|---|---|
| `public/js/secrets.js` | The secret finder. The browser and the server use the same file |
| `public/js/understand.js` | Finds the type of a paste and the main error of a log |
| `public/js/worker.js` | Colours and compares text away from the page |
| `lib/pastes.js` | Create, read, change, delete, passwords, one-time reads |
| `lib/store.js` | Redis or memory, with one shared size limit |
| `lib/web.js` | Pages, API, terminal and request limits |
| `scripts/admin.js` | Owner tools |

Uses Node, Express, Redis, [highlight.js](https://highlightjs.org) (BSD-3-Clause), [markdown-it](https://github.com/markdown-it/markdown-it) (MIT), [jsdiff](https://github.com/kpdecker/jsdiff) (BSD-3-Clause) and [qrcode-generator](https://github.com/kazuhikoarase/qrcode-generator) (MIT). Fonts: Yatra One, Mukta and JetBrains Mono (SIL Open Font License).

The steps for a server are in [DEPLOYMENT_GUIDE.md](DEPLOYMENT_GUIDE.md).
