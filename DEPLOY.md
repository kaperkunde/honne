# Deploying Honne on Coolify (gaaf)

The runbook for **https://honne.kaperkun.de**, deployed like Study Guild: the
Docker Compose build pack with this repository's `docker-compose.yaml`, and the
shared **Mysql Gaaf** MySQL 8.4 stack for the database.

Every step is marked **agent** (an assistant with the right access can do it
from files and read-only checks) or **owner** (needs the owner's hands or
approval: a server, Coolify, DNS or mail change).

> **Do not change Coolify or Traefik settings** (proxy, log, retention or
> anything else) as part of this runbook. Creating the application in Coolify
> is not proxy configuration, but it is a write the owner approves. Access-log
> retention, if logs are ever enabled, is Kevin's decision; no step here sets it.

## What gets deployed

| Service   | What it does                                                                     |
| --------- | -------------------------------------------------------------------------------- |
| `migrate` | One-shot: `prisma migrate deploy`, then exits. `restart: "no"`.                  |
| `honne`   | The Next.js standalone server on port 3000. Starts only after `migrate` exits 0. |

No `NEXT_PUBLIC_*` build settings and no secrets in the image. The image holds
`assets/fonts` and `node_modules/@kaperkunde/legal-docs`, which the app reads
from disk at run time. There is no database service in the compose file.

Run a single replica: rate limits are in memory.

## 1. Create the database on Mysql Gaaf (owner)

The root password is the `SERVICE_PASSWORD_MYSQLROOT` variable of the Mysql
Gaaf resource in Coolify. Never write it, or the new password, in a file, chat
or commit.

1. Generate a password for the new user, letters and digits only (it goes into
   a `mysql://` URL): `openssl rand -hex 24`.
2. In Coolify open **Mysql Gaaf, Terminal**, pick the MySQL container, run
   `mysql -uroot -p` and paste the root password. Then run:

   ```sql
   CREATE DATABASE honne CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
   CREATE USER 'honne'@'%' IDENTIFIED BY '<the password from step 1>';
   GRANT ALL PRIVILEGES ON honne.* TO 'honne'@'%';
   ```

   The first migration sets the `slug` column to `utf8mb4_bin` itself, so slugs
   are case-sensitive whatever the database default is.

## 2. Create the Coolify resource (owner)

1. Project Kaperkunde, **+ New**, **Public/Private Repository (GitHub App)**,
   `kaperkunde/honne`, branch `main`.
2. **Build Pack:** Docker Compose. **Base Directory** `/`, **Docker Compose
   Location** `/docker-compose.yaml`.
3. Enable **Connect to Predefined Network** so the host `mysql` resolves.
4. **Domains:** for the `honne` service set `https://honne.kaperkun.de`
   (container port 3000; the compose file declares `SERVICE_URL_HONNE_3000`).
   Leave `migrate` without a domain.

## 3. Environment variables (owner)

Set in the resource's **Environment Variables** before the first deploy.

| Variable               | Required | Value                                                                                               |
| ---------------------- | -------- | --------------------------------------------------------------------------------------------------- |
| `DATABASE_URL`         | yes      | `mysql://honne:<password>@mysql:3306/honne`, with the password from step 1.                         |
| `HONNE_AUTH_SECRET`    | no       | Leave unset: Coolify generates and keeps one. Changing it signs everyone out.                       |
| `HONNE_SITE_URL`       | auto     | Filled from the domain (`SERVICE_URL_HONNE`). Must be the public https origin.                      |
| `HONNE_SMTP_HOST`      | for mail | Kaperkunde's own mail server (Stalwart). Not a third party: it would become a subprocessor.         |
| `HONNE_SMTP_PORT`      | no       | Default `587` (STARTTLS); `465` is implicit TLS.                                                    |
| `HONNE_SMTP_USER`      | for mail | The SMTP login (step 5).                                                                            |
| `HONNE_SMTP_PASSWORD`  | for mail | The SMTP password.                                                                                  |
| `HONNE_SMTP_FROM`      | no       | Default `Honne <honne@kaperkun.de>`. Must be an address the login may send as.                      |
| `TRUSTED_PROXIES`      | no       | Proxy addresses or ranges whose forwarded-for header is trusted, as the security package documents. |
| `HONNE_LEGAL_DOCS_DIR` | no       | Only to serve legal documents from a folder instead of `@kaperkunde/legal-docs`.                    |
| `HONNE_ABUSE_EMAIL`    | no       | Default `abuse@kaperkun.de`.                                                                        |
| `TOKENS_URL`           | no       | The Token Center's address, for usage statistics. Unset: no statistics are recorded.                |
| `TOKENS_APP_KEY`       | no       | Honne's app key at the Token Center. Needed together with `TOKENS_URL`.                             |
| `STATS_HMAC_SECRET`    | no       | Secret for the daily visitor number (askers only). Unset: no visitor number at all.                 |
| `KAIDO_URL`            | no       | The Kaido that takes problem reports, https. Unset: no "Report a problem" link, nothing is sent.    |
| `KAIDO_API_KEY`        | no       | Honne's API key in that Kaido. Needed together with `KAIDO_URL`.                                    |

