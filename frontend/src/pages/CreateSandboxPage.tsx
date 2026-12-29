import { useEffect, useRef, useState } from 'react';
import {
  ActionList,
  ActionListGroup,
  ActionListItem,
  Alert,
  AlertVariant,
  Button,
  Content,
  DescriptionList,
  DescriptionListDescription,
  DescriptionListGroup,
  DescriptionListTerm,
  Drawer,
  DrawerActions,
  DrawerCloseButton,
  DrawerContent,
  DrawerContentBody,
  DrawerHead,
  DrawerPanelBody,
  DrawerPanelContent,
  ExpandableSection,
  Flex,
  FlexItem,
  Form,
  FormSection,
  FormSelect,
  FormSelectOption,
  PageSection,
  TextInput,
  Title,
  Wizard,
  WizardFooterWrapper,
  WizardStep,
  useWizardContext,
} from '@patternfly/react-core';
import { CodeIcon } from '@patternfly/react-icons';

import { useDefaultSandboxImage } from '../api/auth';
import { useProviderProfiles, useProviders } from '../api/providers';
import {
  PROPOSAL_APPROVAL_MODE_KEY,
  useCreateSandboxWithApprovalMode,
  type CreatedSandbox,
} from '../api/sandboxSettings';
import { useAlerts } from '../app/AlertContext';
import Field from '../components/Field';
import MetadataField from '../components/MetadataField';
import PolicyDocumentInput from '../components/policy/PolicyDocumentInput';
import {
  AccessField,
  FilesField,
  PolicyExtras,
  PolicyFileBroken,
  ProvidersField,
} from '../components/policy/SandboxPolicyFields';
import {
  describeEndpoint,
  isAuditEndpoint,
} from '../components/policy/policyBuilder';
import ApprovalModeFailureAlert from '../components/sandbox/ApprovalModeFailureAlert';
import DriverConfigField from '../components/sandbox/DriverConfigField';
import ResourceFields from '../components/sandbox/ResourceFields';
import SandboxLaunchFields from '../components/sandbox/SandboxLaunchFields';
import SandboxNameField from '../components/sandbox/SandboxNameField';
import StartFromField from '../components/sandbox/StartFromField';
import {
  useCreateSandboxForm,
  type CreateSandboxForm,
} from '../hooks/useCreateSandboxForm';
import { useI18n } from '../i18n';
import { profileForProvider } from '../utils/providerProfiles';

type CreateSandboxPageProps = {
  workspace: string;
  // Where to go once the sandbox exists, and when the page is left without
  // creating one.
  onCreated: (name: string) => void;
  onCancel: () => void;
};

// The levels the sandbox supervisor logs at. Empty leaves the choice to the
// gateway.
const LOG_LEVELS = ['trace', 'debug', 'info', 'warn', 'error'];

// The footer of every step before the review. Everything after the first
// step has a default, so "Review and create" is the quick path from any of
// them, and Next walks through the rest.
const StepFooter: React.FC<{ isFirst?: boolean }> = ({ isFirst }) => {
  const { goToNextStep, goToPrevStep, goToStepById, close } =
    useWizardContext();
  return (
    <WizardFooterWrapper>
      <ActionList>
        <ActionListGroup>
          {!isFirst && (
            <ActionListItem>
              <Button variant="secondary" onClick={goToPrevStep}>
                Back
              </Button>
            </ActionListItem>
          )}
          <ActionListItem>
            <Button
              variant="primary"
              onClick={goToNextStep}
              data-testid="create-sandbox-next"
            >
              Next
            </Button>
          </ActionListItem>
          <ActionListItem>
            <Button
              variant="secondary"
              onClick={() => goToStepById('review')}
              data-testid="create-sandbox-review"
            >
              Review and create
            </Button>
          </ActionListItem>
        </ActionListGroup>
        <ActionListGroup>
          <ActionListItem>
            <Button variant="link" onClick={close}>
              Cancel
            </Button>
          </ActionListItem>
        </ActionListGroup>
      </ActionList>
    </WizardFooterWrapper>
  );
};

