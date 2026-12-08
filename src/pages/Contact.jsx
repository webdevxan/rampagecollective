import { useEffect, useRef, useState } from 'react'
import { supabase } from '../lib/supabase'
import { describeFormError } from '../lib/describeFormError'

const departments = [
  { heading: 'Orders & Shipping', email: 'orders@rampagecollective.com', response: 'Typically 24 hours' },
  { heading: 'Returns & Exchanges', email: 'returns@rampagecollective.com', response: 'Typically 48 hours' },
  { heading: 'General Inquiries', email: 'hello@rampagecollective.com', response: 'Typically 48 hours' },
  { heading: 'Press & Media', email: 'press@rampagecollective.com', response: 'Typically 3-5 days' },
  { heading: 'Careers', email: 'careers@rampagecollective.com', response: 'Varies by role' },
  { heading: 'Partnerships', email: 'business@rampagecollective.com', response: 'Typically 5 business days' },
]

const initialForm = { name: '', email: '', topic: '', orderNumber: '', message: '' }
const orderTopics = new Set(['Orders & Shipping', 'Returns & Exchanges'])
const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

function ContactPage() {
  const [form, setForm] = useState(initialForm)
  const [errors, setErrors] = useState({})
  const [error, setError] = useState('')
  const [sending, setSending] = useState(false)
  const [submittedEmail, setSubmittedEmail] = useState('')
  const [submitted, setSubmitted] = useState(false)
  const loadedAt = useRef(0)
  const sendingRef = useRef(false)

  useEffect(() => {
    loadedAt.current = Date.now()
  }, [])

  const updateField = (field, value) => {
    setForm((current) => ({ ...current, [field]: value }))
    setErrors((current) => ({ ...current, [field]: '' }))
    setError('')
  }

  const finishSubmission = (email) => {
    setSubmittedEmail(email)
    setSubmitted(true)
    setErrors({})
    setError('')
  }

  const handleSubmit = async (event) => {
    event.preventDefault()
    if (sendingRef.current || submitted) return

    const honeypot = event.currentTarget.elements.namedItem('website')?.value
    const normalizedEmail = form.email.trim().toLowerCase()
    if (honeypot || Date.now() - loadedAt.current < 3000) {
      finishSubmission(normalizedEmail)
      return
    }

    const nextErrors = {}
    if (!form.name.trim()) nextErrors.name = 'Please enter your name.'
    else if (form.name.trim().length > 100) nextErrors.name = 'Name must be 100 characters or fewer.'
    if (!normalizedEmail) nextErrors.email = 'Please enter your email address.'
    else if (normalizedEmail.length > 254 || !emailPattern.test(normalizedEmail)) {
      nextErrors.email = 'Please enter a valid email address.'
    }
    if (!form.topic) nextErrors.topic = 'Please choose a topic.'
    if (form.message.trim().length < 10) nextErrors.message = 'Message must be at least 10 characters.'
    else if (form.message.length > 2000) nextErrors.message = 'Message must be 2000 characters or fewer.'
    if (orderTopics.has(form.topic) && form.orderNumber.length > 40) {
      nextErrors.orderNumber = 'Order number must be 40 characters or fewer.'
    }

    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors)
      return
    }

    if (!supabase) {
      setError(describeFormError(new Error('Supabase client unavailable.'), 'contact'))
      return
    }

    sendingRef.current = true
    setSending(true)
    setError('')
    try {
      const payload = {
        name: form.name.trim(),
        email: normalizedEmail,
        topic: form.topic,
        message: form.message.trim(),
      }
      if (orderTopics.has(form.topic)) {
        payload.order_number = form.orderNumber.trim() || null
      }
      const { error: insertError } = await supabase.from('contact_messages').insert(payload)
      if (insertError) throw insertError
      finishSubmission(normalizedEmail)
    } catch (err) {
      console.error(err?.code ?? '', err?.message ?? '')
      setError(describeFormError(err, 'contact'))
    } finally {
      sendingRef.current = false
      setSending(false)
    }
  }

  const resetForm = () => {
    setForm(initialForm)
    setErrors({})
    setError('')
    setSubmittedEmail('')
    setSubmitted(false)
    loadedAt.current = Date.now()
  }

  const fieldClass = 'w-full border border-charcoal/15 bg-white px-4 py-3 text-charcoal placeholder-muted focus:outline-none focus:border-charcoal'

  return (
    <main className="mx-auto max-w-7xl px-6 py-16 md:px-10 md:py-24">
      <div className="mb-12 max-w-3xl">
        <p className="mb-3 text-[10px] font-medium uppercase tracking-[0.32em] text-muted">
          Get in touch
        </p>
        <h1 className="font-sans text-4xl font-bold text-charcoal md:text-6xl">
          Contact Us
        </h1>
      </div>

      <div className="grid gap-12 lg:grid-cols-2">
        <section>
          <h2 className="mb-6 font-sans text-2xl font-bold text-charcoal">How We Can Help</h2>
          <div className="space-y-4">
            {departments.map((contact) => (
              <div key={contact.heading} className="border border-charcoal/15 bg-white p-4">
                <h3 className="mb-2 font-semibold text-charcoal">{contact.heading}</h3>
                <p className="mb-1 text-sm text-muted">{contact.email}</p>
                <p className="text-[10px] text-[#888780]">Response time: {contact.response}</p>
              </div>
            ))}
          </div>
        </section>

        <section className="space-y-8">
          <div>
            <h2 className="mb-6 font-sans text-2xl font-bold text-charcoal">Contact Form</h2>
            {submitted ? (
              <div className="space-y-4 border border-charcoal/15 bg-white p-8" role="status">
                <h3 className="font-sans text-xl font-semibold text-charcoal">
                  Thanks, we received your message.
                </h3>
                <p className="text-muted">{submittedEmail}</p>
                <button
                  type="button"
                  onClick={resetForm}
                  className="border border-charcoal/20 px-6 py-3 text-[10px] font-medium uppercase tracking-[0.28em] text-charcoal transition-colors hover:bg-charcoal hover:text-bone"
                >
                  Send another message
                </button>
              </div>
            ) : (
              <form className="space-y-4" onSubmit={handleSubmit} noValidate>
                <div>
                  <label htmlFor="contact-name" className="mb-2 block text-sm font-semibold text-charcoal">Name</label>
                  <input
                    type="text"
                    id="contact-name"
                    value={form.name}
                    required
                    maxLength={100}
                    autoComplete="name"
                    onChange={(event) => updateField('name', event.target.value)}
                    className={fieldClass}
                    placeholder="Your name"
                    aria-invalid={Boolean(errors.name)}
                    aria-describedby={errors.name ? 'contact-name-error' : undefined}
                  />
                  {errors.name && <p id="contact-name-error" className="mt-1 text-sm text-red-600">{errors.name}</p>}
                </div>

                <div>
                  <label htmlFor="contact-email" className="mb-2 block text-sm font-semibold text-charcoal">Email</label>
                  <input
                    type="email"
                    id="contact-email"
                    value={form.email}
                    required
                    maxLength={254}
                    autoComplete="email"
                    onChange={(event) => updateField('email', event.target.value)}
                    className={fieldClass}
                    placeholder="your@email.com"
                    aria-invalid={Boolean(errors.email)}
                    aria-describedby={errors.email ? 'contact-email-error' : undefined}
                  />
                  {errors.email && <p id="contact-email-error" className="mt-1 text-sm text-red-600">{errors.email}</p>}
                </div>

                <div>
                  <label htmlFor="contact-topic" className="mb-2 block text-sm font-semibold text-charcoal">Topic</label>
                  <select
                    id="contact-topic"
                    value={form.topic}
                    required
                    onChange={(event) => {
                      updateField('topic', event.target.value)
                      if (!orderTopics.has(event.target.value)) {
                        setForm((current) => ({ ...current, orderNumber: '' }))
                      }
                    }}
                    className={fieldClass}
                    aria-invalid={Boolean(errors.topic)}
                    aria-describedby={errors.topic ? 'contact-topic-error' : undefined}
                  >
                    <option value="">Choose a topic</option>
                    {departments.map(({ heading }) => <option key={heading} value={heading}>{heading}</option>)}
                    <option value="Other">Other</option>
                  </select>
                  {errors.topic && <p id="contact-topic-error" className="mt-1 text-sm text-red-600">{errors.topic}</p>}
                </div>

                {orderTopics.has(form.topic) && (
                  <div>
                    <label htmlFor="contact-order-number" className="mb-2 block text-sm font-semibold text-charcoal">Order number (optional)</label>
                    <input
                      type="text"
                      id="contact-order-number"
                      value={form.orderNumber}
                      maxLength={40}
                      autoComplete="off"
                      onChange={(event) => updateField('orderNumber', event.target.value)}
                      className={fieldClass}
                      placeholder="Order number"
                      aria-invalid={Boolean(errors.orderNumber)}
                      aria-describedby={errors.orderNumber ? 'contact-order-number-error' : undefined}
                    />
                    {errors.orderNumber && <p id="contact-order-number-error" className="mt-1 text-sm text-red-600">{errors.orderNumber}</p>}
                  </div>
                )}

                <div>
                  <label htmlFor="contact-message" className="mb-2 block text-sm font-semibold text-charcoal">Message</label>
                  <textarea
                    id="contact-message"
                    rows="5"
                    value={form.message}
                    required
                    maxLength={2000}
                    autoComplete="off"
                    onChange={(event) => updateField('message', event.target.value)}
                    className={fieldClass}
                    placeholder="Tell us what's on your mind..."
                    aria-invalid={Boolean(errors.message)}
                    aria-describedby={errors.message ? 'contact-message-error contact-message-count' : 'contact-message-count'}
                  />
                  <p id="contact-message-count" className="mt-1 text-right text-xs text-muted">
                    {form.message.length}/2000
                  </p>
                  {errors.message && <p id="contact-message-error" className="text-sm text-red-600">{errors.message}</p>}
                </div>

                <input
                  type="text"
                  name="website"
                  tabIndex={-1}
                  autoComplete="off"
                  aria-hidden="true"
                  className="absolute -left-[9999px] h-px w-px"
                />
                {error && <p className="text-sm text-red-600" role="alert">{error}</p>}
                <button
                  type="submit"
                  disabled={sending}
                  className="w-full bg-charcoal px-6 py-3 font-sans text-sm font-medium uppercase tracking-[0.22em] text-bone transition-colors hover:bg-[#1d1d1b] disabled:cursor-wait disabled:opacity-70"
                >
                  {sending ? 'Sending…' : 'Send Message'}
                </button>
              </form>
            )}
          </div>

          <div className="border-t border-charcoal/15 pt-8">
            <h3 className="mb-4 font-semibold text-charcoal">Response Time</h3>
            <p className="text-muted">
              We aim to respond to all inquiries within the timeframe listed above. During peak periods, response times may take slightly longer.
            </p>
          </div>
        </section>
      </div>
    </main>
  )
}

export default ContactPage
