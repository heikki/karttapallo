/* eslint-disable @typescript-eslint/no-unsafe-type-assertion, @typescript-eslint/no-unnecessary-type-parameters -- this file is the one trusted boundary of the server */

// The app writes its own state files, and only its own window can send
// requests (see window-only.ts). So the type of that JSON is the contract
// between the parts of the app. This is the one place that takes it on trust.
// Tests also use it to give a function a value that breaks the type on purpose.
export function trusted<T>(value: unknown): T {
  return value as T;
}
