import { act, renderHook } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { useExperimentPages } from './useExperimentPages';

it('restores page scroll and focus and blocks all navigation while submitting', () => {
  const home = vi.fn();
  const opener = document.createElement('button');
  document.body.append(opener);
  opener.focus();
  vi.spyOn(window, 'scrollY', 'get').mockReturnValue(450);
  vi.spyOn(window, 'requestAnimationFrame').mockImplementation((callback) => {
    callback(0);
    return 1;
  });
  const hook = renderHook(useExperimentPages);
  act(() => hook.result.current.openEditor());
  expect(hook.result.current.page?.kind).toBe('editor');
  act(() => hook.result.current.setBusy(true));
  act(() => {
    hook.result.current.close();
    hook.result.current.home(home);
  });
  expect(hook.result.current.page?.kind).toBe('editor');
  expect(home).not.toHaveBeenCalled();
  act(() => {
    hook.result.current.setBusy(false);
    hook.result.current.close();
  });
  expect(hook.result.current.page).toBeUndefined();
  expect(document.activeElement).toBe(opener);
  expect(window.scrollTo).toHaveBeenLastCalledWith({
    top: 450,
    behavior: 'instant',
  });
  act(() => hook.result.current.home(home));
  expect(home).toHaveBeenCalledOnce();
  opener.remove();
});
