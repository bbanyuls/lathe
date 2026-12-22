<p><img src="site/lathe.png" width="72" alt=""></p>

# Lathe

**Ask your data a question. Check how it got the answer.**

Lathe is an open source desktop app for data analysis. Ask in plain words, and it works out the answer in R, SQL and Python on your computer. Every step stays there for you to open, change or run again.

![A written answer in Lathe, with the chart and regression behind it open on the right](site/answer.webp)

## Why use it

- **You can check the answer.** Numbers in an answer lead to the step that printed them, and numbers no step printed are marked.
- **It uses the AI you already have.** Lathe works through Claude Code and your own Claude plan. It sells no tokens. Claude is the only AI it supports today.
- **Three languages, one session.** A table made in SQL can be used by name in R or Python, and the other way round.
- **The work ends up somewhere.** Turn a thread into a dashboard, a report, an article or a LaTeX paper.
- **You can take over at any point.** Write a step yourself, edit one the AI wrote, or export everything as a Quarto script.

The [guide](docs/guide.md) covers all of it.

| Dashboard | Article |
| --- | --- |
| ![Three charts on a dashboard in Lathe](site/dashboard.webp) | ![An article in Lathe with a figure in the text](site/article.webp) |

## Run it

Lathe is young, and there are no installers yet, so for now you run it from source on macOS or Windows. You need:

- [Node.js](https://nodejs.org) 22
- Python 3 with `pandas`, `duckdb`, `matplotlib` and `pyarrow`
- [R](https://www.r-project.org) with `jsonlite`
- [Claude Code](https://claude.com/claude-code), signed in (run `claude` once)

```bash
git clone https://github.com/bbanyuls/lathe.git
cd lathe/app
npm install
npm start
```

The first time, it opens a small example project with GDP per person for 152 countries. Try asking *"Did poorer countries catch up with richer ones?"*

## What the AI sees

Your files stay on your computer and the code runs there. To answer you, the AI gets your questions, notes and pictures, the names of tables and columns, what steps print and their first plot, and 20 sample rows of a table it looks at. You can turn the sample rows off in **Settings**.

By default Lathe asks before it runs each step. You can also let it ask only when a step does something risky, such as writing files or going online. It decides that by reading the code, so treat it as a check and not as a sandbox: code written to hide what it does could get past it.

## In this repository

| Folder | What's there |
| --- | --- |
| [`app/`](app) | The desktop app, and how to build, test and release it |
| [`docs/`](docs) | The guide to what Lathe does |
| [`site/`](site) | The web page: plain HTML, CSS and JavaScript with no build step |
| [`mockups/`](mockups) | The first design sketches |

To see the web page, open `site/index.html` in a browser. To deploy it, upload the `site/` folder to any static host.

## Help out

Bug reports are the most useful thing you can send, above all when Lathe gets a number wrong or says something the data doesn't support. [CONTRIBUTING](CONTRIBUTING.md) explains how to report one and how to change the code. For security problems, read [SECURITY](SECURITY.md) first.

## Licence

Lathe is under the [MIT licence](LICENSE). It relies on Anthropic's Claude Agent SDK, which npm installs separately and which has [its own terms](https://code.claude.com/docs/en/legal-and-compliance). The example data has [its own source](app/demo/README.md).
