import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import CreateTemplateModal from '../CreateTemplateModal';
import type { CreateSandboxTemplateRequest } from '../../types';

const mockMutate = jest.fn();

jest.mock('../../api/templates', () => ({
  useCreateTemplate: jest.fn(() => ({
    mutate: mockMutate,
    reset: jest.fn(),
    isPending: false,
    isError: false,
    error: null,
  })),
}));

jest.mock('../../app/AlertContext', () => ({
  useAlerts: jest.fn(() => ({
    addAlert: jest.fn(),
    addSuccess: jest.fn(),
    addDanger: jest.fn(),
  })),
}));

const renderModal = () =>
  render(<CreateTemplateModal workspace="team-a" isOpen onClose={jest.fn()} />);

const type = (testId: string, value: string) =>
  fireEvent.change(screen.getByTestId(testId), { target: { value } });

const fillRequired = () => {
  type('template-name-input', 'claude-harness');
  type('template-image-input', 'base');
};

// Adds a row to one of the form's lists of names and values.
const addRow = (prefix: string, index: number, key: string, value: string) => {
  fireEvent.click(screen.getByTestId(`${prefix}-add`));
  type(`${prefix}-key-${index}`, key);
  type(`${prefix}-value-${index}`, value);
};

const submit = () =>
  fireEvent.click(screen.getByTestId('create-template-submit'));

// The request the form sent on its one and only submit.
const sentRequest = (): CreateSandboxTemplateRequest => {
  expect(mockMutate).toHaveBeenCalledTimes(1);
  return mockMutate.mock.calls[0][0] as CreateSandboxTemplateRequest;
};

