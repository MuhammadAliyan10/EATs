export function safeMessageError(value: string | null) {
  if (!value) return "No provider error details.";
  return value.replace(/Bearer\s+\S+/gi, "Bearer [redacted]")
    .replace(/\+?\d[\d\s().-]{7,}\d/g, "[phone redacted]")
    .replace(/(token|secret|password|authorization)\s*[:=]\s*[^\s,;]+/gi, "$1=[redacted]")
    .replace(/[\r\n\t]+/g, " ").slice(0, 180);
}
