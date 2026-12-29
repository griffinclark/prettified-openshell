import { createContext, useContext, useEffect, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';

import { useFeatureFlags } from '../api/auth';
import { openEventSource } from '../api/client';
import { allWorkspacesKeys, policyKeys, sandboxKeys } from '../api/queryKeys';
import type { LiveSnapshot } from '../types';

// How long to wait before asking again when the server refused the stream.
const RETRY_MS = 5_000;

const LiveContext = createContext<LiveSnapshot | undefined>(undefined);

// What the server last said about the agents and their requests, or undefined
// while it says nothing: then every page still polls, as it does anyway.
export const useLive = (): LiveSnapshot | undefined => useContext(LiveContext);

// What a page shows of each sandbox, to see which of them changed.
const picturesOf = (snapshot: LiveSnapshot | undefined) => {
  const pictures = new Map<string, string>();
  for (const { workspace, name, phase } of snapshot?.sandboxes ?? []) {
    pictures.set(`${workspace}/${name}`, phase);
  }
  for (const { workspace, sandbox, id, hits } of snapshot?.requests ?? []) {
    const key = `${workspace}/${sandbox}`;
    pictures.set(key, `${pictures.get(key) ?? ''} ${id}:${hits ?? 0}`);
  }
  return pictures;
};

export const LiveProvider: React.FC<{ children: React.ReactNode }> = ({
  children,
}) => {
  const enabled = useFeatureFlags().liveUpdates === true;
  const queryClient = useQueryClient();
  const [snapshot, setSnapshot] = useState<LiveSnapshot>();

  useEffect(() => {
    if (!enabled) {
      return undefined;
    }
    let source: EventSource;
    let retry: ReturnType<typeof setTimeout> | undefined;
    let shown = new Map<string, string>();
    let wasConnected: boolean | undefined;

    // The pages keep reading what they show from the API; this only says when.
    const refresh = (next: Map<string, string>) => {
      const changed = [...new Set([...shown.keys(), ...next.keys()])].filter(
        (key) => shown.get(key) !== next.get(key),
      );
      shown = next;
      if (changed.length === 0) {
        return;
      }
      const invalidate = (queryKey: readonly unknown[]) =>
        void queryClient.invalidateQueries({ queryKey });
      const workspaces = new Set<string>();
      for (const key of changed) {
        const [workspace, name] = key.split('/');
        workspaces.add(workspace);
        invalidate(policyKeys.drafts(workspace, name));
        invalidate(policyKeys.sandbox(workspace, name));
      }
      workspaces.forEach((workspace) =>
        invalidate(sandboxKeys.scope(workspace)),
      );
      invalidate(policyKeys.draftSummary);
      invalidate(allWorkspacesKeys.draftSummary);
    };

    const open = () => {
      source = openEventSource('/api/v1/events');
      source.addEventListener('snapshot', (event) => {
        let next: LiveSnapshot;
        try {
          next = JSON.parse((event as MessageEvent<string>).data);
        } catch {
          return;
        }
        setSnapshot(next);
        if (wasConnected !== undefined && wasConnected !== next.connected) {
          // Everything on screen is from before, errors included.
          shown = picturesOf(next);
          void queryClient.invalidateQueries();
        } else {
          refresh(picturesOf(next));
        }
        wasConnected = next.connected;
      });
      source.addEventListener('error', () => {
        setSnapshot(undefined);
        // The browser opens a stream that broke again by itself, and gives up
        // on one that was refused.
        if (source.readyState === EventSource.CLOSED) {
          clearTimeout(retry);
          retry = setTimeout(open, RETRY_MS);
        }
      });
    };
    open();
    return () => {
      clearTimeout(retry);
      source.close();
      setSnapshot(undefined);
    };
  }, [enabled, queryClient]);

  return (
    <LiveContext.Provider value={snapshot}>{children}</LiveContext.Provider>
  );
};
