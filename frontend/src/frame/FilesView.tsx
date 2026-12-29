import { useState } from 'react';

import { downloadFile, useFiles } from '../api/sandboxes';
import { useI18n } from '../i18n';
import { formatBytes } from '../utils/fileTransfer';
import { Icon } from './icons';

const join = (folder: string, name: string) =>
  `${folder === '/' ? '' : folder}/${name}`;
const parentOf = (folder: string) =>
  folder.slice(0, folder.lastIndexOf('/')) || '/';

// The files of an agent, one folder at a time, starting where it works.
const FilesView: React.FC<{ workspace: string; name: string }> = ({
  workspace,
  name,
}) => {
  const { t } = useI18n('agents');
  const [path, setPath] = useState<string>();
  const [failure, setFailure] = useState<string>();
  const files = useFiles(workspace, name, path);
  const { data } = files;
  const folder = data?.path ?? path;

  const download = (file: string) => {
    setFailure(undefined);
    downloadFile(workspace, name, join(folder ?? '/', file)).catch(
      (error: Error) =>
        setFailure(
          t('files.downloadFailed', { name: file, message: error.message }),
        ),
    );
  };

  return (
    <>
      {folder && <h2 className="os-path">{folder}</h2>}
      {failure && (
        <p className="os-note os-bad" role="alert">
          {failure}
        </p>
      )}
      {files.isError && !data && (
        <p className="os-note os-bad" role="alert">
          {t('files.failed', { message: (files.error as Error).message })}
        </p>
      )}
      {!files.isError && !data && (
        <p className="os-mute os-pad" role="status">
          {t('files.loading')}
        </p>
      )}
      <div className="os-group">
        {folder && folder !== '/' && (
          <div className="os-group-row">
            <Icon name="folder" />
            <button
              type="button"
              className="os-text-button"
              aria-label={t('files.up', { folder: parentOf(folder) })}
              onClick={() => setPath(parentOf(folder))}
            >
              ..
            </button>
          </div>
        )}
        {data?.entries.map((entry) => (
          <div className="os-group-row" key={entry.name}>
            <Icon name={entry.kind === 'directory' ? 'folder' : 'file'} />
            {entry.kind === 'directory' ? (
              <button
                type="button"
                className="os-text-button"
                aria-label={t('files.open', { name: entry.name })}
                onClick={() => setPath(join(data.path, entry.name))}
              >
                {entry.name}
              </button>
            ) : (
              <span className="os-file">{entry.name}</span>
            )}
            {entry.kind === 'file' && (
              <>
                <span className="os-end os-mute">
                  {formatBytes(entry.size)}
                </span>
                <button
                  type="button"
                  className="os-round os-bare"
                  aria-label={t('files.download', { name: entry.name })}
                  title={t('files.download', { name: entry.name })}
                  onClick={() => download(entry.name)}
                >
                  <Icon name="download" />
                </button>
              </>
            )}
          </div>
        ))}
        {data?.entries.length === 0 && (
          <div className="os-group-row os-mute">{t('files.empty')}</div>
        )}
      </div>
      {data?.truncated && (
        <p className="os-mute os-pad">
          {t('files.more', { count: data.entries.length })}
        </p>
      )}
    </>
  );
};

export default FilesView;
