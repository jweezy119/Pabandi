import { Button } from './Button';

/** Single, consistent "show more" affordance for progressive CRM lists. */
export function LoadMoreButton({
  remaining,
  onClick,
  label = 'Show more',
}: {
  remaining: number;
  onClick: () => void;
  label?: string;
}) {
  if (remaining <= 0) return null;
  return (
    <div className="flex justify-center pt-3">
      <Button variant="secondary" size="sm" onClick={onClick} className="touch-target">
        {label} ({remaining} more)
      </Button>
    </div>
  );
}
