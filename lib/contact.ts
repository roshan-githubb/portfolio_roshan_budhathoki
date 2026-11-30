// Sends a visitor's message to Roshan's inbox via Web3Forms. Used by both the
// contact form and the chatbot's draft card, and only ever called from the
// visitor's browser after they press Send.

// Get your free access key at https://web3forms.com — sign up with your email,
// paste the key here, and submissions will be emailed straight to your inbox.
// Web3Forms keys are designed to be public (they can only send to your inbox).
export const WEB3FORMS_ACCESS_KEY =
  process.env.NEXT_PUBLIC_WEB3FORMS_ACCESS_KEY || 'b32808c8-27be-402c-8f78-909039e5efdf'

export interface ContactMessage {
  name: string
  email: string
  subject: string
  message: string
}

/** Returns true only if Web3Forms confirms the message was accepted. */
export async function sendContactMessage(
  msg: ContactMessage,
  fromName = 'Portfolio Contact Form'
): Promise<boolean> {
  const res = await fetch('https://api.web3forms.com/submit', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({
      access_key: WEB3FORMS_ACCESS_KEY,
      name: msg.name,
      email: msg.email,
      subject: msg.subject || `New portfolio message from ${msg.name}`,
      message: msg.message,
      from_name: fromName,
    }),
  })
  const data = await res.json().catch(() => ({}))
  return Boolean(data.success)
}
