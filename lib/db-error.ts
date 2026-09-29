type DatabaseErrorDetails = {
  code: string | null;
  detail: string | null;
  message: string | null;
};

function asErrorRecord(value: unknown): Record<string, unknown> | null {
  return typeof value === "object" && value !== null
    ? value as Record<string, unknown>
    : null;
}

export function getDatabaseErrorDetails(error: unknown): DatabaseErrorDetails {
  const details: DatabaseErrorDetails = { code: null, detail: null, message: null };
  const visited = new Set<object>();
  let current: unknown = error;

  while (typeof current === "object" && current !== null && !visited.has(current)) {
    visited.add(current);
    const record = asErrorRecord(current);
    if (!record) break;

    if (details.code === null && typeof record.code === "string") details.code = record.code;
    if (details.detail === null && typeof record.detail === "string") details.detail = record.detail;
    if (details.message === null && typeof record.message === "string") details.message = record.message;
    current = record.cause;
  }

  if (details.message === null && error instanceof Error) details.message = error.message;
  return details;
}
