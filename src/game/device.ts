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
    // Windows touchscreen desktops can report a coarse-only pointer even with a
    // mouse/trackpad (Edge/Chrome/Firefox), so a Windows browser is never a
    // handheld whatever its pointer media queries say.
    const platform = String(target?.navigator?.platform ?? '');
    const uaDataPlatform = String(target?.navigator?.userAgentData?.platform ?? '');
    if (/Windows/i.test(ua) || /^Win/i.test(platform) || /^Windows/i.test(uaDataPlatform)) return false;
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