// On the review, a step that holds a field to correct, with a way back to it.
const StepErrorAlert: React.FC<{ stepId: string; title: string }> = ({
  stepId,
  title,
}) => {
  const { goToStepById } = useWizardContext();
  return (
    <Alert
      variant="danger"
      isInline
      className="pf-v6-u-mt-md"
      title={title}
      data-testid={`review-${stepId}-error`}
      actionLinks={
        <Button
          variant="link"
          isInline
          onClick={() => goToStepById(stepId)}
          data-testid={`review-go-to-${stepId}`}
        >
          Go to the step
        </Button>
      }
    />
  );
};

// The policy file beside the form: the one copy of the policy, which the
// form's fields read and write. Edits here show in the form at once. The
// editor loads a file from disk itself (its upload button).
const PolicyFilePanel: React.FC<{
  form: CreateSandboxForm;
  onClose: () => void;
}> = ({ form, onClose }) => {
  const reasons = form.policyError?.split('\n') ?? [];

  return (
    <DrawerPanelContent
      isResizable
      defaultSize="45%"
      minSize="360px"
      data-testid="sandbox-policy-panel"
    >
      <DrawerHead>
        <Title headingLevel="h2" size="lg">
          Policy file
        </Title>
        <Content component="small">
          Edits here and in the form stay in sync.
        </Content>
        <DrawerActions>
          <DrawerCloseButton onClick={onClose} />
        </DrawerActions>
      </DrawerHead>
      <DrawerPanelBody>
        <PolicyDocumentInput
          text={form.policyText}
          onChange={form.setPolicyText}
          reading={form.policyReading}
          height="calc(100vh - 26rem)"
          data-testid="sandbox-policy-input"
        />
        {reasons.length > 0 && (
          <Alert
            variant="danger"
            isInline
            className="pf-v6-u-mt-sm"
            title="This isn't a valid policy yet"
            data-testid="sandbox-policy-error"
          >
            {reasons.map((reason) => (
              <div key={reason}>{reason}</div>
            ))}
          </Alert>
        )}
        <Button
          variant="link"
          isInline
          className="pf-v6-u-mt-sm"
          onClick={form.resetPolicy}
          data-testid="sandbox-policy-reset"
        >
          Reset to the default policy
        </Button>
      </DrawerPanelBody>
    </DrawerPanelContent>
  );
};

