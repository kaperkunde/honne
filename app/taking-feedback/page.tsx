import type { Metadata } from "next"
import Link from "next/link"

import { Logo } from "@/components/logo"
import { PageFrame } from "@/components/page-frame"
import { SiteFooter } from "@/components/site-footer"
import { POLICY } from "@/lib/policy-copy"

export const metadata: Metadata = {
  title: "How to take hard feedback",
  description:
    "What to do when honest feedback stings: slow down, find what is useful in it, and decide what to do next.",
}

const RESOURCES = [
  {
    title: "Find the Coaching in Criticism",
    url: "https://hbr.org/2014/01/find-the-coaching-in-criticism",
    source: "Sheila Heen and Douglas Stone, Harvard Business Review",
    about: "Six steps for turning criticism into something you can use.",
  },
  {
    title: "Thanks for the Feedback",
    url: "https://www.penguinrandomhouse.com/books/313485/thanks-for-the-feedback-by-douglas-stone-and-sheila-heen/",
    source: "Douglas Stone and Sheila Heen, book",
    about: "The full version, on why feedback is hard to hear.",
  },
  {
    title: "Learning from Feedback Without Losing Your Mind",
    url: "https://www.pon.harvard.edu/daily/conflict-resolution/learning-from-feedback-without-losing-your-mind/",
    source: "Program on Negotiation, Harvard Law School",
    about: "A short read on the triggers that make us reject feedback.",
  },
  {
    title: "The Right Way to Respond to Negative Feedback",
    url: "https://hbr.org/2018/05/the-right-way-to-respond-to-negative-feedback",
    source: "Tasha Eurich, Harvard Business Review",
    about: "What to do between hearing it and acting on it.",
  },
  {
    title: "How to love criticism",
    url: "https://www.ted.com/talks/worklife_with_adam_grant_how_to_love_criticism",
    source: "Adam Grant, WorkLife podcast",
    about: "Something to listen to, on learning to take criticism well.",
  },
  {
    title: "Self-Compassion Break",
    url: "https://ggia.berkeley.edu/practice/self_compassion_break",
    source: "Greater Good in Action, UC Berkeley",
    about: "A short exercise for when it hurts right now.",
  },
] as const

/** Public guidance for someone who just got feedback that is hard to hear. */
export default function TakingFeedbackPage() {
  return (
    <PageFrame narrow>
      <header className="nav">
        <Logo />
        <Link className="tab" href="/">
          Back to start
        </Link>
      </header>
      <main>
        <h1
          className="disp"
          style={{ fontSize: "clamp(30px,5cqw,40px)", margin: "16px 0 8px" }}
        >
          How to take hard feedback
        </h1>
        <div className="legal">
          <p>
            Honest feedback can sting, even when you asked for it. Feeling hurt,
            angry or defensive is a normal first reaction. You do not have to
            act on it, and you do not have to answer today.
          </p>

          <h2>First, slow down</h2>
          <ul style={{ listStyle: "disc" }}>
            <li>
              Close the answer for now. Take a walk, or sleep on it, and read it
              again later.
            </li>
            <li>
              Notice what stings. Does it feel untrue? Is it about who might
              have said it? Or does it touch how you see yourself?
            </li>
            <li>
              Keep it to its real size. It is one person&apos;s view of
              something you did, not a verdict on who you are.
            </li>
          </ul>

          <h2>Then look for what is useful</h2>
          <ul style={{ listStyle: "disc" }}>
            <li>
              Separate what was said from how it was said. A clumsy or harsh
              message can still hold a fair point.
            </li>
            <li>
              Try to understand it before you judge it. What might they have
              seen that you did not?
            </li>
            <li>
              Ask yourself: if even a small part of this is true, which part is
              it?
            </li>
            <li>
              Check it with someone you trust to be honest with you, not only
              someone who will take your side.
            </li>
          </ul>

          <h2>Decide what to do with it</h2>
          <ul style={{ listStyle: "disc" }}>
            <li>
              Pick one small thing to try for a week or two, and see what
              changes.
            </li>
            <li>
              If you can reply, start with thanks or a question, not a defence.
              Do not try to work out who wrote an anonymous answer.
            </li>
            <li>
              You may also decide to leave it. Listening to feedback does not
              mean agreeing with it.
            </li>
          </ul>

          <h2>If it is abuse</h2>
          <p>
            Insults and threats are not feedback, and you do not owe them your
            attention. {POLICY.abuseGuidance.short}{" "}
            <Link href="/notice-and-action">How to report abuse</Link>
          </p>

          <h2>Learn and practise</h2>
          <p>These links go to other websites. Some may ask you to pay.</p>
          <ul style={{ listStyle: "disc" }}>
            {RESOURCES.map((r) => (
              <li key={r.url}>
                <a href={r.url}>{r.title}</a> ({r.source}). {r.about}
              </li>
            ))}
          </ul>
        </div>
      </main>
      <SiteFooter />
    </PageFrame>
  )
}
