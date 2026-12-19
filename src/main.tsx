import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './index.css';

// Block double-tap zoom fallback for iOS Safari / mobile browsers
if (typeof window !== 'undefined' && typeof document !== 'undefined') {
  const INTERACTIVE_SELECTOR = 'button, a, input, select, textarea, label, [role="button"]';
  let lastTouchEnd = 0;
  let lastTouchX = 0;
  let lastTouchY = 0;

  document.addEventListener(
    'dblclick',
    (event) => {
      const target = event.target as HTMLElement | null;
      if (target && target.closest('input, textarea')) return;
      event.preventDefault();
    },
    { passive: false }
  );

  document.addEventListener(
    'touchend',
    (event) => {
      if (event.touches.length > 0 || event.changedTouches.length !== 1) return;
      const touch = event.changedTouches[0];
      const now = Date.now();
      const target = event.target as HTMLElement | null;
      const isInteractive = Boolean(target && target.closest(INTERACTIVE_SELECTOR));
      const dt = now - lastTouchEnd;
      const dist = Math.hypot(touch.clientX - lastTouchX, touch.clientY - lastTouchY);

      if (!isInteractive && dt > 0 && dt <= 300 && dist < 24 && event.cancelable) {
        event.preventDefault();
      }
      lastTouchEnd = now;
      lastTouchX = touch.clientX;
      lastTouchY = touch.clientY;
    },
    { passive: false }
  );

  document.addEventListener(
    'gesturestart',
    (event) => {
      if (event.cancelable) event.preventDefault();
    },
    { passive: false }
  );
}

createRoot(document.getElementById('root')!).render(<App />);
