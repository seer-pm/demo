/* The Seer mark and lockup, traced in the rebrand (brand.js in tractorss/seer-infofi). */

const SLAB_A =
  "M19.41 0.59 A2 2 0 0 1 20.83 0 L28 0 A2 2 0 0 1 30 2 L30 9.7 A0.3 0.3 0 0 1 29.7 10 L20.41 10 A1 1 0 0 0 19.71 10.29 L11.71 18.29 A1 1 0 0 0 12.41 20 L18.55 20 A0.6 0.6 0 0 1 18.98 21.02 L10.09 29.91 A0.3 0.3 0 0 1 9.88 30 L2 30 A2 2 0 0 1 0 28 L0 20.83 A2 2 0 0 1 0.59 19.41 Z";
const SLAB_B =
  "M20.59 39.41 A2 2 0 0 1 19.17 40 L12 40 A2 2 0 0 1 10 38 L10 30.3 A0.3 0.3 0 0 1 10.3 30 L19.59 30 A1 1 0 0 0 20.29 29.71 L28.29 21.71 A1 1 0 0 0 27.59 20 L21.45 20 A0.6 0.6 0 0 1 21.02 18.98 L29.91 10.09 A0.3 0.3 0 0 1 30.12 10 L38 10 A2 2 0 0 1 40 12 L40 19.17 A2 2 0 0 1 39.41 20.59 Z";
const WORDMARK =
  "M157 58C154 21 121 0 77 0C34 0 0 24 0 53C0 85 35 96 67 103C98 110 119 113 119 128C119 142 102 150 80 150C58 150 41 140 39 122L0 122C2 158 36 180 80 180C128 180 158 158 158 127C158 95 128 84 90 76C58 69 38 64 38 52C38 39 55 31 77 31C97 31 114 41 118 58ZM342.24 102L213 102A46 58 0 0 0 297.84 119L338.47 119A85 90 0 1 1 342.24 102ZM213.78 74L302.22 74A46 58 0 0 0 213.78 74ZM528.24 102L399 102A46 58 0 0 0 483.84 119L524.47 119A85 90 0 1 1 528.24 102ZM399.78 74L488.22 74A46 58 0 0 0 399.78 74ZM551 180L551 59A55 55 0 0 1 606 4L662 4L662 43L590 43L590 180Z";

type BrandProps = {
  /** Height in px */
  size?: number;
  /** Accessible name; omit when the parent link already names it */
  label?: string;
  className?: string;
};

function a11y(label?: string) {
  return label ? { role: "img", "aria-label": label } : { "aria-hidden": true as const };
}

/** The S mark, in currentColor */
export function SeerMark({ size = 24, label, className }: BrandProps) {
  return (
    <svg viewBox="0 0 40 40" width={size} height={size} focusable="false" className={className} {...a11y(label)}>
      <path className="ef-mark-base" fill="currentColor" d={SLAB_A} />
      <path className="ef-mark-top" fill="currentColor" d={SLAB_B} />
    </svg>
  );
}

/** Mark and wordmark; below 20px tall use SeerMark alone */
export function SeerLockup({ size = 24, label, className }: BrandProps) {
  return (
    <svg
      viewBox="0 0 141.49 40"
      width={(size * 141.49) / 40}
      height={size}
      focusable="false"
      className={className}
      {...a11y(label)}
    >
      <path className="ef-mark-base" fill="currentColor" d={SLAB_A} />
      <path className="ef-mark-top" fill="currentColor" d={SLAB_B} />
      <g transform="translate(46.6 7.1) scale(0.143333)">
        <path fill="currentColor" fillRule="evenodd" d={WORDMARK} />
      </g>
    </svg>
  );
}
