/**
 * Converts a 6-digit hex color string into an rgba() CSS color string.
 * @param {string} hex
 * @param {number} alpha
 * @returns {string}
 */
export function hexToRgba(hex, alpha = 0.25) {
  const clean = (hex || '#6366f1').replace('#', '');
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((c) => c + c)
          .join('')
      : clean.padEnd(6, '0').slice(0, 6);

  const num = Number.parseInt(full, 16);
  if (Number.isNaN(num)) {
    return `rgba(99, 102, 241, ${alpha})`;
  }

  const r = (num >> 16) & 255;
  const g = (num >> 8) & 255;
  const b = num & 255;
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

/**
 * Returns a high-contrast foreground text color (#ffffff or #09090b) for a given hex background.
 * @param {string} hex
 * @returns {string}
 */
export function getContrastTextColor(hex) {
  const clean = (hex || '#6366f1').replace('#', '');
  const num = Number.parseInt(clean.slice(0, 6), 16);
  if (Number.isNaN(num)) return '#ffffff';

  const r = ((num >> 16) & 255) / 255;
  const g = ((num >> 8) & 255) / 255;
  const b = (num & 255) / 255;

  const toLinear = (c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  const luminance = 0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b);
  return luminance > 0.45 ? '#09090b' : '#ffffff';
}

/**
 * Validates that a user cursor color is a strict 6-digit hex string (#RRGGBB).
 * Prevents CSS injection when interpolating awareness colors into <style> tags.
 * @param {string} value
 * @returns {string}
 */
export function sanitizeHexColor(value) {
  if (typeof value === 'string' && /^#[0-9a-fA-F]{6}$/.test(value)) {
    return value;
  }
  return '#6366f1';
}

/**
 * Escapes text for safe insertion inside a CSS content: "..." string.
 * @param {string} value
 * @returns {string}
 */
export function escapeCssString(value) {
  return String(value || '')
    .replace(/\\/g, '\\\\')
    .replace(/"/g, '\\"')
    .replace(/\n/g, ' ')
    .replace(/\r/g, '');
}

