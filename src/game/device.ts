// Shared handheld detection: phones/tablets and the Android APK shell. Used to
// hide desktop-only menu entries and to keep phone asset sync receive-only.
export function isHandheld(target: any = globalThis): boolean {
  try {
    if (target && (target as any).__d2sAndroid) return true;
  } catch {
    // ignore
  }
  try {
    const ua = String(target?.navigator?.userAgent ?? '');
    if (/Android|iPhone|iPad|iPod/i.test(ua)) return true;
  } catch {
    // ignore
  }
  try {
    const mm = target?.matchMedia;
    if (typeof mm === 'function') {
      const coarse = Boolean(mm.call(target, '(pointer: coarse)')?.matches);
      const fine = Boolean(mm.call(target, '(pointer: fine)')?.matches);
      if (coarse && !fine) return true;
    }
  } catch {
    // ignore
  }
  return false;
}
