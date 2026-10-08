import { Trash2 } from 'lucide-react';
export function DeleteButton({
  label,
  onDelete,
  className,
}: {
  label: string;
  onDelete: () => void;
  className: string;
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
      <Trash2 className="w-4 h-4" />
    </button>
  );
}
