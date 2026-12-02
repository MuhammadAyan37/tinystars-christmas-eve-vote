# Tiny Stars · Christmas Eve vote

A one-page vote for Tiny Stars Daycare & OSC families about Christmas Eve, Thursday, December 24, 2026. It has the same night-sky look as the reception TV, with a Christmas garland, falling snow and a Santa hat on the logo.

Parents open the link on their phone and do two things:

1. Type the **name of their child**. Siblings are added with **+ Add another child**, up to 8 children.
2. Choose one:
   - **Yes:** a half day works for our family. We can pick up between 12:00 p.m. and 12:30 p.m.
   - **No:** our family needs a full day of care on Christmas Eve.

They tap **Send my answer** and see a thank-you with what they sent. If they open the link again on the same phone, it shows what they answered before and fills it back in, so changing an answer takes one tap.

## Where the answers go

Every answer is saved in a Google Sheet called **"Christmas Eve 2026 – parent answers (Tiny Stars)"** in the Drive of the account that runs the page:

- **Summary:** live totals for Yes (half day) and No (full day), and a list of the children for each, sorted by name.
- **Answers:** every answer ever sent, with the time. Nothing is ever deleted.

If a family answers again for the same child, the earlier answer is marked **Replaced by a later answer** and only the newest one is counted. Names are matched loosely, so "Zoë O'Neil" and "zoe oneil" count as the same child.

Only staff with access to the sheet can see the answers. The page never shows other families' answers.

## Built not to break

- **Many families at once:** answers are written one at a time behind a lock, so 100, 500 or 1,000 answers all land in the sheet and nothing is overwritten.
- **Weak phone signal:** if sending fails, the page tries again by itself up to four times. If it still can't get through, it says so and keeps everything the parent typed.
- **Double taps:** the button locks while sending, and a repeated answer is harmless because only the newest answer per child counts.
- **Odd names:** accents and apostrophes are fine. A name that starts with "=" is saved as plain text, never as a sheet formula.
- **Spam:** a hidden field catches robots that fill in every box.
- **Private browsing and older phones:** the page works without saved data, and without animations when the phone asks for less motion.

## Files

| File | What it is |
| --- | --- |
| `apps-script/Code.gs` | Saves answers to the sheet and builds the Summary tab |
| `apps-script/index.html` | The page parents see (built from `src/`) |
| `apps-script/appsscript.json` | Apps Script settings (time zone, web app access) |
| `src/index.src.html` | The page before the logo and Christmas drawings are added |
| `tools/build.py` | Adds the logo, garland and snowy trees and writes `apps-script/index.html` |
| `tests/server.test.js` | Tests the saving logic with a pretend sheet: 150 and then 1,000 answers, repeats, siblings, odd names |
| `tests/page_test.py` | Browser test on phone and desktop sizes: mistakes, bad signal, changing an answer, 150 answers in a row |

## Setting it up again

1. Go to [script.google.com](https://script.google.com) and make a **New project**.
2. Paste `Code.gs` and `index.html` (add it with **+ → HTML**, named `index`).
3. Run **setup** once. It makes the answers sheet and prints its link.
4. **Deploy → New deployment → Web app**. Execute as: **Me**. Who has access: **Anyone**. The web app link is the link for parents.

To check it can take a rush of answers, run **loadTest** in the editor. It sends 150 test answers into a hidden test tab, checks the totals and removes the tab again. To see the totals in the editor, run **showTotals**.

Add `?test=1` to the end of the parent link to try the page without your answer being counted. Test answers go into a hidden "Test answers" tab.

## Run the tests

```
node tests/server.test.js
python3 tests/page_test.py
```
