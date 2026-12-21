# Lathe

A desktop app for data analysis in **R, SQL and Python**, where the AI works in small steps you can see, edit and approve. You connect your own AI: Lathe drives the Claude Code already on your Mac, so it uses your own plan and sells no tokens.

## What it does

- **Steps, not a chat.** Each thing the AI does is a card: SQL, R or Python code, its output, the tables it made and any plot. It waits for **Run**, **Edit** or **Skip**, or runs straight away if you turn asking off.
- **One session, three languages.** A table made in one language can be used by name in the others. Lathe passes it along whenever a step mentions it.
- **You can write code too.** Switch the composer to SQL, R or Python and press ⌘↵.
- **Make a script.** The steps you keep become one Quarto file. **Rerun from scratch** replays them in brand-new R and Python sessions and checks that you get the same tables.
- **Private by default.** The AI sees column names, and 20 sample rows only if you allow it. Your code runs on your Mac; only printed output and plots are sent.
- **Projects and threads.** A project is a folder of data. Each question you work on gets its own thread, with its own R and Python, so threads don't step on each other's tables. The last three threads you used keep running; reopen an older one and press **Rerun the kept steps**. The sidebar lists every project you've opened, each with its threads, so you can jump to a thread in another project in one click; only the open project runs anything. Everything is saved in `.lathe/` inside the project folder.
- **Databases.** Connect DuckDB, SQLite, PostgreSQL or MySQL to a project. Every thread can query it in SQL (`FROM name.table`), read-only, and the AI knows its tables. Paste a connection URL or fill in the fields, and **Test** shows the tables it found before you keep it. Browse tables in the sidebar, preview them, or load one into the thread. Passwords are encrypted with the macOS Keychain.
- **Drop data in.** Drop CSV, Parquet, Excel or JSON files on the window to copy them into the project's `data/` folder; DuckDB and SQLite files are connected where they are. Lathe never writes to them again.
- **Save a table to the project.** Any table a thread makes can be saved to `data/derived/` as Parquet. The project remembers which thread and step made it, every thread (and the AI) can read it, and clicking it in the sidebar opens the thread that made it.
- **Fast tables between languages.** A table is only written for the other language when a step there uses it, as Parquet when R has `nanoparquet` (the sidebar offers to install it) and as typed CSV otherwise. For 2 million rows: a Python step that made the table went from 3.0 s to 0.14 s, and moving it to R from 12.2 s to 0.35 s, with dates and time zones kept.
- **Themes.** Seven themes (four dark, three light), six accents, text size, density and code font. Plots from R and Python are drawn in the theme's colours, or on white paper for documents.
- **Keyboard first.** ⌘K finds any command, thread, table or database table. ⌘N new thread, ⌘B and ⌘J hide the panels, ↵ / E / S run, edit or skip a proposed step.

## Needs

- macOS, with R and Python 3 on your PATH. Python needs `pandas`, `duckdb` and `matplotlib`; R needs `jsonlite`.
- [Claude Code](https://claude.com/claude-code), signed in (run `claude` once).

## Run it

```bash
npm install
npm start                 # build, then open the app
npm run check             # type-check
```

Package it as `release/Lathe-darwin-arm64/Lathe.app`:

```bash
npm run build && npx electron-packager . Lathe --platform=darwin --arch=arm64 --out=release --overwrite \
  --icon=build/icon.icns --no-asar --ignore='^/(src|electron|build|release)($|/)' --ignore='claude-agent-sdk-darwin'
```

## How it's built

- `electron/main.ts` opens the window, recent projects and settings.
- `electron/project.ts` holds a project's threads and databases, and keeps at most three threads' kernels running.
- `electron/session.ts` is one thread: the steps, the shared tables and the AI. The AI uses the Claude Agent SDK with four tools of Lathe's own: `run_sql`, `run_r`, `run_python` and `look_at_table`.
- `kernels/kernel.R` and `kernels/kernel.py` keep R and Python running. Each speaks one line of JSON per command and reports plots and changed tables after every step. Python keeps one DuckDB connection, so databases stay attached.
- `electron/script.ts` writes the Quarto file.
- `src/` is the window (React). Themes are data in `src/theme.ts`.
