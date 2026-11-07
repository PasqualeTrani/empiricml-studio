import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import { api } from '../api';
import type { useDiagramCanvas } from './useDiagramCanvas';
import type { Shape } from './types';

type ImageAsset = { id: string; width: number; height: number };
export function imageShape(
  asset: ImageAsset,
  center: { x: number; y: number },
  color: Shape['color'],
  name: string,
): Shape {
  const scale = Math.min(1, 480 / asset.width, 320 / asset.height);
  const width = asset.width * scale,
    height = asset.height * scale;
  return {
    id: crypto.randomUUID(),
    kind: 'image',
    assetId: asset.id,
    x: center.x - width / 2,
    y: center.y - height / 2,
    width,
    height,
    text: name,
    color,
    orientation: 0,
  };
}
export function useDiagramImages(
  state: ReturnType<typeof useDiagramCanvas>,
  id?: string,
) {
  const input = useRef<HTMLInputElement>(null);
  const current = useRef(state);
  current.current = state;
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function upload(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file || !id || !state.interactive || busy) return;
    setBusy(true);
    setError('');
    try {
      const body = new FormData();
      body.append('file', file);
      const asset = await api<ImageAsset>(`/diagrams/${id}/images`, {
        method: 'POST',
        body,
      });
      const active = current.current;
      if (!mounted.current || !active.interactive || !active.canvas.current)
        return;
      const bounds = active.canvas.current.getBoundingClientRect();
      const center = active.flow.screenToFlowPosition({
        x: bounds.x + bounds.width / 2,
        y: bounds.y + bounds.height / 2,
      });
      const shape = imageShape(asset, center, active.color, file.name);
      const definition = active.history.current();
      active.history.change({
        ...definition,
        version: 3,
        shapes: [...definition.shapes, shape],
      });
      active.setSelected(new Set([shape.id]));
      active.setTool('select');
      active.canvas.current.focus();
    } catch (cause) {
      if (mounted.current) setError((cause as Error).message);
    } finally {
      if (mounted.current) setBusy(false);
    }
  }
  return { input, busy, error, upload };
}
