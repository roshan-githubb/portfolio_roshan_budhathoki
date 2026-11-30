/**
 * Contact tool: the model can only DRAFT a message to Roshan.
 *
 * There is deliberately no "send" tool. The draft goes back to the browser,
 * where the visitor can read, edit and send it, or cancel. Only the visitor's
 * own click on Send delivers it, through the same Web3Forms call the site's
 * contact form uses (lib/contact.ts). So even if someone tricks the model,
 * the worst it can do is fill in a draft that the visitor can see and discard.
 *
 * This file has no side effects, which also makes it safe to run in evals.
 */

export interface ContactDraft {
  name: string
  email: string
  subject: string
  message: string
}

export const contactDraftDeclaration = {
  name: 'draft_contact_message',
  description:
    'Prepares a message from the visitor to Roshan and shows it to the visitor as an editable ' +
    'draft with a Send button. It does NOT send anything: only the visitor can send it. ' +
    'Use it when the visitor wants to contact, hire or message Roshan. Write the message in the ' +
    "visitor's voice (first person), based only on what they told you. Never invent a name or " +
    'email address: leave them empty unless the visitor typed them; the draft form lets them fill those in.',
  parametersJsonSchema: {
    type: 'object',
    properties: {
      name: { type: 'string', description: "The visitor's name, if they gave it." },
      email: { type: 'string', description: "The visitor's email address, if they gave it." },
      subject: { type: 'string', description: 'A short subject line.' },
      message: { type: 'string', description: "The message to Roshan, in the visitor's voice." },
    },
    required: ['message'],
  },
}

export const CONTACT_LIMITS = { name: 100, email: 200, subject: 150, message: 2000 }
export const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

/**
 * Cleans up whatever the model passed: strings only, trimmed, length-capped.
 *
 * The name and email are kept only if the visitor actually typed them
 * (visitorText = everything the visitor said in this chat). Models sometimes
 * invent a plausible address like "priya@northwind.com"; a made-up reply
 * address would silently lose Roshan's reply, so it is blanked instead and
 * the visitor fills it in.
 */
export function toContactDraft(args: Record<string, unknown>, visitorText: string): ContactDraft {
  const text = (value: unknown, max: number) => (typeof value === 'string' ? value.trim().slice(0, max) : '')
  const said = visitorText.toLowerCase()

  const email = text(args.email, CONTACT_LIMITS.email)
  const name = text(args.name, CONTACT_LIMITS.name)
  const nameWasSaid = name !== '' && name.toLowerCase().split(/\s+/).every((word) => said.includes(word))

  return {
    name: nameWasSaid ? name : '',
    email: EMAIL_PATTERN.test(email) && said.includes(email.toLowerCase()) ? email : '',
    subject: text(args.subject, CONTACT_LIMITS.subject),
    message: text(args.message, CONTACT_LIMITS.message),
  }
}
