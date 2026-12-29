import { fireEvent, render, screen } from '@testing-library/react';

import type { FileList } from '../../types';

type Query = {
  data?: FileList;
  isError: boolean;
  error?: Error;
  refetch: jest.Mock;
};
let mockFiles: (path?: string) => Query;
const mockDownload = jest.fn<Promise<object>, string[]>(() =>
  Promise.resolve({}),
);
jest.mock('../../api/sandboxes', () => ({
  useFiles: (_workspace: string, _name: string, path?: string) =>
    mockFiles(path),
  downloadFile: (...args: string[]) => mockDownload(...args),
}));

import FilesView from '../FilesView';

const found = (data: FileList): Query => ({
  data,
  isError: false,
  refetch: jest.fn(),
});
const home = found({
  path: '/home/agent',
  entries: [
    { name: 'src', kind: 'directory', size: 0, modifiedAtMs: 1 },
    { name: 'a b.txt', kind: 'file', size: 2048, modifiedAtMs: 1 },
    { name: 'sock', kind: 'other', size: 0, modifiedAtMs: 1 },
  ],
});
const show = () => render(<FilesView workspace="w" name="one" />);
const press = (name: string) =>
  fireEvent.click(screen.getByRole('button', { name }));

describe('FilesView', () => {
  beforeEach(() => jest.clearAllMocks());

  it('starts where the sandbox starts, and goes in and out of folders', () => {
    const asked: (string | undefined)[] = [];
    mockFiles = (path) => {
      asked.push(path);
      return path === '/home/agent/src'
        ? found({ path, entries: [] })
        : path === '/home'
          ? found({ path, entries: [] })
          : home;
    };
    show();
    expect(asked).toEqual([undefined]);
    expect(
      screen.getByRole('heading', { name: '/home/agent' }),
    ).toBeInTheDocument();
    press('Open src');
    expect(screen.getByText('This folder is empty.')).toBeInTheDocument();
    press('Up to /home/agent');
    press('Up to /home');
    press('Up to /');
    expect(asked[asked.length - 1]).toBe('/');
  });

  it('downloads a file, and offers nothing for what is not one', () => {
    mockFiles = () => home;
    show();
    press('Download a b.txt');
    expect(mockDownload).toHaveBeenCalledWith(
      'w',
      'one',
      '/home/agent/a b.txt',
    );
    expect(screen.getByText('2 KiB')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /sock/ })).toBeNull();
  });

  it('says why the files are not there', () => {
    mockFiles = () => ({
      isError: true,
      error: new Error('no tools'),
      refetch: jest.fn(),
    });
    show();
    expect(screen.getByRole('alert')).toHaveTextContent('no tools');
  });

  it('says when a folder holds more', () => {
    mockFiles = () => found({ ...home.data!, truncated: true });
    show();
    expect(screen.getByText('Only the first 3 are shown.')).toBeInTheDocument();
  });
});
