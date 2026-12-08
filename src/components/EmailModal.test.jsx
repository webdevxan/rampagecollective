// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const { insert, from } = vi.hoisted(() => {
  const insert = vi.fn()
  const from = vi.fn(() => ({ insert }))
  return { insert, from }
})

vi.mock('../lib/supabase', () => ({ supabase: { from } }))

import EmailModal from './EmailModal'

const renderModal = () => render(
  <MemoryRouter>
    <EmailModal isOpen onClose={vi.fn()} />
  </MemoryRouter>,
)

describe('newsletter signup', () => {
  beforeEach(() => {
    insert.mockReset()
    from.mockClear()
    vi.spyOn(console, 'error').mockImplementation(() => {})
  })

  afterEach(() => {
    cleanup()
    vi.restoreAllMocks()
  })

  it('treats a duplicate email as a successful signup', async () => {
    insert.mockResolvedValue({ error: { code: '23505', message: 'duplicate key' } })
    renderModal()
    fireEvent.change(screen.getByLabelText('Email address'), { target: { value: '  PERSON@example.com ' } })
    fireEvent.click(screen.getByRole('button', { name: 'Join Now' }))

    expect(await screen.findByText("You're on the list.")).toBeTruthy()
    expect(from).toHaveBeenCalledWith('newsletter_subscribers')
    expect(insert).toHaveBeenCalledWith({ email: 'person@example.com', source: 'footer' })
  })

  it('pretends success for honeypot submissions without making a request', async () => {
    renderModal()
    fireEvent.change(screen.getByLabelText('Email address'), { target: { value: 'person@example.com' } })
    fireEvent.change(document.querySelector('input[name="website"]'), { target: { value: 'bot-filled' } })
    fireEvent.click(screen.getByRole('button', { name: 'Join Now' }))

    expect(await screen.findByText("You're on the list.")).toBeTruthy()
    expect(from).not.toHaveBeenCalled()
    expect(insert).not.toHaveBeenCalled()
  })

  it('does not call Supabase for an invalid email', () => {
    renderModal()
    fireEvent.change(screen.getByLabelText('Email address'), { target: { value: 'not-an-email' } })
    fireEvent.click(screen.getByRole('button', { name: 'Join Now' }))

    expect(screen.getByRole('alert').textContent).toBe('Please enter a valid email address.')
    expect(from).not.toHaveBeenCalled()
    expect(insert).not.toHaveBeenCalled()
  })
})
