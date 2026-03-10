"use client";

export type LogoVariant = "mark" | "text";

type LogoProps = {
  size?: number;
  variant?: LogoVariant;
  className?: string;
};

const defaultSize = 140;

/** Inline wordmark SVG so fill respects currentColor / CSS vars. */
function TavoMarkSvg({ width, height }: { width: number; height: number }) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 120 32"
      fill="none"
      aria-hidden
      width={width}
      height={height}
      style={{ display: "block" }}
    >
      <text
        x="0"
        y="24"
        fill="currentColor"
        fontFamily="var(--font-display, var(--font-sans)), system-ui, sans-serif"
        fontSize="22"
        fontWeight="700"
        letterSpacing="-0.02em"
      >
        Tavò
      </text>
    </svg>
  );
}

export function Logo({ size = defaultSize, variant = "mark", className = "" }: LogoProps) {
  if (variant === "text") {
    return (
      <span
        className={className}
        style={{
          fontFamily: "var(--font-display, var(--font-sans))",
          fontWeight: 700,
          fontSize: size ? `${size / 4}px` : "2rem",
          letterSpacing: "-0.02em",
          color: "var(--text)",
        }}
      >
        Tavò
      </span>
    );
  }

  const height = Math.round((size * 32) / 120);
  return (
    <span className={className} style={{ color: "var(--text)", lineHeight: 0 }}>
      <TavoMarkSvg width={size} height={height} />
    </span>
  );
}
