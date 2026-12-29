import React, { useState } from 'react';
import {
  Alert,
  Button,
  Content,
  Form,
  FormGroup,
  FormHelperText,
  HelperText,
  HelperTextItem,
  Modal,
  ModalBody,
  ModalFooter,
  ModalHeader,
  Radio,
  TextInput,
} from '@patternfly/react-core';

import { endpointSummary, hasAllowBase, isValidL7Path } from './utils';
import type { L7RuleKind } from './utils';
import { useI18n } from '../../i18n';
import Field from '../Field';
import FieldHelp from '../FieldHelp';
import SuggestInput from '../SuggestInput';
import type { NetworkEndpoint, NetworkPolicyRule } from '../../types';

type AddL7RuleModalProps = {
  ruleName: string;
  rule: NetworkPolicyRule;
  endpoint: NetworkEndpoint;
  onClose: () => void;
  onSubmit: (kind: L7RuleKind, method: string, path: string) => void;
  isPending: boolean;
  error?: string;
};

// What a rule can name. The field takes any other method too.
const METHODS = [
  'GET',
  'HEAD',
  'OPTIONS',
  'POST',
  'PUT',
  'PATCH',
  'DELETE',
  '*',
  'WEBSOCKET_TEXT',
];

// Appends one allow or deny rule to an endpoint
// (`openshell policy update --add-allow|--add-deny`). The request names the
// endpoint's whole scope, which is shown here so the reviewer sees what the
// rule will apply to.
const AddL7RuleModal: React.FC<AddL7RuleModalProps> = ({
  ruleName,
  rule,
  endpoint,
  onClose,
  onSubmit,
  isPending,
  error,
}) => {
  const { t } = useI18n('fields');
  const [kind, setKind] = useState<L7RuleKind>('allow');
  const [method, setMethod] = useState('GET');
  const [path, setPath] = useState('');

  const canDeny = hasAllowBase(endpoint);
  const pathInvalid = path.trim() !== '' && !isValidL7Path(path);
  const methodInvalid = /\s/.test(method.trim());
  const binaries = (rule.binaries ?? []).map((binary) => binary.path);

  return (
    <Modal
      variant="medium"
      isOpen
      onClose={onClose}
      aria-label="Add request rule"
      data-testid="add-l7-rule-modal"
    >
      <ModalHeader
        title={`Add request rule to ${ruleName}`}
        description="Adds an allow or deny rule for requests to this endpoint, like `openshell policy update --add-allow` and `--add-deny`."
      />
      <ModalBody>
        <Content component="p">
          Applies to <strong>{endpointSummary(endpoint)}</strong>
          {binaries.length > 0
            ? `, for ${binaries.join(', ')}.`
            : '. The rule names no binaries, so nothing can connect yet.'}
        </Content>
        {endpoint.access && (
          <Alert
            variant="info"
            isInline
            title="The access preset becomes explicit rules"
            className="pf-v6-u-mb-md"
          >
            An endpoint has an access preset or explicit rules, not both. An
            allow rule replaces this endpoint&apos;s preset with the allow rules
            it stands for, plus the new one.
          </Alert>
        )}
        <Form>
          <FormGroup
            role="radiogroup"
            label="Rule"
            labelHelp={
              <FieldHelp label="Rule">{t('requestRule.kind.help')}</FieldHelp>
            }
            fieldId="l7-kind"
            isInline
          >
            <Radio
              id="l7-kind-allow"
              name="l7-kind"
              label="Allow"
              isChecked={kind === 'allow'}
              onChange={() => setKind('allow')}
              data-testid="l7-kind-allow"
            />
            <Radio
              id="l7-kind-deny"
              name="l7-kind"
              label="Deny"
              isChecked={kind === 'deny'}
              isDisabled={!canDeny}
              onChange={() => setKind('deny')}
              data-testid="l7-kind-deny"
            />
            {!canDeny && (
              <FormHelperText>
                <HelperText>
                  <HelperTextItem>
                    Deny narrows what&apos;s allowed, and this endpoint allows
                    nothing yet.
                  </HelperTextItem>
                </HelperText>
              </FormHelperText>
            )}
          </FormGroup>
          <Field
            id="l7-method"
            label={t('requestRule.method.label')}
            help={t('requestRule.method.help')}
            hint={t('requestRule.method.hint')}
            error={methodInvalid ? t('requestRule.method.invalid') : undefined}
            isRequired
          >
            <SuggestInput
              id="l7-method"
              data-testid="l7-method-input"
              label={t('requestRule.method.label')}
              options={METHODS.map((value) => ({
                value,
                description: t(`requestRule.method.choices.${value}`),
              }))}
              value={method}
              onChange={setMethod}
              isInvalid={methodInvalid}
              isRequired
            />
          </Field>
          <Field
            id="l7-path"
            label={t('requestRule.path.label')}
            help={t('requestRule.path.help')}
            hint={t('requestRule.path.hint')}
            error={pathInvalid ? t('requestRule.path.hint') : undefined}
            isRequired
          >
            <TextInput
              id="l7-path"
              data-testid="l7-path-input"
              isRequired
              value={path}
              validated={pathInvalid ? 'error' : 'default'}
              onChange={(_event, value) => setPath(value)}
              placeholder="/v1/messages/**"
            />
          </Field>
        </Form>
        {error && (
          <Alert
            variant="danger"
            isInline
            title="Couldn't add the rule"
            className="pf-v6-u-mt-md"
          >
            {error}
          </Alert>
        )}
      </ModalBody>
      <ModalFooter>
        <Button
          variant="primary"
          onClick={() => onSubmit(kind, method, path)}
          isDisabled={
            isPending ||
            !method.trim() ||
            methodInvalid ||
            !path.trim() ||
            pathInvalid
          }
          isLoading={isPending}
          data-testid="submit-add-l7-rule"
        >
          Add rule
        </Button>
        <Button variant="link" onClick={onClose}>
          Cancel
        </Button>
      </ModalFooter>
    </Modal>
  );
};

export default AddL7RuleModal;
