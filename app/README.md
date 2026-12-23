# Working on Lathe

This folder is the app. For what it does, see the [guide](../docs/guide.md); for how to send a change, see [CONTRIBUTING](../CONTRIBUTING.md).

## Needs

- macOS or Windows, with R and Python 3 on your PATH, or let Lathe make a uv environment per project. Python needs `pandas`, `duckdb`, `matplotlib` and `pyarrow`; R needs `jsonlite`.
- For papers: [Tectonic](https://tectonic-typesetting.github.io) (`brew install tectonic`, or `winget install TectonicTypesetting.Tectonic`), or any TeX distribution.
- [Claude Code](https://claude.com/claude-code), with an API key in `ANTHROPIC_API_KEY`. See [signing in](../README.md#run-it).

## Run it

```bash
npm install
npm start                 # build, then open the app
npm run check             # type-check
npm test                  # drive the real app from end to end, about 8 minutes
npm test -- packaged      # the same, plus the packaged app (run npm run package first)
```

In the tests a stand-in plays the AI (`test/fixtures/claude.mjs`), so they use no plan and no network for it. To run one suite, build first and then run its file: `node test/e2e/dashboard.ts`. Screenshots go to `test/.out/shots`. Set `LATHE_HIDDEN=0` to watch the window.

## Package it

```bash
npm run package           # the app itself, in release/ (mac-arm64/Lathe.app or win-unpacked/Lathe.exe)
npm run installers        # what people download: .dmg and .zip on macOS, .exe on Windows
```

`.github/workflows/windows.yml` tests the Windows build and checks that it packs.

## Release a version

1. Raise `version` in `package.json` and merge it.
2. Push a tag such as `v1.1.0`. The **Release** workflow packs macOS and Windows and leaves a draft on GitHub. Nobody sees a draft.
3. Read it, write what changed, and publish. Open copies of Lathe look every hour and offer it at the foot of the sidebar.

The packages hold Anthropic's Claude Agent SDK, which has [its own terms](https://code.claude.com/docs/en/legal-and-compliance). Check them before you publish one.

Lathe can only see releases of a public repository. On macOS an app replaces itself only when it's signed, which needs a paid Apple Developer account: put the certificate in the `CSC_LINK` and `CSC_KEY_PASSWORD` secrets, and `APPLE_ID`, `APPLE_APP_SPECIFIC_PASSWORD` and `APPLE_TEAM_ID` for Apple's check. Without them **Download** opens the release page.

## How it's built

- `electron/main.ts` opens the window, recent projects and settings.
- `electron/project.ts` holds a project's threads and databases, and keeps at most three threads' kernels running.
- `electron/session.ts` is one thread: the steps, the shared tables and the AI. The AI uses the Claude Agent SDK and only gets Lathe's own tools: `run_sql`, `run_r`, `run_python`, `look_at_table`, `pin_chart`, `read_article`, `edit_article`, `prepare_paper` and `remember`.
- `kernels/figures.R` and `kernels/lathe_figures.py` hold the look of the figures.
- `kernels/kernel.R` and `kernels/kernel.py` keep R and Python running. Each speaks one line of JSON per command and reports plots and changed tables after every step. Python keeps one DuckDB connection, so databases stay attached.
- `electron/saved.ts` reads a thread back from disk, wherever its project is now.
- `electron/script.ts` writes the Quarto file; `electron/paper.ts` writes the LaTeX paper and compiles it.
- `electron/platform.ts` holds what differs between macOS, Windows and Linux: finding programs, the virtualenv layout and where R is installed.
- `src/` is the window (React). Themes are data in `src/theme.ts`.
