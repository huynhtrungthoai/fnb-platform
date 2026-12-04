import { useEffect, useState } from 'react';

/** The current time, refreshed every `intervalMs`, for waiting times on the kitchen screens. */
export function useNow(intervalMs = 1_000): Date {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = window.setInterval(() => {
      setNow(new Date());
    }, intervalMs);
    return () => {
      window.clearInterval(timer);
    };
  }, [intervalMs]);
  return now;
}

/** `mm:ss` (or `h:mm:ss`) between two instants; never negative. */
export function formatElapsed(from: string, now: Date): string {
  const seconds = Math.max(Math.floor((now.getTime() - Date.parse(from)) / 1_000), 0);
  const pad = (value: number) => String(value).padStart(2, '0');
  const hours = Math.floor(seconds / 3_600);
  const minutes = Math.floor((seconds % 3_600) / 60);
  const rest = `${pad(minutes)}:${pad(seconds % 60)}`;
  return hours > 0 ? `${String(hours)}:${rest}` : rest;
}
