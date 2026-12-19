// The specs keep what a stub saw on `window`, so that the test can read it
// back with `page.evaluate`.
declare global {
  interface Window {
    __opened?: string[];
    __copied?: string | null;
  }
}

export {};
