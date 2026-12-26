# Switching on puzzle sharing

Free. No card needed. Do steps 1-6 once at https://console.firebase.google.com

1. **Create a project.** Any name, for example `race-puzzles`. Turn Google Analytics **off**.
2. **Create the database.** Left menu: Databases & Storage > Firestore > Add database (or Create database).
   Edition: **Standard**. Keep the ID `(default)`. Pick a location near your players (it cannot be changed later).
   Start in **production mode**.
3. **Paste the rules.** Firestore > Rules tab. Delete what is there, paste all of `database/firestore.rules`, press **Publish**.
4. **Switch on anonymous sign-in.** Security > Authentication > Get started > Sign-in method > **Anonymous** > Enable > Save.
5. **Allow the website.** Authentication > Settings > Authorised domains > Add domain > `tr13ky.github.io`.
6. **Register the web app.** Gear icon > Project settings > General > Your apps > the `</>` button. Any nickname, **no** Hosting.
   It shows a block called `firebaseConfig`. Copy the part in `{ ... }`.

Then, in `src/firebase-config.js`, replace `null` with that block and publish the game as usual:

    export const FIREBASE_CONFIG = { apiKey: "...", authDomain: "...", projectId: "...", appId: "..." }

These values are meant to be public. The rules are what protect the data.

No indexes to create.

## Looking after it

Everything is under Firestore > Data > `puzzles`.

- **Find reported puzzles:** click `puzzles`, press the filter button above the list, filter on field `reports`,
  condition `>` (greater than), value `0` (a number).
- **Delete a bad puzzle:** click it, then the three dots at the top of the middle column > **Delete document**.
  It disappears from the game at once.
- **Block a troublemaker:** note the `uid` field on their puzzle, then Authentication > Users, find that ID > three dots > Disable account.
  This stops new sign-ins; someone already signed in can carry on for up to an hour. They can also start over as a new anonymous user.

## Good to know

- A player is remembered by their browser. Clearing browser data makes them a new player: they can no longer delete
  their old puzzles, and could rate the same puzzle again. Someone determined can use this to push ratings up or down.
- The free plan has a daily limit (about 50,000 reads and 20,000 writes). Above it, sharing stops until the next day.

## Testing the rules (for developers)

Needs Java 21 or newer. Install the tools outside the game's own packages, then run from `ui/`:

    npm install --prefix /tmp/fbtools firebase-tools@15 @firebase/rules-unit-testing@6 firebase@13
    node tests/puzzle-data.cjs
    /tmp/fbtools/node_modules/.bin/firebase emulators:exec --config database/firebase.json --project demo-race --only auth,firestore "node tests/puzzle-rules.cjs"

On Windows use any folder instead of `/tmp/fbtools` and set `FBTOOLS` to it.