describe('CreateTemplateModal', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('sends no annotations, service level or driver config when they are left alone', () => {
    renderModal();
    fillRequired();
    submit();

    const request = sentRequest();
    expect(request.name).toBe('claude-harness');
    expect(request.annotations).toBeUndefined();
    expect(request.spec.desiredServiceLevel).toBeUndefined();
    expect(request.spec.driverConfig).toBeUndefined();
  });

  it('sends the startup service level in milliseconds', () => {
    renderModal();
    fillRequired();
    type('template-ready-within-input', '5m');
    type('template-max-burst-input', '4');
    submit();

    expect(sentRequest().spec.desiredServiceLevel).toEqual({
      startup: { readyWithinMs: 300_000, maxBurst: 4 },
    });
  });

  it('sends either half of the service level without the other', () => {
    renderModal();
    fillRequired();
    type('template-ready-within-input', '30s');
    submit();
    expect(sentRequest().spec.desiredServiceLevel).toEqual({
      startup: { readyWithinMs: 30_000 },
    });
  });

  it('sends a burst alone', () => {
    renderModal();
    fillRequired();
    type('template-max-burst-input', '2');
    submit();
    expect(sentRequest().spec.desiredServiceLevel).toEqual({
      startup: { maxBurst: 2 },
    });
  });

  it.each(['0', '0s', '1.5m', '5d', 'soon'])(
    'refuses %p as the time to be ready within',
    (text) => {
      renderModal();
      fillRequired();
      type('template-ready-within-input', text);

      expect(
        screen.getByTestId('template-ready-within-error'),
      ).toBeInTheDocument();
      expect(screen.getByTestId('create-template-submit')).toBeDisabled();
      submit();
      expect(mockMutate).not.toHaveBeenCalled();
    },
  );

  it('says that one half of the service level does nothing alone', () => {
    renderModal();
    const note = () => screen.getByTestId('template-startup-help');
    expect(note()).toHaveTextContent('Set both');
    type('template-ready-within-input', '30');
    expect(note()).toHaveTextContent('Add a max burst');
    type('template-max-burst-input', '2');
    expect(note()).toHaveTextContent('Set both');
    type('template-ready-within-input', '');
    expect(note()).toHaveTextContent('Add a ready within time');
  });

  it.each(['0', '-1', '2.5', 'many'])('refuses %p as a burst', (text) => {
    renderModal();
    fillRequired();
    type('template-max-burst-input', text);

    expect(screen.getByTestId('template-max-burst-error')).toBeInTheDocument();
    expect(screen.getByTestId('create-template-submit')).toBeDisabled();
  });

  it('sends annotations', () => {
    renderModal();
    fillRequired();
    fireEvent.click(screen.getByTestId('template-annotation-add'));
    type('template-annotation-key-0', 'owner');
    type('template-annotation-value-0', 'ml-team, eu=west');
    submit();

    // A value may hold a comma or an equals sign, which the labels field
    // could not carry.
    expect(sentRequest().annotations).toEqual({ owner: 'ml-team, eu=west' });
  });

  it('sends the driver config as a JSON object', () => {
    renderModal();
    fillRequired();
    type(
      'template-driver-config-input',
      '{"kubernetes": {"pod": {"node_selector": {"pool": "gpu"}}}}',
    );
    submit();

    expect(sentRequest().spec.driverConfig).toEqual({
      kubernetes: { pod: { node_selector: { pool: 'gpu' } } },
    });
  });

  it('refuses a driver config that is not a JSON object', () => {
    renderModal();
    fillRequired();
    type('template-driver-config-input', '"kubernetes"');

    expect(screen.getByTestId('template-driver-config-help')).toHaveTextContent(
      'Enter a JSON object keyed by compute driver name',
    );
    expect(screen.getByTestId('create-template-submit')).toBeDisabled();
  });

  it('still sends the workload it always sent', () => {
    renderModal();
    fillRequired();
    addRow('template-env', 0, 'HARNESS', 'claude');
    type('template-cpu-input', '500m');
    type('template-memory-input', '512Mi');
    type('template-gpu-input', '1');
    addRow('template-label', 0, 'team', 'ml');
    submit();

    const request = sentRequest();
    expect(request.labels).toEqual({ team: 'ml' });
    expect(request.spec.workload).toEqual({
      image: 'ghcr.io/nvidia/openshell-community/sandboxes/base:latest',
      environment: { HARNESS: 'claude' },
      resources: { cpu: '500m', memory: '512Mi', gpu: { count: 1 } },
    });
  });

  it('is filled in with its buttons and lists alone', () => {
    renderModal();
    fillRequired();
    const press = (name: string) =>
      fireEvent.click(screen.getByRole('button', { name }));
    press('Increase CPU');
    press('Increase CPU');
    fireEvent.change(screen.getByTestId('template-memory-input-unit'), {
      target: { value: 'Mi' },
    });
    press('Increase Memory');
    press('Increase GPUs');
    fireEvent.click(screen.getByText('Advanced options'));
    fireEvent.change(screen.getByTestId('template-ready-within-input-unit'), {
      target: { value: 'm' },
    });
    press('Increase Ready within');
    press('Increase Max burst');
    submit();

    const { spec } = sentRequest();
    expect(spec.workload?.resources).toEqual({
      cpu: '2',
      memory: '256Mi',
      gpu: { count: 1 },
    });
    expect(spec.desiredServiceLevel).toEqual({
      startup: { readyWithinMs: 60_000, maxBurst: 1 },
    });
  });

  it.each([
    ['template-name-input', 'Claude Harness', 'template-name-help'],
    ['template-image-input', 'my image', 'template-image-help'],
    ['template-cpu-input', '-2', 'template-cpu-help'],
    ['template-memory-input', '1.5Gi', 'template-memory-help'],
    ['template-gpu-input', '0', 'template-gpu-help'],
  ])('points out what is wrong in %s', (field, text, help) => {
    renderModal();
    fillRequired();
    expect(screen.getByTestId('create-template-submit')).toBeEnabled();
    const before = screen.getByTestId(help).textContent;
    type(field, text);

    expect(screen.getByTestId(field)).toHaveValue(text);
    expect(screen.getByTestId(field)).toBeInvalid();
    expect(screen.getByTestId(help)).not.toHaveTextContent(before as string);
    expect(screen.getByTestId('create-template-submit')).toBeDisabled();
  });

  it('refuses a variable and a label the gateway would refuse', () => {
    renderModal();
    fillRequired();
    addRow('template-env', 0, 'OPENSHELL_X', '1');
    expect(screen.getByTestId('template-env-help')).toHaveTextContent(
      'reserved',
    );
    expect(screen.getByTestId('create-template-submit')).toBeDisabled();
    fireEvent.click(screen.getByTestId('template-env-remove-0'));
    expect(screen.getByTestId('create-template-submit')).toBeEnabled();

    addRow('template-label', 0, 'team', 'machine learning');
    expect(screen.getByTestId('template-label-help')).toHaveTextContent(
      'machine learning',
    );
    expect(screen.getByTestId('create-template-submit')).toBeDisabled();
  });

  it('explains every field beside its label', () => {
    renderModal();
    fireEvent.click(screen.getByText('Advanced options'));
    for (const label of [
      'Name',
      'Image',
      'Environment variables',
      'CPU',
      'Memory',
      'GPUs',
      'Labels',
      'Annotations',
      'Ready within',
      'Max burst',
      'Driver config',
    ]) {
      expect(
        screen.getByRole('button', { name: `More about ${label}` }),
      ).toBeInTheDocument();
    }
  });
});
