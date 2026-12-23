# Contributing

Thanks for helping. You don't need to write code: trying Lathe on your own data and saying where it went wrong is just as useful.

## Report a problem

[Open an issue](https://github.com/bbanyuls/lathe/issues/new/choose) with what you asked, what you got and what you expected. If a number is wrong, add the step's code and what it printed. Please don't attach private data. A few made-up rows that show the same problem are better.

For a security problem, follow [SECURITY](SECURITY.md) instead.

## Change the code

1. For anything bigger than a fix, open an issue first, so we can agree on it before you spend the time.
2. Set the app up as in [`app/README.md`](app/README.md), which also says where things are.
3. Work on a branch and keep the change small.
4. Run `npm run check` and `npm test` in `app/`. For a bug, add a check that fails without your fix.
5. In the pull request, say what was wrong and what's different now. If it changes how something looks, add a picture.

## What fits

- Lathe should read like a conversation. Results come first, and code is one click away.
- Say what happened in plain words, including what went wrong and what wasn't checked.
- Prefer improving something that's there to adding another panel or setting.
- Nothing leaves the computer without the person knowing. New services and trackers don't fit.
- Try not to add a dependency for something small.

By contributing you agree that your work is shared under the [MIT licence](LICENSE).
