import { MAX_PORT, portError } from '../utils/quantities';
import StepperInput from './StepperInput';

type PortInputProps = {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  // What the first press of + gives an empty field.
  start?: number;
  isRequired?: boolean;
  isInvalid?: boolean;
  placeholder?: string;
  'aria-label'?: string;
  'data-testid'?: string;
};

// A TCP port. See portError for what is wrong with one.
const PortInput: React.FC<PortInputProps> = ({
  start = 8080,
  isInvalid,
  ...field
}) => (
  <StepperInput
    {...field}
    min={1}
    max={MAX_PORT}
    start={start}
    isInvalid={isInvalid ?? Boolean(portError(field.value))}
  />
);

export default PortInput;
