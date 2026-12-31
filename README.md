# Replicus

Write, run and review code together in real time. For pair programming, technical interviews and teaching.

[Live site](https://replicus-collaborative-tool.vercel.app)

## Features

**Rooms**
- Saved rooms with private links, listed in My rooms, where they can be searched, sorted and pinned. Code, chat and history are kept.
- Host controls: who can edit or only view, lock the room, remove people.

**Editor**
- Several people can type at once without losing anything, also after a dropped connection.
- Files and folders, comments on lines, named cursors, following someone's cursor.
- Runs JavaScript, TypeScript, Python, Java, C, C++ and PHP, with shared input.
- Test cases with expected output, including hidden ones.
- Version history with comparison and restore, and a replay of how the code was written.
- Live preview for web pages, formatting and starter code.
- File tabs, panels to resize, focus mode, a command menu (Ctrl+K) and other shortcuts (press ? to see them).
- Light and dark theme, five sets of code colours including high contrast, font size, indent and line wrapping.
- Import from GitHub, export to a commit or gist, download as a zip.

**Interviews**: a question that appears at the start, a timer, private notes with a rating, and a report to print or download.

**Classrooms**: a task, starting files, a separate editor for each student that the teacher can open, "I need help", and test results per student.

**AI helper** (optional): explains errors, gives hints and reviews code. Students get hints rather than solutions, and interview candidates can't use it.

**Admin**: usage analytics.

## Run it locally

You need Node.js 22 and MongoDB.

```bash
npm install
cp .env.example .env   # then fill it in
npm run server:dev     # the server, on port 5000
npm start              # the website, on port 3000
```

To make an admin account, put your email in `seedAdmin.js`, set `ADMIN_PASSWORD` (at least 12 characters) and run `node seedAdmin.js`.

## Tests

```bash
npm run test:server    # needs MongoDB on port 27017, or set TEST_MONGO_URI
npm test
```

The server tests start the real server with a new database, which they delete afterwards. Email, code running and the AI are faked.

## How it works

| Folder | What it has |
| --- | --- |
| `app.js`, `server.js` | HTTP app and startup |
| `routes/` | HTTP API: accounts, rooms, AI helper, analytics |
| `sockets/` | Socket.IO: joining, live edits, cursors, chat |
| `services/access.js` | Every rule about who may do what |
| `services/liveDocs.js` | Open documents: loading, saving, versions, recording |
| `services/realtime.js` | What each person is told about a room |
| `src/shared/` | Languages and starter code, used by both sides |
| `src/lib/roomClient.js` | The browser's connection to a room |
| `src/Components/workspace/` | The editor page and its panels |

- **Editing** uses [Yjs](https://yjs.dev), which merges edits made at the same time. The server keeps open documents in memory and saves them to MongoDB two seconds after the last edit, at least every ten seconds while people type, and when it shuts down.
- **Identity** comes from the login token, for both HTTP and sockets. The server decides every permission; the website only hides what you can't use.
- **One server.** Documents live in one process. To run several, you'd need to send everyone in a room to the same one, or share edits between them (for example with Redis).

## Limits

| What | Limit |
| --- | --- |
| Running code | 50 per user per day (`RUNS_PER_DAY`), 10 per minute. A program that reads input needs some, as JDoodle never ends an empty input. |
| AI helper | 20 per user and 200 in total per day |
| Room | 200 members, 30 files, 10 tests, about 1 MB of code |
| Login and codes | 30 attempts per account in 15 minutes |

## Deployment

- **Server** (Render): build with `npm install`, start with `node server.js`, and set the variables from `.env.example`. `GET /health` can be used as the health check.
- **Website** (Vercel): set `REACT_APP_BACKEND_URL`. On another host, make every path serve `index.html`, so that room links open directly.
