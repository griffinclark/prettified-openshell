// The openshell commands the app writes for the user to run in their own
// shell. The names in them are DNS labels, which need no quoting.
const inWorkspace = (command: string, workspace: string): string =>
  workspace === 'default' ? command : `${command} --workspace ${workspace}`;

export const agentCommands = (workspace: string, name: string) => ({
  logs: inWorkspace(`openshell logs ${name} --tail`, workspace),
  join: inWorkspace(`openshell sandbox connect ${name}`, workspace),
  requests: inWorkspace(
    `openshell rule get ${name} --status pending`,
    workspace,
  ),
});

export const approveCommand = (
  workspace: string,
  name: string,
  chunkId: string,
): string =>
  inWorkspace(
    `openshell rule approve ${name} --chunk-id ${chunkId}`,
    workspace,
  );

// Whether a text can be typed into the user's shell and wait there: on one
// line, and with nothing in it that a terminal acts on.
export const isTypeable = (text: string): boolean =>
  /^[^\p{C}\p{Zl}\p{Zp}]+$/u.test(text);
