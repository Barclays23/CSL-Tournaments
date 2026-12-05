import { Link } from "@tanstack/react-router";

export function HomeSectionHeader({
  title,
  to,
  linkLabel,
  eyebrow,
  titleId,
}: {
  title: string;
  to?: string;
  linkLabel?: string;
  eyebrow?: string;
  titleId?: string;
}) {
  return (
    <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
      <div>
        {eyebrow ? (
          <p className="text-xs font-semibold uppercase tracking-wide text-accent">
            {eyebrow}
          </p>
        ) : null}
        <h2
          id={titleId}
          className="font-display text-3xl text-fg"
        >
          {title}
        </h2>
      </div>
      {to && linkLabel ? (
        <Link to={to as never} className="text-sm font-semibold text-accent">
          {linkLabel}
        </Link>
      ) : null}
    </div>
  );
}
