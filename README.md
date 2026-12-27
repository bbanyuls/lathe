<p align="center"><img src="site/lathe.png" width="80" height="80" alt="Lathe logo"></p>

<h1 align="center">Lathe</h1>

<p align="center">Ask your data a question. Check how it got the answer.</p>

<p align="center">
  <a href="https://lathe.bbanyuls.com"><strong>See it work</strong></a> ·
  <a href="#run-it">Run it</a> ·
  <a href="docs/guide.md">Guide</a> ·
  <a href="CONTRIBUTING.md">Contributing</a> ·
  <a href="https://github.com/bbanyuls/lathe/issues/new/choose">Report a problem</a>
</p>

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="site/answer-dark.webp">
    <img src="site/answer.webp" width="100%" alt="A written answer in Lathe, under a bar chart of the ten countries that grew fastest">
  </picture>
</p>

Lathe is an open source desktop app for data analysis. Ask in plain words, and it works out the answer in R, SQL and Python on your computer. Every step stays there for you to open, change or run again.

It opens CSV, Parquet, Excel and JSON files, connects to DuckDB, SQLite, PostgreSQL and MySQL, and reads R Markdown, Quarto and Jupyter notebooks. Choose a Claude model, Codex default or a specific installed Codex model below the message box. The adjacent effort menu adjusts reasoning for the next answer.

## What you get

- **Answers you can check.** Numbers in an answer lead to the step that printed them, and numbers no step printed are marked.
- **Your own account.** Lathe uses your local Claude Code or Codex sign-in. It sells no tokens and has nothing to buy.
- **Three languages, one session.** A table made in SQL can be used by name in R or Python, and the other way round.
- **Something to show for it.** Turn a thread into a dashboard, a report, an article or a LaTeX paper.
- **A way to take over.** Write a step yourself, edit one the AI wrote, or export the whole analysis as a Quarto script.
- **Open code.** It's under the MIT licence, so you can read it, change it and share your version.

| Dashboard | Article |
| --- | --- |
| ![Three charts on a dashboard in Lathe](docs/dashboard.webp) | <picture><source media="(prefers-color-scheme: dark)" srcset="site/article-dark.webp"><img src="site/article.webp" alt="An article in Lathe with a figure in the text"></picture> |

## Run it

Lathe is young, and there are no installers yet, so for now you run it from source on macOS or Windows. You need:

- [Node.js](https://nodejs.org) 22
- Python 3 with `pandas`, `duckdb`, `matplotlib` and `pyarrow`
- [R](https://www.r-project.org) with `jsonlite`
- Either Codex CLI with isolated dynamic tools (tested with 0.179.0, sign in with `codex login`) or [Claude Code](https://claude.com/claude-code), with an API key from the [Claude Console](https://platform.claude.com) in `ANTHROPIC_API_KEY`

```bash
git clone https://github.com/bbanyuls/lathe.git
cd lathe/app
npm install
npm start
```

The first time, it opens a small example project with GDP per person for 152 countries. Try asking *"Did poorer countries catch up with richer ones?"*

Lathe uses whatever sign-in your Claude Code has and never sees or stores it. An API key is what Anthropic asks for in apps built on its Agent SDK. Read [its rules on signing in](https://code.claude.com/docs/en/legal-and-compliance) before you use a Claude subscription instead.

## What the AI sees

Your files stay on your computer and the code runs there. To answer you, the AI gets your questions, notes and pictures, the names of tables and columns, what steps print and their first plot, and 20 sample rows of a table it looks at. You can turn the sample rows off in **Settings**. The AI can also read a web page, but only one whose link you wrote in the thread, unless you gave it full access.

By default Lathe asks before it runs each step. You can also let it ask only when a step does something risky, such as writing files or going online. It decides that by reading the code, so treat it as a check and not as a sandbox: code written to hide what it does could get past it.

## Documentation

- [Asking and answering](docs/guide.md#asking-and-answering)
- [Staying in control](docs/guide.md#staying-in-control): permissions, privacy and usage
- [Data](docs/guide.md#data) and databases
- [Results and charts](docs/guide.md#results-and-charts)
- [Checking the work](docs/guide.md#checking-the-work)
- [Writing it up](docs/guide.md#writing-it-up) as an article, a report or a paper
- [Build, test and release the app](app/README.md)

## In this repository

| Folder | What's there |
| --- | --- |
| [`app/`](app) | The desktop app, and how to build, test and release it |
| [`docs/`](docs) | The guide to what Lathe does |
| [`site/`](site) | The web page: plain HTML, CSS and JavaScript with no build step |

The web page is at [lathe.bbanyuls.com](https://lathe.bbanyuls.com). To see your own copy, open `site/index.html` in a browser. To deploy it, run `npx wrangler deploy` here with your own Cloudflare account, or upload the `site/` folder to any static host.

## Help out

Bug reports are the most useful thing you can send, above all when Lathe gets a number wrong or says something the data doesn't support. [CONTRIBUTING](CONTRIBUTING.md) explains how to report one and how to change the code. For security problems, read [SECURITY](SECURITY.md) first.

## Licence

Lathe is under the [MIT licence](LICENSE). It relies on Anthropic's Claude Agent SDK, which npm installs separately and which isn't open source: Anthropic's [terms](https://code.claude.com/docs/en/legal-and-compliance) cover it. Lathe isn't made or endorsed by Anthropic. The example data has [its own source](app/demo/README.md).
