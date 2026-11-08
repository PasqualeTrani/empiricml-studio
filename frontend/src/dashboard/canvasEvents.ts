import type { KeyboardEvent, MouseEvent } from 'react';
import { keyboardLayout } from './canvasGeometry';
import type { MenuPosition } from './ContextMenu';
import type { Item, Page } from './types';
interface Context {
  editing: boolean;
  page: Page;
  item: Item;
  onSelect: (id: string) => void;
  onChange: (page: Page) => void;
  onError: (message: string) => void;
  setMenu: (value: MenuPosition & { id: string }) => void;
}
function itemContextMenu(event: MouseEvent<HTMLDivElement>, context: Context) {
  if (
    !context.editing ||
    (event.target as HTMLElement).closest('input, textarea')
  )
    return;
  event.preventDefault();
  context.onSelect(context.item.id);
  context.setMenu({
    x: event.clientX,
    y: event.clientY,
    anchor: event.currentTarget,
    id: context.item.id,
  });
}
function itemKey(event: KeyboardEvent<HTMLDivElement>, context: Context) {
  if (
    context.editing &&
    event.target === event.currentTarget &&
    (event.key === 'ContextMenu' || (event.shiftKey && event.key === 'F10'))
  ) {
    event.preventDefault();
    const bounds = event.currentTarget.getBoundingClientRect();
    context.setMenu({
      x: bounds.left,
      y: bounds.top,
      anchor: event.currentTarget,
      id: context.item.id,
    });
  } else keyboardLayout(event, context);
}
export function itemEvents(context: Context) {
  const select = () => {
    if (context.editing) context.onSelect(context.item.id);
  };
  return {
    onFocus: select,
    onClick: select,
    onContextMenu: (event: MouseEvent<HTMLDivElement>) =>
      itemContextMenu(event, context),
    onKeyDown: (event: KeyboardEvent<HTMLDivElement>) =>
      itemKey(event, context),
  };
}
