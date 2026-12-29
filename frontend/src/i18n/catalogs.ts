import agents from './locales/en/agents';
import auth from './locales/en/auth';
import common from './locales/en/common';
import crossWorkspace from './locales/en/crossWorkspace';
import fields from './locales/en/fields';
import gateway from './locales/en/gateway';
import sandboxes from './locales/en/sandboxes';
import workspaces from './locales/en/workspaces';

export const catalogs = {
  en: {
    agents,
    common,
    auth,
    workspaces,
    gateway,
    crossWorkspace,
    sandboxes,
    fields,
  },
} as const;
