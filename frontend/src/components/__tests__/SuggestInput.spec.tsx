import React, { useState } from 'react';
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import { Modal } from '@patternfly/react-core';

import SuggestInput from '../SuggestInput';

const OPTIONS = [
  { value: 'GET', description: 'Reads something' },
  { value: 'POST', description: 'Sends something' },
  { value: 'WEBSOCKET_TEXT' },
];

const Harness: React.FC<{ initial?: string }> = ({ initial = '' }) => {
  const [value, setValue] = useState(initial);
  return (
    <SuggestInput
      id="method"
      data-testid="method"
      label="Method"
      value={value}
      onChange={setValue}
      options={OPTIONS}
    />
  );
};

const input = () => screen.getByRole('combobox', { name: 'Method' });
const options = () =>
  screen.queryAllByRole('option').map((option) => option.textContent);
const toggle = () =>
  screen.getByRole('button', { name: 'Show choices for Method' });

describe('SuggestInput', () => {
  it('lists every choice, whatever the field holds', async () => {
    render(<Harness initial="GET" />);
    await act(async () => {
      fireEvent.click(toggle());
    });
    expect(options()).toEqual([
      'GETReads something',
      'POSTSends something',
      'WEBSOCKET_TEXT',
    ]);
  });

  it('fills the field with the choice', async () => {
    render(<Harness />);
    await act(async () => {
      fireEvent.click(toggle());
    });
    await act(async () => {
      fireEvent.click(screen.getByText('POST'));
    });
    expect(input()).toHaveValue('POST');
    await waitFor(() => expect(options()).toEqual([]));
  });

  it('narrows the list to what is typed, and takes text that is not on it', async () => {
    render(<Harness />);
    await act(async () => {
      fireEvent.change(input(), { target: { value: 'po' } });
    });
    expect(options()).toEqual(['POSTSends something']);
    await act(async () => {
      fireEvent.change(input(), { target: { value: 'PURGE' } });
    });
    await waitFor(() => expect(options()).toEqual([]));
    expect(input()).toHaveValue('PURGE');
  });

  it('is chosen from with the keyboard', async () => {
    render(<Harness />);
    await act(async () => {
      fireEvent.keyDown(input(), { key: 'ArrowDown' });
    });
    await act(async () => {
      fireEvent.keyDown(input(), { key: 'ArrowDown' });
    });
    await act(async () => {
      fireEvent.keyDown(input(), { key: 'Enter' });
    });
    expect(input()).toHaveValue('POST');
  });

  it('closes its list on Escape without closing the dialog it is in', async () => {
    const onClose = jest.fn();
    render(
      <Modal isOpen onClose={onClose} aria-label="Box">
        <Harness />
      </Modal>,
    );
    await act(async () => {
      fireEvent.click(toggle());
    });
    expect(options()).toHaveLength(3);
    await act(async () => {
      fireEvent.keyDown(input(), { key: 'Escape' });
    });
    await waitFor(() => expect(options()).toEqual([]));
    expect(onClose).not.toHaveBeenCalled();
  });
});
