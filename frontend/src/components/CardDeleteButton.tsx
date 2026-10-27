import { Trash2 } from 'lucide-react';
import type { ButtonHTMLAttributes } from 'react';
export function CardDeleteButton({
  onDelete,
  ...props
}: Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'onClick' | 'children'> & {
  onDelete: () => void;
}) {
  return (
    <button
      {...props}
      type="button"
      onClick={(event) => {
        event.stopPropagation();
        onDelete();
      }}
    >
      <Trash2 size={14} />
    </button>
  );
}
