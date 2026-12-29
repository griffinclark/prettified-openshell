import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';

// The Mac app around the page, when there is one. The page can only ask it:
// what the user has to agree to is asked for by the app itself, so that
// nothing that runs in the page can agree in their place.
type NativeMessage =
  // Turn on the shell on this Mac. The app asks the user first.
  | { type: 'allow-shell' }
  // The window's title bar was grabbed.
  | { type: 'drag' }
  // Say whether alerts are on, now and whenever that changes.
  | { type: 'alerts' }
  // Open the place where the user turns them on.
  | { type: 'alert-settings' }
  // The agent the page shows, for which an alert would say nothing new.
  | { type: 'showing'; workspace: string; sandbox: string }
  | { type: 'showing' };

type NativeWindow = Window & {
  webkit?: {
    messageHandlers?: {
      native?: { postMessage: (message: NativeMessage) => void };
    };
  };
};

const handler = () => (window as NativeWindow).webkit?.messageHandlers?.native;

export const isNative = (): boolean => handler() !== undefined;

export const tellNative = (message: NativeMessage): void =>
  handler()?.postMessage(message);

// The app sends the page somewhere, for an alert that was clicked. The page
// goes there itself: loading it anew would end every open shell.
export const useNativeOpen = () => {
  const navigate = useNavigate();
  useEffect(() => {
    const open = (event: Event) => {
      const path: unknown = (event as CustomEvent).detail;
      if (typeof path === 'string' && /^\/(?!\/)/.test(path)) {
        navigate(path);
      }
    };
    window.addEventListener('native-open', open);
    return () => window.removeEventListener('native-open', open);
  }, [navigate]);
};

// Whether the system keeps the Mac app from alerting. In a browser nothing
// alerts, and there is nothing to turn on.
export const useNativeAlertsOff = (): boolean => {
  const [isOff, setOff] = useState(false);
  useEffect(() => {
    const hear = (event: Event) =>
      setOff((event as CustomEvent).detail === 'off');
    window.addEventListener('native-alerts', hear);
    tellNative({ type: 'alerts' });
    return () => window.removeEventListener('native-alerts', hear);
  }, []);
  return isOff;
};
