# Invoice finder

Finds invoices that never reached a customer's payment website, or got stuck there. Made for small service firms, such as cleaning, heating and plumbing, whose big customers each use a different site.

> **Tested only on made-up invoices.** Check each one on the customer's site before you send it again.

Status: second version, 24 December 2026.

## Use it

Open [the live page](https://rajak73.github.io/invoice-finder/), or `dist/invoice-finder.html` from a clone, in a browser. Add your unpaid invoices, then the invoice list from each customer's site. Each can be an Excel file, a CSV file or a paste, and a report grouped by customer works too. A due date or terms column is used when there is one, otherwise 30 days. It needs no server and no account.

Press "Copy this list" for an email, or "Save as CSV" for a spreadsheet. Press "Remember this week" at the end. Next week it shows what was fixed, what is new, and how long the rest has been stuck.

The lists themselves are gone when you close the page. The remembered part (invoice number, customer, amount and problem) stays in that browser until you press "Forget everything".

## What it finds

- Invoices that aren't on the site, were started but not sent, or were rejected or cancelled.
- Invoices typed with a wrong number or a wrong amount.
- Invoices sent twice, paid in part, past their due date, or waiting over 10 days for approval.

When a site uses a status word the tool doesn't know, you can tell it once what the word means for that customer.

It sorts the list by how bad the problem is, worst first, then by amount, largest first. It drafts a message to the customer for most of them.

## What it does not do

- It does not sign in to any site, or send anything. You copy the list yourself.
- It doesn't call an invoice missing when that customer's list isn't pasted, or when the list starts after the invoice date.
- When two entries fit one invoice, it asks you to look and does not guess.
- It reads US dollars and US dates only.

## How well it finds mistakes

`npm run simulate` makes up 600 firms with 80 invoices each and plants four kinds of mistake in them: invoices missing from the site, numbers with two digits swapped, invoices the site rejected, and amounts $10 lower on the site. At least 99.5% of each of these was flagged. At most 0.14% of good invoices were flagged by mistake. The other problems in the list above are not planted, so these numbers don't cover them. Real lists will be messier, so expect worse.

## Before a customer relies on it

- Try it on real exports from three firms and the sites they use most.
- Add the status words that several firms had to teach it.

## Work on it

`npm test` runs 35 checks. `npm run build` makes the single page again. There are no dependencies.
