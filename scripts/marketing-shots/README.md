# Marketing screenshots

The product screens on lfg.run (home, /agent, /how-it-works, /services) are captured from the real app,
in light and dark, at 2x. They live in `public/images/screenshots/app/<scene>-<theme>.webp` and are
laid out by `src/templates/components/app-shots.tsx` (app window, card stack, carousel), which shows
the image that matches the site's theme.

## App screens (PRD, tickets, agent actions, analysis, key flows, project home)

1. Run LFG against a scratch SQLite database, with sign-up captcha off:

   ```bash
   TURNSTILE_SECRET_KEY= TURNSTILE_SITE_KEY= DATABASE_DRIVER=sqlite DATABASE_URL=/tmp/shots/shots.db PORT=8040 \
     APP_URL=http://localhost:8040 BETTER_AUTH_URL=http://localhost:8040 bun run src/index.ts
   ```

2. Sign up a test account in the browser, create a project called Ledgerly, and save the session
   cookie to a Netscape cookie jar (for example with `curl -c jar.txt` while signing in).

3. Seed the demo: three epics, the PRD, technical analysis and design language, fourteen tickets,
   a conversation and LED-7's build trail. It refuses any database that isn't a scratch path.

   ```bash
   bun run scripts/marketing-shots/seed.ts /tmp/shots/shots.db <project-row-id> <owner-user-id>
   ```

4. Capture (prints each file it writes):

   ```bash
   node scripts/marketing-shots/capture.mjs jar.txt /tmp/shots/out <project-id> <conversation-id>
   ```

## Ticket board and Git branches

The seed puts each ticket in the board column that matches its status. The scratch app has no
repository, so the Git tab is served Ledgerly's branches from `git-fixture.mjs` (an epic branch per
epic, a branch per ticket, the refunds pull request and the commit graph):

```bash
node scripts/marketing-shots/capture-git-board.mjs jar.txt /tmp/shots/out <project-id> <conversation-id>
```

## Live preview and its branches

`preview-scene.html` is Ledgerly as it runs in the preview. `?state=` picks the branch: `led-7`
(the refund drawer, default), `main`, `led-3` (the customer portal's invoice detail) and `led-8`
(the approver's view). The homepage's branch picker switches between them.

```bash
node scripts/marketing-shots/capture-preview.mjs /tmp/shots/out
```

## Evals and whiteboard

Both come from the UI test harnesses in `--serve` mode, which run the real code over stand-in models:

```bash
EVALS_PORT=8051 bun run scripts/test-evals-ui.ts --serve
WB_PORT=8052 bun run scripts/test-whiteboard-ui.ts --serve
node scripts/marketing-shots/capture-evals-boards.mjs /tmp/shots/out "<evals url printed above>" "<board url printed above>"
```

## Into the site

```bash
for f in /tmp/shots/out/*.png; do cwebp -quiet -q 84 -resize 2400 0 "$f" -o public/images/screenshots/app/$(basename "${f%.png}").webp; done
# Panel-only crops, for half-width columns (the panel starts at x=1442 in a 1600px-wide capture at 2x):
cwebp -q 86 -crop 1442 0 1758 1520 /tmp/shots/out/ticket-detail-light.png -o public/images/screenshots/app/ticket-actions-light.webp
cwebp -q 86 -crop 1442 0 1758 1640 /tmp/shots/out/chat-tickets-light.png -o public/images/screenshots/app/tickets-panel-light.webp
```

(and the same for `-dark`). New screens get a name in `SHOTS` in `app-shots.tsx`.