// What the sandbox will be, in words.
const ReviewSummary: React.FC<{
  workspace: string;
  form: CreateSandboxForm;
}> = ({ workspace, form }) => {
  const { t } = useI18n('sandboxes');
  const profiles = useProviderProfiles(workspace);
  const providers = useProviders(workspace);
  const providerHosts = form.selectedProviders.flatMap((name) => {
    const provider = (providers.data ?? []).find(
      (candidate) => candidate.metadata.name === name,
    );
    return provider
      ? (profileForProvider(profiles.data ?? [], provider)?.endpoints ?? [])
      : [];
  });
  const rules = Object.values(form.rules);
  const endpoints = rules.flatMap((rule) => rule.endpoints ?? []);
  const auditCount = endpoints.filter(isAuditEndpoint).length;
  const resources = [
    form.cpu && `CPU ${form.cpu}`,
    form.memory && `memory ${form.memory}`,
    form.gpuCount && `${form.gpuCount} GPU`,
  ].filter(Boolean);

  return (
    <DescriptionList isHorizontal isCompact data-testid="sandbox-review">
      <DescriptionListGroup>
        <DescriptionListTerm>Name</DescriptionListTerm>
        <DescriptionListDescription>
          {form.name || 'Generated'}
        </DescriptionListDescription>
      </DescriptionListGroup>
      <DescriptionListGroup>
        <DescriptionListTerm>
          {t('create.review.startsFrom')}
        </DescriptionListTerm>
        <DescriptionListDescription data-testid="review-starts-from">
          {form.startFrom.kind === 'template'
            ? t('create.review.template', { name: form.startFrom.name })
            : form.sentImage || t('create.review.defaultImage')}
        </DescriptionListDescription>
      </DescriptionListGroup>
      <DescriptionListGroup>
        <DescriptionListTerm>Providers</DescriptionListTerm>
        <DescriptionListDescription>
          {form.selectedProviders.length > 0
            ? form.selectedProviders.join(', ')
            : 'None'}
        </DescriptionListDescription>
      </DescriptionListGroup>
      <DescriptionListGroup>
        <DescriptionListTerm>Network</DescriptionListTerm>
        <DescriptionListDescription data-testid="review-network">
          {rules.length === 0 && providerHosts.length === 0 ? (
            <>No endpoints. Blocked connections show up under Proposals.</>
          ) : (
            <>
              {providerHosts.length > 0 && (
                <div>{`From providers: ${providerHosts.join(', ')}`}</div>
              )}
              {rules.flatMap((rule) =>
                (rule.endpoints ?? []).map((endpoint, index) => (
                  <div key={`${rule.name}-${index}`}>
                    {describeEndpoint(endpoint)}
                  </div>
                )),
              )}
              <div>
                {auditCount > 0
                  ? `Everything else is blocked and shows up under Proposals, except on the ${auditCount === 1 ? 'endpoint' : `${auditCount} endpoints`} in audit mode, where it is logged and allowed.`
                  : 'Everything else is blocked and shows up under Proposals.'}
              </div>
            </>
          )}
        </DescriptionListDescription>
      </DescriptionListGroup>
      <DescriptionListGroup>
        <DescriptionListTerm>Files</DescriptionListTerm>
        <DescriptionListDescription data-testid="review-files">
          <div>
            {`Read-write: ${
              [
                ...form.readWrite,
                ...(form.policy.filesystem?.includeWorkdir
                  ? ['the working directory']
                  : []),
              ].join(', ') || 'none'
            }`}
          </div>
          <div>{`Read-only: ${form.readOnly.join(', ') || 'none'}`}</div>
        </DescriptionListDescription>
      </DescriptionListGroup>
      {form.extras.length > 0 && (
        <DescriptionListGroup>
          <DescriptionListTerm>Also in the policy</DescriptionListTerm>
          <DescriptionListDescription data-testid="review-extras">
            {form.extras.join('; ')}
          </DescriptionListDescription>
        </DescriptionListGroup>
      )}
      {form.launch.command.length > 0 && (
        <DescriptionListGroup>
          <DescriptionListTerm>Command</DescriptionListTerm>
          <DescriptionListDescription>
            {form.launch.command.join(' ')}
          </DescriptionListDescription>
        </DescriptionListGroup>
      )}
      <DescriptionListGroup>
        <DescriptionListTerm>Resources</DescriptionListTerm>
        <DescriptionListDescription>
          {form.isFromTemplate
            ? 'Set by the template'
            : resources.length > 0
              ? resources.join(', ')
              : 'Compute driver defaults'}
        </DescriptionListDescription>
      </DescriptionListGroup>
    </DescriptionList>
  );
};

