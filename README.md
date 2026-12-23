# Honne

Honne (本音, "what you really think") lets you ask a question and get honest
answers, anonymously if the answerer likes. You share a link; people answer
without an account; answers are encrypted in the browser so that only you can
read them.

## How safe is it, honestly

1. Stored answers are encrypted in the answerer's browser to your key. The
   server keeps ciphertext and cannot read it. Your key is wrapped by a key
   derived from your password in your browser; we never see the password.
2. Each answer is also emailed to you in readable form (if notifications are
   on), passing through the app and the mail server on the way. Turn
   notifications off and it never leaves the browser readable.
3. The browser gets its code and your public key from the operator. An operator
   who changes the code could read answers. Encryption protects against leaked
   databases, backups and stored-data demands, not that. Open source and
   self-hosting are the mitigation.
4. Anonymity is toward you, not toward the operator or a lawful order. Answers
   carry a time to the second and a length rounded to 512 bytes. No IP address
   is saved with an answer.
5. Forget your password and old answers cannot be recovered. A magic link in
   an email is a 7-day shortcut that still needs your password to decrypt.
6. Replies are optional and made by the answerer. The private reply link is a
   bearer link, shown once: anyone holding it can read the thread and write as
   the answerer, and nobody can restore it. Replies are encrypted in the
   browser too, but a reply emailed to an address the answerer left passes
   through the app and the mail server readable (and an address means the
   answerer is no longer anonymous to you). A thread also shows that its
   messages come from one unnamed writer, and when they came back.

## Self-hosting with Docker

You need your own MySQL 8.4 and your own SMTP server.

```bash
cp .env.example .env   # fill in your own values
docker build --target migrate -t honne-migrate .
docker build --target runner -t honne .
docker run --rm --env-file .env honne-migrate
docker run -d --env-file .env -p 3000:3000 honne
```

Put it behind an https reverse proxy and set `HONNE_SITE_URL` to the public
origin and `TRUSTED_PROXIES` to your proxy. Health check: `GET /api/health`.
Run one replica: rate limits are in memory.

- `HONNE_ABUSE_EMAIL`: where "Report" links point. Set your own address.
- `KAIDO_URL` and `KAIDO_API_KEY`: your own
  [Kaido](https://github.com/kaperkunde/kaido), if you want a "Report a problem"
  link and a report when the database or the mail server is away. The app in
  Kaido has to accept anonymous reports. Without both there is no link and
  nothing is sent.
- `HONNE_LEGAL_DOCS_DIR`: a folder laid out like
  [kaperkunde/legal](https://github.com/kaperkunde/legal) holding your own
  privacy notice and terms. The bundled pages describe Kaperkunde's service,
  not yours.

`docker-compose.yaml` is the Coolify setup (no database service; it expects a
shared MySQL on a predefined network). `DEPLOY.md` is the runbook for it.

## Local development

Needs Node (see `.nvmrc`), pnpm, a MySQL 8.4 and [Mailpit](https://mailpit.axllent.org).

```bash
docker run -d -p 3306:3306 -e MYSQL_DATABASE=honne -e MYSQL_USER=honne \
  -e MYSQL_PASSWORD=honne -e MYSQL_ROOT_PASSWORD=root mysql:8.4
docker run -d -p 1025:1025 -p 8025:8025 axllent/mailpit
cp .env.example .env   # DATABASE_URL=mysql://honne:honne@127.0.0.1:3306/honne, SMTP host 127.0.0.1 port 1025
pnpm install
pnpm db:migrate
pnpm dev
```

Mail lands in Mailpit at http://localhost:8025. Checks: `pnpm lint`,
`pnpm format:check`, `pnpm typecheck`, `pnpm test`, `pnpm build`, `pnpm e2e`.

## License

MIT.
