import React, { useState } from 'react';
import { fireEvent, render, screen } from '@testing-library/react';

import StepperInput from '../StepperInput';

type Props = Partial<React.ComponentProps<typeof StepperInput>>;

const Harness: React.FC<Props & { initial?: string }> = ({
  initial = '',
  ...props
}) => {
  const [value, setValue] = useState(initial);
  return (
    <StepperInput
      id="gpus"
      data-testid="gpus"
      label="GPUs"
      value={value}
      onChange={setValue}
      {...props}
    />
  );
};

const input = () => screen.getByTestId('gpus');
const more = () => screen.getByRole('button', { name: 'Increase GPUs' });
const fewer = () => screen.getByRole('button', { name: 'Decrease GPUs' });

describe('StepperInput', () => {
  it('starts empty, and counts up from the first value', () => {
    render(<Harness min={1} />);
    expect(input()).toHaveValue('');
    fireEvent.click(more());
    expect(input()).toHaveValue('1');
    fireEvent.click(more());
    expect(input()).toHaveValue('2');
  });

  it('empties an optional field below its smallest value', () => {
    render(<Harness min={1} initial="2" />);
    fireEvent.click(fewer());
    expect(input()).toHaveValue('1');
    fireEvent.click(fewer());
    expect(input()).toHaveValue('');
    expect(fewer()).toBeDisabled();
  });

  it('stops a required field at its smallest value', () => {
    render(<Harness min={1} initial="1" isRequired />);
    expect(fewer()).toBeDisabled();
    expect(input()).toBeRequired();
  });

  it('stops at the largest value', () => {
    render(<Harness min={1} max={3} initial="3" />);
    expect(more()).toBeDisabled();
  });

  it('starts where it is told to', () => {
    render(<Harness min={1} max={65535} start={8080} />);
    fireEvent.click(more());
    expect(input()).toHaveValue('8080');
  });

  it('steps with the arrow keys', () => {
    render(<Harness min={1} initial="4" />);
    fireEvent.keyDown(input(), { key: 'ArrowUp' });
    expect(input()).toHaveValue('5');
    fireEvent.keyDown(input(), { key: 'ArrowDown' });
    fireEvent.keyDown(input(), { key: 'ArrowDown' });
    expect(input()).toHaveValue('3');
  });

  it('keeps text that is not a number for the form to correct', () => {
    render(<Harness min={1} />);
    fireEvent.change(input(), { target: { value: '2.5x' } });
    expect(input()).toHaveValue('2.5x');
    fireEvent.click(more());
    expect(input()).toHaveValue('1');
  });

  it('does nothing while disabled', () => {
    render(<Harness min={1} initial="2" isDisabled />);
    expect(input()).toBeDisabled();
    expect(more()).toBeDisabled();
    expect(fewer()).toBeDisabled();
  });
});
