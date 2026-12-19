// Safari-family engines report a trackpad pinch as gesture* events whose
// `scale` is cumulative since gesturestart, and not as wheel events. The DOM
// types of TypeScript do not have them.
declare global {
  interface GestureEvent extends UIEvent {
    readonly scale: number;
    readonly clientX: number;
    readonly clientY: number;
  }

  interface HTMLElementEventMap {
    gesturestart: GestureEvent;
    gesturechange: GestureEvent;
    gestureend: GestureEvent;
  }

  // The debug log of app-root. Shift+D and the save errors read it.
  interface Window {
    __debugLog?: string[];
    __showDebug?: () => void;
  }
}

export {};
