import { useState } from 'react';
import {
  Alert,
  Button,
  ExpandableSection,
  Form,
  FormSection,
  Grid,
  GridItem,
  Modal,
  ModalBody,
  ModalFooter,
  ModalHeader,
  TextInput,
} from '@patternfly/react-core';

import { useCreateTemplate } from '../api/templates';
import { useAlerts } from '../app/AlertContext';
import { useI18n } from '../i18n';
import { resolveImage } from '../hooks/useCreateSandboxForm';
import Field from './Field';
import FieldHint from './FieldHint';
import MetadataField from './MetadataField';
import QuantityInput from './QuantityInput';
import StepperInput from './StepperInput';
import DriverConfigField from './sandbox/DriverConfigField';
import ResourceFields from './sandbox/ResourceFields';
import {
  MAX_OBJECT_NAME,
  nameError,
  readAnnotations,
  readEnvironment,
  readLabels,
} from '../utils/metadataRules';
import {
  DURATION_UNITS,
  countError,
  resourcesError,
} from '../utils/quantities';
import {
  parseDriverConfig,
  parseDurationMs,
  type KeyValueRow,
} from '../utils/sandboxOptions';
import type { CreateSandboxTemplateRequest } from '../types';

type CreateTemplateModalProps = {
  workspace: string;
  isOpen: boolean;
  onClose: () => void;
};

