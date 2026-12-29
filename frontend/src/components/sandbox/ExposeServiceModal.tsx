import { useState } from 'react';
import {
  Alert,
  Button,
  Form,
  FormSelect,
  FormSelectOption,
  Modal,
  ModalBody,
  ModalFooter,
  ModalHeader,
  TextInput,
} from '@patternfly/react-core';

import { useExposeService } from '../../api/sandboxes';
import { useI18n } from '../../i18n';
import { MAX_ROUTABLE_NAME, nameError } from '../../utils/metadataRules';
import { portError } from '../../utils/quantities';
import Field from '../Field';
import PortInput from '../PortInput';

type ExposeServiceModalProps = {
  workspace: string;
  // The sandbox to expose a port of. Leave it out to let the person pick one
  // of `sandboxes`, as the workspace's Services page does.
  sandboxName?: string;
  sandboxes?: string[];
  onClose: () => void;
};

const ExposeServiceModal: React.FC<ExposeServiceModalProps> = ({
  workspace,
  sandboxName,
  sandboxes = [],
  onClose,
}) => {
  const [chosen, setChosen] = useState('');
  const sandbox = sandboxName ?? (chosen || sandboxes[0] || '');
  const expose = useExposeService(workspace, sandbox);
  const [serviceName, setServiceName] = useState('');
  const [targetPort, setTargetPort] = useState('');
  const { t } = useI18n('fields');
  const nameProblem = nameError(serviceName.trim(), MAX_ROUTABLE_NAME);
  const isValid =
    Boolean(sandbox && targetPort.trim()) &&
    !portError(targetPort) &&
    !nameProblem;

  // The request `openshell service expose <sandbox> <port> [service]` sends:
  // the name may be empty, which is the sandbox's unnamed service, and domain
  // is always asked for. Gateways 0.1.0 to 0.1.2 route every endpoint for the
  // browser whatever the flag says, so there is nothing to choose.
  const handleExpose = () => {
    if (!isValid) {
      return;
    }
    expose.mutate(
      {
        service: serviceName.trim(),
        targetPort: Number(targetPort),
        domain: true,
      },
      { onSuccess: onClose },
    );
  };

  return (
    <Modal variant="small" isOpen onClose={onClose} aria-label="Expose service">
      <ModalHeader title="Expose service" />
      <ModalBody>
        <Form>
          {sandboxName === undefined && (
            <Field
              id="svc-sandbox"
              label={t('service.sandbox.label')}
              help={t('service.sandbox.help')}
              hint={
                sandboxes.length === 0
                  ? 'This workspace has no sandbox yet. Create one first.'
                  : undefined
              }
              isRequired
            >
              <FormSelect
                id="svc-sandbox"
                data-testid="expose-service-sandbox"
                value={sandbox}
                onChange={(_event, value) => setChosen(value)}
                isDisabled={sandboxes.length === 0}
              >
                {sandboxes.map((name) => (
                  <FormSelectOption key={name} value={name} label={name} />
                ))}
              </FormSelect>
            </Field>
          )}
          <Field
            id="svc-name"
            label={t('service.name.label')}
            help={t('service.name.help')}
            hint={t('service.name.hint')}
            error={nameProblem}
          >
            <TextInput
              id="svc-name"
              data-testid="expose-service-name"
              value={serviceName}
              onChange={(_event, value) => setServiceName(value)}
              validated={nameProblem ? 'error' : 'default'}
            />
          </Field>
          <Field
            id="svc-port"
            label={t('service.port.label')}
            help={t('service.port.help')}
            hint={t('service.port.hint')}
            error={portError(targetPort)}
            isRequired
          >
            <PortInput
              id="svc-port"
              data-testid="expose-service-port"
              label={t('service.port.label')}
              value={targetPort}
              onChange={setTargetPort}
              placeholder="8080"
              isRequired
            />
          </Field>
        </Form>
        {expose.isError && (
          <Alert
            variant="danger"
            isInline
            title="Couldn't expose the service"
            className="pf-v6-u-mt-md"
          >
            {(expose.error as Error).message}
          </Alert>
        )}
      </ModalBody>
      <ModalFooter>
        <Button
          onClick={handleExpose}
          isLoading={expose.isPending}
          isDisabled={expose.isPending || !isValid}
          data-testid="expose-service-confirm"
        >
          Expose
        </Button>
        <Button variant="link" onClick={onClose} isDisabled={expose.isPending}>
          Cancel
        </Button>
      </ModalFooter>
    </Modal>
  );
};

export default ExposeServiceModal;
