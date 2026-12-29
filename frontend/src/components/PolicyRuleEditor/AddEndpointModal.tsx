import React, { useState } from 'react';
import {
  Alert,
  Button,
  Checkbox,
  ExpandableSection,
  Form,
  FormGroup,
  FormHelperText,
  FormSelect,
  FormSelectOption,
  HelperText,
  HelperTextItem,
  Modal,
  ModalBody,
  ModalFooter,
  ModalHeader,
  TextArea,
  TextInput,
} from '@patternfly/react-core';

import { useI18n } from '../../i18n';
import { portError } from '../../utils/quantities';
import Field from '../Field';
import FieldHelp from '../FieldHelp';
import PortInput from '../PortInput';
import {
  ENDPOINT_PROTOCOLS,
  emptyEndpoint,
  generatedRuleName,
  isL7Protocol,
  supportsRequestBodyCredentialRewrite,
  supportsWebsocketCredentialRewrite,
} from './utils';
import type { EndpointFormValues } from './utils';

type AddEndpointModalProps = {
  isOpen: boolean;
  onClose: () => void;
  onSubmit: (ruleName: string, form: EndpointFormValues) => void;
  isPending: boolean;
  error?: string;
};

const AddEndpointModal: React.FC<AddEndpointModalProps> = ({
  isOpen,
  onClose,
  onSubmit,
  isPending,
  error,
}) => {
  const [addForm, setAddForm] = useState<EndpointFormValues>({
    ...emptyEndpoint,
  });
  const { t } = useI18n('fields');
  // Kept as it is typed, so that an empty or a wrong port can be corrected.
  const [port, setPort] = useState(String(emptyEndpoint.port));
  const isPortValid = Boolean(port.trim()) && !portError(port);
  const [addRuleName, setAddRuleName] = useState('');
  const [isMoreOpen, setMoreOpen] = useState(false);

  const handleClose = () => {
    setAddForm({ ...emptyEndpoint });
    setPort(String(emptyEndpoint.port));
    setAddRuleName('');
    setMoreOpen(false);
    onClose();
  };

  const l7 = isL7Protocol(addForm.protocol);
  // SQL is inspected but not parsed far enough to block on: the gateway
  // refuses enforce for it.
  const auditOnly = addForm.protocol === 'sql';

  const setProtocol = (protocol: string) =>
    setAddForm((f) => ({
      ...f,
      protocol,
      enforcement:
        protocol === 'sql' ? 'NETWORK_ENFORCEMENT_MODE_AUDIT' : f.enforcement,
    }));

  const host = addForm.host.trim();

  return (
    <Modal
      variant="medium"
      isOpen={isOpen}
      onClose={handleClose}
      aria-label="Add endpoint"
    >
      <ModalHeader
        title="Add endpoint"
        description="The gateway merges it into the sandbox's network policy, like `openshell policy update --add-endpoint host:port:access:protocol:enforcement:options`."
      />
      <ModalBody>
        <Form>
          <FormGroup
            label="Rule name"
            labelHelp={
              <FieldHelp label="Rule name" data-testid="rule-name-more">
                The rule&apos;s key in network_policies. The gateway refuses to
                add an endpoint to an existing rule when that would let the
                rule&apos;s binaries reach the new endpoint, or a new binary
                reach the rule&apos;s endpoints, without the request saying so.
              </FieldHelp>
            }
            fieldId="rule-name"
          >
            <TextInput
              id="rule-name"
              data-testid="rule-name-input"
              value={addRuleName}
              onChange={(_event, value) => setAddRuleName(value)}
              placeholder={
                host && isPortValid
                  ? generatedRuleName(host, Number(port))
                  : 'allow_<host>_<port>'
              }
            />
            <FormHelperText>
              <HelperText>
                <HelperTextItem>
                  Optional. Leave empty for the CLI&apos;s generated name; an
                  existing rule&apos;s name adds the endpoint to that rule.
                </HelperTextItem>
              </HelperText>
            </FormHelperText>
          </FormGroup>
          <FormGroup
            label="Host"
            labelHelp={
              <FieldHelp label="Host">{t('endpoint.host.help')}</FieldHelp>
            }
            isRequired
            fieldId="endpoint-host"
          >
            <TextInput
              id="endpoint-host"
              data-testid="endpoint-host-input"
              isRequired
              value={addForm.host}
              onChange={(_event, value) =>
                setAddForm((f) => ({ ...f, host: value }))
              }
              placeholder="api.anthropic.com"
            />
            <FormHelperText>
              <HelperText>
                <HelperTextItem>
                  Use *.example.com for one subdomain level, or **.example.com
                  for any depth. A bare * or ** isn&apos;t allowed.
                </HelperTextItem>
              </HelperText>
            </FormHelperText>
          </FormGroup>
          <Field
            id="endpoint-port"
            label={t('endpoint.port.label')}
            help={t('endpoint.ports.help')}
            hint={t('endpoint.port.hint')}
            error={portError(port)}
            isRequired
          >
            <PortInput
              id="endpoint-port"
              data-testid="endpoint-port-input"
              label={t('endpoint.port.label')}
              start={443}
              value={port}
              onChange={setPort}
              isRequired
            />
          </Field>
          <FormGroup
            label="Protocol"
            labelHelp={
              <FieldHelp label="Protocol">
                {t('endpoint.protocol.help')}
              </FieldHelp>
            }
            fieldId="endpoint-protocol"
          >
            <FormSelect
              id="endpoint-protocol"
              data-testid="endpoint-protocol-select"
              value={addForm.protocol}
              onChange={(_event, value) => setProtocol(value)}
            >
              {ENDPOINT_PROTOCOLS.map((protocol) => (
                <FormSelectOption
                  key={protocol.value}
                  value={protocol.value}
                  label={protocol.label}
                />
              ))}
            </FormSelect>
            <FormHelperText>
              <HelperText>
                <HelperTextItem>
                  GraphQL, JSON-RPC and MCP endpoints need explicit rules. Add
                  them under Document.
                </HelperTextItem>
              </HelperText>
            </FormHelperText>
          </FormGroup>
          <FormGroup
            label="Access"
            labelHelp={
              <FieldHelp label="Access">{t('endpoint.access.help')}</FieldHelp>
            }
            fieldId="endpoint-access"
          >
            <FormSelect
              id="endpoint-access"
              data-testid="endpoint-access-select"
              value={l7 ? addForm.access : ''}
              isDisabled={!l7}
              onChange={(_event, value) =>
                setAddForm((f) => ({ ...f, access: value }))
              }
            >
              {!l7 && <FormSelectOption value="" label="Not inspected" />}
              <FormSelectOption
                value="NETWORK_ACCESS_PRESET_READ_ONLY"
                label="Read-only"
              />
              <FormSelectOption
                value="NETWORK_ACCESS_PRESET_READ_WRITE"
                label="Read-write"
              />
              <FormSelectOption
                value="NETWORK_ACCESS_PRESET_FULL"
                label="Full"
              />
            </FormSelect>
          </FormGroup>
          <FormGroup
            label="Enforcement"
            labelHelp={
              <FieldHelp label="Enforcement">
                {t('endpoint.enforcement.help')}
              </FieldHelp>
            }
            fieldId="endpoint-enforcement"
          >
            <FormSelect
              id="endpoint-enforcement"
              data-testid="endpoint-enforcement-select"
              value={l7 ? addForm.enforcement : ''}
              isDisabled={!l7}
              onChange={(_event, value) =>
                setAddForm((f) => ({ ...f, enforcement: value }))
              }
            >
              {!l7 && <FormSelectOption value="" label="Not inspected" />}
              <FormSelectOption
                value="NETWORK_ENFORCEMENT_MODE_ENFORCE"
                label="Enforce (block violations)"
                isDisabled={auditOnly}
              />
              <FormSelectOption
                value="NETWORK_ENFORCEMENT_MODE_AUDIT"
                label="Audit (log only)"
              />
            </FormSelect>
          </FormGroup>
          <FormGroup
            label="Binaries"
            labelHelp={
              <FieldHelp label="Binaries">
                {t('endpoint.binaries.help')}
              </FieldHelp>
            }
            fieldId="endpoint-binary"
          >
            <TextArea
              id="endpoint-binary"
              data-testid="endpoint-binary-input"
              value={addForm.binaryPaths}
              onChange={(_event, value) =>
                setAddForm((f) => ({ ...f, binaryPaths: value }))
              }
              placeholder="/usr/bin/git"
              rows={2}
              resizeOrientation="vertical"
            />
            <FormHelperText>
              <HelperText>
                <HelperTextItem>
                  One full path per line: the programs allowed to connect. With
                  none, the rule allows nothing.
                </HelperTextItem>
              </HelperText>
            </FormHelperText>
          </FormGroup>
          <ExpandableSection
            toggleText="More options"
            isExpanded={isMoreOpen}
            onToggle={(_event, expanded) => setMoreOpen(expanded)}
            data-testid="endpoint-more-options"
          >
            <FormGroup
              label="Allowed IPs"
              labelHelp={
                <FieldHelp label="Allowed IPs">
                  {t('endpoint.allowedIps.help')}
                </FieldHelp>
              }
              fieldId="endpoint-allowed-ips"
            >
              <TextArea
                id="endpoint-allowed-ips"
                data-testid="endpoint-allowed-ips-input"
                value={addForm.allowedIps}
                onChange={(_event, value) =>
                  setAddForm((f) => ({ ...f, allowedIps: value }))
                }
                placeholder="10.0.5.0/24"
                rows={2}
                resizeOrientation="vertical"
              />
              <FormHelperText>
                <HelperText>
                  <HelperTextItem>
                    One IP or CIDR per line. The host must resolve into this
                    list, which replaces the block on internal addresses.
                  </HelperTextItem>
                </HelperText>
              </FormHelperText>
            </FormGroup>
            <FormGroup fieldId="endpoint-credential-options" role="group">
              <Checkbox
                id="endpoint-websocket-rewrite"
                data-testid="endpoint-websocket-rewrite"
                label="Rewrite credential placeholders in WebSocket text messages"
                isChecked={
                  addForm.websocketCredentialRewrite &&
                  supportsWebsocketCredentialRewrite(addForm.protocol)
                }
                isDisabled={
                  !supportsWebsocketCredentialRewrite(addForm.protocol)
                }
                onChange={(_event, checked) =>
                  setAddForm((f) => ({
                    ...f,
                    websocketCredentialRewrite: checked,
                  }))
                }
                description="REST and WebSocket endpoints only."
              />
              <Checkbox
                id="endpoint-body-rewrite"
                data-testid="endpoint-body-rewrite"
                label="Rewrite credential placeholders in request bodies"
                isChecked={
                  addForm.requestBodyCredentialRewrite &&
                  supportsRequestBodyCredentialRewrite(addForm.protocol)
                }
                isDisabled={
                  !supportsRequestBodyCredentialRewrite(addForm.protocol)
                }
                onChange={(_event, checked) =>
                  setAddForm((f) => ({
                    ...f,
                    requestBodyCredentialRewrite: checked,
                  }))
                }
                description="REST endpoints only."
              />
              <Checkbox
                id="endpoint-uninspected-credentials"
                data-testid="endpoint-uninspected-credentials"
                label="Allow credentials on traffic OpenShell can't inspect"
                isChecked={addForm.allowUninspectedCredentials}
                onChange={(_event, checked) =>
                  setAddForm((f) => ({
                    ...f,
                    allowUninspectedCredentials: checked,
                  }))
                }
                description="Security-sensitive: requests carrying credentials go out without inspection or rewriting."
              />
            </FormGroup>
          </ExpandableSection>
        </Form>
        {error && (
          <Alert
            variant="danger"
            isInline
            title="Couldn't add the endpoint"
            className="pf-v6-u-mt-md"
          >
            {error}
          </Alert>
        )}
      </ModalBody>
      <ModalFooter>
        <Button
          variant="primary"
          onClick={() =>
            onSubmit(addRuleName, { ...addForm, port: Number(port) })
          }
          isDisabled={!host || !isPortValid || isPending}
          isLoading={isPending}
          data-testid="submit-add-endpoint"
        >
          Add endpoint
        </Button>
        <Button variant="link" onClick={handleClose}>
          Cancel
        </Button>
      </ModalFooter>
    </Modal>
  );
};

export default AddEndpointModal;