In Kaido, let the app accept **anonymous reports**: those the server files
itself always are, and so are those of visitors who leave no address. A server
report (database or mail server away, an answer that could not be saved) is a
fixed sentence and an error code, once per kind and day. Before setting the two
variables, publish a privacy notice that describes the reports.

The statistics are page views by route template, a sign-up funnel and a few
counted events, never a link, id, name or text (see the privacy notice).
Answerers never get a visitor number. Without `TOKENS_URL` and `TOKENS_APP_KEY`
every call is a no-op.

Without `HONNE_SMTP_HOST` the app starts but no email goes out (sign-up cannot
be verified, so no question link can go live).

## 4. DNS (owner)

At Porkbun add an **ALIAS** record `honne` -> `gaaf.kaperkun.de`, TTL 600, as
the other apps on this server have. Do it before the first deploy so Traefik
can get the certificate.

## 5. Mail (owner)

1. In Stalwart, an SMTP login that may send as the From address
   (`honne@kaperkun.de`, or the address chosen). Put its name and password in
   Coolify only.
2. Confirm `abuse@kaperkun.de` is a mailbox or alias: reports go there.

## 6. First deploy and checks (owner deploys; agent can run the read-only checks)

1. **Deploy** in Coolify. The `migrate` log ends with "All migrations have been
   successfully applied".
2. (agent) `https://honne.kaperkun.de/api/health` answers `ok`, with the
   database reachable. The container healthcheck polls the same URL.
3. (agent) TLS is valid; `/terms`, `/privacy`, `/subprocessors` render.
4. (owner) Sign up, receive and use the verification email, create a question.
5. (owner) Answer it from a private window; the "new answer" email arrives;
   the magic link opens the answer; the password unlocks it.
6. (owner) Paste the question URL into a link-preview debugger: the share image
   (`/og/...`) shows.

## What the privacy notice promises about this deployment

- The app does not log IP addresses and does not write request bodies to logs.
- Mail goes through Kaperkunde's own mail server only.
- Proxy access logs: the wording lives in one marked block in
  `honne/privacy.md` in kaperkunde/legal. It must stay true to how the proxy is
  really set up. **Log retention is Kevin's to decide and set; nothing in this
  runbook touches it.**

## Updates and rollback

- Each deploy runs `migrate` first. Coolify's compose build pack stops the old
  containers before starting the new ones, so the site is briefly down, and
  stays down if `migrate` fails (the deployment is marked failed: fix and
  redeploy).
- **Rollback (owner):** redeploy the previous commit. Migrations are additive;
  do not roll one back by hand.
- **Backups:** the data lives in Mysql Gaaf, covered by its daily dump and the
  off-site copy. Share images are stored in the database, so no extra volume.

## Owner checklist

- [ ] Attach `kaperkunde/honne` (and common-public, legal) to the session with push rights
- [ ] Create database `honne` and user on Mysql Gaaf (step 1)
- [ ] Create the Coolify application and domain (step 2)
- [ ] Set the environment variables (step 3)
- [ ] Add DNS ALIAS `honne` -> `gaaf.kaperkun.de`, TTL 600 (step 4)
- [ ] Stalwart SMTP login for the From address; confirm `abuse@kaperkun.de` (step 5)
- [ ] Decide access logs: A (none kept, the default) or B (Kevin enables them and sets retention)
- [ ] Merge the legal PR so `@kaperkunde/legal-docs` is published, then bump it in this repo
- [ ] Deploy and run the checks (step 6)
