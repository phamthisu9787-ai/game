function copyViaTextareaFallback(text: string): boolean {
  if (typeof document === 'undefined' || !document.body) return false;

  const activeEl = document.activeElement as HTMLElement | null;
  const textarea = document.createElement('textarea');
  textarea.value = text;
  textarea.setAttribute('readonly', '');
  textarea.style.position = 'fixed';
  textarea.style.top = '0';
  textarea.style.left = '-9999px';
  textarea.style.width = '2em';
  textarea.style.height = '2em';
  textarea.style.padding = '0';
  textarea.style.border = 'none';
  textarea.style.outline = 'none';
  textarea.style.boxShadow = 'none';
  textarea.style.background = 'transparent';
  textarea.style.fontSize = '16px';
  textarea.style.opacity = '0.01';

  document.body.appendChild(textarea);

  try {
    textarea.focus({ preventScroll: true });
  } catch {
    textarea.focus();
  }

  textarea.select();
  try {
    textarea.setSelectionRange(0, text.length);
  } catch {
    // Ignore on browsers that don't support setSelectionRange
  }

  let copied = false;
  try {
    copied = document.execCommand('copy');
  } catch {
    copied = false;
  }

  if (!copied) {
    try {
      const range = document.createRange();
      range.selectNodeContents(textarea);
      const selection = window.getSelection();
      if (selection) {
        selection.removeAllRanges();
        selection.addRange(range);
        copied = document.execCommand('copy');
        selection.removeAllRanges();
      }
    } catch {
      copied = false;
    }
  }

  document.body.removeChild(textarea);

  if (activeEl && typeof activeEl.focus === 'function') {
    try {
      activeEl.focus({ preventScroll: true });
    } catch {
      // Ignore focus restore failures
    }
  }

  return copied;
}

/**
 * Copies text to OS clipboard reliably across HTTPS, plain HTTP VPS/hosts,
 * mobile Safari, and embedded cross-origin iframes.
 */
export async function copyTextToClipboard(text: string): Promise<boolean> {
  if (!text) return false;

  // Attempt synchronous execCommand copy first inside the active user gesture
  // so plain HTTP origins and embedded iframes without Permissions-Policy copy reliably.
  if (copyViaTextareaFallback(text)) {
    return true;
  }

  if (
    typeof navigator !== 'undefined' &&
    navigator.clipboard &&
    typeof navigator.clipboard.writeText === 'function'
  ) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      return false;
    }
  }

  return false;
}
