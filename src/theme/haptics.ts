export const haptic = (style: HapticStyle = "selection"): void => {
  try {
    device.vibrate(style)
  } catch {
    // Silent no-op on hosts without haptic hardware
  }
}
