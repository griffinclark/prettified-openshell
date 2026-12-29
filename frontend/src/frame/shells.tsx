import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useRef,
  useState,
} from 'react';

import { isTypeable } from './commands';

// Where a shell runs: beside an agent, inside its sandbox, or on this Mac,
// outside every sandbox.
export type ShellTarget =
  { kind: 'agent'; workspace: string; name: string } | { kind: 'mac' };

export type Shell = { id: string; target: ShellTarget };

const MAC: Shell = { id: 'mac', target: { kind: 'mac' } };

const idOf = (workspace: string, name: string) => `${workspace}/${name}`;

type Shells = {
  shells: Shell[];
  current?: Shell;
  isOpen: boolean;
  setOpen: (open: boolean) => void;
  // Opens the shell, or goes back to it when it is open already.
  openAgent: (workspace: string, name: string) => void;
  // With a command, types it there and leaves running it to the user.
  openMac: (command?: string) => void;
  select: (id: string) => void;
  end: (id: string) => void;
  // For the Mac's shell: says how to type into it, once it has a prompt, or
  // that it is gone.
  setMacTyper: (type: ((text: string) => void) | undefined) => void;
};

const ShellsContext = createContext<Shells>({
  shells: [],
  isOpen: false,
  setOpen: () => undefined,
  openAgent: () => undefined,
  openMac: () => undefined,
  select: () => undefined,
  end: () => undefined,
  setMacTyper: () => undefined,
});

export const useShells = (): Shells => useContext(ShellsContext);

// Keeps the open shells above the routes, so that they go on running while
// the user looks at other pages.
export const ShellsProvider: React.FC<{ children: React.ReactNode }> = ({
  children,
}) => {
  const [shells, setShells] = useState<Shell[]>([]);
  const [currentId, setCurrentId] = useState<string>();
  const [isOpen, setOpen] = useState(false);
  const macTyper = useRef<(text: string) => void>();
  const queued = useRef<string>();

  const open = useCallback((shell: Shell) => {
    setShells((all) =>
      all.some(({ id }) => id === shell.id) ? all : [...all, shell],
    );
    setCurrentId(shell.id);
    setOpen(true);
  }, []);

  const openAgent = useCallback(
    (workspace: string, name: string) =>
      open({
        id: idOf(workspace, name),
        target: { kind: 'agent', workspace, name },
      }),
    [open],
  );

  const openMac = useCallback(
    (command?: string) => {
      if (command && isTypeable(command)) {
        if (macTyper.current) {
          macTyper.current(command);
        } else {
          queued.current = command;
        }
      }
      open(MAC);
    },
    [open],
  );

  const setMacTyper = useCallback(
    (type: ((text: string) => void) | undefined) => {
      macTyper.current = type;
      if (type && queued.current) {
        type(queued.current);
        queued.current = undefined;
      }
    },
    [],
  );

  const select = useCallback((id: string) => {
    setCurrentId(id);
    setOpen(true);
  }, []);

  const end = useCallback(
    (id: string) => {
      const index = shells.findIndex((shell) => shell.id === id);
      const next = shells[index + 1] ?? shells[index - 1];
      if (id === MAC.id) {
        queued.current = undefined;
      }
      setShells(shells.filter((shell) => shell.id !== id));
      if (id === currentId) {
        setCurrentId(next?.id);
        if (!next) {
          setOpen(false);
        }
      }
    },
    [shells, currentId],
  );

  const value = useMemo(
    () => ({
      shells,
      current: shells.find((shell) => shell.id === currentId),
      isOpen,
      setOpen,
      openAgent,
      openMac,
      select,
      end,
      setMacTyper,
    }),
    [shells, currentId, isOpen, openAgent, openMac, select, end, setMacTyper],
  );
  return (
    <ShellsContext.Provider value={value}>{children}</ShellsContext.Provider>
  );
};