const CreateTemplateModal: React.FC<CreateTemplateModalProps> = ({
  workspace,
  isOpen,
  onClose,
}) => {
  const createTemplate = useCreateTemplate(workspace);
  const { addSuccess } = useAlerts();
  const { t } = useI18n('fields');
  const [name, setName] = useState('');
  const [image, setImage] = useState('');
  const [envRows, setEnvRows] = useState<KeyValueRow[]>([]);
  const [gpuCount, setGpuCount] = useState('');
  const [cpu, setCpu] = useState('');
  const [memory, setMemory] = useState('');
  const [labelRows, setLabelRows] = useState<KeyValueRow[]>([]);
  // Advanced options: `sandbox template create --annotation`, `--ready-within`,
  // `--max-burst` and `--driver-config-json`.
  const [annotationRows, setAnnotationRows] = useState<KeyValueRow[]>([]);
  const [readyWithin, setReadyWithin] = useState('');
  const [maxBurst, setMaxBurst] = useState('');
  const [driverConfigText, setDriverConfigText] = useState('');
  const [isAdvancedExpanded, setAdvancedExpanded] = useState(false);

  const nameProblem = nameError(name, MAX_OBJECT_NAME);
  const imageProblem = /\s/.test(image.trim())
    ? t('image.hasSpace')
    : undefined;
  const { record: env, error: envError } = readEnvironment(envRows);
  const { record: labels, error: labelsError } = readLabels(labelRows);
  const { record: annotations, error: annotationsError } =
    readAnnotations(annotationRows);
  const resolvedImage = resolveImage(image);
  const readyWithinMs = parseDurationMs(readyWithin);
  const readyWithinInvalid = readyWithinMs === null;
  // A gateway keeps sandboxes ready only for a template that has both halves
  // of the startup service level.
  const isHalfStartup = Boolean(readyWithin) !== Boolean(maxBurst);
  const { value: driverConfig, error: driverConfigError } =
    parseDriverConfig(driverConfigText);
  // The section opens by itself around a field that needs correcting.
  const hasAdvancedError =
    Boolean(annotationsError || driverConfigError) ||
    readyWithinInvalid ||
    Boolean(countError(maxBurst));
  // The image is not required: a template without one stands for the
  // gateway's default image.
  const isValid =
    Boolean(name) &&
    !nameProblem &&
    !imageProblem &&
    !envError &&
    !labelsError &&
    !resourcesError(cpu, memory, gpuCount) &&
    !hasAdvancedError;

  const reset = () => {
    setName('');
    setImage('');
    setEnvRows([]);
    setGpuCount('');
    setCpu('');
    setMemory('');
    setLabelRows([]);
    setAnnotationRows([]);
    setReadyWithin('');
    setMaxBurst('');
    setDriverConfigText('');
    setAdvancedExpanded(false);
  };

  const close = () => {
    reset();
    createTemplate.reset();
    onClose();
  };

  const submit = () => {
    if (!isValid) {
      return;
    }
    const resources =
      gpuCount || cpu || memory
        ? {
            ...(cpu ? { cpu } : {}),
            ...(memory ? { memory } : {}),
            ...(gpuCount ? { gpu: { count: Number(gpuCount) } } : {}),
          }
        : undefined;
    // Either half of the startup service level can be given without the
    // other, and neither is sent when both are left empty.
    const startup =
      readyWithinMs || maxBurst
        ? {
            ...(readyWithinMs ? { readyWithinMs } : {}),
            ...(maxBurst ? { maxBurst: Number(maxBurst) } : {}),
          }
        : undefined;
    const body: CreateSandboxTemplateRequest = {
      name,
      labels: Object.keys(labels).length > 0 ? labels : undefined,
      annotations:
        Object.keys(annotations).length > 0 ? annotations : undefined,
      spec: {
        // Always sent, as the CLI's `sandbox template create` sends it: the
        // gateway refuses a template without a workload, and takes a
        // workload without an image.
        workload: {
          image: resolvedImage || undefined,
          environment: Object.keys(env).length > 0 ? env : undefined,
          resources,
        },
        driverConfig,
        desiredServiceLevel: startup ? { startup } : undefined,
      },
    };
    createTemplate.mutate(body, {
      onSuccess: () => {
        addSuccess(`Template "${name}" created`);
        close();
      },
    });
  };

  return (
    <Modal
      variant="medium"
      isOpen={isOpen}
      onClose={close}
      aria-label="Create template"
    >
      <ModalHeader
        title="Create template"
        description="A reusable workload template pins an image, environment, and resources. Sandboxes are created from it while supplying only policy and providers."
      />
      <ModalBody>
        <Form
          onSubmit={(event) => {
            event.preventDefault();
            submit();
          }}
        >
          <Field
            id="template-name"
            label={t('template.name.label')}
            help={t('template.name.help')}
            hint={t('template.name.hint')}
            hintTestId="template-name-help"
            error={nameProblem}
            isRequired
          >
            <TextInput
              id="template-name"
              data-testid="template-name-input"
              isRequired
              value={name}
              onChange={(_event, value) => setName(value)}
              placeholder={t('template.name.placeholder')}
              validated={nameProblem ? 'error' : 'default'}
            />
          </Field>
          <Field
            id="template-image"
            label={t('image.label')}
            help={t('image.help')}
            hint={
              resolvedImage !== image.trim()
                ? t('image.resolved', { image: resolvedImage })
                : t('template.imageHint')
            }
            hintTestId="template-image-help"
            error={imageProblem}
          >
            <TextInput
              id="template-image"
              data-testid="template-image-input"
              value={image}
              onChange={(_event, value) => setImage(value)}
              placeholder={t('image.placeholder')}
              validated={imageProblem ? 'error' : 'default'}
            />
          </Field>
          <MetadataField
            kind="environment"
            idPrefix="template-env"
            rows={envRows}
            onChange={setEnvRows}
            hint={t('template.environmentHint')}
            error={envError}
          />
          <ResourceFields
            idPrefix="template"
            cpu={cpu}
            onCpuChange={setCpu}
            memory={memory}
            onMemoryChange={setMemory}
            gpuCount={gpuCount}
            onGpuCountChange={setGpuCount}
          />
          <MetadataField
            kind="labels"
            idPrefix="template-label"
            rows={labelRows}
            onChange={setLabelRows}
            hint={t('template.labelsHint')}
            error={labelsError}
          />
          <ExpandableSection
            toggleText="Advanced options"
            isExpanded={isAdvancedExpanded || hasAdvancedError}
            onToggle={(_event, expanded) => setAdvancedExpanded(expanded)}
            data-testid="template-advanced-expand"
          >
            <FormSection>
              <MetadataField
                kind="annotations"
                idPrefix="template-annotation"
                rows={annotationRows}
                onChange={setAnnotationRows}
                help={t('template.annotationsHelp')}
                hint={t('annotations.hint')}
                error={annotationsError}
              />
              <div>
                <Grid hasGutter>
                  <GridItem md={6}>
                    <Field
                      id="template-ready-within"
                      label={t('template.readyWithin.label')}
                      help={t('template.readyWithin.help')}
                      hintTestId="template-ready-within-error"
                      error={
                        readyWithinInvalid
                          ? t('template.readyWithin.invalid')
                          : undefined
                      }
                    >
                      <QuantityInput
                        id="template-ready-within"
                        data-testid="template-ready-within-input"
                        label={t('template.readyWithin.label')}
                        units={DURATION_UNITS}
                        value={readyWithin}
                        onChange={setReadyWithin}
                        isInvalid={readyWithinInvalid}
                      />
                    </Field>
                  </GridItem>
                  <GridItem md={6}>
                    <Field
                      id="template-max-burst"
                      label={t('template.maxBurst.label')}
                      help={t('template.maxBurst.help')}
                      hintTestId="template-max-burst-error"
                      error={countError(maxBurst)}
                    >
                      <StepperInput
                        id="template-max-burst"
                        data-testid="template-max-burst-input"
                        label={t('template.maxBurst.label')}
                        min={1}
                        value={maxBurst}
                        onChange={setMaxBurst}
                        isInvalid={Boolean(countError(maxBurst))}
                      />
                    </Field>
                  </GridItem>
                </Grid>
                <FieldHint
                  variant={isHalfStartup ? 'warning' : 'default'}
                  data-testid="template-startup-help"
                >
                  {!isHalfStartup
                    ? t('template.startup.hint')
                    : readyWithin
                      ? t('template.startup.needsBurst')
                      : t('template.startup.needsTime')}
                </FieldHint>
              </div>
              <DriverConfigField
                idPrefix="template"
                value={driverConfigText}
                onChange={setDriverConfigText}
                error={driverConfigError}
              />
            </FormSection>
          </ExpandableSection>
          {createTemplate.isError && (
            <Alert variant="danger" isInline title="Create failed">
              {(createTemplate.error as Error).message}
            </Alert>
          )}
        </Form>
      </ModalBody>
      <ModalFooter>
        <Button
          variant="primary"
          onClick={submit}
          isDisabled={!isValid || createTemplate.isPending}
          isLoading={createTemplate.isPending}
          data-testid="create-template-submit"
        >
          Create
        </Button>
        <Button variant="link" onClick={close}>
          Cancel
        </Button>
      </ModalFooter>
    </Modal>
  );
};

export default CreateTemplateModal;
