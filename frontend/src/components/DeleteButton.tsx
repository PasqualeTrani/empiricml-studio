import { Trash2 } from 'lucide-react';
export function DeleteButton({
  label,
  onDelete,
  className,
  text,
}: {
  label: string;
  onDelete: () => void;
  className: string;
  text?: string;
}) {
  return (
    <button
      type="button"
      onClick={(event) => {
        event.stopPropagation();
        onDelete();
      }}
      className={className}
      title={label}
      aria-label={label}
    >
      <Trash2 className="w-4 h-4" aria-hidden="true" />
      {text}
    </button>
  );
}
