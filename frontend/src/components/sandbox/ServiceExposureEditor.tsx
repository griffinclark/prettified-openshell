import {
  Button,
  Grid,
  GridItem,
  Stack,
  StackItem,
  TextInput,
} from '@patternfly/react-core';

import { useI18n } from '../../i18n';
import type { ServiceExposureRow } from '../../utils/sandboxOptions';
import PortInput from '../PortInput';

type ServiceExposureEditorProps = {
  rows: ServiceExposureRow[];
  onChange: (rows: ServiceExposureRow[]) => void;
  testIdPrefix?: string;
};

// The services to expose with a sandbox as it is created: a port of the
// sandbox and, optionally, a name. A row without a name is the sandbox's
// unnamed service.
const ServiceExposureEditor: React.FC<ServiceExposureEditorProps> = ({
  rows,
  onChange,
  testIdPrefix = 'expose',
}) => {
  const { t } = useI18n('fields');
  const updateRow = (
    index: number,
    field: keyof ServiceExposureRow,
    value: string,
  ) => {
    onChange(rows.map((r, i) => (i === index ? { ...r, [field]: value } : r)));
  };

  // A block of its own, as in KeyValueEditor and for the same reason: a Stack
  // directly inside a form group takes the group's whole height.
  return (
    <div>
      {rows.length > 0 && (
        <Stack hasGutter>
          {rows.map((row, index) => (
            <StackItem key={index}>
              <Grid hasGutter>
                <GridItem span={12} sm={5}>
                  <TextInput
                    id={`${testIdPrefix}-service-${index}`}
                    data-testid={`${testIdPrefix}-service-${index}`}
                    value={row.service}
                    onChange={(_event, value) =>
                      updateRow(index, 'service', value)
                    }
                    placeholder="Name (optional)"
                    aria-label="Service name"
                  />
                </GridItem>
                <GridItem span={8} sm={5}>
                  <PortInput
                    id={`${testIdPrefix}-port-${index}`}
                    data-testid={`${testIdPrefix}-port-${index}`}
                    label={t('service.rowPort')}
                    aria-label={t('service.rowPort')}
                    value={row.port}
                    onChange={(value) => updateRow(index, 'port', value)}
                    placeholder="8080"
                  />
                </GridItem>
                <GridItem span={4} sm={2}>
                  <Button
                    variant="link"
                    onClick={() => onChange(rows.filter((_, i) => i !== index))}
                    data-testid={`${testIdPrefix}-remove-${index}`}
                  >
                    Remove
                  </Button>
                </GridItem>
              </Grid>
            </StackItem>
          ))}
        </Stack>
      )}
      <Button
        variant="link"
        isInline
        onClick={() => onChange([...rows, { service: '', port: '' }])}
        data-testid={`${testIdPrefix}-add`}
      >
        Add service
      </Button>
    </div>
  );
};

export default ServiceExposureEditor;
