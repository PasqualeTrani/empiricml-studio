import { AlertCircle } from 'lucide-react';
export function FormError({
  message,
  className,
}: {
  message: string;
  className: string;
}) {
  if (!message) return null;
  return (
    <div role="alert" className={className}>
      <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
      <span>{message}</span>
    </div>
  );
}
