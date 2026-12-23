# Security

Please don't open a public issue for a security problem. Use [Report a vulnerability](https://github.com/bbanyuls/lathe/security/advisories/new) instead, which only the maintainer can read. Say what happens, how to repeat it, and which version and system you used.

Fixes go into the newest version only.

## What Lathe does and doesn't protect

- Lathe runs R, SQL and Python on your computer with your permissions. It has no sandbox.
- "Ask when it matters" reads the code to decide what is risky. Code written to hide what it does can get past it, so use "Ask every time" with data or files you don't trust. A way past this check is still worth reporting.
- Database passwords are encrypted with the system's own keychain.
- Lathe opens connected databases read-only.
