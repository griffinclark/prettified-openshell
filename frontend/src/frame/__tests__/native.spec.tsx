import { act, renderHook } from '@testing-library/react';
import { MemoryRouter, useLocation } from 'react-router-dom';

import { useNativeAlertsOff, useNativeOpen } from '../native';

const open = (detail: unknown) =>
  act(() => {
    window.dispatchEvent(new CustomEvent('native-open', { detail }));
  });

const renderOpen = () =>
  renderHook(
    () => {
      useNativeOpen();
      return useLocation();
    },
    {
      wrapper: ({ children }) => (
        <MemoryRouter initialEntries={['/settings']}>{children}</MemoryRouter>
      ),
    },
  );

describe('useNativeOpen', () => {
  it('goes to the page the Mac app names, without loading it anew', () => {
    const { result } = renderOpen();
    open('/workspaces/default/sandboxes/a?view=activity');
    expect(result.current.pathname).toBe('/workspaces/default/sandboxes/a');
    expect(result.current.search).toBe('?view=activity');
  });

  it.each(['//evil.example', 'https://evil.example', 7, undefined])(
    'stays where it is for %p',
    (detail) => {
      const { result } = renderOpen();
      open(detail);
      expect(result.current.pathname).toBe('/settings');
    },
  );
});

describe('useNativeAlertsOff', () => {
  const say = (detail: unknown) =>
    act(() => {
      window.dispatchEvent(new CustomEvent('native-alerts', { detail }));
    });
  afterEach(() => Object.assign(window, { webkit: undefined }));

  it('asks the Mac app, and follows what it says', () => {
    const postMessage = jest.fn();
    Object.assign(window, {
      webkit: { messageHandlers: { native: { postMessage } } },
    });
    const { result } = renderHook(useNativeAlertsOff);
    expect(postMessage).toHaveBeenCalledWith({ type: 'alerts' });
    expect(result.current).toBe(false);
    say('off');
    expect(result.current).toBe(true);
    say('on');
    expect(result.current).toBe(false);
  });

  it('says nothing in a browser', () => {
    expect(renderHook(useNativeAlertsOff).result.current).toBe(false);
  });
});
