import React, { useState } from 'react';
import { fireEvent, render, screen, within } from '@testing-library/react';

import QuantityInput from '../QuantityInput';
import { CPU_UNITS, MEMORY_UNITS, type Unit } from '../../utils/quantities';

const Harness: React.FC<{ units?: Unit[]; initial?: string }> = ({
  units = MEMORY_UNITS,
  initial = '',
}) => {
  const [value, setValue] = useState(initial);
  return (
    <>
      <QuantityInput
        id="memory"
        data-testid="memory"
        label="Memory"
        units={units}
        value={value}
        onChange={setValue}
      />
      <output>{value}</output>
      <button onClick={() => setValue('')}>Reset</button>
    </>
  );
};

const amount = () => screen.getByTestId('memory');
const unit = () => screen.getByTestId('memory-unit');
const value = () => screen.getByRole('status').textContent;
const type = (text: string) =>
  fireEvent.change(amount(), { target: { value: text } });

describe('QuantityInput', () => {
  it('sends a typed number in the unit it shows', () => {
    render(<Harness />);
    expect(unit()).toHaveDisplayValue('GiB');
    type('4');
    expect(value()).toBe('4Gi');
    expect(amount()).toHaveValue('4');
  });

  it('changes the unit of the number that is there', () => {
    render(<Harness initial="512Gi" />);
    fireEvent.change(unit(), { target: { value: 'Mi' } });
    expect(value()).toBe('512Mi');
    expect(amount()).toHaveValue('512');
  });

  it('keeps a unit chosen before the number', () => {
    render(<Harness />);
    fireEvent.change(unit(), { target: { value: 'Mi' } });
    expect(value()).toBe('');
    type('512');
    expect(value()).toBe('512Mi');
  });

  it('takes a unit typed or pasted with the number, and tidies up after', () => {
    render(<Harness />);
    type('512');
    type('512M');
    expect(value()).toBe('512M');
    expect(unit()).toHaveDisplayValue('MB');
    type('512Mi');
    expect(value()).toBe('512Mi');
    expect(unit()).toHaveDisplayValue('MiB');
    // What was typed stays as typed until the field is left.
    expect(amount()).toHaveValue('512Mi');
    fireEvent.blur(amount());
    expect(amount()).toHaveValue('512');
    expect(unit()).toHaveDisplayValue('MiB');
    expect(value()).toBe('512Mi');
  });

  it('goes back to the unit it had when a typed one is deleted', () => {
    render(<Harness />);
    type('5M');
    type('5');
    expect(value()).toBe('5Gi');
  });

  it('lists a rare unit only while it is the one in use', () => {
    render(<Harness />);
    const names = () =>
      within(unit())
        .getAllByRole('option')
        .map((option) => option.textContent);
    expect(names()).toEqual(['MiB', 'GiB', 'TiB', 'MB', 'GB', 'TB']);
    type('64Ki');
    expect(names()).toContain('KiB');
    expect(unit()).toHaveDisplayValue('KiB');
  });

  it('keeps text it cannot read, to be corrected', () => {
    render(<Harness />);
    type('lots');
    fireEvent.blur(amount());
    expect(amount()).toHaveValue('lots');
    expect(value()).toBe('lots');
    expect(unit()).toHaveDisplayValue('GiB');
  });

  it('steps by an amount that suits the unit', () => {
    render(<Harness units={CPU_UNITS} />);
    const more = screen.getByRole('button', { name: 'Increase Memory' });
    const less = screen.getByRole('button', { name: 'Decrease Memory' });
    expect(less).toBeDisabled();
    fireEvent.click(more);
    expect(value()).toBe('1');
    fireEvent.click(less);
    expect(value()).toBe('0.5');
    fireEvent.click(less);
    expect(value()).toBe('');
    fireEvent.change(unit(), { target: { value: 'm' } });
    fireEvent.keyDown(amount(), { key: 'ArrowUp' });
    expect(value()).toBe('250m');
  });

  it('follows a value set from outside', () => {
    render(<Harness />);
    type('4Gi');
    fireEvent.click(screen.getByText('Reset'));
    expect(amount()).toHaveValue('');
  });
});