const CreateSandboxPage: React.FC<CreateSandboxPageProps> = ({
  workspace,
  onCreated,
  onCancel,
}) => {
  const { t } = useI18n('sandboxes');
  const { t: tFields } = useI18n('fields');
  const defaultImage = useDefaultSandboxImage();
  const form = useCreateSandboxForm({
    defaultImage: defaultImage?.image,
  });
  const { addSuccess, addAlert } = useAlerts();
  // Whether the page is still open when the create finishes. The sidebar
  // stays usable while it is in flight, so it may not be.
  const isOpen = useRef(true);
  useEffect(() => {
    isOpen.current = true;
    return () => {
      isOpen.current = false;
    };
  }, []);
  // The approval mode is written by the mutation itself, so it is written
  // whether or not the page is still open. What follows is said here while
  // the page is open, and by a toast once it has been left.
  const create = useCreateSandboxWithApprovalMode(workspace, {
    onCreated: ({ sandbox, approvalModeFailure }) => {
      if (isOpen.current) return;
      const name = sandbox.metadata.name;
      if (approvalModeFailure) {
        addAlert(
          t('create.away.approvalModeFailed', {
            name,
            key: PROPOSAL_APPROVAL_MODE_KEY,
            mode: approvalModeFailure.mode,
          }),
          AlertVariant.warning,
        );
      } else {
        addSuccess(t('create.away.created', { name }));
      }
    },
  });
  const [isFileOpen, setFileOpen] = useState(false);
  const showFile = () => setFileOpen(true);

  const submit = () => {
    const approvalMode = form.launch.approvalMode;
    // Runs only while the page is open; the mutation's own onCreated covers
    // a page that has been left. When the approval mode could not be set the
    // page says so (create.data) instead of moving on.
    const afterCreate = {
      onSuccess: ({ sandbox, approvalModeFailure }: CreatedSandbox) => {
        if (approvalModeFailure) return;
        addSuccess('Sandbox created');
        onCreated(sandbox.metadata.name);
      },
    };
    // A template holds the whole workload, so a sandbox made from one is a
    // request of its own: the gateway takes a template or an image, not both.
    if (form.isFromTemplate) {
      const body = form.buildTemplatePayload();
      if (body) {
        create.mutate({ from: 'template', body, approvalMode }, afterCreate);
      }
      return;
    }
    const body = form.buildPayload();
    if (body) create.mutate({ from: 'image', body, approvalMode }, afterCreate);
  };

  // While the create is in flight the wizard cannot be cancelled or stepped
  // back: there is nothing to cancel, and the answer is on its way.
  const isBusy = create.isPending;
  const cancel = isBusy ? () => undefined : onCancel;
  const approvalModeFailure = create.data?.approvalModeFailure;

  const header = (
    <PageSection>
      <Flex
        justifyContent={{ default: 'justifyContentSpaceBetween' }}
        alignItems={{ default: 'alignItemsFlexStart' }}
        flexWrap={{ default: 'nowrap' }}
      >
        <FlexItem>
          <Title headingLevel="h1">New agent</Title>
          <Content component="p">
            A sandbox for an agent, in {workspace}. It runs until you delete it.
          </Content>
        </FlexItem>
        <FlexItem>
          <Button
            variant={isFileOpen ? 'primary' : 'secondary'}
            icon={<CodeIcon />}
            onClick={() => setFileOpen((open) => !open)}
            aria-pressed={isFileOpen}
            data-testid="sandbox-policy-toggle"
          >
            Policy file
          </Button>
        </FlexItem>
      </Flex>
    </PageSection>
  );

  if (approvalModeFailure) {
    return (
      <>
        {header}
        <PageSection>
          <ApprovalModeFailureAlert failure={approvalModeFailure} />
          <Button
            className="pf-v6-u-mt-md"
            onClick={() => onCreated(approvalModeFailure.sandboxName)}
            data-testid="create-sandbox-done"
          >
            Go to the sandbox
          </Button>
        </PageSection>
      </>
    );
  }

  const policyNotice = form.canEditPolicy ? (
    <PolicyExtras extras={form.extras} onShowFile={showFile} />
  ) : (
    <PolicyFileBroken onShowFile={showFile} />
  );

  return (
    <>
      {header}
      <PageSection
        type="wizard"
        isFilled
        aria-label="Create sandbox steps"
        padding={{ default: 'noPadding' }}
      >
        <Drawer isExpanded={isFileOpen} isInline position="end">
          <DrawerContent
            // Only while open: a closed inline panel keeps its width beside
            // the form, which then scrolls sideways when a field takes focus.
            panelContent={
              isFileOpen ? (
                <PolicyFilePanel
                  form={form}
                  onClose={() => setFileOpen(false)}
                />
              ) : null
            }
          >
            <DrawerContentBody>
              <Wizard
                onClose={cancel}
                onSave={submit}
                isVisitRequired={false}
                // PatternFly's minimum fits five steps, and the wizard is as
                // tall as the step shown, so on a short step (Network access
                // with no endpoint) the step list scrolled and Review dropped
                // out of sight. This fits all six.
                style={
                  {
                    '--pf-v6-c-wizard__outer-wrap--MinHeight': '24rem',
                  } as React.CSSProperties
                }
              >
                <WizardStep
                  name="Basics"
                  id="basics"
                  status={form.nameError ? 'error' : 'default'}
                  footer={<StepFooter isFirst />}
                >
                  <Form onSubmit={(event) => event.preventDefault()}>
                    <SandboxNameField
                      idPrefix="sandbox"
                      value={form.name}
                      onChange={form.setName}
                    />
                    <StartFromField workspace={workspace} form={form} />
                    <ProvidersField workspace={workspace} form={form} />
                  </Form>
                </WizardStep>

                <WizardStep
                  name="Network access"
                  id="network"
                  footer={<StepFooter />}
                >
                  <Form onSubmit={(event) => event.preventDefault()}>
                    <Content component="p" data-testid="sandbox-network-intro">
                      Optional. The sandbox can reach only the endpoints below.
                      Anything else is blocked and shows up under Proposals for
                      you to approve.
                    </Content>
                    {policyNotice}
                    <AccessField workspace={workspace} form={form} />
                  </Form>
                </WizardStep>

                <WizardStep
                  name="Files"
                  id="files"
                  status={form.hasFilesError ? 'error' : 'default'}
                  footer={<StepFooter />}
                >
                  <Form onSubmit={(event) => event.preventDefault()}>
                    <Content component="p">
                      Optional. The defaults let the sandbox write /sandbox and
                      /tmp and read system paths.
                    </Content>
                    {policyNotice}
                    <FilesField form={form} />
                  </Form>
                </WizardStep>

                <WizardStep
                  name="Run"
                  id="run"
                  status={form.hasRunError ? 'error' : 'default'}
                  footer={<StepFooter />}
                >
                  <Form onSubmit={(event) => event.preventDefault()}>
                    <SandboxLaunchFields
                      workspace={workspace}
                      options={form.launch}
                      idPrefix="sandbox"
                    />
                    {form.isFromTemplate ? (
                      <Content
                        component="p"
                        data-testid="sandbox-env-from-template"
                      >
                        Environment variables are set by the template.
                      </Content>
                    ) : (
                      <MetadataField
                        kind="environment"
                        idPrefix="sandbox-env"
                        rows={form.envRows}
                        onChange={form.setEnvRows}
                        hint={tFields('sandbox.environmentHint')}
                        error={form.envError}
                      />
                    )}
                  </Form>
                </WizardStep>

                <WizardStep
                  name="Resources"
                  id="resources"
                  status={form.hasResourcesError ? 'error' : 'default'}
                  footer={<StepFooter />}
                >
                  <Form onSubmit={(event) => event.preventDefault()}>
                    {form.isFromTemplate ? (
                      <Content
                        component="p"
                        data-testid="sandbox-resources-from-template"
                      >
                        Resources and platform options are set by the template.
                        You can still add labels and annotations.
                      </Content>
                    ) : (
                      <ResourceFields
                        idPrefix="sandbox"
                        cpu={form.cpu}
                        onCpuChange={form.setCpu}
                        memory={form.memory}
                        onMemoryChange={form.setMemory}
                        gpuCount={form.gpuCount}
                        onGpuCountChange={form.setGpuCount}
                      />
                    )}
                    <ExpandableSection
                      toggleText={
                        form.isFromTemplate
                          ? 'Labels and annotations'
                          : 'Labels, annotations and platform options'
                      }
                      isExpanded={
                        form.isAdvancedExpanded || form.hasAdvancedError
                      }
                      onToggle={(_event, expanded) =>
                        form.setAdvancedExpanded(expanded)
                      }
                      data-testid="sandbox-advanced"
                    >
                      <FormSection>
                        <MetadataField
                          kind="labels"
                          idPrefix="sandbox-label"
                          rows={form.labelRows}
                          onChange={form.setLabelRows}
                          hint={tFields('sandbox.labelsHint')}
                          error={form.labelsError}
                        />
                        <MetadataField
                          kind="annotations"
                          idPrefix="sandbox-annotation"
                          rows={form.annotationRows}
                          onChange={form.setAnnotationRows}
                          hint={tFields('annotations.hint')}
                          error={form.annotationsError}
                        />
                        {!form.isFromTemplate && (
                          <>
                            <Field
                              id="sandbox-log-level"
                              label={tFields('logLevel.label')}
                              help={tFields('logLevel.help')}
                            >
                              <FormSelect
                                id="sandbox-log-level"
                                data-testid="sandbox-log-level-select"
                                value={form.logLevel}
                                onChange={(_event, value) =>
                                  form.setLogLevel(value)
                                }
                              >
                                <FormSelectOption
                                  value=""
                                  label={tFields('logLevel.default')}
                                />
                                {LOG_LEVELS.map((level) => (
                                  <FormSelectOption
                                    key={level}
                                    value={level}
                                    label={level}
                                  />
                                ))}
                              </FormSelect>
                            </Field>
                            <Field
                              id="sandbox-runtime-class"
                              label={tFields('runtimeClass.label')}
                              help={tFields('runtimeClass.help')}
                              hint={tFields('runtimeClass.hint')}
                            >
                              <TextInput
                                id="sandbox-runtime-class"
                                data-testid="sandbox-runtime-class-input"
                                value={form.runtimeClassName}
                                onChange={(_event, value) =>
                                  form.setRuntimeClassName(value)
                                }
                                placeholder={tFields(
                                  'runtimeClass.placeholder',
                                )}
                              />
                            </Field>
                            <DriverConfigField
                              idPrefix="sandbox"
                              value={form.driverConfigText}
                              onChange={form.setDriverConfigText}
                              error={form.driverConfigError}
                            />
                          </>
                        )}
                      </FormSection>
                    </ExpandableSection>
                  </Form>
                </WizardStep>

                <WizardStep
                  name="Review"
                  id="review"
                  footer={{
                    nextButtonText: 'Create',
                    isNextDisabled: !form.isValid || isBusy,
                    isBackDisabled: isBusy,
                    isCancelHidden: isBusy,
                    nextButtonProps: {
                      isLoading: isBusy,
                      // @ts-expect-error data attributes pass through to the button
                      'data-testid': 'create-sandbox-submit',
                    },
                  }}
                >
                  <ReviewSummary workspace={workspace} form={form} />
                  {!form.canEditPolicy && (
                    <Alert
                      variant="danger"
                      isInline
                      className="pf-v6-u-mt-md"
                      title="The policy file has an error"
                      actionLinks={
                        <Button variant="link" isInline onClick={showFile}>
                          Show the file
                        </Button>
                      }
                    />
                  )}
                  {form.nameError && (
                    <StepErrorAlert
                      stepId="basics"
                      title="Fix a field on the Basics step"
                    />
                  )}
                  {form.imageError && (
                    <Alert
                      variant="danger"
                      isInline
                      className="pf-v6-u-mt-md"
                      title={`Basics: ${form.imageError}`}
                      data-testid="review-image-error"
                    />
                  )}
                  {form.hasFilesError && (
                    <StepErrorAlert
                      stepId="files"
                      title="Fix a path on the Files step: every path must start with /"
                    />
                  )}
                  {form.hasRunError && (
                    <StepErrorAlert
                      stepId="run"
                      title="Fix a field on the Run step"
                    />
                  )}
                  {form.hasResourcesError && (
                    <StepErrorAlert
                      stepId="resources"
                      title="Fix a field on the Resources step"
                    />
                  )}
                  {create.isError && (
                    <Alert
                      variant="danger"
                      isInline
                      className="pf-v6-u-mt-md"
                      title="Couldn't create the sandbox"
                      data-testid="create-sandbox-error"
                    >
                      {(create.error as Error).message}
                    </Alert>
                  )}
                </WizardStep>
              </Wizard>
            </DrawerContentBody>
          </DrawerContent>
        </Drawer>
      </PageSection>
    </>
  );
};

export default CreateSandboxPage;
