import { useEffect, useRef, useState } from 'react';
import {
  ActionGroup,
  Alert,
  Bullseye,
  Button,
  Checkbox,
  Content,
  ExpandableSection,
  Form,
  FormGroup,
  FormHelperText,
  HelperText,
  HelperTextItem,
  Spinner,
  Stack,
  StackItem,
  TextArea,
  TextInput,
} from '@patternfly/react-core';
import { TAB_CONTENT_HEIGHT } from '../../constants';
import KeyValueEditor from '../KeyValueEditor';
import { isUnsplitCommand, parseCommand } from '../../utils/sandboxOptions';
import {
  DEFAULT_TERMINAL_SESSION_OPTIONS,
  terminalStartMessage,
} from '../../utils/terminalSession';
import type {
  TerminalSessionOptions,
  TerminalStartMessage,
} from '../../utils/terminalSession';
import { TERMINAL_THEME, openTerminal } from '../../utils/terminal';
import type { OpenTerminal } from '../../utils/terminal';

type SandboxTerminalTabProps = {
  workspace: string;
  sandboxName: string;
};

const SandboxTerminalTab: React.FC<SandboxTerminalTabProps> = ({
  workspace,
  sandboxName,
}) => {
  const termRef = useRef<HTMLDivElement>(null);
  // The session that is open.
  const sessionRef = useRef<OpenTerminal | null>(null);
  const [connected, setConnected] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [exitCode, setExitCode] = useState<number | null>(null);
  // The socket closed without saying how the session ended: a proxy that
  // timed out, a BFF that went away, a network that dropped.
  const [isCut, setCut] = useState(false);

  // The options form. They apply to the next session; the one that is open
  // keeps what it started with (startRef).
  const [options, setOptions] = useState<TerminalSessionOptions>(
    DEFAULT_TERMINAL_SESSION_OPTIONS,
  );
  const [optionsExpanded, setOptionsExpanded] = useState(false);
  const [optionsError, setOptionsError] = useState<string | null>(null);
  const startRef = useRef<TerminalStartMessage>({ type: 'start' });

  const disconnect = () => {
    sessionRef.current?.close();
    sessionRef.current = null;
  };

  const connect = () => {
    if (!termRef.current) {
      return;
    }
    disconnect();

    setError(null);
    setExitCode(null);
    setCut(false);
    setConnected(false);

    sessionRef.current = openTerminal({
      element: termRef.current,
      // start=message: the first frame says what to run. The options go in a
      // frame, not in this URL, so that environment values stay out of access
      // logs.
      path: `/api/v1/workspaces/${encodeURIComponent(workspace)}/sandboxes/${encodeURIComponent(sandboxName)}/terminal?start=message`,
      start: startRef.current,
      onOpen: () => setConnected(true),
      onError: () => {
        setError('Terminal connection failed');
        setConnected(false);
      },
      onEnd: (end) => {
        setConnected(false);
        if (end.kind === 'cut') {
          // Nothing more will arrive on this socket, so the tab must not go
          // on looking as if it were still connecting.
          setCut(true);
        } else if (end.kind === 'exited') {
          setExitCode(end.code);
        } else {
          setError(end.reason);
        }
      },
    });
  };

  useEffect(() => {
    connect();
    return disconnect;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [workspace, sandboxName]);

  const startSession = () => {
    const { message, error: startError } = terminalStartMessage(options);
    if (startError) {
      setOptionsError(startError);
      return;
    }
    setOptionsError(null);
    startRef.current = message;
    connect();
  };

  const unsplit = isUnsplitCommand(parseCommand(options.commandText));

  return (
    <Stack hasGutter>
      <StackItem>
        <ExpandableSection
          toggleText="Session options"
          isExpanded={optionsExpanded}
          onToggle={(_event, expanded) => setOptionsExpanded(expanded)}
          data-testid="terminal-options"
        >
          <Form
            onSubmit={(event) => {
              event.preventDefault();
              startSession();
            }}
          >
            <FormGroup label="Command" fieldId="terminal-command">
              <TextArea
                id="terminal-command"
                data-testid="terminal-command-input"
                value={options.commandText}
                onChange={(_event, value) =>
                  setOptions({ ...options, commandText: value })
                }
                rows={2}
                resizeOrientation="vertical"
                className="pf-v6-u-font-family-monospace"
                placeholder="/bin/bash"
              />
              <FormHelperText>
                <HelperText>
                  {unsplit ? (
                    <HelperTextItem
                      variant="warning"
                      data-testid="terminal-command-unsplit"
                    >
                      This is sent as one argument. Put each argument on its own
                      line; no shell splits the command.
                    </HelperTextItem>
                  ) : (
                    <HelperTextItem>
                      What the session runs, one argument per line, like the
                      command of <code>openshell sandbox exec</code>. Leave
                      empty for /bin/bash; use /bin/sh in an image without bash.
                    </HelperTextItem>
                  )}
                </HelperText>
              </FormHelperText>
            </FormGroup>
            <FormGroup label="Working directory" fieldId="terminal-workdir">
              <TextInput
                id="terminal-workdir"
                data-testid="terminal-workdir-input"
                value={options.workdir}
                onChange={(_event, value) =>
                  setOptions({ ...options, workdir: value })
                }
              />
            </FormGroup>
            <FormGroup
              label="Environment variables"
              fieldId="terminal-env"
              role="group"
            >
              <KeyValueEditor
                rows={options.environmentRows}
                onChange={(rows) =>
                  setOptions({ ...options, environmentRows: rows })
                }
                keyPlaceholder="NAME"
                valuePlaceholder="value"
                testIdPrefix="terminal-env"
                itemLabel="Environment variable"
                addLabel="Add variable"
              />
              <FormHelperText>
                <HelperText>
                  <HelperTextItem
                    variant={optionsError ? 'error' : 'default'}
                    data-testid="terminal-env-help"
                  >
                    {optionsError ??
                      'For this session only. Not for API keys or tokens: attach a provider to the sandbox instead.'}
                  </HelperTextItem>
                </HelperText>
              </FormHelperText>
            </FormGroup>
            <FormGroup fieldId="terminal-no-login-shell">
              <Checkbox
                id="terminal-no-login-shell"
                data-testid="terminal-no-login-shell"
                label="Skip shell startup files"
                description="Runs the command without sourcing the login and profile files. By default they are sourced, so tool environments such as a Python virtualenv are available."
                isChecked={options.noLoginShell}
                onChange={(_event, checked) =>
                  setOptions({ ...options, noLoginShell: checked })
                }
              />
            </FormGroup>
            <ActionGroup>
              <Button
                type="submit"
                variant="secondary"
                data-testid="terminal-start-session"
              >
                Start new session
              </Button>
            </ActionGroup>
          </Form>
        </ExpandableSection>
      </StackItem>
      {error && (
        <StackItem>
          <Alert
            variant="danger"
            isInline
            title="Terminal error"
            data-testid="terminal-error"
            actionLinks={
              <Button variant="link" onClick={connect}>
                Reconnect
              </Button>
            }
          >
            {error}
          </Alert>
        </StackItem>
      )}
      {isCut && !error && exitCode === null && (
        <StackItem>
          <Alert
            variant="warning"
            isInline
            title="Terminal disconnected"
            data-testid="terminal-cut"
            actionLinks={
              <Button variant="link" onClick={connect}>
                Reconnect
              </Button>
            }
          >
            The connection closed without the session saying how it ended. What
            was running in it may have been stopped.
          </Alert>
        </StackItem>
      )}
      {exitCode !== null && (
        <StackItem>
          <Alert
            variant={exitCode === 0 ? 'success' : 'warning'}
            isInline
            title={`Session ended (exit code ${exitCode})`}
            data-testid="terminal-exit"
            actionLinks={
              <Button variant="link" onClick={connect}>
                Reconnect
              </Button>
            }
          />
        </StackItem>
      )}
      {!connected && !error && !isCut && exitCode === null && (
        <StackItem>
          <Bullseye>
            <Spinner aria-label="Connecting to sandbox" />
          </Bullseye>
        </StackItem>
      )}
      <StackItem isFilled>
        <div
          ref={termRef}
          data-testid="terminal-container"
          style={{
            height: TAB_CONTENT_HEIGHT,
            backgroundColor: TERMINAL_THEME.background,
            borderRadius: 'var(--pf-t--global--border--radius--small)',
            padding: 'var(--pf-t--global--spacer--xs)',
          }}
        />
      </StackItem>
      <StackItem>
        <Content component="small">
          {connected ? 'Connected' : 'Disconnected'}
        </Content>
      </StackItem>
    </Stack>
  );
};

export default SandboxTerminalTab;
