# PhotoBG Job Updates feed

Daily list of official government job notices (Assam + All India) for **PhotoBG One Click** by RZ Digital Studio.

- Only official government / recruiting-body websites (`*.gov.in`, `*.nic.in` and listed bodies). Customers apply on the original website.
- Checked once a day at 10 pm IST by GitHub Actions. `jobs.json` is signed (Ed25519); PhotoBG shows it only when the signature is valid.
- `review.json`: everything found, with a Trust Score, for the owner's Admin panel.

Sources: `scripts/job-updates/sources.json`.
