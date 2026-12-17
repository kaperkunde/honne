import Link from "next/link"

import { EyeOffIcon, LockIcon, PersonIcon } from "@/components/icons"
import { Logo } from "@/components/logo"
import { PageFrame } from "@/components/page-frame"
import { SiteFooter } from "@/components/site-footer"
import { getSession } from "@/lib/session"

export const dynamic = "force-dynamic"

export default async function LandingPage() {
  const session = await getSession().catch(() => null)
  const start = session ? "/dashboard" : "/sign-up"
  return (
    <PageFrame>
      <header className="nav">
        <Logo />
        <nav className="nav-links" aria-label="Main">
          <a className="tab hide-s" href="#how">
            How it works
          </a>
          <a className="tab hide-s" href="#safe">
            Privacy
          </a>
          <Link className="tab" href={session ? "/dashboard" : "/sign-in"}>
            {session ? "Dashboard" : "Sign in"}
          </Link>
          <Link className="btn btn-primary" href={start}>
            Ask a question
          </Link>
        </nav>
      </header>

      <main>
        <section style={{ padding: "56px 0 24px" }}>
          <div className="cols" style={{ alignItems: "center", gap: 48 }}>
            <div style={{ flex: "1 1 440px" }}>
              <div className="eyebrow">
                <span lang="ja">本音</span> · your true feelings
              </div>
              <h1
                className="disp"
                style={{ fontSize: "clamp(38px,7.2cqw,64px)", marginTop: 14 }}
              >
                Ask the question. Get the honest answer.
              </h1>
              <p
                style={{
                  fontSize: 19,
                  marginTop: 20,
                  maxWidth: 520,
                  color: "var(--muted-foreground)",
                }}
              >
                Honne gives you a private link. Share it with coworkers, friends
                or readers. They can answer kindly and openly, and leave their
                name off if that feels safer.
              </p>
              <div
                className="row"
                style={{ marginTop: 28, flexWrap: "wrap", gap: 14 }}
              >
                <Link className="btn btn-accent btn-lg" href={start}>
                  Ask your own question
                </Link>
                <a className="btn btn-outline btn-lg" href="#how">
                  See how it works
                </a>
              </div>
              <p className="hint" style={{ marginTop: 14 }}>
                Free, no card, no tracking cookies. Open source.
              </p>
            </div>
            <div style={{ flex: "1 1 400px" }}>
              <div
                className="card"
                style={{ transform: "rotate(1.2deg)", padding: 26 }}
                aria-hidden="true"
              >
                <div className="eyebrow" style={{ fontSize: 12 }}>
                  Kevin asks
                </div>
                <h2 className="disp" style={{ fontSize: 24, marginTop: 8 }}>
                  What is one thing I could do better as a teammate?
                </h2>
                <p className="muted" style={{ fontSize: 15, marginTop: 10 }}>
                  It is perfectly okay to answer anonymously. I would just like
                  to grow.
                </p>
                <div
                  style={{
                    marginTop: 16,
                    border: "1.5px solid var(--input)",
                    borderRadius: 12,
                    background: "var(--field)",
                    padding: 14,
                    fontSize: 15.5,
                    minHeight: 96,
                  }}
                >
                  Honestly, I would love more notice before deadlines move. It
                  would help me plan my week.
                  <span
                    style={{
                      display: "inline-block",
                      width: 2,
                      height: "1.1em",
                      background: "var(--foreground)",
                      verticalAlign: -3,
                      marginLeft: 2,
                    }}
                  />
                </div>
                <div
                  className="row"
                  style={{
                    marginTop: 14,
                    justifyContent: "space-between",
                    flexWrap: "wrap",
                  }}
                >
                  <span className="badge badge-ok">Anonymous</span>
                  <span className="btn btn-primary" style={{ minHeight: 40 }}>
                    Send my answer
                  </span>
                </div>
              </div>
            </div>
          </div>
        </section>

        <section id="how" style={{ padding: "64px 0 8px" }}>
          <h2 className="disp" style={{ fontSize: "clamp(28px,4.4cqw,38px)" }}>
            Three small steps
          </h2>
          <div className="grid3" style={{ marginTop: 28 }}>
            <div className="card">
              <div className="eyebrow">1</div>
              <h3 className="disp" style={{ fontSize: 22, marginTop: 6 }}>
                Ask
              </h3>
              <p className="muted" style={{ marginTop: 8 }}>
                Write your question and a short, human note. Honne makes a link
                and a share image for you.
              </p>
            </div>
            <div className="card">
              <div className="eyebrow">2</div>
              <h3 className="disp" style={{ fontSize: 22, marginTop: 6 }}>
                Share the link
              </h3>
              <p className="muted" style={{ marginTop: 8 }}>
                Send it in chat, email or a post. Anyone with the link can
                answer. No account needed.
              </p>
            </div>
            <div className="card">
              <div className="eyebrow">3</div>
              <h3 className="disp" style={{ fontSize: 22, marginTop: 6 }}>
                Read what is true
              </h3>
              <p className="muted" style={{ marginTop: 8 }}>
                Every answer lands in your inbox and your dashboard, with a name
                only if they chose to give one.
              </p>
            </div>
          </div>
        </section>

        <section id="safe" style={{ padding: "64px 0 8px" }}>
          <div className="eyebrow">Safe for the person answering</div>
          <h2
            className="disp"
            style={{
              fontSize: "clamp(28px,4.4cqw,38px)",
              marginTop: 8,
              maxWidth: 640,
            }}
          >
            Honest answers need a safe place to land.
          </h2>
          <div className="grid3" style={{ marginTop: 28 }}>
            <div className="card">
              <PersonIcon size={26} stroke="var(--primary)" />
              <h3 className="disp" style={{ fontSize: 20, marginTop: 10 }}>
                Names are optional
              </h3>
              <p className="muted" style={{ marginTop: 8 }}>
                Leave a name, an email, both, or nothing at all. We say plainly
                what that means, and what it does not.
              </p>
            </div>
            <div className="card">
              <LockIcon size={26} stroke="var(--primary)" />
              <h3 className="disp" style={{ fontSize: 20, marginTop: 10 }}>
                We cannot read stored answers
              </h3>
              <p className="muted" style={{ marginTop: 8 }}>
                Answers are encrypted for you before they are saved, and the
                person running Honne cannot read them. Your question and any
                image you pick are public to anyone with the link, and visible
                to us.
              </p>
            </div>
            <div className="card">
              <EyeOffIcon size={26} stroke="var(--primary)" />
              <h3 className="disp" style={{ fontSize: 20, marginTop: 10 }}>
                No IP address with your answer
              </h3>
              <p className="muted" style={{ marginTop: 8 }}>
                We do not store the sender&apos;s IP address with an answer.
                Honne is free and open source, so you can check, or run it
                yourself.
              </p>
            </div>
          </div>
          <p className="hint" style={{ marginTop: 16, maxWidth: 720 }}>
            Honest note: each answer is also emailed to you in readable form, so
            it passes through our server and mail server on its way, and your
            email provider sees it. Questions are not encrypted, so link
            previews work. The{" "}
            <Link href="/privacy" className="link">
              privacy notes
            </Link>{" "}
            spell out exactly what we can and cannot see.
          </p>
        </section>

        <section style={{ padding: "64px 0 0" }}>
          <div
            className="card"
            style={{
              background: "var(--primary)",
              color: "var(--primary-foreground)",
              borderColor: "transparent",
              padding: "clamp(24px,5cqw,48px)",
              display: "flex",
              flexWrap: "wrap",
              gap: 24,
              alignItems: "center",
              justifyContent: "space-between",
            }}
          >
            <div style={{ flex: "1 1 320px" }}>
              <h2
                className="disp"
                style={{ fontSize: "clamp(26px,4cqw,36px)" }}
              >
                What would you like to know?
              </h2>
              <p style={{ marginTop: 8, opacity: 0.92, fontSize: 17 }}>
                It takes a minute to ask. The answers might take a little
                courage, and that is the point.
              </p>
            </div>
            <Link className="btn btn-accent btn-lg" href={start}>
              Ask your own question
            </Link>
          </div>
        </section>
      </main>

      <SiteFooter />
    </PageFrame>
  )
}
