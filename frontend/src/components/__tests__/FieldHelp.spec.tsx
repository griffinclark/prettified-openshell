import React, { useState } from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { Form, FormGroup, Modal, TextInput } from '@patternfly/react-core';

import FieldHelp from '../FieldHelp';

const TIP = 'The most memory a sandbox can use.';

const button = () => screen.getByRole('button', { name: 'More about Memory' });
const tip = () => screen.queryByText(TIP);
// The tip fades: PatternFly drops it a moment after it closes, and React
// hears of the first timer only once the act around it is over.
const settle = async () => {
  for (let i = 0; i < 3; i++) {
    await act(async () => {
      jest.advanceTimersByTime(500);
    });
  }
};

const renderField = (onSubmit = jest.fn()) =>
  render(
    <Form
      onSubmit={(event) => {
        event.preventDefault();
        onSubmit();
      }}
    >
      <FormGroup
        label="Memory"
        fieldId="memory"
        labelHelp={<FieldHelp label="Memory">{TIP}</FieldHelp>}
      >
        <TextInput id="memory" />
      </FormGroup>
    </Form>,
  );

describe('FieldHelp', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  it('leaves the field its own name', async () => {
    renderField();
    expect(screen.getByRole('textbox', { name: 'Memory' })).toBeInTheDocument();
    expect(tip()).not.toBeInTheDocument();
  });

  it('opens on hover, and stays while the pointer is on the tip', async () => {
    renderField();
    fireEvent.mouseEnter(button());
    await settle();
    expect(tip()).toBeVisible();

    fireEvent.mouseLeave(button());
    fireEvent.mouseEnter(screen.getByRole('tooltip'));
    await settle();
    expect(tip()).toBeVisible();

    fireEvent.mouseLeave(screen.getByRole('tooltip'));
    await settle();
    expect(tip()).not.toBeInTheDocument();
  });

  it('opens on keyboard focus and closes when focus leaves', async () => {
    renderField();
    act(() => button().focus());
    await settle();
    expect(tip()).toBeVisible();
    expect(button()).toHaveAccessibleDescription(TIP);

    act(() => screen.getByRole('textbox').focus());
    await settle();
    expect(tip()).not.toBeInTheDocument();
  });

  it('opens on a tap, does not submit the form, and closes on a tap elsewhere', async () => {
    const onSubmit = jest.fn();
    renderField(onSubmit);
    fireEvent.click(button());
    await settle();
    expect(tip()).toBeVisible();
    expect(onSubmit).not.toHaveBeenCalled();

    fireEvent.pointerDown(screen.getByRole('textbox'));
    await settle();
    expect(tip()).not.toBeInTheDocument();
  });

  it('closes on Escape without closing the dialog it is in', async () => {
    const Dialog = () => {
      const [isOpen, setOpen] = useState(true);
      return (
        <Modal isOpen={isOpen} onClose={() => setOpen(false)} aria-label="Box">
          <FieldHelp label="Memory">{TIP}</FieldHelp>
        </Modal>
      );
    };
    render(<Dialog />);
    act(() => button().focus());
    await settle();
    expect(tip()).toBeVisible();

    fireEvent.keyDown(button(), { key: 'Escape' });
    await settle();
    expect(tip()).not.toBeInTheDocument();
    expect(screen.getByRole('dialog')).toBeInTheDocument();

    // With the tip gone the key is the dialog's again.
    fireEvent.keyDown(button(), { key: 'Escape' });
    await settle();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('is large enough to hit', async () => {
    renderField();
    expect(button()).toHaveStyle({ minWidth: '24px', minHeight: '24px' });
  });
});
