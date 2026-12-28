# What Lathe does

Everything the app can do, grouped by what you're trying to get done. New here? Start with the [README](../README.md).

[Asking and answering](#asking-and-answering) · [Staying in control](#staying-in-control) · [Data](#data) · [Results and charts](#results-and-charts) · [Checking the work](#checking-the-work) · [Writing it up](#writing-it-up) · [Writing code](#writing-code) · [Projects](#projects) · [The app](#the-app)

## Asking and answering

- **A conversation.** You ask in plain words. The AI says what it is about to do, folds its working steps into one line, shows the results that matter, and answers. Every step is still there: click it for its SQL, R or Python code. Code you write yourself reads as your message, with its result as the reply.
- **No waiting.** Answers appear as they are written. Messages you send meanwhile wait above the message box and go next, in order. Use the arrows to reorder them while the current answer continues. You can also edit, remove or send one at once.
- **Code that works.** When the AI's code fails, it corrects it in place and you see the version that runs; the attempts are kept in the step's details. **Fix it** does the same for your own code, and shows what changed before it runs.
- **Point at things.** Type `@` in the message box to name a table, a step, a file or a database table. In an empty box, ↑ takes back the last queued message for editing. With no queue, use ↑ and ↓ to browse past questions. ⌘F finds words in the thread.
- **Commands.** Type `/` to see shortcuts. Select one with the arrow keys and press Tab or Enter. Use `/search` for a web search, `/paper` for a PDF, or `/sql`, `/python` and `/r` to write code. Selecting a command alone runs nothing.
- **Drafts.** Switch threads or projects and return to your unsent text, data files and pictures while the window stays open.
- **Show it a picture.** Paste or drop a chart or a scanned table with your question, or choose one from **+**.
- **Add data to a message.** Drop a file or a zip on the window, or choose it from **+**, and write what to do with it: "from this, make a chart of…". The AI knows which files you mean. × leaves it out of the message and keeps it in the project.
- **Choose a model and effort.** Select Claude or Codex under the message box. Auto effort uses the provider default. The menu lists the levels your model supports. Lathe remembers your choice for each model. While typing, use ⌘⇧E (Ctrl+Shift+E on Windows) to open the menu, or Ctrl+Shift+comma and Ctrl+Shift+period to decrease and increase effort. Choose Codex default or a specific model from your local Codex installation. Each question starts an isolated session with the latest 24 thread items (up to 24,000 characters), project context and Lathe tools. Switching providers sends recent context to the provider you choose.
- **Search the web.** Choose **+ → Search the web…** or type `/search` followed by a public question. The selected provider receives everything after the command in a separate session without project files or chat history. Search uses your account quota. In an ordinary analysis, the assistant can search for the exact HTTPS link you supplied. The thread shows the query. A search result may contain only an excerpt.
- **Give it a link.** Paste a public HTTPS link into your message. Codex reads static HTML and text up to 2 MB, without cookies or redirects. Claude uses WebFetch. The thread shows what it read. If a site blocks automatic reading, put the link in the composer and choose **+ → Read link in browser…**. Select a passage or leave it unselected for the visible article, then choose **Add to draft**. Review the quote before sending. If access is blocked, paste a passage from your own browser.
- **Ask again from the middle.** Point at a question you asked, change its words and ask. It opens a new thread with everything that came before it, tables included; the first one stays as it was.
- **Ideas for what to ask next.** After a step or an answer, Lathe suggests up to three questions based on what's in the thread, such as explaining a model's estimates. A failed step has its own way on, beside the error: install the missing package, or ask the AI to fix it. This makes no AI call; picking one puts it in the composer.
- **Analysis templates.** Star a question to save it in this project. In the command palette, type `templates` to reuse it or start a data quality check, group comparison or trend analysis. Each opens an editable draft. Remove saved templates with ×.
- **Search across conversations.** Search the project’s questions, answers and notes from the command palette. Start with `messages:` to show only conversation results. Choose a match to jump to it without losing your unsent draft.
- **Tells you when it's done.** If you're in another app when an answer is ready or a step waits for you, you get a notification. **Settings → AI** turns it off.

## Staying in control

- **You decide what it may do.** Under the message box: **Talk only** (no code runs), **Ask every time** (the default), **Ask when it matters** (analysis runs; writing files, going online, running programs, unknown packages and reading outside the project wait for you) or **Full access**. Lathe judges this by reading the code. It is not a sandbox: code written to hide what it does could get past it.
- **See what needs you.** Threads that wait for your answer, or have one you haven't read, come first in the sidebar, followed by those still working. A step that waits for you sits just above the message box.
- **At a glance.** A card beside the thread counts its figures, models, tables and steps, and shows what is left of your usage limits.
- **Private by default.** Your code runs on your computer. The AI sees column names, what steps print, their first plot, your notes, and 20 sample rows of a table it looks at. Turn the sample rows off in Settings. The page reader opens only web pages whose link you wrote in the thread, unless you chose **Full access**.
- **Usage.** Each answer says how many tokens it took. **Settings → Usage** shows what your Claude plan has left and what Lathe used in 30 days, by project and model. The AI only gets Lathe's own tools and a reader for web pages, never the connectors of your Claude account.

## Data

- **Drop data in.** Drop CSV, Parquet, Excel or JSON files on the window to copy them into the project's `data/` folder; DuckDB and SQLite files are connected where they are. From a zip, Lathe takes out the files it can read, also from zips inside it, and leaves the rest. Lathe never writes to them again.
- **Look before you load.** Click a data file in the sidebar to see its first rows and how many there are. **Query** starts one on it in SQL, **Load into thread** makes it a table.
- **All of the data.** When a query's `LIMIT`, or `nrows` in Python and R, cuts a table, Lathe marks it ("only 5 of 240 rows"), marks what was worked out from it, and tells the AI to load the rest.
- **Tables that count every row.** Sorting and filtering a table or file look through all of it, not only the 200 rows on screen, so the first row really is the highest. A line below sums up each column (average, median, total, range, missing and more) and follows the filter. Databases are only added up when you ask.
- **Databases.** Connect DuckDB, SQLite, PostgreSQL or MySQL to a project. Every thread can query it in SQL (`FROM name.table`), read-only, and the AI knows its tables. Paste a connection URL or fill in the fields, and **Test** shows the tables it found before you keep it. Browse tables in the sidebar, preview them, or load one into the thread. Passwords are encrypted with the system keychain (Keychain on macOS, DPAPI on Windows).
- **Save a table to the project.** Any table a thread makes can be saved to `data/derived/` as Parquet. The project remembers which thread and step made it, every thread (and the AI) can read it, and clicking it in the sidebar opens the thread that made it.

## Results and charts

- **Output you can read.** `summary()` of a model in R or statsmodels, `t.test()` and the scipy tests show as results: estimates with standard errors, 95% intervals and p-values, rounded to what the standard error supports, then fit statistics. **Show as printed** gives the original text. Tables, counts, correlation matrices and R's `summary()` of a data frame show as tables, in the order they were printed, with warnings set apart. Their numbers are rounded for reading; point at one for every digit, or at a table to copy it or add it to the article. The report and the paper print them the same way.
- **A side panel you open when you need it.** Click a figure, table, model or step and it opens in a tab; ⌘J (Ctrl+J on Windows) lists what else can be opened. Change a step's code beside its figure and press ⌘↵ to run it again. Filter or sort a table, then **Keep as a step** to run that on every row.
- **Room when you need it.** The side panel can take the whole window, and give it back.
- **Charts.** Open a table, file or database table and choose **Chart**: a trend, groups, a scatter or a histogram, worked out from every row, not a preview. A sentence says what it shows and what to be careful about: intervals, rows left out, repeated units, a mean pulled by a few values. Read any point with the pointer or the arrow keys, ask about the chart, or add a table's chart to the thread as Python you can edit.
- **Dashboard.** Pin any chart, or ask for a dashboard and the AI picks the charts. They draw from every row, and one set of filters changes all of them.
- **Plots at hand.** The sidebar lists every figure in the project by title. Rest on one to see it, click to open it beside the thread that drew it, and star the ones that matter to keep them first. The **…** menu above picks which parts the sidebar shows.
- **Plots that look finished.** matplotlib and ggplot2 figures share one look: the finding as the title, the unit under it, lines named at their ends, and grid lines only where they help. Draw one bar or line in a colour and the rest in grey, and its name turns bold. Base R plots take the same font and colours. What your code sets itself is kept. The font is [Schibsted Grotesk](https://github.com/schibsted/schibsted-grotesk) (SIL Open Font License, in `app/kernels/fonts/OFL.txt`); R on Windows uses its own.
- **Plots your way.** **Settings → Plots** sets the colours R, ggplot2 and Python draw with (Lathe's own, Okabe–Ito for colour blindness, or greys for print), the background and the grid lines.
- **Take any result with you.** Tables are as wide as the conversation. Under each table, model and figure there are actions to copy it (cells, image, Markdown, CSV or LaTeX), save it as a file or add it to the article. Tables inside an answer have them too.

## Checking the work

- **Trace every number.** Numbers in an answer are underlined and lead to the step that printed them. Numbers no step above printed get a wavy line, and **Ask to show the working** requests the calculation. The report lists them before you share a paper. A match means the value was printed, not that the sentence around it is right.
- **Compare models.** Call `log_model()` in R or Python (scikit-learn, statsmodels, `lm`/`glm`, or your own metrics) and the models view lines them up, best value per metric marked when they can fairly be ranked (same outcome, same number of rows). Each regression's residuals are checked, and **Ask to fix** turns a warning into a question. Robust standard errors count: fit with `cov_type="HC3"` in statsmodels, or call `log_model("name", fit, robust = TRUE)` in R.
- **Estimates side by side.** The models view also shows the table a paper prints: models across, terms down, standard errors or 95% intervals under each estimate. It copies as LaTeX, and the report and paper include it.
- **See whether a result holds.** **Does it hold?**, under any model, picks one estimate and fits the model again with other controls, without its most influential rows (Cook's distance above 4/n) and with other standard errors. It draws every version, sorted, with the choices behind each, says whether the direction and the size survive, and names the choice that matters most. Untick a choice you wouldn't defend. The outcome and the term never change, terms that share a variable stay together, and the refits use the rows the model saw, even if the table has changed since. **Add to notes** keeps the result with the number of versions tried. Works for `lm`, `glm`, and OLS, Logit, Probit, Poisson and GLM from statsmodels, without weights or offsets. No AI call.
- **Step map.** See which file, table or variable each step uses. Choose a step to see what it rests on and what a change to it may affect. It is worked out from the code, so names built while the code runs are missed.

## Writing it up

- **An article you write.** Each project has one page beside the chat, kept as plain Markdown in `article.md`. Start from a thread, from a draft by the AI, or from nothing. Type `/` for a section, an equation or a result; figures, tables and models show in place and follow their step when it runs again. Select a passage and choose **Ask for a change**: what the AI writes is marked until you keep or undo it. Export it as a PDF, a web page, or LaTeX with its figures. If another app changes the file while you write, that version is kept beside yours.
- **Numbers in the article know their step.** Point at one to see the value behind it and open the step that made it. The page counts the numbers no step produced, so you can check them before you export.
- **Reports.** **Report** shows the thread as a clean document: your notes, the answers, figures, small tables (up to 40 rows and 12 columns; a step that makes more than six is taken as working data), models and tests, with code if you want it. Export it as a PDF (no LaTeX needed), a single web page, LaTeX or Quarto. Figures save as images or as vector PDFs for a journal, tables as CSV, and tables and models copy as LaTeX. Exports go to the project's `exports/` folder and never replace a file.
- **Write it up as a paper.** **Report → Paper** turns the kept steps into LaTeX in the project's `paper/` folder: your questions and the AI's notes become the text, small result tables become booktabs tables, plots are redrawn on white for print, logged models get one comparison table, and every step's code goes in an appendix. It compiles with [Tectonic](https://tectonic-typesetting.github.io) (or latexmk / pdflatex) and the PDF shows in the panel. It says when steps changed since the last build.
- **Notes in Markdown.** Write between any two steps, as you would in R Markdown or Obsidian. Type `[[` to link a step, a table or another thread. Notes go into the script and the paper, and the AI reads them.

### Editable LaTeX

In **Report → LaTeX**, choose **Save LaTeX** to create a fresh folder under `paper/` with `main.tex` and its figures. The kept steps are run again in fresh sessions to draw the figures as vectors on white. If they took more than a minute in all, and the figures on screen are already on white, those are used instead. A figure that can't be drawn again is copied as it is on screen. If you have reopened a saved thread, rerun the kept steps to load its tables before exporting. You can edit the copy independently of subsequent PDF builds.

### Papers from the chat

Figures appear with their analysis steps, and the AI can show the ones that matter inside its answer; click one to open the step that drew it. **Ask about this** drafts a question about a specific figure. **Quote** adds selected text or an entire answer to your draft.

Choose **Report** in the composer, then **Paper**. Choose **Build PDF** once to compile the kept steps. The viewer opens the full paper with page navigation, zoom and a fit-width control. **LaTeX** shows the generated LaTeX. New chat messages and changed steps can make the PDF stale. Rebuild when you want to include them.

You can also ask “Write up these results as a PDF.” Lathe can queue the paper after the final answer so the findings appear in the document. For a direct local build, send `/paper` in chat. This shortcut uses no AI call. Both chat paths compile the current results and existing figures in a fresh `paper/draft-…/` folder without rerunning analysis steps. After reopening a saved thread, rerun the kept steps first if you need small tables in the report. Select **View paper** in the thread to return to the latest build.

## Writing code

- **You can write code too.** Lathe chooses the language by default. To write your own step, use + in the composer, select SQL, R or Python, then press ⌘↵ (Ctrl+Enter on Windows). The composer returns to chat after running it.
- **One session, three languages.** A table made in one language can be used by name in the others. Lathe passes it along whenever a step mentions it.
- **Fast tables between languages.** A table is only written for the other language when a step there uses it, as Parquet when R has `nanoparquet` (the sidebar offers to install it) and as typed CSV otherwise. For 2 million rows: a Python step that made the table went from 3.0 s to 0.14 s, and moving it to R from 12.2 s to 0.35 s, with dates and time zones kept.
- **Scratchpad.** Try code on the thread's tables with ⌘⇧J. Everything is put back afterwards: tables, variables, options and random numbers. When something is worth having, **Keep as a step**.
- **Open notebooks.** An `.Rmd`, `.qmd`, `.ipynb` or `.md` file opens as a new thread; the file is only read. Nothing runs until you press **Run all**, which stops at the first error. Chunks marked `eval=FALSE` and languages Lathe doesn't run stay as text. Inline `` `r …` `` code isn't evaluated, and file paths are looked up in the project folder.
- **Make a script.** The steps you keep become one Quarto file. **Rerun from scratch** replays them in brand-new R and Python sessions and checks that you get the same tables.
- **Packages per project.** A project can have its own Python (made with uv: `pyproject.toml` and `uv.lock`) and its own R library (versions in `r-packages.json`). Install, find and remove packages in Environment, or from a step that lacks one. The AI can also install one it needs, as a step: with full access it goes straight into the project's own environment, but it always asks before changing a Python or R shared with the rest of your computer. An R package a step loads from your personal library is copied into the project's, so `r-packages.json` lists everything the project uses. Projects share one copy of each package on disk, as clones or hard links, so another project with the same packages takes almost no extra space and needs no download.

## Projects

- **Projects and threads.** A project is a folder of data. Each question you work on gets its own thread, with its own R and Python, so threads don't step on each other's tables. The last three threads you used keep running; reopen an older one and press **Rerun the kept steps**. The sidebar lists every project you've opened, each with its own threads and data, so you can jump to a thread in another project in one click; only the open project runs anything. Everything is saved in `.lathe/` inside the project folder.
- **Nothing expires.** Open a thread days later and ask: Lathe runs its kept steps again first, so the tables are there. If a step did more than analyse (wrote a file, went online), it leaves that to you.
- **Library.** Projects are folders, each in its own colour with its newest plot printed on the front. Open one to see its threads, its models with their checks, and its data. Removing a project from the library deletes nothing on your computer.
- **Project notes.** Keep units, definitions and missing-value codes across threads. Open Project notes from the command palette or under Data once a note exists. Use Forget in chat to remove a saved note.
- **Versions and GitHub.** **GitHub** in the side panel keeps versions of a project: see what changed, tick files, commit, push, and publish to a private repository. Threads and passwords stay out, data waits for you to tick it, and a file that looks like it holds a key is held back. It uses your own `git` and `gh`, and never merges or forces anything.

## The app

- **Keyboard first.** ⌘K finds any command, thread, table or database table. ⌘N new thread, ⌘B and ⌘J hide the panels, ↵ / E / C / S run, edit, change or skip a proposed step.
- **Themes.** Eight themes (five dark, three light), six accents, text size, density and code font. Plots from R and Python are drawn in the theme's colours, or on white paper for documents.
- **Says what is missing.** On a new computer the first screen shows what Lathe still needs (Claude Code, signing in, Python) with the way to get each, and stops showing it once it's there.
- **Updates.** When a new version is out, one line at the foot of the sidebar says so. It downloads when you press it, installs when you restart, and never restarts in the middle of a step. **Settings → About** has the version and a way to look now.
