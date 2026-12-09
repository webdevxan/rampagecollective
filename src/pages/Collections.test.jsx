// @vitest-environment jsdom
import { render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { MemoryRouter } from 'react-router-dom'

vi.mock('../hooks/useCollections', () => ({
  useCollections: () => ({ data: [], loading: false, error: null }),
}))

import CollectionsPage from './Collections'

describe('Collections page fallback', () => {
  it('renders the existing static collection list when no active rows are returned', () => {
    render(
      <MemoryRouter>
        <CollectionsPage />
      </MemoryRouter>,
    )

    expect(screen.getByRole('heading', { name: 'Core Essentials' })).toBeTruthy()
    expect(screen.getByRole('heading', { name: 'Vandal Series' })).toBeTruthy()
    expect(screen.getByRole('heading', { name: 'Global Capsule' })).toBeTruthy()
    expect(screen.getByRole('heading', { name: 'Signal Tee' })).toBeTruthy()
  })
})
