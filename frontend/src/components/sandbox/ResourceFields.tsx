import { Grid, GridItem } from '@patternfly/react-core';

import { useI18n } from '../../i18n';
import {
  CPU_UNITS,
  MEMORY_UNITS,
  countError,
  cpuError,
  memoryError,
} from '../../utils/quantities';
import Field from '../Field';
import QuantityInput from '../QuantityInput';
import StepperInput from '../StepperInput';

type ResourceFieldsProps = {
  idPrefix: string;
  cpu: string;
  onCpuChange: (value: string) => void;
  memory: string;
  onMemoryChange: (value: string) => void;
  gpuCount: string;
  onGpuCountChange: (value: string) => void;
};

// How much of the machine a sandbox gets, for Create sandbox and for Create
// template. Whether the amounts can be sent is resourcesError's to say.
const ResourceFields: React.FC<ResourceFieldsProps> = ({
  idPrefix,
  cpu,
  onCpuChange,
  memory,
  onMemoryChange,
  gpuCount,
  onGpuCountChange,
}) => {
  const { t } = useI18n('fields');
  return (
    <Grid hasGutter>
      <GridItem md={6}>
        <Field
          id={`${idPrefix}-cpu`}
          label={t('cpu.label')}
          help={t('cpu.help')}
          hint={t('cpu.hint')}
          hintTestId={`${idPrefix}-cpu-help`}
          error={cpuError(cpu)}
        >
          <QuantityInput
            id={`${idPrefix}-cpu`}
            data-testid={`${idPrefix}-cpu-input`}
            label={t('cpu.label')}
            units={CPU_UNITS}
            value={cpu}
            onChange={onCpuChange}
            isInvalid={Boolean(cpuError(cpu))}
          />
        </Field>
      </GridItem>
      <GridItem md={6}>
        <Field
          id={`${idPrefix}-memory`}
          label={t('memory.label')}
          help={t('memory.help')}
          hint={t('memory.hint')}
          hintTestId={`${idPrefix}-memory-help`}
          error={memoryError(memory)}
        >
          <QuantityInput
            id={`${idPrefix}-memory`}
            data-testid={`${idPrefix}-memory-input`}
            label={t('memory.label')}
            units={MEMORY_UNITS}
            value={memory}
            onChange={onMemoryChange}
            isInvalid={Boolean(memoryError(memory))}
          />
        </Field>
      </GridItem>
      <GridItem md={6}>
        <Field
          id={`${idPrefix}-gpu`}
          label={t('gpus.label')}
          help={t('gpus.help')}
          hint={t('gpus.hint')}
          hintTestId={`${idPrefix}-gpu-help`}
          error={countError(gpuCount)}
        >
          <StepperInput
            id={`${idPrefix}-gpu`}
            data-testid={`${idPrefix}-gpu-input`}
            label={t('gpus.label')}
            min={1}
            value={gpuCount}
            onChange={onGpuCountChange}
            isInvalid={Boolean(countError(gpuCount))}
          />
        </Field>
      </GridItem>
    </Grid>
  );
};

export default ResourceFields;
