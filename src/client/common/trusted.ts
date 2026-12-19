/* eslint-disable @typescript-eslint/no-unsafe-type-assertion, @typescript-eslint/no-unnecessary-type-parameters -- this file is the one trusted boundary of the client */

// The server writes the JSON that the client reads, so the type is the
// contract between them. This is the one place that takes it on trust.
// Tests also use it to give a function a value that breaks the type on purpose.
export function trusted<T>(value: unknown): T {
  return value as T;
}
