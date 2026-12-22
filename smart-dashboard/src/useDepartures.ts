import { useState } from 'react'
import { useFeed } from './useFeed'

export const directions = ['north', 'south', 'unknown'] as const
type Direction = (typeof directions)[number]
export interface Train {
  journey_id?: string | null
  travel_minutes?: number | null
  destination: string
  direction: Direction
  status: string | null
  time: string
  platform?: string | null
}
export interface Board {
  station: string
  walk_minutes?: number
  leave_buffer_minutes?: number
  departures: Train[]
}
function nextRefresh({ departures }: Board) {
  const now = Date.now()
  const first = departures.find((t) => Date.parse(t.time) > now)
  if (!first) return 60000
  const wait = Date.parse(first.time) - now
  const interval = wait <= 120000 ? 30000 : wait <= 600000 ? 60000 : 120000
  return Math.min(wait + 1000, interval)
}

export function trainKey(train: Train) {
  return train.journey_id || `${train.time}/${train.destination}`
}

export function leaveTime(train: Train, board: Board) {
  return Date.parse(train.time) - ((board.walk_minutes ?? 6) + (board.leave_buffer_minutes ?? 2)) * 60000
}

export function useDepartures() {
  const feed = useFeed('/api/next_departures', nextRefresh)
  const [selection, select] = useState<string | null>(null)
  const selected = feed.data?.departures.find(train => trainKey(train) === selection)
  return { ...feed, selected, select }
}

export type DepartureFeed = ReturnType<typeof useDepartures>
