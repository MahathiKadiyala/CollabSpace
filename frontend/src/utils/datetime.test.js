import { describe, expect, it } from 'vitest'
import { formatLocalDateTime, parseUtcDate } from './datetime.js'

describe('UTC timestamp handling', () => {
  it('converts an explicitly UTC announcement time to the browser timezone', () => {
    const formatted = formatLocalDateTime('2026-11-27T14:23:00Z', {
      year: 'numeric',
      month: 'long',
      day: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
      timeZone: 'Asia/Kolkata',
    })
    expect(formatted).toContain('27 November 2026')
    expect(formatted).toContain('7:53')
  })

  it('continues to interpret existing timezone-less timestamps as UTC', () => {
    const parsed = parseUtcDate('2026-11-27T14:23:00')
    expect(parsed?.toISOString()).toBe('2026-11-27T14:23:00.000Z')
  })
})
