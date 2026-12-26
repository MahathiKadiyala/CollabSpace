// The socket carries signals only. REST remains the source of truth after reconnect.
export function subscribe(query, onEvent) {
  let stopped = false
  let retry
  let socket
  let delay = 1000
  const connect = () => {
    if (typeof WebSocket === 'undefined' || import.meta.env.MODE === 'test') return
    const url = new URL('/api/live', import.meta.env.VITE_API_URL || 'http://localhost:8000')
    url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:'
    url.search = new URLSearchParams(query)
    socket = new WebSocket(url)
    socket.onopen = () => {
      delay = 1000
      if (!stopped) onEvent({ type: 'connected' })
    }
    socket.onmessage = ({ data }) => {
      if (!stopped) onEvent(JSON.parse(data))
    }
    socket.onclose = () => {
      if (stopped) return
      onEvent({ type: 'offline' })
      retry = setTimeout(connect, delay)
      delay = Math.min(30000, delay * 2)
    }
  }
  connect()
  return {
    typing() {
      if (socket?.readyState === 1) socket.send('typing')
    },
    close() {
      stopped = true
      clearTimeout(retry)
      socket?.close()
    },
  }
}
