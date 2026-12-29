import { useState } from 'react';
import {
  Alert,
  Button,
  Form,
  Modal,
  ModalBody,
  ModalFooter,
  ModalHeader,
  TextInput,
} from '@patternfly/react-core';

import { useCreateWorkspace } from '../api/workspaces';
import { useAlerts } from '../app/AlertContext';
import { useI18n } from '../i18n';
import {
  MAX_ROUTABLE_NAME,
  nameError,
  readLabels,
} from '../utils/metadataRules';
import type { KeyValueRow } from '../utils/sandboxOptions';
import Field from './Field';
import MetadataField from './MetadataField';

type CreateWorkspaceModalProps = {
  isOpen: boolean;
  onClose: () => void;
};

const CreateWorkspaceModal: React.FC<CreateWorkspaceModalProps> = ({
  isOpen,
  onClose,
}) => {
  const [name, setName] = useState('');
  const [labelRows, setLabelRows] = useState<KeyValueRow[]>([]);
  const createWorkspace = useCreateWorkspace();
  const { addSuccess } = useAlerts();
  const { t } = useI18n('fields');

  const nameProblem = nameError(name, MAX_ROUTABLE_NAME);
  const { record: labels, error: labelsError } = readLabels(labelRows);
  const isValid = Boolean(name) && !nameProblem && !labelsError;

  const close = () => {
    setName('');
    setLabelRows([]);
    createWorkspace.reset();
    onClose();
  };

  const submit = () => {
    if (!isValid) {
      return;
    }
    // Without labels the request has no labels key, not an empty map.
    const hasLabels = Object.keys(labels).length > 0;
    createWorkspace.mutate(hasLabels ? { name, labels } : { name }, {
      onSuccess: () => {
        addSuccess('Workspace created');
        close();
      },
    });
  };

  return (
    <Modal
      variant="small"
      isOpen={isOpen}
      onClose={close}
      aria-label="Create workspace"
    >
      <ModalHeader title="Create workspace" />
      <ModalBody>
        <Form
          onSubmit={(event) => {
            event.preventDefault();
            submit();
          }}
        >
          <Field
            id="workspace-name"
            label={t('workspace.name.label')}
            help={t('workspace.name.help')}
            hint={t('workspace.name.hint')}
            hintTestId="workspace-name-help"
            error={nameProblem}
            isRequired
          >
            <TextInput
              id="workspace-name"
              data-testid="workspace-name-input"
              isRequired
              value={name}
              onChange={(_event, value) => setName(value)}
              placeholder={t('workspace.name.placeholder')}
              validated={nameProblem ? 'error' : 'default'}
            />
          </Field>
          <MetadataField
            kind="labels"
            idPrefix="workspace-label"
            rows={labelRows}
            onChange={setLabelRows}
            hint={t('workspace.labelsHint')}
            error={labelsError}
          />
          {createWorkspace.isError && (
            <Alert
              variant="danger"
              isInline
              title="Couldn't create the workspace"
            >
              {(createWorkspace.error as Error).message}
            </Alert>
          )}
        </Form>
      </ModalBody>
      <ModalFooter>
        <Button
          variant="primary"
          onClick={submit}
          isDisabled={!isValid || createWorkspace.isPending}
          isLoading={createWorkspace.isPending}
          data-testid="create-workspace-submit"
        >
          Create workspace
        </Button>
        <Button variant="link" onClick={close}>
          Cancel
        </Button>
      </ModalFooter>
    </Modal>
  );
};

export default CreateWorkspaceModal;
