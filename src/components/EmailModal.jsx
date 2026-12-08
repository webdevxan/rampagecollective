import { useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { describeFormError } from '../lib/describeFormError'

function EmailModal({ isOpen, onClose }) {
  const [email, setEmail] = useState('')
  const [submitted, setSubmitted] = useState(false)
  const [error, setError] = useState('')
  const [sending, setSending] = useState(false)
  const sendingRef = useRef(false)

  const closeModal = () => {
    setEmail('')
    setError('')
    setSubmitted(false)
    onClose()
  }

  const handleSubmit = async (e) => {
    e.preventDefault()
    if (sendingRef.current || submitted) return

    const honeypot = e.currentTarget.elements.namedItem('website')?.value
    if (honeypot) {
      setSubmitted(true)
      setError('')
      return
    }

    const normalizedEmail = email.trim().toLowerCase()
    if (normalizedEmail.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
      setError('Please enter a valid email address.')
      return
    }

    if (!supabase) {
      setError("Signup isn't available right now.")
      return
    }

    sendingRef.current = true
    setSending(true)
    setError('')
    try {
      const { error: insertError } = await supabase
        .from('newsletter_subscribers')
        .insert({ email: normalizedEmail, source: 'footer' })
      if (insertError && insertError.code !== '23505') throw insertError
      setSubmitted(true)
    } catch (err) {
      console.error(err?.code ?? '', err?.message ?? '')
      setError(describeFormError(err))
    } finally {
      sendingRef.current = false
      setSending(false)
    }
  }

  if (!isOpen) return null

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 px-4">
      <div className="relative w-full max-w-md bg-white p-8 md:p-12">
        <button
          type="button"
          onClick={closeModal}
          className="absolute right-4 top-4 text-charcoal/50 transition-colors hover:text-charcoal"
        >
          <span className="text-2xl">×</span>
        </button>

        {submitted ? (
          <div className="text-center">
            <p className="mb-4 text-4xl">✓</p>
            <h2 className="mb-2 font-sans text-xl font-semibold text-charcoal">You're on the list.</h2>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-5" noValidate>
            <div>
              <h2 className="mb-2 font-sans text-2xl font-bold text-charcoal">
                Join the List
              </h2>
              <p className="text-sm text-muted">
                Get first access to drops, exclusive updates, and member-only content.
              </p>
            </div>

            <div>
              <input
                type="email"
                value={email}
                maxLength={254}
                autoComplete="email"
                aria-label="Email address"
                onChange={(e) => {
                  setEmail(e.target.value)
                  setError('')
                }}
                placeholder="Enter your email"
                className="w-full border border-charcoal/20 bg-white px-4 py-3 font-sans text-charcoal placeholder-muted transition-colors focus:border-charcoal focus:outline-none"
              />
              <input
                type="text"
                name="website"
                tabIndex={-1}
                autoComplete="off"
                aria-hidden="true"
                className="absolute -left-[9999px] h-px w-px"
              />
              {error && (
                <p className="mt-2 text-[12px] text-red-600" role="alert">{error}</p>
              )}
              <p className="mt-3 text-[11px] text-muted">
                By subscribing you agree to receive marketing emails from Rampage Collective. You can unsubscribe at any time. See our{' '}
                <Link to="/privacy" onClick={closeModal} className="underline">Privacy Policy</Link>.
              </p>
            </div>

            <button
              type="submit"
              disabled={sending}
              className="w-full bg-charcoal px-6 py-3 font-sans text-[12px] font-medium uppercase tracking-[0.22em] text-bone transition-colors hover:bg-[#1d1d1b]"
            >
              {sending ? 'Sending…' : 'Join Now'}
            </button>
          </form>
        )}
      </div>
    </div>
  )
}

export default EmailModal
