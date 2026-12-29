import React, { useState } from 'react';
import { fireEvent, render, screen } from '@testing-library/react';

import KeyValueEditor from '../KeyValueEditor';
import type { KeyValueRow } from '../../utils/sandboxOptions';

const Harness: React.FC<{ initial: KeyValueRow[] }> = ({ initial }) => {
  const [rows, setRows] = useState(initial);
  return (
    <>
      <KeyValueEditor rows={rows} onChange={setRows} itemLabel="Variable" />
      <output>{JSON.stringify(rows.map((r) => [r.key, r.value]))}</output>
    </>
  );
};

const rows = () =>
  JSON.parse(screen.getByRole('status').textContent as string) as string[][];
// Whether the browser was left to paste the text itself.
const paste = (index: number, text: string) =>
  fireEvent.paste(screen.getByTestId(`kv-key-${index}`), {
    clipboardData: { getData: () => text },
  });

describe('KeyValueEditor', () => {
  it('takes pairs pasted as they are typed on a command line', () => {
    render(<Harness initial={[{ key: '', value: '' }]} />);
    expect(paste(0, 'team=ml, kind=agent')).toBe(false);
    expect(rows()).toEqual([
      ['team', 'ml'],
      ['kind', 'agent'],
    ]);
  });

  it('takes the lines of an env file, in place of the row pasted into', () => {
    render(
      <Harness
        initial={[
          { key: 'A', value: '1' },
          { key: '', value: '' },
          { key: 'Z', value: '9' },
        ]}
      />,
    );
    paste(1, '# harness\nexport HARNESS="claude"\n\nARGS=a=b, c\r\n');
    expect(rows()).toEqual([
      ['A', '1'],
      ['HARNESS', 'claude'],
      ['ARGS', 'a=b, c'],
      ['Z', '9'],
    ]);
  });

  it('keeps a comma in the value of a single pair', () => {
    render(<Harness initial={[{ key: '', value: '' }]} />);
    paste(0, 'HOSTS=a,b');
    expect(rows()).toEqual([['HOSTS', 'a,b']]);
  });

  it('leaves any other text to the field', () => {
    render(<Harness initial={[{ key: '', value: '' }]} />);
    expect(paste(0, 'HARNESS')).toBe(true);
    expect(paste(0, 'not a pair\nA=1')).toBe(true);
    expect(rows()).toEqual([['', '']]);
  });

  it('says which row a Remove button removes', () => {
    render(
      <Harness
        initial={[
          { key: 'A', value: '1' },
          { key: '', value: '' },
        ]}
      />,
    );
    expect(screen.getByRole('button', { name: 'Remove A' })).toBeVisible();
    expect(
      screen.getByRole('button', { name: 'Remove Variable 2' }),
    ).toBeVisible();
  });
});
