export function truncateOutput(value: string, maxBytes: number): { text: string; truncated: boolean } {
  const buffer = Buffer.from(value, "utf8");
  if (buffer.length <= maxBytes) return { text: value, truncated: false };
  return {
    text: `${buffer.subarray(0, maxBytes).toString("utf8")}\n...[truncated ${buffer.length - maxBytes} bytes]`,
    truncated: true,
  };
}
