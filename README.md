# ITDA-AROHAN
## Local build

Run `node build-worker.cjs` from the repository root. The build packages the website assets into the Worker.

## Cloudflare

Use Wrangler with the account specified in `wrangler.jsonc`. Deploy the Worker, apply the D1 migrations with `wrangler d1 migrations apply DB --remote`, and set `ENROLMENT_ADMIN_EMAIL` as a Worker secret. Enable Cloudflare Access for this Worker and configure its permitted users. The application reads the authenticated Access identity and rejects requests without one.

D1 stores application records and private files. The Worker does not require R2. The D1 Free plan enforces storage and daily read/write limits. A fresh database starts empty.
