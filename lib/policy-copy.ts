/**
 * Every sentence the abuse policy puts in front of people, in one place so it
 * is easy to change. Position: answers are encrypted to the asker, so
 * Kaperkunde cannot read or moderate them, and the asker controls their link.
 * Nothing here may claim moderation or filtering Honne does not do, or say
 * anything about access logs (the privacy notice owns that).
 */
export const POLICY = {
  /**
   * Plain guidance for an asker getting abuse. Deleting the question is the
   * most effective step: nothing more can come through that link. Pausing and
   * making a new link are the softer options.
   */
  abuseGuidance: {
    short:
      "The most effective way to stop abuse is to delete the question: once it is deleted, nobody can send anything further through that link.",
    softer:
      "Softer options: pause the link, or make a new link (the old one stops working at once).",
    // The asker's own line at the top of the answer report body.
    reportLine:
      "Note for the person who asked (you can delete this line before sending): the most effective way to stop abuse is to delete the question. Once it is deleted, nobody can send anything further through that link. Pausing the link or making a new one are softer options.",
    email:
      "Getting abuse? The most effective way to stop it is to delete the question: once it is deleted, nobody can send anything further through that link. Pausing it or making a new link are softer options.",
  },
  /** Lines of the answer report (asker's view and the email). */
  answerReport: {
    subject: (answerId: string) => `Honne report: answer ${answerId}`,
    intro: "I want to report an answer I received on Honne.",
    // The reference lines only help find the item in Honne's own data.
    idLabel: "Answer ID",
    urlLabel: "Question URL",
    timeLabel: "Submitted (UTC)",
    outro:
      "Honne cannot read answers. If you want us to see it, paste it below.",
  },
  /** Lines of the question-page report (DSA Art. 16 notice). */
  pageReport: {
    subject: "Honne report: question page",
    urlLabel: "Page URL",
    timeLabel: "Question created (UTC)",
    reason: "Reason for the report:",
    name: "Your name:",
    email: "Your email:",
    confirm:
      "I believe in good faith that this report is accurate and complete: (yes/no)",
  },
  answerPage: {
    anonymity:
      "This feedback is anonymous. Your identity will not be shown to {asker}, but what you type is shared as written. If the content itself makes it clear who you are, {asker} may still recognise you.",
    storedNote:
      "Your answer is encrypted before it is stored, and your IP address is not saved with it.",
    reportLink: "Report this page",
  },
  /** What the asker is told about the limits of their controls. */
  askerControls: {
    publicWarning:
      "Your question and its image are public. They are not encrypted, so anyone with your link can see them, and so can the Honne operator. That is what makes link previews work. Answers stay encrypted and only you can read them.",
    regenerate:
      "Make a new link. The old one stops working at once and cannot be turned back on.",
    requireName:
      "Ask for a name. People must type a name before they can send. It does not check that the name is real.",
    cannotModerate:
      "Honne cannot read your answers, so it cannot filter them for you. You decide who has your link: pause it, make a new one, or delete single answers.",
    reportAnswer:
      "Report an answer you think breaks the rules. Honne cannot read it, so you will be asked to paste it.",
  },
  notifications: {
    offWarning:
      "With notifications off there is no copy in your inbox. Answers can be read only here, with your password, and if you forget it they are gone for good.",
    onNote:
      "Each answer is also emailed to you, so it passes through our server and mail server in readable form while it is delivered. It is not stored readable.",
  },
  wordFilter: {
    explain:
      "Answers that contain these words are blurred until you click them. The list is encrypted to your own key, and the check runs in your browser after an answer is opened. It hides, it does not delete or block.",
  },
  limits: {
    emailPath:
      "Each answer is emailed to you in readable form when notifications are on, so it passes through our server and mail server while it is delivered.",
    notSavedWithAnswer: "not saved with your answer",
  },
} as const
