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

1. Set the version with `npm version 1.0.0-beta.1 --no-git-tag-version` (substitute the next version) and merge both package files.
2. Push a tag such as `v1.1.0`. The **Release** workflow packs macOS and Windows and leaves a draft on GitHub. Nobody sees a draft.
3. Check both disk images and the Windows installer on clean machines, review the release notes and confirm redistribution rights before publishing. The website lists a release only when all three installers are available. Open copies of Lathe look every hour and offer it at the foot of the sidebar.

The installers include the Claude Agent SDK JavaScript and exclude its optional native executables. Users install Claude Code separately and authenticate directly with the provider. Review [Anthropic’s conditions](https://code.claude.com/docs/en/legal-and-compliance) for running the unmodified binary and the SDK license separately.

The release workflow requires signing and checks the signatures before uploading files. Local `npm run installers` builds can still be tested without certificates. For Windows configure Azure signing with the client, tenant, endpoint, account, profile and publisher secrets named in [the workflow](../.github/workflows/release.yml). Keep all credentials in GitHub Actions secrets.

Run `node test/e2e/first-install.ts` after building to exercise the real uv and Python downloads with an empty profile. Set `LATHE_BINARY` to an absolute executable path to test a packaged build. This test needs internet access and checks the same query after restarting.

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
